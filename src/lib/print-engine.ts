import { supabase } from '@/supabase/client';
import {
  renderVisualTemplateHtml,
  type VisualTemplateConfig,
} from './print-visual-templates';

export type PaperSize = 'letter' | 'a4' | '80mm' | '58mm';

export interface PrintBranding {
  companyName: string;
  razonSocial: string;
  slogan: string;
  nit: string;
  nrc: string;
  codActividad: string;
  actividadEconomica: string;
  address: string;
  phone: string;
  email: string;
  logoUrl: string;
  showLogo: boolean;
  accentColor: string;
  termsConditions: string;
  showSignatureFields: boolean;
  visualTemplate?: VisualTemplateConfig | null;
}

const DEFAULT_BRANDING: PrintBranding = {
  companyName: 'TECNICOLOR / ERP NEXWAY',
  razonSocial: 'ERP NEXWAY S.A. DE C.V.',
  slogan: 'Soluciones en Pinturas, Ferretería y Acabados',
  nit: '',
  nrc: '',
  codActividad: '',
  actividadEconomica: '',
  address: 'San Salvador, El Salvador',
  phone: '',
  email: '',
  logoUrl: '',
  showLogo: false,
  accentColor: '#3730a3',
  termsConditions:
    '1. Los precios indicados están expresados en Dólares de los Estados Unidos (USD).\n2. Este documento representa un respaldo formal emitido desde ERP NEXWAY.',
  showSignatureFields: true
};

function esc(val: any): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function loadPrintBranding(area: 'quotations' | 'billing' | 'purchases' | 'quedan' = 'quotations'): Promise<PrintBranding> {
  try {
    const [compRes, printRes] = await Promise.all([
      supabase.from('system_config').select('value').eq('key', 'company_profile').maybeSingle(),
      supabase.from('system_config').select('value').eq('key', 'print_config').maybeSingle()
    ]);

    const comp = (compRes.data?.value && typeof compRes.data.value === 'object' ? compRes.data.value : {}) as any;
    const pAll = (printRes.data?.value && typeof printRes.data.value === 'object' ? printRes.data.value : {}) as any;
    const pArea = pAll[area] || pAll.quotations || {};

    const locationParts = [comp.address, comp.municipality, comp.department].filter(Boolean);

    return {
      companyName: comp.nombreComercial || pArea.companyName || comp.razonSocial || DEFAULT_BRANDING.companyName,
      razonSocial: comp.razonSocial || pArea.companyName || DEFAULT_BRANDING.razonSocial,
      slogan: pArea.slogan || DEFAULT_BRANDING.slogan,
      nit: comp.nit || pArea.nit || '',
      nrc: comp.nrc || pArea.nrc || '',
      codActividad: comp.codActividad || '',
      actividadEconomica: comp.actividadEconomica || '',
      address: locationParts.length > 0 ? locationParts.join(', ') : pArea.address || DEFAULT_BRANDING.address,
      phone: pArea.phone || '',
      email: pArea.email || '',
      logoUrl: pArea.logoUrl || '',
      showLogo: Boolean(pArea.showLogo && pArea.logoUrl),
      accentColor: pArea.accentColor || DEFAULT_BRANDING.accentColor,
      termsConditions: pArea.termsConditions || DEFAULT_BRANDING.termsConditions,
      showSignatureFields: pArea.showSignatureFields !== false,
      visualTemplate: (pAll.visualTemplates && pAll.visualTemplates[area]?.enabled)
        ? (pAll.visualTemplates[area] as VisualTemplateConfig)
        : null
    };
  } catch {
    return DEFAULT_BRANDING;
  }
}

/**
 * Imprime un documento HTML puro usando un iframe oculto para evitar
 * bloqueadores de popups, modo oscuro accidental y elementos de la web.
 */
export function printHtmlDocument(html: string, title = 'Documento ERP NEXWAY'): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const existing = document.getElementById('nexway-print-iframe');
  if (existing) existing.remove();

  const iframe = document.createElement('iframe');
  iframe.id = 'nexway-print-iframe';
  iframe.title = title;
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';

  document.body.appendChild(iframe);

  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    iframe.remove();
    return;
  }

  doc.open();
  doc.write(html);
  doc.close();

  const triggerPrint = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => {
        iframe.remove();
      }, 1500);
    }
  };

  if (iframe.contentWindow.document.readyState === 'complete') {
    setTimeout(triggerPrint, 250);
  } else {
    iframe.onload = () => setTimeout(triggerPrint, 250);
  }
}

function baseLetterStyles(accentColor: string, paperSize: 'letter' | 'a4' = 'letter'): string {
  return `
    @page { size: ${paperSize} portrait; margin: 12mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    html, body { background: #ffffff !important; color: #0f172a !important; margin: 0; padding: 0; font-family: 'Segoe UI', Arial, Helvetica, sans-serif; font-size: 11.5px; line-height: 1.45; }
    .doc { width: 100%; max-width: 780px; margin: 0 auto; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; padding-bottom: 12px; border-bottom: 2.5px solid ${accentColor}; margin-bottom: 14px; }
    .brand { display: flex; align-items: flex-start; gap: 12px; }
    .brand img { max-height: 54px; max-width: 140px; object-fit: contain; }
    .company-name { font-size: 17px; font-weight: 800; color: #0f172a; letter-spacing: -0.2px; }
    .company-sub { font-size: 10.5px; color: #475569; margin-top: 2px; }
    .doc-box { text-align: right; min-width: 210px; }
    .doc-badge { display: inline-block; background: ${accentColor}; color: #ffffff; font-weight: 800; font-size: 10.5px; letter-spacing: 0.6px; text-transform: uppercase; padding: 4px 10px; border-radius: 6px; }
    .doc-number { font-family: 'Consolas', monospace; font-size: 14px; font-weight: 800; color: #0f172a; margin-top: 5px; }
    .doc-meta { font-size: 10.5px; color: #475569; margin-top: 2px; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 14px; }
    .info-card { border: 1px solid #cbd5e1; border-radius: 8px; padding: 9px 11px; background: #f8fafc; }
    .info-card h4 { margin: 0 0 5px 0; font-size: 9.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.6px; color: ${accentColor}; }
    .info-row { font-size: 11px; margin: 2px 0; color: #1e293b; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
    thead { display: table-header-group; }
    tr { page-break-inside: avoid; }
    th { background: #f1f5f9; color: #334155; font-size: 9.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.4px; border: 1px solid #cbd5e1; padding: 7px 8px; text-align: left; }
    td { border: 1px solid #e2e8f0; padding: 6.5px 8px; font-size: 11px; color: #0f172a; vertical-align: top; }
    .num { text-align: right; font-family: 'Consolas', monospace; }
    .ctr { text-align: center; }
    .mono { font-family: 'Consolas', monospace; }
    .summary-wrap { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; page-break-inside: avoid; }
    .notes-box { flex: 1; border: 1px solid #e2e8f0; border-radius: 8px; padding: 9px 11px; font-size: 10px; color: #475569; white-space: pre-line; }
    .totals-box { width: 270px; border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 12px; background: #f8fafc; }
    .t-row { display: flex; justify-content: space-between; padding: 3px 0; font-size: 11px; }
    .t-grand { border-top: 2px solid ${accentColor}; margin-top: 6px; padding-top: 6px; font-size: 14px; font-weight: 900; color: #0f172a; }
    .signatures { display: grid; grid-template-columns: 1fr 1fr; gap: 44px; margin-top: 42px; text-align: center; page-break-inside: avoid; }
    .sig-line { border-top: 1px solid #334155; padding-top: 6px; font-size: 10.5px; color: #334155; }
    .footer { margin-top: 18px; padding-top: 8px; border-top: 1px solid #e2e8f0; font-size: 9.5px; color: #64748b; text-align: center; }
  `;
}

function renderLetterHeader(branding: PrintBranding, docBadge: string, docNumber: string, dateStr: string, extraMeta = ''): string {
  const fiscalLine = [
    branding.nit ? `NIT: ${esc(branding.nit)}` : '',
    branding.nrc ? `NRC: ${esc(branding.nrc)}` : ''
  ]
    .filter(Boolean)
    .join('  •  ');

  const giroLine = branding.actividadEconomica
    ? `Giro: ${branding.codActividad ? `[${esc(branding.codActividad)}] ` : ''}${esc(branding.actividadEconomica)}`
    : '';

  return `
    <div class="header">
      <div class="brand">
        ${branding.showLogo && branding.logoUrl ? `<img src="${esc(branding.logoUrl)}" alt="Logo" />` : ''}
        <div>
          <div class="company-name">${esc(branding.companyName)}</div>
          ${branding.razonSocial && branding.razonSocial !== branding.companyName ? `<div class="company-sub"><strong>${esc(branding.razonSocial)}</strong></div>` : ''}
          ${fiscalLine ? `<div class="company-sub mono">${fiscalLine}</div>` : ''}
          ${giroLine ? `<div class="company-sub">${giroLine}</div>` : ''}
          ${branding.address ? `<div class="company-sub">${esc(branding.address)}</div>` : ''}
          ${branding.phone || branding.email ? `<div class="company-sub">${[branding.phone, branding.email].filter(Boolean).map(esc).join('  |  ')}</div>` : ''}
        </div>
      </div>
      <div class="doc-box">
        <div class="doc-badge">${esc(docBadge)}</div>
        <div class="doc-number">${esc(docNumber)}</div>
        <div class="doc-meta">Fecha: ${esc(dateStr)}</div>
        ${extraMeta}
      </div>
    </div>
  `;
}

/* ============================================================================
 * 1. COTIZACIÓN / PRE-FACTURA (HOJA CARTA)
 * ============================================================================ */
export function buildQuotationDocumentHtml(params: {
  branding: PrintBranding;
  quoteNumber: string;
  customerName: string;
  customerNit?: string;
  customerNrc?: string;
  sellerName?: string;
  paymentMethod?: string;
  creditDays?: number | string;
  taxMode: 'con-iva' | 'sin-iva';
  subtotal: number;
  iva: number;
  total: number;
  items: Array<{ sku?: string; name: string; quantity: number; price: number }>;
}): string {
  const { branding } = params;
  const dateStr = new Date().toLocaleDateString('es-SV', { year: 'numeric', month: '2-digit', day: '2-digit' });
  const ivaLabel = params.taxMode === 'con-iva' ? 'incluyen IVA (13%)' : 'no incluyen IVA';
  const terms = (branding.termsConditions || '').replace('{iva_detail}', ivaLabel);

  if (branding.visualTemplate?.enabled) {
    const pmLower = (params.paymentMethod || '').toLowerCase();
    const isCredit = pmLower.includes('cred');
    return renderVisualTemplateHtml(
      branding.visualTemplate,
      {
        docTitle: 'COTIZACIÓN',
        docNumber: params.quoteNumber,
        dateStr,
        customerName: params.customerName || 'Cliente General',
        customerNit: params.customerNit,
        customerNrc: params.customerNrc,
        paymentMethod: isCredit
          ? `Crédito (${params.creditDays || 30} días)`
          : params.paymentMethod || 'Contado',
        isCredit,
        isCcf: Boolean(params.customerNrc),
        observations: terms,
        items: params.items.map(it => ({
          qty: Number(it.quantity || 0),
          description: it.name,
          sku: it.sku,
          unitPrice: Number(it.price || 0),
          total: Number(it.price || 0) * Number(it.quantity || 0),
        })),
        subtotal: params.subtotal,
        iva: params.iva,
        total: params.total,
      },
      branding
    );
  }

  const rows = params.items
    .map(
      (it, i) => `
      <tr>
        <td class="ctr mono">${i + 1}</td>
        <td class="mono">${esc(it.sku || '—')}</td>
        <td><strong>${esc(it.name)}</strong></td>
        <td class="num">${it.quantity}</td>
        <td class="num">$${Number(it.price || 0).toFixed(2)}</td>
        <td class="num"><strong>$${(Number(it.price || 0) * Number(it.quantity || 0)).toFixed(2)}</strong></td>
      </tr>`
    )
    .join('');

  return `<!DOCTYPE html>
  <html lang="es">
  <head>
    <meta charset="utf-8" />
    <title>Cotización ${esc(params.quoteNumber)}</title>
    <style>${baseLetterStyles(branding.accentColor, 'letter')}</style>
  </head>
  <body>
    <div class="doc">
      ${renderLetterHeader(branding, 'COTIZACIÓN / PRE-FACTURA', params.quoteNumber, dateStr, '<div class="doc-meta">Validez: 15 días calendario</div>')}

      <div class="grid-2">
        <div class="info-card">
          <h4>Cliente Receptor</h4>
          <div class="info-row"><strong>${esc(params.customerName || 'Cliente de Mostrador')}</strong></div>
          <div class="info-row mono">NIT/DUI: ${esc(params.customerNit || '—')} &nbsp;|&nbsp; NRC: ${esc(params.customerNrc || '—')}</div>
        </div>
        <div class="info-card">
          <h4>Atención Comercial</h4>
          <div class="info-row"><strong>Asesor / Vendedor:</strong> ${esc(params.sellerName || 'Mostrador')}</div>
          <div class="info-row"><strong>Forma de Pago:</strong> ${
            (params.paymentMethod || '').toLowerCase().includes('cred')
              ? `<strong style="color:#b45309;">CRÉDITO${params.creditDays ? ` (${esc(String(params.creditDays))} días)` : ''}</strong>`
              : esc(params.paymentMethod || 'Contado / Efectivo')
          }</div>
          <div class="info-row"><strong>Régimen de Precios:</strong> ${params.taxMode === 'con-iva' ? 'Precios con IVA (13%)' : 'Precios Netos (Sin IVA)'}</div>
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th class="ctr" style="width:36px;">#</th>
            <th style="width:95px;">SKU</th>
            <th>Descripción del Producto / Servicio</th>
            <th class="num" style="width:65px;">Cant.</th>
            <th class="num" style="width:90px;">Precio Unit.</th>
            <th class="num" style="width:95px;">Subtotal</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>

      <div class="summary-wrap">
        <div class="notes-box">
          <strong>Términos y Condiciones:</strong>\n${esc(terms)}
        </div>
        <div class="totals-box">
          <div class="t-row"><span>Subtotal Gravado:</span><span class="mono">$${params.subtotal.toFixed(2)}</span></div>
          <div class="t-row"><span>IVA (13%):</span><span class="mono">$${params.iva.toFixed(2)}</span></div>
          <div class="t-row t-grand"><span>TOTAL:</span><span class="mono">$${params.total.toFixed(2)}</span></div>
        </div>
      </div>

      ${
        branding.showSignatureFields
          ? `<div class="signatures">
              <div class="sig-line"><strong>Elaborado por</strong><br/>${esc(params.sellerName || branding.companyName)}</div>
              <div class="sig-line"><strong>Aprobado por Cliente</strong><br/>Nombre, Firma y Sello</div>
            </div>`
          : ''
      }

      <div class="footer">${esc(branding.companyName)} — Documento informativo sin afectación de inventario hasta facturación en caja.</div>
    </div>
  </body>
  </html>`;
}

/* ============================================================================
 * 2. FACTURA CF / CRÉDITO FISCAL CCF (CARTA O TICKET TÉRMICO 80mm / 58mm)
 * ============================================================================ */
export function buildInvoiceDocumentHtml(params: {
  branding: PrintBranding;
  paperSize: PaperSize;
  correlative: string;
  docType: string;
  dateStr?: string;
  customerName: string;
  customerNit?: string;
  customerNrc?: string;
  customerGiro?: string;
  customerAddress?: string;
  sellerName?: string;
  paymentMethod?: string;
  creditDays?: number | string;
  creditAmount?: number;
  creditAuthorizedBy?: string;
  creditAuthReason?: string;
  items: Array<{ sku?: string; name: string; quantity: number; price: number }>;
  total: number;
  ivaRetention1?: number;
  cashReceived?: number;
  change?: number;
}): string {
  const { branding, paperSize } = params;
  const dateStr = params.dateStr || new Date().toLocaleString('es-SV');
  const isCcf = params.docType === 'CCF';
  const docTitle = isCcf ? 'COMPROBANTE DE CRÉDITO FISCAL (DTE-03)' : 'FACTURA CONSUMIDOR FINAL (DTE-01)';
  const subtotalGravado = params.total / 1.13;
  const ivaAmount = params.total - subtotalGravado;
  const retention = Number(params.ivaRetention1 || 0);
  const netPayable = Math.max(0, params.total - retention);
  const pmLower = (params.paymentMethod || '').toLowerCase();
  const isCreditSale = pmLower.includes('cred') || (Number(params.creditAmount || 0) > 0);
  const creditAmountVal = isCreditSale ? (Number(params.creditAmount || 0) > 0 ? Number(params.creditAmount) : netPayable) : 0;
  const creditDaysLabel = params.creditDays ? `${params.creditDays} días` : '30 días';

  if (branding.visualTemplate?.enabled) {
    const templateWithPaper: VisualTemplateConfig = {
      ...branding.visualTemplate,
      paperSize: paperSize || branding.visualTemplate.paperSize,
    };
    return renderVisualTemplateHtml(
      templateWithPaper,
      {
        docTitle,
        docNumber: params.correlative,
        dateStr,
        customerName: params.customerName || 'Consumidor Final',
        customerNit: params.customerNit,
        customerNrc: params.customerNrc,
        customerAddress: params.customerAddress,
        paymentMethod: isCreditSale
          ? `CRÉDITO (${creditDaysLabel}) — $${creditAmountVal.toFixed(2)}`
          : params.paymentMethod || 'Contado',
        isCredit: isCreditSale,
        isCcf,
        creditDueDate: isCreditSale ? creditDaysLabel : undefined,
        creditAuthLabel: params.creditAuthorizedBy
          ? `Autorización Sobregiro: ${params.creditAuthorizedBy}${params.creditAuthReason ? ` (${params.creditAuthReason})` : ''}`
          : undefined,
        observations: branding.termsConditions,
        items: params.items.map(it => ({
          qty: Number(it.quantity || 0),
          description: it.name,
          sku: it.sku,
          unitPrice: Number(it.price || 0),
          total: Number(it.price || 0) * Number(it.quantity || 0),
        })),
        subtotal: subtotalGravado,
        iva: ivaAmount,
        retention,
        total: netPayable,
        qrData: `https://admin.factura.gob.sv/consultaPublica?doc=${encodeURIComponent(params.correlative)}`,
      },
      branding
    );
  }

  // FORMATO TICKET TÉRMICO (80mm / 58mm)
  if (paperSize === '80mm' || paperSize === '58mm') {
    const widthMm = paperSize === '58mm' ? '54mm' : '74mm';
    const itemRows = params.items
      .map(
        (it) => `
        <tr>
          <td colspan="3" style="padding-top:4px;font-weight:700;">${esc(it.name)}</td>
        </tr>
        <tr>
          <td style="padding-bottom:4px;">${it.quantity} x $${Number(it.price || 0).toFixed(2)}</td>
          <td style="padding-bottom:4px;text-align:right;font-family:monospace;">${esc(it.sku || '')}</td>
          <td style="padding-bottom:4px;text-align:right;font-weight:700;">$${(Number(it.price || 0) * Number(it.quantity || 0)).toFixed(2)}</td>
        </tr>`
      )
      .join('');

    return `<!DOCTYPE html>
    <html lang="es">
    <head>
      <meta charset="utf-8" />
      <title>Ticket ${esc(params.correlative)}</title>
      <style>
        @page { size: ${paperSize} auto; margin: 2mm; }
        * { box-sizing: border-box; }
        html, body { background: #fff !important; color: #000 !important; margin: 0; padding: 0; font-family: 'Consolas', 'Courier New', monospace; font-size: ${paperSize === '58mm' ? '10px' : '11px'}; line-height: 1.3; }
        .ticket { width: ${widthMm}; margin: 0 auto; }
        .ctr { text-align: center; }
        .hr { border-top: 1px dashed #000; margin: 6px 0; }
        table { width: 100%; border-collapse: collapse; }
        .tot { display: flex; justify-content: space-between; margin: 2px 0; }
        .grand { font-size: 13px; font-weight: 900; border-top: 1px solid #000; padding-top: 4px; margin-top: 4px; }
      </style>
    </head>
    <body>
      <div class="ticket">
        <div class="ctr">
          <div style="font-size:13px;font-weight:900;">${esc(branding.companyName)}</div>
          ${branding.nit ? `<div>NIT: ${esc(branding.nit)}</div>` : ''}
          ${branding.nrc ? `<div>NRC: ${esc(branding.nrc)}</div>` : ''}
          ${branding.address ? `<div>${esc(branding.address)}</div>` : ''}
        </div>
        <div class="hr"></div>
        <div class="ctr" style="font-weight:900;">${isCcf ? 'CRÉDITO FISCAL (CCF)' : 'FACTURA CONSUMIDOR FINAL'}</div>
        <div><strong>No.:</strong> ${esc(params.correlative)}</div>
        <div><strong>Fecha:</strong> ${esc(dateStr)}</div>
        <div><strong>Cliente:</strong> ${esc(params.customerName || 'Consumidor Final')}</div>
        ${params.customerNit ? `<div><strong>NIT:</strong> ${esc(params.customerNit)}</div>` : ''}
        ${params.customerNrc ? `<div><strong>NRC:</strong> ${esc(params.customerNrc)}</div>` : ''}
        ${params.sellerName ? `<div><strong>Vendedor:</strong> ${esc(params.sellerName)}</div>` : ''}
        <div class="hr"></div>
        <table><tbody>${itemRows}</tbody></table>
        <div class="hr"></div>
        ${
          isCcf
            ? `<div class="tot"><span>Gravado:</span><span>$${subtotalGravado.toFixed(2)}</span></div>
               <div class="tot"><span>IVA (13%):</span><span>$${ivaAmount.toFixed(2)}</span></div>`
            : `<div class="tot"><span>Subtotal:</span><span>$${params.total.toFixed(2)}</span></div>`
        }
        ${retention > 0 ? `<div class="tot"><span>Retención 1% IVA:</span><span>-$${retention.toFixed(2)}</span></div>` : ''}
        <div class="tot grand"><span>TOTAL A PAGAR:</span><span>$${netPayable.toFixed(2)}</span></div>
        ${params.paymentMethod ? `<div class="tot"><span>Condición / Pago:</span><span><strong>${esc(params.paymentMethod)}</strong></span></div>` : ''}
        ${
          isCreditSale
            ? `<div style="border:2px solid #000;padding:5px;margin:6px 0;text-align:center;">
                 <div style="font-weight:900;font-size:12px;">*** VENTA AL CRÉDITO ***</div>
                 <div style="font-size:10px;font-weight:700;">CUENTA POR COBRAR: $${creditAmountVal.toFixed(2)}</div>
                 <div style="font-size:10px;">Plazo autorizado: ${esc(creditDaysLabel)}</div>
                 ${params.creditAuthorizedBy ? `<div style="font-size:9.5px;margin-top:2px;font-weight:700;">Exceso autorizado por: ${esc(params.creditAuthorizedBy)}</div>` : ''}
                 ${params.creditAuthReason ? `<div style="font-size:9px;">Motivo: ${esc(params.creditAuthReason)}</div>` : ''}
                 <div style="font-size:9.5px;margin-top:2px;">CAJERO: CONSERVAR COPIA FIRMADA</div>
               </div>
               <div style="margin-top:10px;font-size:9.5px;line-height:1.35;">
                 <div><strong>CONSTANCIA DE CRÉDITO:</strong> Recibí de conformidad la mercadería detallada y me obligo a cancelar el saldo en el plazo estipulado.</div>
                 <div style="border-bottom:1px solid #000;height:26px;margin-top:12px;"></div>
                 <div class="ctr" style="font-weight:700;margin-top:2px;">FIRMA Y SELLO DEL CLIENTE</div>
                 <div style="margin-top:6px;">Nombre: ________________________</div>
                 <div style="margin-top:4px;">DUI/NIT: _______________________</div>
               </div>`
            : `${typeof params.cashReceived === 'number' && params.cashReceived > 0 ? `<div class="tot"><span>Recibido:</span><span>$${params.cashReceived.toFixed(2)}</span></div>` : ''}
               ${typeof params.change === 'number' && params.change > 0 ? `<div class="tot"><span>Cambio:</span><span>$${params.change.toFixed(2)}</span></div>` : ''}`
        }
        <div class="hr"></div>
        <div class="ctr" style="font-size:9.5px;">¡Gracias por su preferencia!<br/>Representación impresa POS</div>
      </div>
    </body>
    </html>`;
  }

  // FORMATO HOJA CARTA / A4
  const rows = params.items
    .map(
      (it, i) => `
      <tr>
        <td class="ctr mono">${i + 1}</td>
        <td class="mono">${esc(it.sku || '—')}</td>
        <td><strong>${esc(it.name)}</strong></td>
        <td class="num">${it.quantity}</td>
        <td class="num">$${(isCcf ? Number(it.price || 0) / 1.13 : Number(it.price || 0)).toFixed(2)}</td>
        <td class="num"><strong>$${((isCcf ? Number(it.price || 0) / 1.13 : Number(it.price || 0)) * Number(it.quantity || 0)).toFixed(2)}</strong></td>
      </tr>`
    )
    .join('');

  return `<!DOCTYPE html>
  <html lang="es">
  <head>
    <meta charset="utf-8" />
    <title>${esc(params.correlative)}</title>
    <style>${baseLetterStyles(branding.accentColor, paperSize === 'a4' ? 'a4' : 'letter')}</style>
  </head>
  <body>
    <div class="doc">
      ${renderLetterHeader(branding, docTitle, params.correlative, dateStr, params.paymentMethod ? `<div class="doc-meta">Pago: ${esc(params.paymentMethod)}</div>` : '')}

      <div class="grid-2">
        <div class="info-card">
          <h4>Datos del Receptor</h4>
          <div class="info-row"><strong>${esc(params.customerName || 'Consumidor Final')}</strong></div>
          ${params.customerNit || params.customerNrc ? `<div class="info-row mono">NIT: ${esc(params.customerNit || '—')} &nbsp;|&nbsp; NRC: ${esc(params.customerNrc || '—')}</div>` : ''}
          ${params.customerGiro ? `<div class="info-row">Giro: ${esc(params.customerGiro)}</div>` : ''}
          ${params.customerAddress ? `<div class="info-row">${esc(params.customerAddress)}</div>` : ''}
        </div>
        <div class="info-card">
          <h4>Información Operativa</h4>
          <div class="info-row"><strong>Vendedor / Asesor:</strong> ${esc(params.sellerName || 'Caja Principal')}</div>
          <div class="info-row"><strong>Condición / Pago:</strong> ${
            isCreditSale
              ? `<strong style="color:#b45309;">CRÉDITO (${esc(creditDaysLabel)}) — Saldo CXC: $${creditAmountVal.toFixed(2)}</strong>`
              : esc(params.paymentMethod || 'Efectivo')
          }</div>
          <div class="info-row"><strong>Moneda:</strong> USD ($)</div>
        </div>
      </div>

      ${
        isCreditSale
          ? `<div style="border:2px solid #b45309;background:#fffbeb;color:#78350f;padding:10px 14px;border-radius:8px;margin-bottom:14px;font-size:11px;">
               <strong>VENTA AL CRÉDITO (CUENTA POR COBRAR):</strong> Documento emitido al crédito por <strong>$${creditAmountVal.toFixed(2)}</strong> a plazo de <strong>${esc(creditDaysLabel)}</strong>. <strong>AVISO CAJA:</strong> Solicitar firma y sello de recepción del cliente y archivar copia en Cuentas por Cobrar.${
                 params.creditAuthorizedBy
                   ? `<br/><strong>AUTORIZACIÓN DE SOBREGIRO:</strong> Aprobado por <strong>${esc(params.creditAuthorizedBy)}</strong>${params.creditAuthReason ? ` · Motivo: ${esc(params.creditAuthReason)}` : ''}.`
                   : ''
               }
             </div>`
          : ''
      }

      <table>
        <thead>
          <tr>
            <th class="ctr" style="width:36px;">#</th>
            <th style="width:95px;">SKU</th>
            <th>Descripción</th>
            <th class="num" style="width:65px;">Cant.</th>
            <th class="num" style="width:90px;">Precio Unit.</th>
            <th class="num" style="width:95px;">Venta Gravada</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>

      <div class="summary-wrap">
        <div class="notes-box">
          <strong>Nota Legal:</strong>\nRepresentación impresa del comprobante emitido desde ERP NEXWAY. Conserve este documento para garantías o cambios.
        </div>
        <div class="totals-box">
          <div class="t-row"><span>Ventas Gravadas:</span><span class="mono">$${subtotalGravado.toFixed(2)}</span></div>
          <div class="t-row"><span>IVA (13%):</span><span class="mono">$${ivaAmount.toFixed(2)}</span></div>
          ${retention > 0 ? `<div class="t-row" style="color:#b45309;font-weight:700;"><span>Retención 1% IVA:</span><span class="mono">-$${retention.toFixed(2)}</span></div>` : ''}
          <div class="t-row t-grand"><span>TOTAL A PAGAR:</span><span class="mono">$${netPayable.toFixed(2)}</span></div>
        </div>
      </div>

      ${
        isCreditSale
          ? `<div class="signatures" style="margin-top:34px;">
               <div class="sig-line"><strong>Entregado por Caja / Despacho</strong><br/>${esc(params.sellerName || branding.companyName)}</div>
               <div class="sig-line"><strong>Recibido Conforme al Crédito</strong><br/>Nombre, DUI/NIT, Firma y Sello del Cliente</div>
             </div>`
          : ''
      }

      <div class="footer">${esc(branding.companyName)} — Gracias por su compra.</div>
    </div>
  </body>
  </html>`;
}

/* ============================================================================
 * 3. ORDEN DE COMPRA (HOJA CARTA)
 * ============================================================================ */
export function buildPurchaseOrderDocumentHtml(params: {
  branding: PrintBranding;
  orderNumber: string;
  supplierName: string;
  supplierNit?: string;
  warehouseName?: string;
  expectedDate?: string;
  notes?: string;
  items: Array<{ sku?: string; name: string; quantity: number; unitCost: number }>;
  total: number;
}): string {
  const { branding } = params;
  const dateStr = new Date().toLocaleDateString('es-SV');

  if (branding.visualTemplate?.enabled) {
    const subtotal = params.total / 1.13;
    const iva = params.total - subtotal;
    return renderVisualTemplateHtml(
      branding.visualTemplate,
      {
        docTitle: 'ORDEN DE COMPRA',
        docNumber: params.orderNumber,
        dateStr,
        customerName: params.supplierName,
        customerNit: params.supplierNit,
        paymentMethod: params.warehouseName ? `Bodega: ${params.warehouseName}` : 'Orden de Abastecimiento',
        observations: params.notes || branding.termsConditions,
        items: params.items.map(it => ({
          qty: Number(it.quantity || 0),
          description: it.name,
          sku: it.sku,
          unitPrice: Number(it.unitCost || 0),
          total: Number(it.unitCost || 0) * Number(it.quantity || 0),
        })),
        subtotal,
        iva,
        total: params.total,
      },
      branding
    );
  }
  const rows = params.items
    .map(
      (it, i) => `
      <tr>
        <td class="ctr mono">${i + 1}</td>
        <td class="mono">${esc(it.sku || '—')}</td>
        <td><strong>${esc(it.name)}</strong></td>
        <td class="num">${it.quantity}</td>
        <td class="num">$${Number(it.unitCost || 0).toFixed(2)}</td>
        <td class="num"><strong>$${(Number(it.unitCost || 0) * Number(it.quantity || 0)).toFixed(2)}</strong></td>
      </tr>`
    )
    .join('');

  return `<!DOCTYPE html>
  <html lang="es">
  <head>
    <meta charset="utf-8" />
    <title>Orden de Compra ${esc(params.orderNumber)}</title>
    <style>${baseLetterStyles(branding.accentColor, 'letter')}</style>
  </head>
  <body>
    <div class="doc">
      ${renderLetterHeader(branding, 'ORDEN DE COMPRA', params.orderNumber, dateStr, params.expectedDate ? `<div class="doc-meta">Entrega estimada: ${esc(params.expectedDate)}</div>` : '')}

      <div class="grid-2">
        <div class="info-card">
          <h4>Proveedor</h4>
          <div class="info-row"><strong>${esc(params.supplierName)}</strong></div>
          ${params.supplierNit ? `<div class="info-row mono">NIT: ${esc(params.supplierNit)}</div>` : ''}
        </div>
        <div class="info-card">
          <h4>Destino de Entrega</h4>
          <div class="info-row"><strong>Bodega:</strong> ${esc(params.warehouseName || 'Bodega Principal')}</div>
          <div class="info-row">${esc(branding.address)}</div>
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th class="ctr" style="width:36px;">#</th>
            <th style="width:95px;">SKU</th>
            <th>Producto Solicitado</th>
            <th class="num" style="width:65px;">Cant.</th>
            <th class="num" style="width:90px;">Costo Unit.</th>
            <th class="num" style="width:95px;">Subtotal</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>

      <div class="summary-wrap">
        <div class="notes-box">
          <strong>Observaciones de Compra:</strong>\n${esc(params.notes || 'Favor enviar DTE (PDF + JSON) al correo de compras y adjuntar número de orden en la factura.')}
        </div>
        <div class="totals-box">
          <div class="t-row t-grand"><span>TOTAL ORDEN:</span><span class="mono">$${params.total.toFixed(2)}</span></div>
        </div>
      </div>

      <div class="signatures">
        <div class="sig-line"><strong>Autorizado por Compras / Gerencia</strong><br/>Firma y Sello</div>
        <div class="sig-line"><strong>Confirmación de Proveedor</strong><br/>Fecha y Firma</div>
      </div>

      <div class="footer">${esc(branding.companyName)} — Orden de Compra generada desde ERP NEXWAY.</div>
    </div>
  </body>
  </html>`;
}

/* ============================================================================
 * 4. REPORTE DE CUADRE DE CAJA OFICIAL (HOJA CARTA — ESTILO TECNICOLOR)
 * ============================================================================ */
export interface CashDeliveryEntry {
  concept: string;
  document: string;
  bankOrExpense: number;
  income: number;
  distribution: number;
  date?: string;
}

export function buildCashClosingDocumentHtml(params: {
  branding: PrintBranding;
  stationName: string;
  dateStr: string;
  dateFrom?: string;
  dateTo?: string;
  outgoingCashier: string;
  incomingCashier?: string;
  salesCash: number;
  salesCard: number;
  salesTransfer: number;
  salesCredit: number;
  salesCheck: number;
  salesAutoCort?: number;
  recoveryCash?: number;
  recoveryCard?: number;
  recoveryTransfer?: number;
  recoveryCheck?: number;
  totalSales: number;
  baseFloat: number;
  physicalCash: number;
  expensesTotal: number;
  difference: number;
  denominations?: Record<string, number>;
  baseFloatDenominations?: Record<string, number>;
  deliveriesAndVouchers?: CashDeliveryEntry[];
  notes?: string;
}): string {
  const { branding } = params;
  const shortDate = (params.dateFrom || params.dateStr || new Date().toLocaleDateString('es-SV')).slice(0, 10);
  const shortDateTo = (params.dateTo || shortDate).slice(0, 10);
  const displayDate = shortDate.includes('-') ? shortDate.split('-').reverse().join('/') : shortDate;
  const displayDateTo = shortDateTo.includes('-') ? shortDateTo.split('-').reverse().join('/') : shortDateTo;

  const totalCashIncome = Number((params.salesCash + (params.recoveryCash || 0)).toFixed(2));
  const totalCardIncome = Number((params.salesCard + (params.recoveryCard || 0)).toFixed(2));
  const totalTransferIncome = Number((params.salesTransfer + (params.recoveryTransfer || 0)).toFixed(2));
  const totalCheckIncome = Number((params.salesCheck + (params.recoveryCheck || 0)).toFixed(2));
  const totalAutoCort = Number((params.salesAutoCort || 0).toFixed(2));
  const totalVentaYRecup = Number(
    (totalAutoCort + totalCheckIncome + totalCashIncome + totalCardIncome + totalTransferIncome).toFixed(2)
  );

  // Combinar denominaciones de fondo base + entrega (o usar las disponibles)
  const denomKeys = ['100.00', '50.00', '20.00', '10.00', '5.00', '1.00', '0.25', '0.10', '0.05', '0.01'];
  const combinedDenoms: Record<string, number> = {};
  const hasBaseDenoms = params.baseFloatDenominations && Object.values(params.baseFloatDenominations).some((v) => Number(v) > 0);
  const hasCashDenoms = params.denominations && Object.values(params.denominations).some((v) => Number(v) > 0);

  for (const key of denomKeys) {
    const qBase = hasBaseDenoms ? Number(params.baseFloatDenominations?.[key] || 0) : 0;
    const qCash = hasCashDenoms ? Number(params.denominations?.[key] || 0) : 0;
    combinedDenoms[key] = qBase + qCash;
  }

  let totalDenomDist = 0;
  const denomRowsHtml = denomKeys
    .map((key) => {
      const qty = combinedDenoms[key] || 0;
      const val = parseFloat(key);
      const sub = Number((qty * val).toFixed(2));
      totalDenomDist += sub;
      const denLabel = val >= 1 ? `$${val.toFixed(0)}` : `$${val.toFixed(2)}`;
      return `
        <tr>
          <td class="indent">Billetes y Monedas ${qty} x ${denLabel}</td>
          <td></td>
          <td class="num">0.00</td>
          <td class="num">0.00</td>
          <td class="num">${sub.toFixed(2)}</td>
          <td class="ctr">${esc(displayDate)}</td>
        </tr>`;
    })
    .join('');

  if (totalDenomDist === 0 && (params.baseFloat > 0 || params.physicalCash > 0)) {
    totalDenomDist = Number((params.baseFloat + params.physicalCash).toFixed(2));
  }

  // Detalle de entregas, remesas, transferencias, vouchers POS y gastos
  const detailEntries: CashDeliveryEntry[] = [...(params.deliveriesAndVouchers || [])];
  if (detailEntries.length === 0) {
    if (params.physicalCash > 0) {
      detailEntries.push({
        concept: 'ENTREGA DE EFECTIVO',
        document: 'EFECTIVO RECAUDADO EN TURNO',
        bankOrExpense: params.physicalCash,
        income: 0,
        distribution: params.physicalCash,
        date: displayDate,
      });
    }
    if (totalTransferIncome > 0) {
      detailEntries.push({
        concept: 'Transferencias Bancarias',
        document: 'Depósitos / Transferencias del Día',
        bankOrExpense: totalTransferIncome,
        income: 0,
        distribution: totalTransferIncome,
        date: displayDate,
      });
    }
    if (totalCardIncome > 0) {
      detailEntries.push({
        concept: 'Ventas / Cobros POS Tarjeta',
        document: 'Vouchers Tarjeta del Día',
        bankOrExpense: 0,
        income: 0,
        distribution: totalCardIncome,
        date: displayDate,
      });
    }
    if (params.expensesTotal > 0) {
      detailEntries.push({
        concept: 'Egresos / Gastos de Caja Menor',
        document: 'Vales de Caja Chica',
        bankOrExpense: params.expensesTotal,
        income: 0,
        distribution: params.expensesTotal,
        date: displayDate,
      });
    }
  }

  const totalDetailBanks = detailEntries.reduce((s, e) => s + Number(e.bankOrExpense || 0), 0);
  const totalDetailIncome = detailEntries.reduce((s, e) => s + Number(e.income || 0), 0);
  const totalDetailDist = detailEntries.reduce((s, e) => s + Number(e.distribution || 0), 0);

  const detailRowsHtml = detailEntries
    .map(
      (e) => `
      <tr>
        <td class="indent">${esc(e.concept)}</td>
        <td>${esc(e.document)}</td>
        <td class="num">${Number(e.bankOrExpense || 0).toFixed(2)}</td>
        <td class="num">${Number(e.income || 0).toFixed(2)}</td>
        <td class="num">${Number(e.distribution || 0).toFixed(2)}</td>
        <td class="ctr">${esc(e.date || displayDate)}</td>
      </tr>`
    )
    .join('');

  const grandIncome = Number((params.baseFloat + totalVentaYRecup).toFixed(2));
  const grandDist = Number((params.baseFloat + totalDetailDist).toFixed(2));
  const cashPlusChecks = Number((totalCashIncome + totalCheckIncome).toFixed(2));
  const diffColor = Math.abs(params.difference) < 0.01 ? '#15803d' : '#b91c1c';

  return `<!DOCTYPE html>
  <html lang="es">
  <head>
    <meta charset="utf-8" />
    <title>Cuadre de Caja - ${esc(params.stationName)}</title>
    <style>
      @page { size: letter portrait; margin: 9mm 10mm; }
      * { box-sizing: border-box; }
      body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; font-size: 9.5px; line-height: 1.25; }
      .header-top { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 2px; }
      .main-title { font-size: 13px; font-weight: 900; }
      .company-sub { font-size: 12px; font-weight: 900; letter-spacing: 0.3px; margin-bottom: 2px; }
      .station-center { text-align: center; font-size: 12px; font-weight: 900; margin: 2px 0 5px 0; }
      table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
      th { border-top: 1.2px solid #0f172a; border-bottom: 1.2px solid #0f172a; padding: 3px 4px; text-align: left; font-size: 9px; font-weight: 700; background: #f8fafc; }
      th.num, td.num { text-align: right; font-family: ui-monospace, Consolas, monospace; }
      th.ctr, td.ctr { text-align: center; }
      td { padding: 1.8px 4px; vertical-align: top; }
      td.indent { padding-left: 10px; }
      .sec-head td { font-weight: 800; padding-top: 5px; color: #0f172a; }
      .sub-row td { border-top: 0.8px solid #334155; font-weight: 700; padding-top: 2.5px; padding-bottom: 3.5px; }
      .grand-box { margin-top: 8px; border-top: 1.5px solid #0f172a; padding-top: 6px; display: flex; justify-content: space-between; align-items: flex-start; gap: 18px; }
      .sigs-col { width: 38%; padding-top: 12px; }
      .sig-item { margin-bottom: 22px; display: flex; align-items: flex-end; gap: 6px; }
      .sig-lbl { font-weight: 700; min-width: 56px; font-size: 9.5px; }
      .sig-line { flex: 1; border-bottom: 1px solid #0f172a; font-size: 8.5px; color: #475569; padding-bottom: 1px; }
      .totals-col { width: 60%; }
      .totals-table td { padding: 2px 4px; font-size: 9.5px; }
      .double-line { border-top: 1.5px solid #0f172a; border-bottom: 2px double #0f172a; margin-top: 6px; padding-top: 6px; }
      .summary-grid { width: 68%; margin-left: 16%; font-size: 9.5px; }
      .summary-grid td { padding: 1.8px 6px; }
      .notes-strip { margin-top: 6px; padding: 4px 6px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 4px; font-size: 9px; }
      .footer-mini { margin-top: 8px; display: flex; justify-content: space-between; font-size: 8px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 4px; }
    </style>
  </head>
  <body>
    <div class="header-top">
      <div class="main-title">Reporte de Cuadre de Caja del &nbsp;${esc(displayDate)}&nbsp; al &nbsp;${esc(displayDateTo)}</div>
      <div style="font-size:8.5px;color:#475569;">Emitido: ${esc(new Date().toLocaleString('es-SV'))}</div>
    </div>
    <div class="company-sub">${esc(branding.companyName)}</div>
    <div class="station-center">Caja *${esc(params.stationName)}</div>

    <table>
      <thead>
        <tr>
          <th style="width:27%;">Concepto / Banco</th>
          <th style="width:27%;">Documento</th>
          <th class="num" style="width:12%;">Bancos / Gastos</th>
          <th class="num" style="width:12%;">Ingreso</th>
          <th class="num" style="width:12%;">Distribución</th>
          <th class="ctr" style="width:10%;">Fecha</th>
        </tr>
      </thead>
      <tbody>
        <!-- 1. SALDO INICIAL CAJA -->
        <tr class="sec-head"><td colspan="6">Saldo Inicial Caja</td></tr>
        <tr>
          <td class="indent">Fondo Base de Apertura</td>
          <td></td>
          <td class="num">0.00</td>
          <td class="num">${params.baseFloat.toFixed(2)}</td>
          <td class="num">0.00</td>
          <td class="ctr">${esc(displayDate)}</td>
        </tr>
        <tr class="sub-row">
          <td></td>
          <td>Totales 1. Saldo Inicial Caja</td>
          <td class="num">0.00</td>
          <td class="num">${params.baseFloat.toFixed(2)}</td>
          <td class="num">0.00</td>
          <td></td>
        </tr>

        <!-- 2. VENTA Y RECUPERACIÓN -->
        <tr class="sec-head"><td colspan="6">Venta y Recuperación</td></tr>
        <tr><td class="indent">autoc / cort</td><td></td><td class="num">0.00</td><td class="num">${totalAutoCort.toFixed(2)}</td><td class="num">0.00</td><td class="ctr">${esc(displayDate)}</td></tr>
        <tr><td class="indent">chq / anticipo</td><td></td><td class="num">0.00</td><td class="num">${totalCheckIncome.toFixed(2)}</td><td class="num">0.00</td><td class="ctr">${esc(displayDate)}</td></tr>
        <tr><td class="indent">efectivo</td><td>${(params.recoveryCash || 0) > 0 ? `Ventas $${params.salesCash.toFixed(2)} + Abonos $${(params.recoveryCash || 0).toFixed(2)}` : ''}</td><td class="num">0.00</td><td class="num">${totalCashIncome.toFixed(2)}</td><td class="num">0.00</td><td class="ctr">${esc(displayDate)}</td></tr>
        <tr><td class="indent">tarjeta</td><td>${(params.recoveryCard || 0) > 0 ? `Ventas $${params.salesCard.toFixed(2)} + Abonos $${(params.recoveryCard || 0).toFixed(2)}` : ''}</td><td class="num">0.00</td><td class="num">${totalCardIncome.toFixed(2)}</td><td class="num">0.00</td><td class="ctr">${esc(displayDate)}</td></tr>
        <tr><td class="indent">transferencia</td><td>${(params.recoveryTransfer || 0) > 0 ? `Ventas $${params.salesTransfer.toFixed(2)} + Abonos $${(params.recoveryTransfer || 0).toFixed(2)}` : ''}</td><td class="num">0.00</td><td class="num">${totalTransferIncome.toFixed(2)}</td><td class="num">0.00</td><td class="ctr">${esc(displayDate)}</td></tr>
        <tr class="sub-row">
          <td></td>
          <td>Totales 2. Venta y Recuperación</td>
          <td class="num">0.00</td>
          <td class="num">${totalVentaYRecup.toFixed(2)}</td>
          <td class="num">0.00</td>
          <td></td>
        </tr>

        <!-- 3. EFECTIVO (BILLETES Y MONEDAS) -->
        <tr class="sec-head"><td colspan="6">Efectivo (Arqueo Físico)</td></tr>
        ${denomRowsHtml}
        <tr class="sub-row">
          <td></td>
          <td>Totales 3. Efectivo</td>
          <td class="num">0.00</td>
          <td class="num">0.00</td>
          <td class="num">${totalDenomDist.toFixed(2)}</td>
          <td></td>
        </tr>

        <!-- 4. TARJETA / REMESA / ENTREGAS -->
        <tr class="sec-head"><td colspan="6">Tarjeta / Remesa / Entregas</td></tr>
        ${detailRowsHtml || '<tr><td colspan="6" class="indent" style="color:#64748b;">Sin remesas ni vouchers registrados en el turno.</td></tr>'}
        <tr class="sub-row">
          <td></td>
          <td>Totales 4. Tarjeta / Remesa</td>
          <td class="num">${totalDetailBanks.toFixed(2)}</td>
          <td class="num">${totalDetailIncome.toFixed(2)}</td>
          <td class="num">${totalDetailDist.toFixed(2)}</td>
          <td></td>
        </tr>
      </tbody>
    </table>

    <div class="grand-box">
      <div class="sigs-col">
        <div class="sig-item">
          <span class="sig-lbl">Cajero</span>
          <div class="sig-line">${esc(params.outgoingCashier)}</div>
        </div>
        <div class="sig-item" style="margin-bottom:4px;">
          <span class="sig-lbl">Contador</span>
          <div class="sig-line">${esc(params.incomingCashier || '')}</div>
        </div>
      </div>

      <div class="totals-col">
        <table class="totals-table">
          <tr>
            <td style="font-weight:700;">Totales:</td>
            <td class="num" style="font-weight:700;">${totalDetailBanks.toFixed(2)}</td>
            <td class="num" style="font-weight:700;">${grandIncome.toFixed(2)}</td>
            <td class="num" style="font-weight:700;">${grandDist.toFixed(2)}</td>
          </tr>
          <tr>
            <td colspan="3" style="font-weight:800;text-align:right;padding-right:10px;">Sobrante - Faltante:</td>
            <td class="num" style="font-weight:900;color:${diffColor};">${params.difference >= 0 ? '' : '-'}${Math.abs(params.difference).toFixed(2)}</td>
          </tr>
        </table>
      </div>
    </div>

    <div class="double-line">
      <table class="summary-grid">
        <tr>
          <td style="font-weight:800;width:18%;">Ingreso:</td>
          <td style="width:28%;">Efectivo</td>
          <td class="num" style="width:18%;">${totalCashIncome.toFixed(2)}</td>
          <td style="width:18%;"></td>
          <td class="num" style="width:18%;"></td>
        </tr>
        <tr>
          <td></td>
          <td>Cheque</td>
          <td class="num">${totalCheckIncome.toFixed(2)}</td>
          <td></td>
          <td></td>
        </tr>
        <tr>
          <td></td>
          <td style="font-weight:700;">Efectivo + Cheques</td>
          <td class="num"></td>
          <td style="font-size:8.5px;color:#475569;text-align:right;">Total en Caja:</td>
          <td class="num" style="font-weight:900;">${cashPlusChecks.toFixed(2)}</td>
        </tr>
        <tr>
          <td></td>
          <td>Tarjeta (POS)</td>
          <td class="num">${totalCardIncome.toFixed(2)}</td>
          <td style="font-size:8.5px;color:#475569;text-align:right;">Transferencia:</td>
          <td class="num">${totalTransferIncome.toFixed(2)}</td>
        </tr>
        <tr>
          <td></td>
          <td>Ventas al Crédito (CxC)</td>
          <td class="num">${params.salesCredit.toFixed(2)}</td>
          <td style="font-size:8.5px;color:#475569;text-align:right;">Gastos Caja:</td>
          <td class="num">-${params.expensesTotal.toFixed(2)}</td>
        </tr>
      </table>
    </div>

    ${params.notes ? `<div class="notes-strip"><strong>Observaciones / Justificación:</strong> ${esc(params.notes)}</div>` : ''}

    <div class="footer-mini">
      <span>${esc(branding.companyName)} · ERP NEXWAY — Reporte Oficial de Cuadre de Caja</span>
      <span>Caja: ${esc(params.stationName)}</span>
    </div>
  </body>
  </html>`;
}

/* ============================================================================
 * 4B. LISTADO DE FACTURAS POR TIPO DE IMPUESTO + CUADRO RESUMEN (HORIZONTAL)
 * ============================================================================ */
export interface TaxTypeDocumentRow {
  group: 'ABONO' | 'CCF' | 'CF' | 'NC';
  customerName: string;
  nrcOrNit?: string;
  dateStr: string;
  documentNumber: string;
  neto: number;
  impuesto: number;
  exento: number;
  noSujeto: number;
  percRet: number;
  total: number;
  credito: number;
  efectivo: number;
  tarjetaTransferencia: number;
  cheque: number;
  isNull?: boolean;
}

export function buildSalesByTaxTypeReportHtml(params: {
  branding: PrintBranding;
  stationName: string;
  dateFrom: string;
  dateTo: string;
  rows: TaxTypeDocumentRow[];
}): string {
  const { branding, stationName, dateFrom, dateTo, rows } = params;
  const fmtD = (iso: string) => (iso && iso.includes('-') ? iso.slice(0, 10).split('-').reverse().join('/') : iso || '');
  const dFrom = fmtD(dateFrom);
  const dTo = fmtD(dateTo);

  const sumGroup = (list: TaxTypeDocumentRow[]) => {
    const valid = list.filter((r) => !r.isNull);
    return {
      count: list.length,
      nullCount: list.filter((r) => r.isNull).length,
      firstDoc: list[0]?.documentNumber || '—',
      lastDoc: list[list.length - 1]?.documentNumber || '—',
      neto: valid.reduce((s, r) => s + Number(r.neto || 0), 0),
      impuesto: valid.reduce((s, r) => s + Number(r.impuesto || 0), 0),
      exento: valid.reduce((s, r) => s + Number(r.exento || 0), 0),
      noSujeto: valid.reduce((s, r) => s + Number(r.noSujeto || 0), 0),
      percRet: valid.reduce((s, r) => s + Number(r.percRet || 0), 0),
      total: valid.reduce((s, r) => s + Number(r.total || 0), 0),
      credito: valid.reduce((s, r) => s + Number(r.credito || 0), 0),
      efectivo: valid.reduce((s, r) => s + Number(r.efectivo || 0), 0),
      tarjetaTransferencia: valid.reduce((s, r) => s + Number(r.tarjetaTransferencia || 0), 0),
      cheque: valid.reduce((s, r) => s + Number(r.cheque || 0), 0),
    };
  };

  const abonos = rows.filter((r) => r.group === 'ABONO');
  const ccfs = rows.filter((r) => r.group === 'CCF');
  const cfs = rows.filter((r) => r.group === 'CF');
  const ncs = rows.filter((r) => r.group === 'NC');

  const renderSection = (title: string, labelShort: string, list: TaxTypeDocumentRow[]) => {
    if (list.length === 0) return '';
    const st = sumGroup(list);
    const bodyHtml = list
      .map(
        (r) => `
        <tr class="${r.isNull ? 'null-row' : ''}">
          <td class="cust">${esc(r.customerName)}</td>
          <td class="mono">${esc(r.nrcOrNit || '')}</td>
          <td class="ctr">${esc(r.dateStr)}</td>
          <td class="mono">${esc(r.documentNumber)}</td>
          <td class="num">${r.isNull ? '0.00' : r.neto.toFixed(2)}</td>
          <td class="num">${r.isNull ? '0.00' : r.impuesto.toFixed(2)}</td>
          <td class="num">${r.isNull ? '0.00' : r.exento.toFixed(2)}</td>
          <td class="num">${r.isNull ? '0.00' : r.noSujeto.toFixed(2)}</td>
          <td class="num">${r.isNull ? '0.00' : r.percRet.toFixed(2)}</td>
          <td class="num bold">${r.isNull ? '0.00' : r.total.toFixed(2)}</td>
          <td class="num">${r.isNull ? '0.00' : r.credito.toFixed(2)}</td>
          <td class="num">${r.isNull ? '0.00' : r.efectivo.toFixed(2)}</td>
          <td class="num">${r.isNull ? '0.00' : r.tarjetaTransferencia.toFixed(2)}</td>
          <td class="num">${r.isNull ? '0.00' : r.cheque.toFixed(2)}</td>
          <td class="ctr">${r.isNull ? 'SI' : ''}</td>
        </tr>`
      )
      .join('');

    return `
      <tr class="group-title"><td colspan="15">Movimiento: ${esc(title)}</td></tr>
      ${bodyHtml}
      <tr class="group-subtotal-top">
        <td colspan="4"><strong>Líneas ${st.count} Monto ${esc(labelShort)}</strong></td>
        <td class="num bold">${st.neto.toFixed(2)}</td>
        <td class="num bold">${st.impuesto.toFixed(2)}</td>
        <td class="num bold">${st.exento.toFixed(2)}</td>
        <td class="num bold">${st.noSujeto.toFixed(2)}</td>
        <td class="num bold">${st.percRet.toFixed(2)}</td>
        <td class="num bold">${st.total.toFixed(2)}</td>
        <td class="num bold">${st.credito.toFixed(2)}</td>
        <td class="num bold">${st.efectivo.toFixed(2)}</td>
        <td class="num bold">${st.tarjetaTransferencia.toFixed(2)}</td>
        <td class="num bold">${st.cheque.toFixed(2)}</td>
        <td></td>
      </tr>
      <tr class="group-subtotal-bot">
        <td colspan="4">Documentos del: <span class="mono">${esc(st.firstDoc)}</span> al <span class="mono">${esc(st.lastDoc)}</span></td>
        <td colspan="4">Total Líneas ------&gt; <strong>${st.count}</strong></td>
        <td class="num">0.00</td>
        <td colspan="6" style="text-align:right;">Documentos Nulos: <strong>${st.nullCount}</strong></td>
      </tr>`;
  };

  const stAbono = sumGroup(abonos);
  const stSales = sumGroup([...ccfs, ...cfs]);
  const stNc = sumGroup(ncs);
  const totalVentasNeto = Number((stSales.neto - stNc.neto).toFixed(2));
  const totalVentasIva = Number((stSales.impuesto - stNc.impuesto).toFixed(2));
  const totalVentasExento = Number((stSales.exento - stNc.exento).toFixed(2));
  const totalVentasNoSuj = Number((stSales.noSujeto - stNc.noSujeto).toFixed(2));
  const totalVentasPerc = Number((stSales.percRet - stNc.percRet).toFixed(2));
  const totalVentasTotal = Number((stSales.total - stNc.total).toFixed(2));
  const totalVentasCred = Number((stSales.credito - stNc.credito).toFixed(2));
  const totalVentasEfec = Number((stSales.efectivo - stNc.efectivo).toFixed(2));
  const totalVentasTarj = Number((stSales.tarjetaTransferencia - stNc.tarjetaTransferencia).toFixed(2));
  const totalVentasChq = Number((stSales.cheque - stNc.cheque).toFixed(2));

  const grandTotal = Number((totalVentasTotal + stAbono.total).toFixed(2));
  const grandCredito = Number((totalVentasCred + stAbono.credito).toFixed(2));
  const grandEfectivo = Number((totalVentasEfec + stAbono.efectivo).toFixed(2));
  const grandTarjTrans = Number((totalVentasTarj + stAbono.tarjetaTransferencia).toFixed(2));
  const grandCheque = Number((totalVentasChq + stAbono.cheque).toFixed(2));
  const totalEnCaja = Number((grandEfectivo + grandCheque).toFixed(2));

  const printedAt = new Date().toLocaleString('es-SV');

  return `<!DOCTYPE html>
  <html lang="es">
  <head>
    <meta charset="utf-8" />
    <title>Listado de Facturas por Tipo Impuesto (${dFrom} al ${dTo})</title>
    <style>
      @page { size: letter landscape; margin: 9mm 9mm; }
      * { box-sizing: border-box; }
      body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; font-size: 8.5px; line-height: 1.25; }
      .company { font-size: 13px; font-weight: 900; letter-spacing: 0.3px; }
      .title-row { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 5px; }
      .title-main { font-size: 11.5px; font-weight: 900; }
      table.list { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
      table.list thead th { border-top: 1.3px solid #0f172a; border-bottom: 1.3px solid #0f172a; padding: 3px 3px; font-size: 8px; font-weight: 700; text-align: left; background: #f8fafc; }
      table.list thead th.num, td.num { text-align: right; font-family: ui-monospace, Consolas, monospace; }
      table.list thead th.ctr, td.ctr { text-align: center; }
      table.list td { padding: 1.8px 3px; white-space: nowrap; }
      td.cust { max-width: 155px; overflow: hidden; text-overflow: ellipsis; }
      td.mono, .mono { font-family: ui-monospace, Consolas, monospace; }
      .bold { font-weight: 700; }
      .null-row td { color: #94a3b8; text-decoration: line-through; }
      .group-title td { font-weight: 800; padding-top: 6px; padding-bottom: 2px; font-size: 8.8px; color: #0f172a; }
      .group-subtotal-top td { border-top: 1px solid #0f172a; padding-top: 3px; background: #f8fafc; }
      .group-subtotal-bot td { border-bottom: 1px solid #0f172a; padding-bottom: 3px; margin-bottom: 4px; font-size: 8px; color: #334155; background: #f8fafc; }
      .summary-wrap { margin-top: 12px; page-break-inside: avoid; }
      .summary-title { text-align: center; font-size: 11px; font-weight: 900; letter-spacing: 0.6px; margin-bottom: 4px; }
      .summary-box { border: 1.2px solid #0f172a; border-radius: 6px; overflow: hidden; }
      table.summary { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
      table.summary th { border-bottom: 1px solid #0f172a; padding: 3px 4px; font-size: 8px; background: #f8fafc; text-align: right; }
      table.summary th:first-child { text-align: left; }
      table.summary td { padding: 2.5px 4px; font-size: 8.5px; }
      .sum-lbl td { font-weight: 700; padding-top: 4px; color: #334155; }
      .sum-line td { border-top: 0.8px solid #64748b; font-weight: 700; }
      .sum-grand td { border-top: 1.3px solid #0f172a; border-bottom: 2px double #0f172a; font-weight: 900; font-size: 9px; background: #f8fafc; }
      .caja-row td { font-weight: 900; font-size: 9.5px; padding: 5px 6px; color: #0f172a; }
      .footer-bar { margin-top: 8px; border-top: 1px solid #0f172a; padding-top: 3px; display: flex; justify-content: space-between; font-size: 8px; color: #475569; }
    </style>
  </head>
  <body>
    <div class="company">${esc(branding.companyName)}</div>
    <div class="title-row">
      <div class="title-main">Listado de Facturas por Tipo Impuesto del &nbsp;${esc(dFrom)}&nbsp; al &nbsp;${esc(dTo)} &nbsp;·&nbsp; ${esc(stationName)}</div>
      <div style="font-size:8.5px;font-weight:700;">Expresado en Dólares (USD)</div>
    </div>

    <table class="list">
      <thead>
        <tr>
          <th>Cliente</th>
          <th>Registro</th>
          <th class="ctr">Fecha</th>
          <th>Documento</th>
          <th class="num">Neto</th>
          <th class="num">Impuesto</th>
          <th class="num">Exento</th>
          <th class="num">No Sujeto</th>
          <th class="num">Perc/Ret</th>
          <th class="num">TOTAL</th>
          <th class="num">Crédito</th>
          <th class="num">Efectivo</th>
          <th class="num">Tarjeta/Transf.</th>
          <th class="num">Cheque</th>
          <th class="ctr">Nula</th>
        </tr>
      </thead>
      <tbody>
        ${renderSection(`Abono Factura - ${stationName}`, `Abono Factura-${stationName}`, abonos)}
        ${renderSection(`Comprobante Crédito Fiscal (CCF) - ${stationName}`, `CCF-${stationName}`, ccfs)}
        ${renderSection(`Factura Consumidor Final (CF) - ${stationName}`, `Factura-${stationName}`, cfs)}
        ${renderSection(`Notas de Crédito / Devoluciones - ${stationName}`, `NC-${stationName}`, ncs)}
        ${rows.length === 0 ? '<tr><td colspan="15" class="ctr" style="padding:18px;color:#64748b;">No existen documentos registrados en el rango de fechas seleccionado.</td></tr>' : ''}
      </tbody>
    </table>

    <div class="summary-wrap">
      <div class="summary-title">CUADRO RESUMEN</div>
      <div class="summary-box">
        <table class="summary">
          <thead>
            <tr>
              <th style="width:20%;">Concepto</th>
              <th class="num">Valor Afecto</th>
              <th class="num">Impuesto</th>
              <th class="num">Exento</th>
              <th class="num">No Sujeto</th>
              <th class="num">Perc/Ret</th>
              <th class="num">TOTAL</th>
              <th class="num">Venta Crédito</th>
              <th class="num">Efectivo</th>
              <th class="num">Tarj./Transf.</th>
              <th class="num">Cheque</th>
              <th class="ctr">Doc. Nulos</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Sub Total Devoluciones, Notas de Crédito, Anulaciones</strong></td>
              <td class="num">${stNc.neto.toFixed(2)}</td>
              <td class="num">${stNc.impuesto.toFixed(2)}</td>
              <td class="num">${stNc.exento.toFixed(2)}</td>
              <td class="num">${stNc.noSujeto.toFixed(2)}</td>
              <td class="num">${stNc.percRet.toFixed(2)}</td>
              <td class="num bold">${stNc.total.toFixed(2)}</td>
              <td class="num">${stNc.credito.toFixed(2)}</td>
              <td class="num">${stNc.efectivo.toFixed(2)}</td>
              <td class="num">${stNc.tarjetaTransferencia.toFixed(2)}</td>
              <td class="num">${stNc.cheque.toFixed(2)}</td>
              <td class="ctr">${stNc.nullCount}</td>
            </tr>
            <tr>
              <td><strong>Sub Total Ventas (CCF + CF)</strong></td>
              <td class="num">${stSales.neto.toFixed(2)}</td>
              <td class="num">${stSales.impuesto.toFixed(2)}</td>
              <td class="num">${stSales.exento.toFixed(2)}</td>
              <td class="num">${stSales.noSujeto.toFixed(2)}</td>
              <td class="num">${stSales.percRet.toFixed(2)}</td>
              <td class="num bold">${stSales.total.toFixed(2)}</td>
              <td class="num">${stSales.credito.toFixed(2)}</td>
              <td class="num">${stSales.efectivo.toFixed(2)}</td>
              <td class="num">${stSales.tarjetaTransferencia.toFixed(2)}</td>
              <td class="num">${stSales.cheque.toFixed(2)}</td>
              <td class="ctr">${stSales.nullCount}</td>
            </tr>
            <tr class="sum-line">
              <td>= Total Ventas Netas</td>
              <td class="num">${totalVentasNeto.toFixed(2)}</td>
              <td class="num">${totalVentasIva.toFixed(2)}</td>
              <td class="num">${totalVentasExento.toFixed(2)}</td>
              <td class="num">${totalVentasNoSuj.toFixed(2)}</td>
              <td class="num">${totalVentasPerc.toFixed(2)}</td>
              <td class="num">${totalVentasTotal.toFixed(2)}</td>
              <td class="num">${totalVentasCred.toFixed(2)}</td>
              <td class="num">${totalVentasEfec.toFixed(2)}</td>
              <td class="num">${totalVentasTarj.toFixed(2)}</td>
              <td class="num">${totalVentasChq.toFixed(2)}</td>
              <td class="ctr">${stSales.nullCount}</td>
            </tr>
            <tr>
              <td><strong>+ Total Recuperación (Abonos)</strong></td>
              <td class="num">${stAbono.neto.toFixed(2)}</td>
              <td class="num">${stAbono.impuesto.toFixed(2)}</td>
              <td class="num">${stAbono.exento.toFixed(2)}</td>
              <td class="num">${stAbono.noSujeto.toFixed(2)}</td>
              <td class="num">${stAbono.percRet.toFixed(2)}</td>
              <td class="num bold">${stAbono.total.toFixed(2)}</td>
              <td class="num">${stAbono.credito.toFixed(2)}</td>
              <td class="num">${stAbono.efectivo.toFixed(2)}</td>
              <td class="num">${stAbono.tarjetaTransferencia.toFixed(2)}</td>
              <td class="num">${stAbono.cheque.toFixed(2)}</td>
              <td class="ctr">${stAbono.nullCount}</td>
            </tr>
            <tr class="sum-grand">
              <td>= Total General</td>
              <td colspan="5"></td>
              <td class="num">${grandTotal.toFixed(2)}</td>
              <td class="num">${grandCredito.toFixed(2)}</td>
              <td class="num">${grandEfectivo.toFixed(2)}</td>
              <td class="num">${grandTarjTrans.toFixed(2)}</td>
              <td class="num">${grandCheque.toFixed(2)}</td>
              <td></td>
            </tr>
            <tr class="caja-row">
              <td colspan="10" style="text-align:right;padding-right:12px;">= Total en Caja (Cheques + Efectivo):</td>
              <td class="num" colspan="2" style="text-align:right;font-size:10.5px;">$${totalEnCaja.toFixed(2)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="footer-bar">
      <span>ERP NEXWAY · ${esc(branding.companyName)}</span>
      <span>Fecha de emisión: ${esc(printedAt)}</span>
    </div>
  </body>
  </html>`;
}

/* ============================================================================
 * 5. ESTADO DE CUENTA DE CLIENTE MODERNO
 *    - GLOBAL: Saldos Pendientes al Corte + Cuadro Resumen por Vencimiento (Aging)
 *    - DESGLOSADO: Auxiliar Cronológico con Saldo Acumulado + Cuadro de Vencimiento
 * ============================================================================ */
export function buildAccountStatementHtml(params: {
  branding: PrintBranding;
  mode: 'GLOBAL' | 'DESGLOSADO';
  customerName: string;
  customerCode?: string;
  customerNit?: string;
  customerNrc?: string;
  customerPhone?: string;
  customerAddress?: string;
  creditDays?: number;
  dateFrom?: string;
  dateTo?: string;
  generatedDateStr?: string;
  invoices: Array<{
    correlative: string;
    docType?: string;
    customerName?: string;
    dateStr: string;
    isoDate?: string;
    dueDateStr?: string;
    dueIsoDate?: string;
    total: number;
    paid: number;
    balance: number;
    status: string;
    payments?: Array<{
      dateStr: string;
      isoDate?: string;
      method: string;
      reference?: string;
      amount: number;
      notes?: string;
    }>;
  }>;
}): string {
  const { branding, mode, invoices } = params;
  const todayIso = new Date().toISOString().slice(0, 10);
  const fmtSlash = (iso?: string) => {
    if (!iso) return new Date().toLocaleDateString('es-SV');
    if (iso.includes('-')) return iso.slice(0, 10).split('-').reverse().join('/');
    return iso;
  };

  const toDateMs = (iso?: string, fallbackStr?: string): number => {
    if (iso) {
      const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
      if (!isNaN(d.getTime())) return d.getTime();
    }
    if (fallbackStr) {
      const parts = fallbackStr.split('/');
      if (parts.length === 3) {
        const d = new Date(`${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}T12:00:00`);
        if (!isNaN(d.getTime())) return d.getTime();
      }
      const d2 = new Date(fallbackStr);
      if (!isNaN(d2.getTime())) return d2.getTime();
    }
    return Date.now();
  };

  const dateToIso = params.dateTo || todayIso;
  const dateFromIso = params.dateFrom || `${dateToIso.slice(0, 4)}-01-01`;
  const cutoffDateDisplay = params.generatedDateStr || fmtSlash(dateToIso);
  const cutoffMs = toDateMs(dateToIso);

  // Calcular Aging Buckets (Cuadro Resumen por Vencimiento) sobre todos los documentos con saldo > 0
  const openInvoices = invoices.filter((inv) => Number(inv.balance || 0) > 0.009);
  const aging = {
    normal: 0,
    d30: 0,
    d60: 0,
    d90: 0,
    d120: 0,
    dOver120: 0,
  };

  for (const inv of openInvoices) {
    const bal = Number(inv.balance || 0);
    const dueMs = toDateMs(inv.dueIsoDate, inv.dueDateStr);
    const daysOverdue = Math.floor((cutoffMs - dueMs) / (1000 * 60 * 60 * 24));
    if (daysOverdue <= 0) aging.normal += bal;
    else if (daysOverdue <= 30) aging.d30 += bal;
    else if (daysOverdue <= 60) aging.d60 += bal;
    else if (daysOverdue <= 90) aging.d90 += bal;
    else if (daysOverdue <= 120) aging.d120 += bal;
    else aging.dOver120 += bal;
  }

  const agingTotal = Number(
    (aging.normal + aging.d30 + aging.d60 + aging.d90 + aging.d120 + aging.dOver120).toFixed(2)
  );
  const pct = (val: number) => (agingTotal > 0 ? ((val / agingTotal) * 100).toFixed(2) : '0.00');

  // Totales generales según vista
  const pendingOrAll = mode === 'GLOBAL' ? (openInvoices.length > 0 ? openInvoices : invoices) : invoices;
  const totalBilled = pendingOrAll.reduce((s, inv) => s + Number(inv.total || 0), 0);
  const totalPaid = pendingOrAll.reduce((s, inv) => s + Number(inv.paid || 0), 0);
  const totalBalance = pendingOrAll.reduce((s, inv) => s + Number(inv.balance || 0), 0);

  // Construir tabla principal según el modo
  let mainTableHtml = '';

  if (mode === 'DESGLOSADO') {
    // MODO AUXILIAR CRONOLÓGICO CON SALDO ACUMULADO (estilo Imagen 1 modernizado)
    interface LedgerMovement {
      sortMs: number;
      orderRank: number; // 0 = cargo, 1 = abono
      dateStr: string;
      doc: string;
      typeLabel: string;
      charge: number;
      payment: number;
    }

    const allMovements: LedgerMovement[] = [];
    for (const inv of invoices) {
      const invMs = toDateMs(inv.isoDate, inv.dateStr);
      const docTypeTxt = inv.docType || 'Comprobante';
      const multiCustPrefix = inv.customerName && params.customerName.startsWith('Cartera') ? `${inv.customerName} · ` : '';
      allMovements.push({
        sortMs: invMs,
        orderRank: 0,
        dateStr: inv.dateStr,
        doc: inv.correlative,
        typeLabel: `${multiCustPrefix}${docTypeTxt}`,
        charge: Number(inv.total || 0),
        payment: 0,
      });

      for (const p of inv.payments || []) {
        const payMs = toDateMs(p.isoDate, p.dateStr);
        const refTxt = p.reference ? ` - ${p.reference}` : '';
        allMovements.push({
          sortMs: payMs,
          orderRank: 1,
          dateStr: p.dateStr,
          doc: `${inv.correlative}${refTxt}`,
          typeLabel: `Abono Factura${p.method ? ` (${p.method})` : ''}`,
          charge: 0,
          payment: Number(p.amount || 0),
        });
      }
    }

    allMovements.sort((a, b) => (a.sortMs !== b.sortMs ? a.sortMs - b.sortMs : a.orderRank - b.orderRank));

    const rangeStartMs = params.dateFrom ? toDateMs(params.dateFrom) : 0;
    const rangeEndMs = params.dateTo ? toDateMs(params.dateTo) + 86399999 : Number.MAX_SAFE_INTEGER;

    let initialBalance = 0;
    const inRangeMovements: LedgerMovement[] = [];

    for (const m of allMovements) {
      if (params.dateFrom && m.sortMs < rangeStartMs) {
        initialBalance += m.charge - m.payment;
      } else if (m.sortMs <= rangeEndMs) {
        inRangeMovements.push(m);
      }
    }

    let running = Number(initialBalance.toFixed(2));
    let sumCharges = initialBalance > 0 ? initialBalance : 0;
    let sumPayments = 0;

    const initialRowHtml =
      params.dateFrom && Math.abs(initialBalance) > 0.009
        ? `<tr class="initial-row">
            <td></td>
            <td></td>
            <td><strong>Saldo al ${esc(fmtSlash(dateFromIso))}</strong></td>
            <td class="num">${initialBalance.toFixed(2)}</td>
            <td class="num">0.00</td>
            <td class="num bold">${running.toFixed(2)}</td>
          </tr>`
        : '';

    const ledgerRowsHtml = inRangeMovements
      .map((m) => {
        running = Number((running + m.charge - m.payment).toFixed(2));
        sumCharges += m.charge;
        sumPayments += m.payment;
        const isPay = m.payment > 0;
        return `
          <tr class="${isPay ? 'abono-row' : ''}">
            <td class="ctr">${esc(m.dateStr)}</td>
            <td class="mono">${esc(m.doc)}</td>
            <td>${esc(m.typeLabel)}</td>
            <td class="num">${m.charge.toFixed(2)}</td>
            <td class="num ${isPay ? 'green bold' : ''}">${m.payment.toFixed(2)}</td>
            <td class="num bold">${running.toFixed(2)}</td>
          </tr>`;
      })
      .join('');

    mainTableHtml = `
      <table class="ledger">
        <thead>
          <tr>
            <th class="ctr" style="width:76px;">Fecha</th>
            <th style="width:130px;">Documento</th>
            <th>Tipo Documento / Concepto</th>
            <th class="num" style="width:82px;">Cargo</th>
            <th class="num" style="width:82px;">Abono</th>
            <th class="num" style="width:94px;">Saldo Acumulado</th>
          </tr>
        </thead>
        <tbody>
          ${initialRowHtml}
          ${ledgerRowsHtml || '<tr><td colspan="6" class="ctr" style="padding:18px;color:#64748b;">No hay movimientos registrados en este período.</td></tr>'}
          <tr class="totals-row">
            <td colspan="3" style="text-align:right;padding-right:10px;">TOTALES DEL PERÍODO (${inRangeMovements.length} mov.):</td>
            <td class="num">$${sumCharges.toFixed(2)}</td>
            <td class="num green">$${sumPayments.toFixed(2)}</td>
            <td class="num">$${running.toFixed(2)}</td>
          </tr>
        </tbody>
      </table>`;
  } else {
    // MODO SALDOS PENDIENTES AL CORTE (estilo Imagen 2 modernizado)
    const sortedPending = [...pendingOrAll].sort(
      (a, b) => toDateMs(a.isoDate, a.dateStr) - toDateMs(b.isoDate, b.dateStr)
    );

    const pendingRowsHtml = sortedPending
      .map((inv) => {
        const dueMs = toDateMs(inv.dueIsoDate, inv.dueDateStr);
        const daysOverdue = Math.floor((cutoffMs - dueMs) / (1000 * 60 * 60 * 24));
        const statusBadge =
          inv.balance <= 0.009
            ? '<span class="pill pill-ok">PAGADO</span>'
            : daysOverdue > 0
            ? `<span class="pill pill-late">${daysOverdue}d mora</span>`
            : '<span class="pill pill-normal">Vigente</span>';
        const multiCustPrefix = inv.customerName && params.customerName.startsWith('Cartera') ? `${inv.customerName} · ` : '';

        return `
          <tr>
            <td class="ctr">${esc(inv.dateStr)}</td>
            <td class="mono bold">${esc(inv.correlative)}</td>
            <td>${esc(`${multiCustPrefix}${inv.docType || 'Comprobante'}`)}</td>
            <td class="num">${Number(inv.total || 0).toFixed(2)}</td>
            <td class="num ${Number(inv.paid || 0) > 0 ? 'green' : ''}">${Number(inv.paid || 0) > 0 ? Number(inv.paid).toFixed(2) : ''}</td>
            <td class="num bold">${Number(inv.balance || 0).toFixed(2)}</td>
            <td class="ctr">${esc(inv.dueDateStr || '—')}</td>
            <td class="ctr">${statusBadge}</td>
          </tr>`;
      })
      .join('');

    mainTableHtml = `
      <table class="ledger">
        <thead>
          <tr>
            <th class="ctr" style="width:74px;">Fecha</th>
            <th style="width:120px;">Documento</th>
            <th>Tipo Documento</th>
            <th class="num" style="width:76px;">Cargo</th>
            <th class="num" style="width:76px;">Abono</th>
            <th class="num" style="width:82px;">Saldo</th>
            <th class="ctr" style="width:74px;">Fecha Vence</th>
            <th class="ctr" style="width:72px;">Estado</th>
          </tr>
        </thead>
        <tbody>
          ${pendingRowsHtml || '<tr><td colspan="8" class="ctr" style="padding:18px;color:#64748b;">El cliente no presenta documentos pendientes al corte.</td></tr>'}
          <tr class="totals-row">
            <td colspan="3" style="text-align:right;padding-right:10px;">TOTALES (${sortedPending.length} doc.):</td>
            <td class="num">$${totalBilled.toFixed(2)}</td>
            <td class="num green">$${totalPaid.toFixed(2)}</td>
            <td class="num">$${totalBalance.toFixed(2)}</td>
            <td colspan="2"></td>
          </tr>
        </tbody>
      </table>`;
  }

  // Barra proporcional de salud de cartera
  const pctNormalNum = agingTotal > 0 ? (aging.normal / agingTotal) * 100 : 100;
  const pctMidNum = agingTotal > 0 ? ((aging.d30 + aging.d60) / agingTotal) * 100 : 0;
  const pctHighNum = agingTotal > 0 ? ((aging.d90 + aging.d120 + aging.dOver120) / agingTotal) * 100 : 0;

  const clientCodeOrNrc = params.customerCode || params.customerNrc || params.customerNit || 'CLIENTE';
  const titleLine =
    mode === 'DESGLOSADO'
      ? `Estado Detallado de Cuentas del ${esc(fmtSlash(dateFromIso))} al ${esc(fmtSlash(dateToIso))}`
      : `Estado de Cuentas al ${esc(cutoffDateDisplay)}`;

  return `<!DOCTYPE html>
  <html lang="es">
  <head>
    <meta charset="utf-8" />
    <title>Estado de Cuenta - ${esc(params.customerName)}</title>
    <style>
      @page { size: letter portrait; margin: 10mm 11mm; }
      * { box-sizing: border-box; }
      body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif; color: #0f172a; margin: 0; font-size: 9.5px; line-height: 1.3; }
      .top-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 8px; }
      .company-name { font-size: 15px; font-weight: 900; letter-spacing: 0.4px; color: #0f172a; }
      .report-title { font-size: 12px; font-weight: 700; color: #334155; margin-top: 2px; }
      .top-meta { text-align: right; font-size: 8.5px; color: #64748b; }
      .mode-chip { display: inline-block; background: ${branding.accentColor || '#4f46e5'}; color: #fff; font-weight: 800; font-size: 8.5px; padding: 3px 9px; border-radius: 999px; letter-spacing: 0.4px; margin-bottom: 3px; }
      .client-pill { display: flex; justify-content: space-between; align-items: center; border: 1.4px solid #1e293b; border-radius: 10px; padding: 6px 14px; background: #f8fafc; margin-bottom: 6px; }
      .client-code { font-family: ui-monospace, Consolas, monospace; font-size: 11px; font-weight: 900; color: #334155; }
      .client-name { font-size: 12px; font-weight: 900; color: #0f172a; letter-spacing: 0.3px; }
      .client-meta-grid { display: grid; grid-template-columns: 2fr 1fr 1fr; gap: 6px 14px; font-size: 9px; padding: 4px 4px 7px 4px; border-bottom: 2px double #0f172a; margin-bottom: 8px; color: #334155; }
      .client-meta-grid strong { color: #0f172a; }
      .kpi-row { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 10px; }
      .kpi-card { border: 1px solid #cbd5e1; border-radius: 8px; padding: 6px 10px; background: #fff; }
      .kpi-lbl { font-size: 8px; text-transform: uppercase; font-weight: 700; color: #64748b; letter-spacing: 0.4px; }
      .kpi-val { font-family: ui-monospace, Consolas, monospace; font-size: 13px; font-weight: 900; margin-top: 1px; color: #0f172a; }
      table.ledger { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; margin-bottom: 12px; }
      table.ledger thead th { border-top: 1.3px solid #0f172a; border-bottom: 1.3px solid #0f172a; background: #f1f5f9; padding: 4.5px 5px; font-size: 8.5px; font-weight: 800; text-align: left; color: #0f172a; }
      table.ledger td { padding: 3px 5px; border-bottom: 1px solid #f1f5f9; font-size: 9px; }
      .num { text-align: right; font-family: ui-monospace, Consolas, monospace; }
      .ctr { text-align: center; }
      .mono { font-family: ui-monospace, Consolas, monospace; }
      .bold { font-weight: 700; }
      .green { color: #15803d; }
      .red { color: #b91c1c; }
      .initial-row td { background: #f8fafc; border-bottom: 1px solid #cbd5e1; }
      .abono-row td { background: #f0fdf4; }
      .totals-row td { border-top: 1.3px solid #0f172a; border-bottom: 2px double #0f172a; background: #f8fafc; font-weight: 900; font-size: 9.5px; padding: 5px; }
      .pill { display: inline-block; padding: 1.5px 6px; border-radius: 999px; font-size: 7.5px; font-weight: 800; }
      .pill-ok { background: #dcfce7; color: #166534; }
      .pill-normal { background: #e0f2fe; color: #075985; }
      .pill-late { background: #fee2e2; color: #991b1b; }
      .aging-wrap { page-break-inside: avoid; margin-top: 10px; }
      .aging-title { font-size: 9.5px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.4px; color: #0f172a; margin-bottom: 4px; }
      .aging-box { border: 1.2px solid #1e293b; border-radius: 10px; overflow: hidden; }
      .aging-grid { display: grid; grid-template-columns: repeat(7, 1fr); text-align: right; }
      .aging-cell { padding: 6px 7px; border-right: 1px solid #e2e8f0; }
      .aging-cell:last-child { border-right: none; background: #f1f5f9; }
      .aging-head { font-size: 8px; font-weight: 800; color: #475569; margin-bottom: 3px; }
      .aging-amt { font-family: ui-monospace, Consolas, monospace; font-size: 10px; font-weight: 900; color: #0f172a; }
      .aging-pct { font-family: ui-monospace, Consolas, monospace; font-size: 8px; color: #64748b; margin-top: 1px; }
      .aging-bar { display: flex; height: 5px; width: 100%; background: #e2e8f0; }
      .signatures { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; margin-top: 28px; page-break-inside: avoid; }
      .sig-line { border-top: 1px solid #334155; padding-top: 4px; text-align: center; font-size: 8.5px; color: #475569; }
      .footer { margin-top: 12px; border-top: 1px solid #e2e8f0; padding-top: 4px; display: flex; justify-content: space-between; font-size: 8px; color: #64748b; }
    </style>
  </head>
  <body>
    <div class="top-header">
      <div>
        <div class="company-name">${esc(branding.companyName)}</div>
        <div class="report-title">${titleLine}</div>
      </div>
      <div class="top-meta">
        <div class="mode-chip">${mode === 'DESGLOSADO' ? 'AUXILIAR CON SALDO ACUMULADO' : 'SALDOS PENDIENTES Y ANTIGÜEDAD'}</div>
        <div>Emitido: ${esc(new Date().toLocaleString('es-SV'))}</div>
        <div>Expresado en Dólares (USD)</div>
      </div>
    </div>

    <div class="client-pill">
      <div class="client-code">${esc(clientCodeOrNrc)}</div>
      <div class="client-name">${esc(params.customerName.toUpperCase())}</div>
    </div>

    <div class="client-meta-grid">
      <div><strong>Razón Soc.:</strong> ${esc(params.customerName)}</div>
      <div><strong>Teléfono:</strong> ${esc(params.customerPhone || '—')}</div>
      <div><strong>Registro (NRC):</strong> <span class="mono">${esc(params.customerNrc || params.customerNit || '—')}</span></div>
      <div><strong>Dirección:</strong> ${esc(params.customerAddress || 'Según ficha comercial')}</div>
      <div><strong>NIT:</strong> <span class="mono">${esc(params.customerNit || '—')}</span></div>
      <div><strong>Plazo Crédito:</strong> ${params.creditDays ? `${params.creditDays} días` : '30 días'}</div>
    </div>

    <div class="kpi-row">
      <div class="kpi-card">
        <div class="kpi-lbl">${mode === 'DESGLOSADO' ? 'Total Cargos (Documentos)' : 'Total Facturado Pendiente'}</div>
        <div class="kpi-val">$${totalBilled.toFixed(2)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-lbl">Total Abonado / Recuperado</div>
        <div class="kpi-val green">$${totalPaid.toFixed(2)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-lbl">Saldo Pendiente al Corte</div>
        <div class="kpi-val ${agingTotal > 0 ? (aging.d30 + aging.d60 + aging.d90 + aging.d120 + aging.dOver120 > 0 ? 'red' : '') : 'green'}">$${(mode === 'GLOBAL' ? totalBalance : agingTotal).toFixed(2)}</div>
      </div>
    </div>

    ${mainTableHtml}

    <!-- CUADRO RESUMEN POR VENCIMIENTO (ANTIGÜEDAD DE SALDOS) -->
    <div class="aging-wrap">
      <div class="aging-title">Cuadro Resumen por Vencimiento (Antigüedad de Saldos)</div>
      <div class="aging-box">
        <div class="aging-grid">
          <div class="aging-cell">
            <div class="aging-head" style="color:#15803d;">Saldo Normal</div>
            <div class="aging-amt">$${aging.normal.toFixed(2)}</div>
            <div class="aging-pct">${pct(aging.normal)} %</div>
          </div>
          <div class="aging-cell">
            <div class="aging-head" style="color:#b45309;">Saldo 30</div>
            <div class="aging-amt">$${aging.d30.toFixed(2)}</div>
            <div class="aging-pct">${pct(aging.d30)} %</div>
          </div>
          <div class="aging-cell">
            <div class="aging-head" style="color:#c2410c;">Saldo 60</div>
            <div class="aging-amt">$${aging.d60.toFixed(2)}</div>
            <div class="aging-pct">${pct(aging.d60)} %</div>
          </div>
          <div class="aging-cell">
            <div class="aging-head" style="color:#dc2626;">Saldo 90</div>
            <div class="aging-amt">$${aging.d90.toFixed(2)}</div>
            <div class="aging-pct">${pct(aging.d90)} %</div>
          </div>
          <div class="aging-cell">
            <div class="aging-head" style="color:#b91c1c;">Saldo 120</div>
            <div class="aging-amt">$${aging.d120.toFixed(2)}</div>
            <div class="aging-pct">${pct(aging.d120)} %</div>
          </div>
          <div class="aging-cell">
            <div class="aging-head" style="color:#7f1d1d;">Saldo +120</div>
            <div class="aging-amt">$${aging.dOver120.toFixed(2)}</div>
            <div class="aging-pct">${pct(aging.dOver120)} %</div>
          </div>
          <div class="aging-cell">
            <div class="aging-head" style="color:#0f172a;">TOTAL</div>
            <div class="aging-amt" style="font-size:11px;">$${agingTotal.toFixed(2)}</div>
            <div class="aging-pct">100.00 %</div>
          </div>
        </div>
        <div class="aging-bar">
          <div style="width:${pctNormalNum.toFixed(1)}%;background:#22c55e;"></div>
          <div style="width:${pctMidNum.toFixed(1)}%;background:#f59e0b;"></div>
          <div style="width:${pctHighNum.toFixed(1)}%;background:#ef4444;"></div>
        </div>
      </div>
    </div>

    <div class="signatures">
      <div class="sig-line"><strong>Emitido por Créditos y Cobros</strong><br/>${esc(branding.companyName)}</div>
      <div class="sig-line"><strong>Recibido Conforme (Cliente)</strong><br/>Nombre, Firma y Fecha</div>
    </div>

    <div class="footer">
      <span>${esc(branding.companyName)} · ERP NEXWAY — Estado de Cuenta Oficial</span>
      <span>Corte al ${esc(cutoffDateDisplay)}</span>
    </div>
  </body>
  </html>`;
}
