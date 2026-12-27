import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { DEFAULT_TENANT_ID, getCurrentPeriodYm } from '@/lib/tenant-plans';
import {
  getAdminSupabase,
  getRequestAuthUser,
  getTenantPlanAndUsageServer,
  resolveTenantIdForUser,
} from '@/lib/tenant-plan-server';
import {
  downloadBrevoInboundAttachmentBuffer,
  downloadResendAttachmentBuffer,
  extractJsonFilesFromZipBuffer,
  fetchResendReceivedAttachments,
  getMailPlatformEnv,
  incrementTenantEmailUsageServer,
  loadTenantMailConfigServer,
  resolveTenantByInboundRecipients,
  verifyResendWebhookSignature,
  type ResendReceivedAttachment,
} from '@/lib/mail/mail-service';
import { parseHaciendaDteText } from '@/lib/mail/dte-parser';
import {
  detectExternalDte,
  loadExternalDteSyncConfig,
  processExternalSaleDteServer,
} from '@/lib/external-sale-dte';

export const runtime = 'nodejs';

const STORAGE_BUCKET = 'dte-attachments';

async function maybeStoreSupplierPdf(params: {
  tenantId: string;
  codigoGeneracion: string;
  pdfFilename: string;
  pdfBuffer: Buffer;
}): Promise<{ storagePath: string | null; storedBytes: number }> {
  const { tenantId, codigoGeneracion, pdfFilename, pdfBuffer } = params;
  const { plan, usage } = await getTenantPlanAndUsageServer(tenantId);

  // Si la empresa NO tiene almacenamiento en nube habilitado, guardamos 0 MB
  if (!plan.cloud_storage_enabled || plan.storage_limit_mb <= 0) {
    return { storagePath: null, storedBytes: 0 };
  }

  const sizeMb = pdfBuffer.length / (1024 * 1024);
  if (usage.storage_used_mb + sizeMb > plan.storage_limit_mb) {
    // Cuota de Storage llena -> conservamos el JSON liviano y renderizamos PDF al vuelo (0 MB)
    return { storagePath: null, storedBytes: 0 };
  }

  const sb = getAdminSupabase();
  const safeCode = codigoGeneracion.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 64);
  const safeFile = pdfFilename.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 80);
  const storagePath = `${tenantId}/${safeCode}_${safeFile}`;

  const { error: uploadErr } = await sb.storage
    .from(STORAGE_BUCKET)
    .upload(storagePath, pdfBuffer, {
      contentType: 'application/pdf',
      upsert: true,
    });

  if (uploadErr) {
    console.warn('[Inbound DTE] No se pudo subir PDF a Storage (fallback PDF al vuelo):', uploadErr.message);
    return { storagePath: null, storedBytes: 0 };
  }

  // Incrementar consumo storage_used_mb en tenant_usage
  try {
    const periodYm = getCurrentPeriodYm();
    const nextMb = Number((usage.storage_used_mb + sizeMb).toFixed(2));
    await sb
      .from('tenant_usage')
      .upsert(
        {
          tenant_id: tenantId,
          period_ym: periodYm,
          storage_used_mb: nextMb,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'tenant_id,period_ym' }
      );
  } catch {
    // ignore
  }

  return { storagePath, storedBytes: pdfBuffer.length };
}

async function persistInboundDteRecord(params: {
  tenantId: string;
  inboundAlias: string;
  providerEmailId?: string;
  fromEmail: string;
  subject: string;
  jsonText: string;
  jsonFilename: string;
  pdfFilename?: string;
  pdfBuffer?: Buffer | null;
}) {
  const sb = getAdminSupabase();

  // 0. Verificar si el DTE corresponde a una VENTA EXTERNA emitida por la propia empresa
  try {
    const [extCfg, mailCfg] = await Promise.all([
      loadExternalDteSyncConfig(sb),
      loadTenantMailConfigServer(params.tenantId).catch(() => null),
    ]);
    const isSalesAlias =
      Boolean(extCfg.sales_inbound_alias) &&
      params.inboundAlias.toLowerCase().trim() === extCfg.sales_inbound_alias.toLowerCase().trim();

    if (extCfg.enabled && extCfg.auto_deduct_on_email) {
      const detected = detectExternalDte({
        rawText: params.jsonText,
        tenantNit: mailCfg?.nit || null,
        forceOutbound: isSalesAlias,
        filename: params.jsonFilename,
      });

      if (
        detected.kind === 'OUTBOUND_SALE' ||
        detected.kind === 'RETURN_NC' ||
        detected.kind === 'INVALIDATION'
      ) {
        const extRes = await processExternalSaleDteServer(sb, {
          tenantId: params.tenantId,
          source: 'AUTO_EMAIL',
          rawText: params.jsonText,
          filename: params.jsonFilename,
          emailFrom: params.fromEmail,
          processedBy: 'CORREO_AUTO',
          dryRun: false,
          forceOutbound: isSalesAlias,
          tenantNit: mailCfg?.nit || null,
        });
        if (extRes.ok && extRes.log) {
          await incrementTenantEmailUsageServer(params.tenantId, 'received').catch(() => {});
          return {
            valid: true as const,
            duplicate: extRes.log.status === 'DUPLICADO',
            externalSaleRouted: true as const,
            externalSaleStatus: extRes.log.status,
            id: extRes.log.id,
            dte: detected.parsed || {
              codigo_generacion: extRes.log.codigo_generacion || extRes.log.id,
              documento_numero: extRes.log.numero_control || extRes.log.id,
            },
            pdfStoragePath: null,
          };
        }
      }
    }
  } catch (extErr) {
    console.warn('[Inbound DTE] Error evaluando descargo por venta externa:', extErr);
  }

  const parsed = parseHaciendaDteText(params.jsonText, params.jsonFilename);
  if (!parsed) {
    return { valid: false as const, reason: 'JSON adjunto no corresponde a un DTE oficial de Hacienda.' };
  }

  let pdfStoragePath: string | null = null;
  let pdfSizeBytes = 0;

  if (params.pdfBuffer && params.pdfBuffer.length > 0 && params.pdfFilename) {
    const stored = await maybeStoreSupplierPdf({
      tenantId: params.tenantId,
      codigoGeneracion: parsed.codigo_generacion,
      pdfFilename: params.pdfFilename,
      pdfBuffer: params.pdfBuffer,
    });
    pdfStoragePath = stored.storagePath;
    pdfSizeBytes = stored.storedBytes;
  }

  // Deduplicación por (tenant_id, codigo_generacion)
  const { data: existing } = await sb
    .from('dte_inbox')
    .select('id, status')
    .eq('tenant_id', params.tenantId)
    .eq('codigo_generacion', parsed.codigo_generacion)
    .maybeSingle();

  if (existing?.id) {
    return {
      valid: true as const,
      duplicate: true,
      id: existing.id,
      dte: parsed,
      pdfStoragePath,
    };
  }

  const { data: inserted, error: insErr } = await sb
    .from('dte_inbox')
    .insert({
      tenant_id: params.tenantId,
      inbound_alias: params.inboundAlias,
      provider_email_id: params.providerEmailId || null,
      from_email: params.fromEmail,
      subject: params.subject,
      documento_numero: parsed.documento_numero,
      codigo_generacion: parsed.codigo_generacion,
      tipo_dte: parsed.tipo_dte,
      fecha_emision: parsed.fecha_emision,
      proveedor_nombre: parsed.proveedor_nombre,
      proveedor_nit: parsed.proveedor_nit,
      total: parsed.total,
      items_count: parsed.items_count,
      payload_json: parsed.payload_json,
      json_filename: params.jsonFilename,
      pdf_filename: params.pdfFilename || null,
      pdf_storage_path: pdfStoragePath,
      pdf_size_bytes: pdfSizeBytes,
      status: 'PENDIENTE',
      received_at: new Date().toISOString(),
    })
    .select('*')
    .single();

  if (insErr) {
    throw new Error(insErr.message || 'No se pudo insertar DTE en dte_inbox');
  }

  await incrementTenantEmailUsageServer(params.tenantId, 'received');

  return {
    valid: true as const,
    duplicate: false,
    id: inserted.id,
    record: inserted,
    dte: parsed,
    pdfStoragePath,
  };
}

/**
 * Webhook receptor de correos entrantes de Resend (`email.received`)
 * + modo simulado autenticado para pruebas internas desde /compras.
 */
export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const body = JSON.parse(rawBody || '{}');
    const env = getMailPlatformEnv();

    // =========================================================================
    // RUTA A: Simulación / carga directa autenticada desde UI de /compras
    // =========================================================================
    if (body?.simulate === true || req.headers.get('x-nexway-simulate-inbound') === '1') {
      const authUser = await getRequestAuthUser(req);
      if (!authUser) {
        return NextResponse.json(
          { ok: false, error: 'Se requiere sesión autenticada para simular recepción DTE.' },
          { status: 401 }
        );
      }

      const tenantId = await resolveTenantIdForUser(authUser.id);
      const cfg = await loadTenantMailConfigServer(tenantId);

      let jsonText = '';
      let jsonFilename = String(body?.jsonFilename || 'DTE_PROVEEDOR_DEMO.json');
      if (typeof body?.jsonText === 'string' && body.jsonText.trim()) {
        jsonText = body.jsonText;
      } else if (typeof body?.zipBase64 === 'string' && body.zipBase64.trim()) {
        const extracted = extractJsonFilesFromZipBuffer(Buffer.from(body.zipBase64, 'base64'));
        if (extracted.length > 0) {
          jsonText = extracted[0].content;
          jsonFilename = extracted[0].filename;
        }
      }

      if (!jsonText) {
        const randNum = String(Math.floor(100000 + Math.random() * 900000));
        const codGen = `SIM-${Date.now().toString(16).toUpperCase()}-4A9B-8C7D-${randNum}ABCDEF`;
        const demoDte = {
          identificacion: {
            version: 3,
            ambiente: '00',
            tipoDte: '03',
            numeroControl: `DTE-03-S001P001-000000000${randNum}`,
            codigoGeneracion: codGen,
            fecEmi: new Date().toISOString().slice(0, 10),
            horEmi: new Date().toTimeString().slice(0, 8),
            tipoMoneda: 'USD',
          },
          emisor: {
            nit: '0614-200195-101-8',
            nrc: '245819-4',
            nombre: 'DISTRIBUIDORA INDUSTRIAL DEMO S.A. DE C.V.',
            nombreComercial: 'Distribuidora Industrial Demo',
            correo: 'facturacion@proveedor-demo.com',
          },
          receptor: {
            nombre: cfg.company_name,
            nit: cfg.nit || '0614-000000-000-0',
            correo: cfg.inbound_address,
          },
          cuerpoDocumento: [
            {
              numItem: 1,
              codigo: 'PROV-GAL-01',
              descripcion: 'Base Selladora Acrílica Galón (Prueba Bandeja DTE)',
              cantidad: 4,
              precioUni: 18.5,
              ventaGravada: 74.0,
            },
            {
              numItem: 2,
              codigo: 'PROV-SOL-02',
              descripcion: 'Solvente Industrial Estándar 1/4 Galón',
              cantidad: 6,
              precioUni: 4.25,
              ventaGravada: 25.5,
            },
          ],
          resumen: {
            totalGravada: 99.5,
            totalIva: 12.94,
            montoTotalOperacion: 112.44,
            totalPagar: 112.44,
          },
        };
        jsonText = JSON.stringify(demoDte, null, 2);
      }

      const pdfBuffer =
        typeof body?.pdfBase64 === 'string' && body.pdfBase64.trim()
          ? Buffer.from(body.pdfBase64, 'base64')
          : null;

      const res = await persistInboundDteRecord({
        tenantId,
        inboundAlias: cfg.inbound_alias,
        providerEmailId: `sim-${Date.now()}`,
        fromEmail: String(body?.fromEmail || 'facturacion@proveedor-demo.com'),
        subject: String(body?.subject || 'Envío de DTE Electrónico (Prueba Bandeja Interna)'),
        jsonText,
        jsonFilename,
        pdfFilename: body?.pdfFilename || undefined,
        pdfBuffer,
      });

      if (!res.valid) {
        return NextResponse.json({ ok: false, error: res.reason }, { status: 400 });
      }

      return NextResponse.json({
        ok: true,
        simulated: true,
        duplicate: res.duplicate,
        id: res.id,
        pdfStoredInCloud: Boolean(res.pdfStoragePath),
        dte: res.dte,
      });
    }

    // =========================================================================
    // RUTA B1: Webhook Real de Brevo Inbound Parsing (`{ items: [...] }`)
    // Recibe .json directos, .zip con .json interno y .pdf del proveedor
    // =========================================================================
    if (Array.isArray(body?.items) && body.items.length > 0) {
      const brevoSecret = (process.env.BREVO_INBOUND_WEBHOOK_SECRET || '').trim();
      if (!brevoSecret) {
        return NextResponse.json(
          { ok: false, error: 'Webhook Brevo Inbound no configurado (falta BREVO_INBOUND_WEBHOOK_SECRET).' },
          { status: 503 }
        );
      }
      const incomingSecret = (
        req.headers.get('x-brevo-webhook-secret') ||
        req.nextUrl.searchParams.get('secret') ||
        ''
      ).trim();
      const bufIn = Buffer.from(incomingSecret, 'utf8');
      const bufExp = Buffer.from(brevoSecret, 'utf8');
      if (bufIn.length !== bufExp.length || !crypto.timingSafeEqual(bufIn, bufExp)) {
        return NextResponse.json(
          { ok: false, error: 'Secreto de webhook Brevo Inbound inválido.' },
          { status: 401 }
        );
      }

      const processedResults: any[] = [];
      for (const item of body.items) {
        const toAddrs: string[] = [
          ...(Array.isArray(item?.To) ? item.To : []),
          ...(Array.isArray(item?.Cc) ? item.Cc : []),
        ]
          .map((r: any) => String(r?.Address || r?.address || r || '').trim())
          .filter(Boolean);

        const tenantMatch = await resolveTenantByInboundRecipients(toAddrs);
        if (!tenantMatch) continue;

        const fromEmail = String(
          item?.From?.Address || item?.From?.address || item?.From || 'proveedor@externo.com'
        ).trim();
        const subject = String(item?.Subject || '(Sin asunto)').trim();
        const emailId = String(item?.MessageId || item?.Uuid?.[0] || `brevo-${Date.now()}`).trim();
        const rawAttachments: any[] = Array.isArray(item?.Attachments) ? item.Attachments : [];

        const jsonCandidates: Array<{ filename: string; content: string }> = [];
        let pdfAttachmentMeta: { filename: string; token: string } | null = null;

        for (const att of rawAttachments) {
          const attName = String(att?.Name || att?.name || 'adjunto').trim();
          const attLower = attName.toLowerCase();
          const attType = String(att?.ContentType || att?.contentType || '').toLowerCase();
          const token = String(att?.DownloadToken || att?.downloadToken || '').trim();
          if (!token) continue;

          if (!pdfAttachmentMeta && (attLower.endsWith('.pdf') || attType.includes('pdf'))) {
            pdfAttachmentMeta = { filename: attName, token };
            continue;
          }

          if (attLower.endsWith('.json') || attType.includes('json')) {
            const buf = await downloadBrevoInboundAttachmentBuffer(token);
            if (buf && buf.length > 0) {
              jsonCandidates.push({ filename: attName, content: buf.toString('utf8') });
            }
            continue;
          }

          if (attLower.endsWith('.zip') || attType.includes('zip')) {
            const zipBuf = await downloadBrevoInboundAttachmentBuffer(token);
            if (zipBuf && zipBuf.length > 0) {
              const extracted = extractJsonFilesFromZipBuffer(zipBuf);
              jsonCandidates.push(...extracted);
            }
          }
        }

        if (jsonCandidates.length === 0) continue;

        const { plan } = await getTenantPlanAndUsageServer(tenantMatch.tenantId);
        let pdfBuffer: Buffer | null = null;
        if (pdfAttachmentMeta && plan.cloud_storage_enabled && plan.storage_limit_mb > 0) {
          pdfBuffer = await downloadBrevoInboundAttachmentBuffer(pdfAttachmentMeta.token);
        }

        for (const candidate of jsonCandidates) {
          const saved = await persistInboundDteRecord({
            tenantId: tenantMatch.tenantId,
            inboundAlias: tenantMatch.alias,
            providerEmailId: emailId,
            fromEmail,
            subject,
            jsonText: candidate.content,
            jsonFilename: candidate.filename,
            pdfFilename: pdfAttachmentMeta?.filename,
            pdfBuffer,
          });
          if (saved.valid) {
            processedResults.push({
              provider: 'brevo_inbound',
              tenantId: tenantMatch.tenantId,
              id: saved.id,
              duplicate: saved.duplicate,
              codigo_generacion: saved.dte.codigo_generacion,
              pdfStoredInCloud: Boolean(saved.pdfStoragePath),
            });
          }
        }
      }

      return NextResponse.json({
        ok: true,
        provider: 'brevo_inbound',
        processedCount: processedResults.length,
        ignored: processedResults.length === 0,
        items: processedResults,
      });
    }

    // =========================================================================
    // RUTA B2: Webhook Real de Resend (`email.received`) — Fail-Closed
    // =========================================================================
    if (!env.webhookSecret) {
      return NextResponse.json(
        { ok: false, error: 'Webhook Resend no configurado (falta RESEND_WEBHOOK_SECRET).' },
        { status: 503 }
      );
    }
    const validSig = verifyResendWebhookSignature(rawBody, req.headers, env.webhookSecret);
    if (!validSig) {
      return NextResponse.json(
        { ok: false, error: 'Firma Svix de webhook inválida.' },
        { status: 401 }
      );
    }

    const eventType = String(body?.type || '');
    if (eventType && eventType !== 'email.received') {
      return NextResponse.json({ ok: true, ignored: true, reason: `Evento ${eventType} ignorado.` });
    }

    const emailData = body?.data || body || {};
    const emailId = String(emailData.email_id || emailData.id || '').trim();
    const fromEmail = String(emailData.from || 'desconocido@externo.com').trim();
    const subject = String(emailData.subject || '(Sin asunto)').trim();
    const toList: string[] = Array.isArray(emailData.to)
      ? emailData.to.map(String)
      : emailData.to
      ? [String(emailData.to)]
      : [];

    // 1. Identificar empresa destino por alias (compras.<slug>@inbound.dominio.com)
    const tenantMatch = await resolveTenantByInboundRecipients(toList);
    if (!tenantMatch) {
      return NextResponse.json({
        ok: true,
        ignored: true,
        reason: 'Ninguna empresa registrada coincide con el destinatario.',
      });
    }

    // 2. Consultar adjuntos en Resend Receiving API (liviano, metadata-first)
    const attachments: ResendReceivedAttachment[] = emailId
      ? await fetchResendReceivedAttachments(emailId)
      : Array.isArray(emailData.attachments)
      ? emailData.attachments.map((a: any) => ({
          id: String(a.id || ''),
          filename: String(a.filename || 'adjunto'),
          content_type: a.content_type || a.contentType,
          size: Number(a.size || 0),
          download_url: a.download_url,
        }))
      : [];

    const jsonAttachments = attachments.filter((a) =>
      a.filename.toLowerCase().endsWith('.json') ||
      String(a.content_type || '').toLowerCase().includes('json')
    );
    const zipAttachments = attachments.filter((a) =>
      a.filename.toLowerCase().endsWith('.zip') ||
      String(a.content_type || '').toLowerCase().includes('zip')
    );

    // 3. Filtro anti-spam: descartar correos sin .json ni .zip fiscal
    if (jsonAttachments.length === 0 && zipAttachments.length === 0) {
      return NextResponse.json({
        ok: true,
        ignored: true,
        spamFiltered: true,
        reason: 'Correo sin adjunto .json o .zip DTE (descartado como correo no fiscal / spam).',
      });
    }

    const pdfAttachment = attachments.find(
      (a) =>
        a.filename.toLowerCase().endsWith('.pdf') ||
        String(a.content_type || '').toLowerCase().includes('pdf')
    );

    // Solo descargamos el PDF del proveedor SI la empresa tiene cloud_storage_enabled = true
    const { plan } = await getTenantPlanAndUsageServer(tenantMatch.tenantId);
    let pdfBuffer: Buffer | null = null;
    if (pdfAttachment && plan.cloud_storage_enabled && plan.storage_limit_mb > 0) {
      pdfBuffer = await downloadResendAttachmentBuffer(emailId, pdfAttachment);
    }

    const jsonEntries: Array<{ filename: string; content: string }> = [];
    for (const jsonAtt of jsonAttachments) {
      const jsonBuf = await downloadResendAttachmentBuffer(emailId, jsonAtt);
      if (jsonBuf && jsonBuf.length > 0) {
        jsonEntries.push({ filename: jsonAtt.filename, content: jsonBuf.toString('utf8') });
      }
    }
    for (const zipAtt of zipAttachments) {
      const zipBuf = await downloadResendAttachmentBuffer(emailId, zipAtt);
      if (zipBuf && zipBuf.length > 0) {
        jsonEntries.push(...extractJsonFilesFromZipBuffer(zipBuf));
      }
    }

    const processedResults: any[] = [];
    for (const entry of jsonEntries) {
      const saved = await persistInboundDteRecord({
        tenantId: tenantMatch.tenantId,
        inboundAlias: tenantMatch.alias,
        providerEmailId: emailId,
        fromEmail,
        subject,
        jsonText: entry.content,
        jsonFilename: entry.filename,
        pdfFilename: pdfAttachment?.filename,
        pdfBuffer,
      });
      if (saved.valid) {
        processedResults.push({
          id: saved.id,
          duplicate: saved.duplicate,
          codigo_generacion: saved.dte.codigo_generacion,
          pdfStoredInCloud: Boolean(saved.pdfStoragePath),
        });
      }
    }

    if (processedResults.length === 0) {
      return NextResponse.json({
        ok: true,
        ignored: true,
        spamFiltered: true,
        reason: 'Adjunto .json no corresponde a un DTE válido de Hacienda.',
      });
    }

    return NextResponse.json({
      ok: true,
      tenantId: tenantMatch.tenantId,
      processedCount: processedResults.length,
      items: processedResults,
    });
  } catch (err: any) {
    console.error('[API /api/mail/inbound] error:', err);
    return NextResponse.json(
      { ok: false, error: err?.message || 'Error procesando webhook inbound.' },
      { status: 500 }
    );
  }
}
