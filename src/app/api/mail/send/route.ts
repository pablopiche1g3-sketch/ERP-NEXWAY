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
import { generateDtePdfBuffer } from '@/lib/mail/dte-pdf-generator';
import { buildDynamicEmailHtml } from '@/lib/mail/html-templates';
import { getDteTypeLabel } from '@/lib/mail/dte-parser';

export const runtime = 'nodejs';

function sanitizeFileSlug(raw: string): string {
  return String(raw || 'DOCUMENTO')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60) || 'DOCUMENTO';
}

export async function POST(req: NextRequest) {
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
    const docTypeCode =
      docType === 'CCF' ? '03' : docType === 'NC' ? '05' : docType === 'FSE' ? '14' : docType === 'FEX' ? '11' : '01';
    const docTypeLabel =
      String(body?.docTypeLabel || '').trim() ||
      (docCategory === 'COTIZACION'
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
      `${docTypeLabel} ${correlative} — ${config.company_name}`;

    // 1. Construir o tomar JSON fiscal oficial
    const officialDteJson =
      body?.officialDteJson && typeof body.officialDteJson === 'object'
        ? body.officialDteJson
        : docCategory === 'DTE_VENTA'
        ? {
            identificacion: {
              version: docTypeCode === '03' ? 3 : 1,
              ambiente: String(body?.ambiente || '00'),
              tipoDte: docTypeCode,
              numeroControl: correlative,
              codigoGeneracion: codigoGeneracion || correlative,
              fecEmi: new Date().toISOString().slice(0, 10),
              horEmi: new Date().toTimeString().slice(0, 8),
              tipoMoneda: 'USD',
            },
            selloRecepcionMH: selloRecepcion || undefined,
            emisor: {
              nit: config.nit || '0000-000000-000-0',
              nrc: config.nrc || '',
              nombre: config.legal_name,
              nombreComercial: config.company_name,
              correo: config.reply_to_email || config.from_address,
            },
            receptor: {
              nombre: customerName,
              nit: customerNit || null,
              nrc: customerNrc || null,
              correo: to,
            },
            cuerpoDocumento: items.map((it: any, idx: number) => ({
              numItem: idx + 1,
              codigo: it.sku || `ITEM-${idx + 1}`,
              descripcion: it.name || 'Producto',
              cantidad: Number(it.quantity || 0),
              precioUni: Number(it.price || 0),
              ventaGravada: Number((Number(it.price || 0) * Number(it.quantity || 0)).toFixed(2)),
            })),
            resumen: {
              totalGravada: Number(subtotal.toFixed(2)),
              totalIva: Number(iva.toFixed(2)),
              montoTotalOperacion: Number(total.toFixed(2)),
              totalPagar: Number(total.toFixed(2)),
            },
          }
        : null;

    // 2. Generar PDF visual binario real (.pdf) con pdf-lib en servidor
    const fileSlug = sanitizeFileSlug(correlative);
    const pdfBytes = await generateDtePdfBuffer({
      docCategory,
      docTypeLabel,
      correlative,
      codigoGeneracion: codigoGeneracion || undefined,
      selloRecepcion: selloRecepcion || undefined,
      fechaEmision,
      ambiente: String(body?.ambiente || '00'),
      emisor: {
        nombre: config.legal_name,
        nombreComercial: config.company_name,
        nit: config.nit,
        nrc: config.nrc,
        direccion: config.address,
        telefono: config.phone,
        correo: config.reply_to_email || config.from_address,
      },
      receptor: {
        nombre: customerName,
        nit: customerNit || undefined,
        nrc: customerNrc || undefined,
        correo: to,
      },
      items: items.map((it: any) => ({
        sku: it.sku,
        name: it.name || 'Producto / Servicio',
        quantity: Number(it.quantity || 0),
        price: Number(it.price || 0),
        total: it.total !== undefined ? Number(it.total) : undefined,
      })),
      subtotal,
      iva,
      total,
      paymentMethod: paymentMethod || undefined,
      note: customNote || undefined,
      accentHex: config.accent_color,
    });
    const pdfBase64 = Buffer.from(pdfBytes).toString('base64');
    const pdfFilename = `${fileSlug}_${docCategory === 'DTE_VENTA' ? 'DTE' : docCategory}.pdf`;

    const attachments: MailAttachmentPayload[] = [
      {
        filename: pdfFilename,
        contentType: 'application/pdf',
        contentBase64: pdfBase64,
      },
    ];

    let jsonFilename: string | undefined;
    if (officialDteJson) {
      jsonFilename = `${fileSlug}_DTE.json`;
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
