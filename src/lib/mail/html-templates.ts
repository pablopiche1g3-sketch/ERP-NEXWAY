export interface DynamicEmailTemplateInput {
  docCategory: 'DTE_VENTA' | 'COTIZACION' | 'ESTADO_CUENTA' | 'OTRO';
  companyName: string;
  companyLegalName?: string;
  companyLogoUrl?: string;
  companyNit?: string;
  companyNrc?: string;
  companyPhone?: string;
  companyReplyTo?: string;
  accentColor?: string;
  docTypeLabel: string;
  correlative: string;
  codigoGeneracion?: string;
  selloRecepcion?: string;
  fechaEmision: string;
  customerName: string;
  customNote?: string;
  items?: Array<{
    name: string;
    quantity: number;
    price: number;
    total?: number;
  }>;
  subtotal?: number;
  iva?: number;
  total: number;
  hasJsonAttachment?: boolean;
  hasPdfAttachment?: boolean;
  isInvalidation?: boolean;
  invalidationReason?: string;
}

function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Plantilla HTML dinámica única para Ventas DTE, Cotizaciones y Estados de Cuenta.
 * Inyecta logo, nombre comercial, tipo de DTE, código de generación y monto de la empresa activa.
 */
export function buildDynamicEmailHtml(input: DynamicEmailTemplateInput): string {
  const isInvalidation = Boolean(input.isInvalidation);
  const accent = isInvalidation
    ? '#9f1239'
    : input.accentColor && /^#[0-9a-fA-F]{6}$/.test(input.accentColor)
    ? input.accentColor
    : '#1e1b4b';

  const totalVal = Number(input.total || 0);
  const subtotalVal = input.subtotal !== undefined ? Number(input.subtotal) : totalVal / 1.13;
  const ivaVal = input.iva !== undefined ? Number(input.iva) : Math.max(0, totalVal - subtotalVal);

  const items = Array.isArray(input.items) ? input.items : [];
  const itemsRowsHtml = items
    .map((it, idx) => {
      const lineTotal =
        it.total !== undefined
          ? Number(it.total)
          : Number(it.price || 0) * Number(it.quantity || 0);
      return `
        <tr>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:center;color:#64748b;font-size:12px;">${idx + 1}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-size:12px;">${escapeHtml(it.name)}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;color:#0f172a;font-size:12px;">${Number(it.quantity || 0)}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;color:#0f172a;font-size:12px;">$${Number(it.price || 0).toFixed(2)}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;color:#0f172a;font-size:12px;">$${lineTotal.toFixed(2)}</td>
        </tr>`;
    })
    .join('');

  const attachmentsList = [
    input.hasPdfAttachment
      ? isInvalidation
        ? 'Comprobante de Invalidación (.PDF)'
        : 'Representación Visual (.PDF)'
      : '',
    input.hasJsonAttachment
      ? isInvalidation
        ? 'Evento Oficial de Invalidación MH (.JSON)'
        : 'Archivo Fiscal Estructurado (.JSON)'
      : '',
  ]
    .filter(Boolean)
    .join(' + ');

  const defaultNote = isInvalidation
    ? 'Le notificamos formalmente que el Documento Tributario Electrónico (DTE) detallado a continuación ha sido INVALIDADO / ANULADO ante el Ministerio de Hacienda de El Salvador. Por favor, absténgase de utilizar este comprobante para crédito fiscal de IVA o deducciones de Renta.'
    : input.docCategory === 'COTIZACION'
    ? 'Adjunto encontrará la cotización solicitada con el detalle de productos y precios vigentes.'
    : input.docCategory === 'ESTADO_CUENTA'
    ? 'Adjunto encontrará su estado de cuenta actualizado para su revisión y control.'
    : 'Adjunto encontrará su Documento Tributario Electrónico (PDF + JSON) emitido conforme a la normativa vigente.';

  const logoBlock =
    input.companyLogoUrl && input.companyLogoUrl.startsWith('http')
      ? `<img src="${escapeHtml(input.companyLogoUrl)}" alt="${escapeHtml(input.companyName)}" style="max-height:48px;max-width:180px;object-fit:contain;margin-bottom:10px;border-radius:6px;background:#ffffff;padding:4px 8px;" />`
      : '';

  const companyMeta = [
    input.companyNit ? `NIT: ${escapeHtml(input.companyNit)}` : '',
    input.companyNrc ? `NRC: ${escapeHtml(input.companyNrc)}` : '',
    input.companyPhone ? `Tel: ${escapeHtml(input.companyPhone)}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(input.docTypeLabel)} ${escapeHtml(input.correlative)}</title>
</head>
<body style="margin:0;padding:24px 12px;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#0f172a;">
  <div style="max-width:640px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 6px 24px rgba(15,23,42,0.06);">
    <!-- Header -->
    <div style="background:${accent};color:#ffffff;padding:24px 28px;text-align:center;">
      ${logoBlock}
      <h1 style="margin:0;font-size:20px;font-weight:800;letter-spacing:-0.3px;">${escapeHtml(input.companyName)}</h1>
      <p style="margin:6px 0 0 0;font-size:12px;opacity:0.9;">${escapeHtml(input.docTypeLabel)}</p>
      ${companyMeta ? `<p style="margin:4px 0 0 0;font-size:11px;opacity:0.75;">${companyMeta}</p>` : ''}
    </div>

      <!-- Body -->
    <div style="padding:26px 28px;">
      ${
        isInvalidation
          ? `<div style="background:#fff1f2;border:1px solid #fecdd3;border-left:4px solid #be123c;border-radius:10px;padding:12px 14px;margin-bottom:16px;color:#881337;font-size:12px;line-height:1.5;">
              <div style="font-weight:800;font-size:12.5px;margin-bottom:4px;text-transform:uppercase;letter-spacing:0.3px;">⚠ Documento Tributario Invalidado (Sin Validez Fiscal)</div>
              <div>Este DTE fue anulado mediante Evento de Invalidación v2.0 ante el Ministerio de Hacienda.${
                input.invalidationReason
                  ? `<br/><strong>Motivo registrado:</strong> ${escapeHtml(input.invalidationReason)}`
                  : ''
              }</div>
            </div>`
          : ''
      }
      <p style="margin:0 0 10px 0;font-size:14px;">Estimado(a) <strong>${escapeHtml(input.customerName || 'Cliente')}</strong>,</p>
      <p style="margin:0 0 18px 0;font-size:13px;line-height:1.55;color:#334155;">${escapeHtml(isInvalidation ? defaultNote : (input.customNote || defaultNote))}</p>

      <!-- Summary Box -->
      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:14px 16px;margin-bottom:18px;">
        <table style="width:100%;border-collapse:collapse;font-size:12px;">
          <tr>
            <td style="padding:3px 0;color:#64748b;">Número de Control / Ref.:</td>
            <td style="padding:3px 0;text-align:right;font-weight:700;font-family:monospace;color:#0f172a;">${escapeHtml(input.correlative)}</td>
          </tr>
          ${
            input.codigoGeneracion
              ? `<tr>
                  <td style="padding:3px 0;color:#64748b;">Código de Generación:</td>
                  <td style="padding:3px 0;text-align:right;font-weight:600;font-family:monospace;color:#0f172a;font-size:11px;">${escapeHtml(input.codigoGeneracion)}</td>
                </tr>`
              : ''
          }
          ${
            input.selloRecepcion
              ? `<tr>
                  <td style="padding:3px 0;color:#64748b;">Sello de Recepción MH:</td>
                  <td style="padding:3px 0;text-align:right;font-family:monospace;color:#0f172a;font-size:11px;">${escapeHtml(input.selloRecepcion)}</td>
                </tr>`
              : ''
          }
          <tr>
            <td style="padding:3px 0;color:#64748b;">Fecha de Emisión:</td>
            <td style="padding:3px 0;text-align:right;font-weight:600;color:#0f172a;">${escapeHtml(input.fechaEmision)}</td>
          </tr>
          <tr>
            <td style="padding:6px 0 0 0;border-top:1px solid #e2e8f0;color:#0f172a;font-weight:700;font-size:13px;">${isInvalidation ? 'Monto Anulado:' : 'Monto Total:'}</td>
            <td style="padding:6px 0 0 0;border-top:1px solid #e2e8f0;text-align:right;font-weight:800;font-size:16px;color:${accent};${isInvalidation ? 'text-decoration:line-through;' : ''}">$${totalVal.toFixed(2)} USD</td>
          </tr>
        </table>
      </div>

      ${
        items.length > 0
          ? `<table style="width:100%;border-collapse:collapse;margin-bottom:16px;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;">
              <thead>
                <tr style="background:#f1f5f9;">
                  <th style="padding:8px 10px;text-align:center;font-size:11px;color:#475569;width:30px;">#</th>
                  <th style="padding:8px 10px;text-align:left;font-size:11px;color:#475569;">Descripción</th>
                  <th style="padding:8px 10px;text-align:right;font-size:11px;color:#475569;width:54px;">Cant.</th>
                  <th style="padding:8px 10px;text-align:right;font-size:11px;color:#475569;width:72px;">P. Unit</th>
                  <th style="padding:8px 10px;text-align:right;font-size:11px;color:#475569;width:78px;">Total</th>
                </tr>
              </thead>
              <tbody>${itemsRowsHtml}</tbody>
            </table>
            <div style="text-align:right;font-size:12px;color:#475569;margin-bottom:16px;">
              <div>Subtotal: <strong style="color:#0f172a;">$${subtotalVal.toFixed(2)}</strong></div>
              <div>IVA (13%): <strong style="color:#0f172a;">$${ivaVal.toFixed(2)}</strong></div>
              <div style="font-size:15px;margin-top:4px;color:${accent};"><strong>TOTAL: $${totalVal.toFixed(2)} USD</strong></div>
            </div>`
          : ''
      }

      ${
        attachmentsList
          ? `<div style="background:#eef2ff;border:1px solid #c7d2fe;border-radius:10px;padding:10px 14px;font-size:12px;color:#312e81;margin-top:12px;">
              <strong>Archivos adjuntos:</strong> ${escapeHtml(attachmentsList)}
            </div>`
          : ''
      }
    </div>

    <!-- Footer -->
    <div style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:14px 28px;text-align:center;font-size:11px;color:#64748b;">
      ${
        input.companyReplyTo
          ? `Si tienes consultas sobre este documento, responde directamente a este correo (${escapeHtml(input.companyReplyTo)}).<br/>`
          : ''
      }
      Enviado de forma segura mediante la plataforma de facturación electrónica de <strong>${escapeHtml(input.companyName)}</strong>.
    </div>
  </div>
</body>
</html>`;
}
