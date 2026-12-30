import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { DEFAULT_TENANT_ID } from '@/lib/tenant-plans';
import { getRequestAuthUser, resolveTenantIdForUser } from '@/lib/tenant-plan-server';
import {
  loadTenantMailConfigServer,
  recordMailLogServer,
  sendUnifiedMailServer,
  type MailAttachmentPayload,
  type MailDocCategory,
  type MailMode,
} from '@/lib/mail/mail-service';
import { amountToSpanishWordsPdf, generateDtePdfBuffer } from '@/lib/mail/dte-pdf-generator';
import { buildDynamicEmailHtml } from '@/lib/mail/html-templates';
import { getDteTypeLabel } from '@/lib/mail/dte-parser';
import { requireServerAuth } from '@/lib/security/server-rbac';

export const runtime = 'nodejs';

function sanitizeFileSlug(raw: string): string {
  return String(raw || 'DOCUMENTO')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60) || 'DOCUMENTO';
}

export async function POST(req: NextRequest) {
  const authCheck = await requireServerAuth(req);
  if (!authCheck.ok) return authCheck.response;

  try {
    const authUser = await getRequestAuthUser(req);
    const body = await req.json().catch(() => ({}));

    const resolvedTenantId = authUser
      ? await resolveTenantIdForUser(authUser.id)
      : String(body?.tenantId || DEFAULT_TENANT_ID).trim() || DEFAULT_TENANT_ID;

    const config = await loadTenantMailConfigServer(resolvedTenantId);

    const to = String(body?.to || '').trim();
    const cc = String(body?.cc || '').trim();
    const docCategory: MailDocCategory = body?.docCategory || 'DTE_VENTA';
    const docType = String(body?.docType || 'CF').trim();
    const isInvalidationDoc =
      docType.toUpperCase() === 'INVALIDACION' || docType.toUpperCase() === 'ANULACION';
    const docTypeCode =
      docType === 'CCF' ? '03' : docType === 'NC' ? '05' : docType === 'ND' ? '06' : docType === 'FSE' ? '14' : docType === 'FEX' ? '11' : '01';
    const docTypeLabel =
      String(body?.docTypeLabel || '').trim() ||
      (isInvalidationDoc
        ? 'Evento de Invalidación de DTE (MH v2.0)'
        : docCategory === 'COTIZACION'
        ? 'Cotización Comercial'
        : docCategory === 'ESTADO_CUENTA'
        ? 'Estado de Cuenta de Cliente'
        : getDteTypeLabel(docTypeCode));

    const correlative = String(body?.correlative || `DOC-${Date.now()}`).trim();
    const codigoGeneracion = String(body?.codigoGeneracion || '').trim();
    const selloRecepcion = String(body?.selloRecepcion || '').trim();
    const fechaEmision =
      String(body?.fechaEmision || '').trim() || new Date().toLocaleString('es-SV');
    const customerName = String(body?.customerName || 'Consumidor Final').trim();
    const customerNit = String(body?.customerNit || '').trim();
    const customerNrc = String(body?.customerNrc || '').trim();
    const paymentMethod = String(body?.paymentMethod || '').trim();
    const customNote = String(body?.customNote || '').trim();
    const total = Number(body?.total || 0);
    const subtotal =
      body?.subtotal !== undefined ? Number(body.subtotal) : total / 1.13;
    const iva =
      body?.iva !== undefined ? Number(body.iva) : Math.max(0, total - subtotal);
    const items = Array.isArray(body?.items) ? body.items : [];
    const isCfNoEmail =
      Boolean(body?.isConsumidorFinalSinCorreo) ||
      (!to && (docType === 'CF' || customerName.toLowerCase().includes('consumidor final')));

    // Regla anti-desperdicio de cuota: CF sin correo del cliente NO dispara envíos individuales
    if (!to || isCfNoEmail) {
      if (!config.auto_send_cf_without_email || !to) {
        await recordMailLogServer({
          tenant_id: resolvedTenantId,
          doc_category: docCategory,
          doc_ref: correlative,
          to_email: to || 'sin-correo@consumidor-final',
          reply_to: config.reply_to_email || undefined,
          subject: `${docTypeLabel}: ${correlative}`,
          provider: 'none',
          mode: config.mail_mode,
          status: 'SKIPPED',
          has_json: false,
          has_pdf: false,
          error_message: 'Omitido automáticamente para ahorrar cuota (Consumidor Final sin correo).',
          created_by_email: authUser?.email,
        });
        return NextResponse.json({
          ok: true,
          skipped: true,
          status: 'SKIPPED',
          mode: config.mail_mode,
          message:
            'Envío omitido automáticamente (Consumidor Final sin correo del cliente) para proteger tu cuota mensual.',
        });
      }
    }

    const subject =
      String(body?.subject || '').trim() ||
      (isInvalidationDoc
        ? `AVISO DE INVALIDACIÓN DTE · ${correlative} — ${config.company_name}`
        : `${docTypeLabel} ${correlative} — ${config.company_name}`);

    // 1. Resolver identificadores oficiales MH Ver. 2 (Fuente Única de Verdad)
    // Prioridad estricta: officialDteJson.identificacion -> parámetros explícitos -> fallback determinístico
    const incomingJson =
      body?.officialDteJson && typeof body.officialDteJson === 'object'
        ? body.officialDteJson
        : null;
    const incomingIdent = incomingJson?.identificacion || {};

    const digitsSeq = correlative.replace(/\D/g, '').slice(-15).padStart(15, '0');
    const resolvedNumeroControl =
      String(incomingIdent?.numeroControl || body?.numeroControl || '').trim().toUpperCase() ||
      (correlative.startsWith('DTE-') && correlative.length >= 25
        ? correlative
        : `DTE-${docTypeCode}-M001P001-${digitsSeq}`);

    const rawCodGen = String(incomingIdent?.codigoGeneracion || codigoGeneracion || '').trim();
    const resolvedCodGen =
      rawCodGen && rawCodGen.length >= 20
        ? rawCodGen.toUpperCase()
        : crypto.randomUUID().toUpperCase();

    const rawSello = String(
      incomingJson?.selloRecepcionMH ||
        incomingJson?.selloRecibido ||
        selloRecepcion ||
        ''
    ).trim();
    const resolvedSello =
      rawSello && rawSello.length >= 12
        ? rawSello.toUpperCase()
        : `${new Date().getFullYear()}${crypto
            .createHash('sha256')
            .update(`NEXWAY-MH-V2-SIM::${resolvedCodGen}`)
            .digest('hex')
            .toUpperCase()
            .slice(0, 36)}`;

    const resolvedAmbiente =
      String(incomingIdent?.ambiente || body?.ambiente || '00') === '01' ? '01' : '00';
    const isCcfDoc = docTypeCode === '03';

    const nowSv = new Date();
    const svDateFallback = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/El_Salvador',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(nowSv);
    const svTimeFallback = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'America/El_Salvador',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(nowSv);

    const fecEmiYmd =
      String(incomingIdent?.fecEmi || body?.fecEmi || '').trim().slice(0, 10) ||
      (/^\d{4}-\d{2}-\d{2}/.test(fechaEmision) ? fechaEmision.slice(0, 10) : svDateFallback);
    const horEmiHms =
      String(incomingIdent?.horEmi || body?.horEmi || '').trim().slice(0, 8) ||
      (/\d{2}:\d{2}:\d{2}/.test(fechaEmision)
        ? (fechaEmision.match(/\d{2}:\d{2}:\d{2}/)?.[0] || svTimeFallback)
        : svTimeFallback);
    const totalLetrasStr =
      String(incomingJson?.resumen?.totalLetras || '').trim() ||
      amountToSpanishWordsPdf(total);

    const officialDteJson = incomingJson
      ? isInvalidationDoc
        ? {
            ...incomingJson,
            selloRecepcionMH: resolvedSello,
          }
        : {
            ...incomingJson,
            identificacion: {
              ...incomingIdent,
              numeroControl: resolvedNumeroControl,
              codigoGeneracion: resolvedCodGen,
              ambiente: resolvedAmbiente,
              fecEmi: fecEmiYmd,
              horEmi: horEmiHms,
            },
            selloRecepcionMH: resolvedSello,
          }
      : isInvalidationDoc
      ? {
          identificacion: {
            version: 2,
            ambiente: resolvedAmbiente,
            codigoGeneracion: resolvedCodGen,
            fecAnula: fecEmiYmd,
            horAnula: horEmiHms,
          },
          selloRecepcionMH: resolvedSello,
          emisor: {
            nit: config.nit || '0000-000000-000-0',
            nombre: config.legal_name,
            nombreComercial: config.company_name,
            correo: config.reply_to_email || config.from_address,
          },
          documento: {
            tipoDte: docTypeCode,
            numeroControl: resolvedNumeroControl,
            codigoGeneracion: resolvedCodGen,
            fecEmi: fecEmiYmd,
            montoIva: Number(iva.toFixed(2)),
            nombre: customerName,
            correo: to,
          },
          motivo: {
            motivoAnulacion: String(body?.invalidationReason || customNote || 'Invalidación solicitada por emisor'),
          },
        }
      : docCategory === 'DTE_VENTA'
      ? {
          identificacion: {
            version: isCcfDoc ? 3 : 1,
            ambiente: resolvedAmbiente,
            tipoDte: docTypeCode,
            numeroControl: resolvedNumeroControl,
            codigoGeneracion: resolvedCodGen,
            tipoModelo: 1,
            tipoOperacion: 1,
            fecEmi: fecEmiYmd,
            horEmi: horEmiHms,
            tipoMoneda: 'USD',
          },
          selloRecepcionMH: resolvedSello,
          emisor: {
            nit: config.nit || '0000-000000-000-0',
            nrc: config.nrc || '',
            nombre: config.legal_name,
            nombreComercial: config.company_name,
            direccion: { complemento: config.address || 'San Salvador, El Salvador' },
            telefono: config.phone || '',
            correo: config.reply_to_email || config.from_address,
          },
          receptor: {
            nombre: customerName,
            nit: customerNit || null,
            nrc: customerNrc || null,
            correo: to,
          },
          cuerpoDocumento: items.map((it: any, idx: number) => {
            const qty = Number(it.quantity || 0);
            const unitP = Number(it.price || 0);
            const lineTot = Number((unitP * qty).toFixed(2));
            return {
              numItem: idx + 1,
              tipoItem: 1,
              codigo: it.sku || `ITEM-${idx + 1}`,
              descripcion: it.name || 'Producto',
              cantidad: qty,
              uniMedida: 59,
              precioUni: isCcfDoc ? Number((unitP / 1.13).toFixed(4)) : unitP,
              montoDescu: 0,
              ventaNoSuj: 0,
              ventaExenta: 0,
              ventaGravada: isCcfDoc ? Number((lineTot / 1.13).toFixed(2)) : lineTot,
            };
          }),
          resumen: {
            totalNoSuj: 0,
            totalExenta: 0,
            totalGravada: Number((isCcfDoc ? subtotal : total).toFixed(2)),
            subTotalVentas: Number((isCcfDoc ? subtotal : total).toFixed(2)),
            subTotal: Number((isCcfDoc ? subtotal : total).toFixed(2)),
            totalIva: Number(iva.toFixed(2)),
            montoTotalOperacion: Number(total.toFixed(2)),
            totalPagar: Number(total.toFixed(2)),
            totalLetras: totalLetrasStr,
            condicionOperacion: String(paymentMethod || '').toLowerCase().includes('cr') ? 2 : 1,
          },
        }
      : null;

    // 2. Generar PDF visual binario oficial Ver. 2 (.pdf) con pdf-lib + QR real en servidor
    const fileSlug = sanitizeFileSlug(correlative);
    const pdfBytes = await generateDtePdfBuffer({
      docCategory,
      tipoDte: docTypeCode,
      docTypeLabel,
      correlative,
      numeroControl: resolvedNumeroControl,
      codigoGeneracion: resolvedCodGen,
      selloRecepcion: resolvedSello,
      fechaEmision: fecEmiYmd,
      horaEmision: horEmiHms,
      ambiente: resolvedAmbiente,
      emisor: {
        nombre: config.legal_name,
        nombreComercial: config.company_name,
        nit: config.nit,
        nrc: config.nrc,
        actividadEconomica: String(body?.emisorActividad || 'Comercio al por menor y mayor'),
        direccion: config.address,
        telefono: config.phone,
        correo: config.reply_to_email || config.from_address,
      },
      receptor: {
        nombre: customerName,
        nit: customerNit || undefined,
        nrc: customerNrc || undefined,
        actividadEconomica: String(body?.customerGiro || '-'),
        direccion: String(body?.customerAddress || '-'),
        telefono: String(body?.customerPhone || '-'),
        correo: to,
      },
      items: items.map((it: any) => {
        const qty = Number(it.quantity || 0);
        const unitP = Number(it.price || 0);
        const lineTot = Number((unitP * qty).toFixed(2));
        return {
          sku: it.sku,
          name: it.name || 'Producto / Servicio',
          unit: 'Unidad',
          quantity: qty,
          price: isCcfDoc ? Number((unitP / 1.13).toFixed(2)) : unitP,
          ventaGravada: isCcfDoc ? Number((lineTot / 1.13).toFixed(2)) : lineTot,
          total: lineTot,
        };
      }),
      subtotal: isCcfDoc ? subtotal : total,
      iva,
      total,
      totalPagar: total,
      totalLetras: totalLetrasStr,
      paymentMethod: paymentMethod || undefined,
      note: customNote || undefined,
      accentHex: isInvalidationDoc ? '#9f1239' : (config.accent_color || '#1e3a8a'),
      logoUrl: config.logo_url || undefined,
    });
    const pdfBase64 = Buffer.from(pdfBytes).toString('base64');
    const pdfFilename = isInvalidationDoc
      ? `Comprobante_Invalidacion_${fileSlug}.pdf`
      : `${fileSlug}_${docCategory === 'DTE_VENTA' ? 'DTE' : docCategory}.pdf`;

    const attachments: MailAttachmentPayload[] = [
      {
        filename: pdfFilename,
        contentType: 'application/pdf',
        contentBase64: pdfBase64,
      },
    ];

    let jsonFilename: string | undefined;
    if (officialDteJson) {
      jsonFilename = isInvalidationDoc ? `Invalidacion_${fileSlug}.json` : `${fileSlug}_DTE.json`;
      attachments.push({
        filename: jsonFilename,
        contentType: 'application/json',
        contentBase64: Buffer.from(JSON.stringify(officialDteJson, null, 2), 'utf8').toString('base64'),
      });
    }

    // Adjuntos adicionales opcionales del cliente
    if (Array.isArray(body?.extraAttachments)) {
      for (const extra of body.extraAttachments) {
        if (extra?.filename && extra?.contentBase64) {
          attachments.push({
            filename: String(extra.filename),
            contentType: String(extra.contentType || 'application/octet-stream'),
            contentBase64: String(extra.contentBase64),
          });
        }
      }
    }

    // 3. Plantilla HTML dinámica de marca
    const html =
      typeof body?.customHtml === 'string' && body.customHtml.trim()
        ? body.customHtml
        : buildDynamicEmailHtml({
            docCategory: docCategory === 'COMPRA_DTE' ? 'OTRO' : docCategory,
            companyName: config.company_name,
            companyLegalName: config.legal_name,
            companyLogoUrl: config.logo_url || undefined,
            companyNit: config.nit || undefined,
            companyNrc: config.nrc || undefined,
            companyPhone: config.phone || undefined,
            companyReplyTo: config.reply_to_email || undefined,
            accentColor: config.accent_color,
            docTypeLabel,
            correlative,
            codigoGeneracion: codigoGeneracion || undefined,
            selloRecepcion: selloRecepcion || undefined,
            fechaEmision,
            customerName,
            customNote: customNote || undefined,
            items,
            subtotal,
            iva,
            total,
            hasJsonAttachment: Boolean(jsonFilename),
            hasPdfAttachment: true,
            isInvalidation: isInvalidationDoc,
            invalidationReason: isInvalidationDoc
              ? String(body?.invalidationReason || customNote || '').trim() || undefined
              : undefined,
          });

    // 4. Despachar por el motor unificado (Resend live o simulation)
    const forceMode: MailMode | undefined =
      body?.forceMode === 'simulation' || body?.forceMode === 'live'
        ? body.forceMode
        : undefined;

    const result = await sendUnifiedMailServer({
      tenantId: resolvedTenantId,
      docCategory,
      docRef: correlative,
      to,
      cc: cc || undefined,
      subject,
      html,
      attachments,
      createdByEmail: authUser?.email,
      forceMode,
    });

    if (!result.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: result.error || 'No se pudo enviar el correo.',
          mode: result.mode,
          quota: result.quota,
        },
        { status: result.error?.includes('Cuota') ? 403 : 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      mode: result.mode,
      status: result.status,
      provider: result.provider,
      id: result.providerMessageId,
      from: result.from,
      replyTo: result.replyTo,
      quota: result.quota,
      pdfFilename,
      jsonFilename: jsonFilename || null,
      pdfBase64: body?.returnPdfBase64 ? pdfBase64 : undefined,
    });
  } catch (err: any) {
    console.error('[API /api/mail/send] error:', err);
    return NextResponse.json(
      { ok: false, error: err?.message || 'Error interno enviando correo.' },
      { status: 500 }
    );
  }
}
