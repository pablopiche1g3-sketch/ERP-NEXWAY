import { supabase } from '@/supabase/client';
import {
  renderVisualTemplateHtml,
  type VisualDocArea,
  type VisualTemplateConfig,
} from './print-visual-templates';

export type PaperSize = 'letter' | 'a4' | '80mm' | '58mm';

export interface DefaultPrinterSettings {
  printerName: string;
  autoPrintOnSale: boolean;
  silentPrintViaLocalAgent: boolean;
  paperSize: PaperSize;
  ticketCopies?: number;
  localAgentUrl?: string;
}

const DEFAULT_PRINTER_STORAGE_KEY = 'nexway_default_printer_settings';

export function getCachedDefaultPrinterSettings(): DefaultPrinterSettings {
  const fallback: DefaultPrinterSettings = {
    printerName: '',
    autoPrintOnSale: true,
    silentPrintViaLocalAgent: false,
    paperSize: '80mm',
    ticketCopies: 1,
    localAgentUrl: process.env.NEXT_PUBLIC_PDF_SERVICE_URL || 'http://localhost:8000',
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(DEFAULT_PRINTER_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return { ...fallback, ...(parsed || {}) };
  } catch {
    return fallback;
  }
}

export function saveDefaultPrinterSettingsLocal(settings: DefaultPrinterSettings): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(DEFAULT_PRINTER_STORAGE_KEY, JSON.stringify(settings));
  } catch {}
}

export async function loadDefaultPrinterSettings(): Promise<DefaultPrinterSettings> {
  const cached = getCachedDefaultPrinterSettings();
  try {
    const { data } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', 'print_config')
      .maybeSingle();
    const remote = (data?.value as any)?.defaultPrinter;
    if (remote && typeof remote === 'object') {
      const merged = { ...cached, ...remote };
      saveDefaultPrinterSettingsLocal(merged);
      return merged;
    }
  } catch {}
  return cached;
}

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
  companyName: 'ERP NEXWAY',
  razonSocial: 'ERP NEXWAY S.A. DE C.V.',
  slogan: 'Gestión Empresarial Inteligente',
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

export async function loadPrintBranding(
  area: VisualDocArea = 'quotations'
): Promise<PrintBranding> {
  try {
    const [compRes, printRes] = await Promise.all([
      supabase.from('system_config').select('value').eq('key', 'company_profile').maybeSingle(),
      supabase.from('system_config').select('value').eq('key', 'print_config').maybeSingle()
    ]);

    const comp = (compRes.data?.value && typeof compRes.data.value === 'object' ? compRes.data.value : {}) as any;
    const pAll = (printRes.data?.value && typeof printRes.data.value === 'object' ? printRes.data.value : {}) as any;
    const pArea = pAll[area] || pAll.quotations || {};

    const locationParts = [comp.address, comp.municipality, comp.department].filter(Boolean);

    const cleanAreaCompany =
      typeof pArea.companyName === 'string' && !pArea.companyName.toUpperCase().includes('TECNICOLOR')
        ? pArea.companyName
        : '';

    return {
      companyName: comp.nombreComercial || cleanAreaCompany || comp.razonSocial || DEFAULT_BRANDING.companyName,
      razonSocial: comp.razonSocial || cleanAreaCompany || DEFAULT_BRANDING.razonSocial,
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
 * Imprime un documento HTML puro usando la impresora predeterminada configurada en Gerencia
 * (impresión directa silenciosa si el agente local está activo, o iframe oculto rápido en navegador).
 */
export function printHtmlDocument(html: string, title = 'Documento ERP NEXWAY'): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const printerCfg = getCachedDefaultPrinterSettings();
  const printViaBrowserIframe = () => {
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
      setTimeout(triggerPrint, 180);
    } else {
      iframe.onload = () => setTimeout(triggerPrint, 180);
    }
  };

  if (printerCfg.silentPrintViaLocalAgent && printerCfg.printerName) {
    const agentUrl = (printerCfg.localAgentUrl || 'http://localhost:8000').replace(/\/$/, '');
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 1800);
    fetch(`${agentUrl}/api/v1/print-direct`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        html,
        printer_name: printerCfg.printerName,
        title,
      }),
      signal: controller.signal,
    })
      .then(res => {
        clearTimeout(timeoutId);
        if (!res.ok) printViaBrowserIframe();
      })
      .catch(() => {
        clearTimeout(timeoutId);
        printViaBrowserIframe();
      });
    return;
  }

  printViaBrowserIframe();
}

function baseLetterStyles(accentColor: string, paperSize: 'letter' | 'a4' = 'letter'): string {
  const accent = accentColor || '#1b365d';
  return `
    @page { size: ${paperSize} portrait; margin: 10mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    html, body { background: #ffffff !important; color: #0f172a !important; margin: 0; padding: 0; font-family: 'Segoe UI', Arial, Helvetica, sans-serif; font-size: 9.8px; line-height: 1.45; }
    .doc { width: 100%; max-width: 790px; min-height: 252mm; margin: 0 auto; display: flex; flex-direction: column; justify-content: space-between; }
    .header { display: grid; grid-template-columns: 165px 1fr 215px; gap: 12px; align-items: start; padding-bottom: 10px; border-bottom: 1.5px solid #cbd5e1; margin-bottom: 12px; }
    .brand { text-align: center; padding-top: 2px; }
    .brand img { max-height: 52px; max-width: 145px; object-fit: contain; margin: 0 auto 5px auto; display: block; }
    .brand-monogram { width: 44px; height: 44px; margin: 0 auto 5px auto; border-radius: 10px; background: ${accent}; color: #fff; font-size: 22px; font-weight: 900; display: flex; align-items: center; justify-content: center; }
    .company-name { font-size: 9.5px; font-weight: 900; color: #0f172a; text-transform: uppercase; line-height: 1.3; }
    .company-sub { font-size: 8.4px; color: #475569; margin-top: 2px; line-height: 1.35; }
    .title-center { text-align: center; padding-top: 2px; }
    .title-kicker { font-size: 9.5px; font-weight: 800; color: #334155; letter-spacing: 0.4px; text-transform: uppercase; }
    .title-main { font-size: 17px; font-weight: 900; color: ${accent}; letter-spacing: 0.3px; margin: 2px 0 4px 0; text-transform: uppercase; }
    .doc-badge { display: inline-block; background: ${accent}; color: #ffffff; font-weight: 800; font-size: 8.2px; letter-spacing: 0.5px; text-transform: uppercase; padding: 2.5px 9px; border-radius: 999px; margin-bottom: 4px; }
    .doc-box { text-align: right; border: 1.2px solid #cbd5e1; border-top: 3px solid ${accent}; border-radius: 8px; padding: 7px 10px; background: #f8fafc; }
    .doc-number { font-family: Consolas, 'Courier New', monospace; font-size: 12px; font-weight: 900; color: #0f172a; margin-top: 2px; }
    .doc-meta { font-size: 8.6px; color: #475569; margin-top: 2px; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 12px; }
    .info-card { border: 1.2px solid #334155; border-top: 3.5px solid ${accent}; border-radius: 9px; overflow: hidden; background: #ffffff; }
    .info-card h4 { margin: 0; padding: 5px 10px; background: #f1f5f9; border-bottom: 1px solid #cbd5e1; font-size: 9px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.5px; color: #0f172a; }
    .info-card .info-row { font-size: 8.9px; margin: 0; padding: 2.5px 10px; color: #1e293b; }
    .info-card .info-row:first-of-type { padding-top: 6px; }
    .info-card .info-row:last-of-type { padding-bottom: 7px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 12px; border: 1.2px solid #334155; border-radius: 8px; overflow: hidden; }
    thead { display: table-header-group; }
    tr { page-break-inside: avoid; }
    th { background: ${accent}; color: #ffffff; font-size: 8.3px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.4px; border: 1px solid rgba(255,255,255,0.22); padding: 6px 6px; text-align: left; }
    td { border: 1px solid #cbd5e1; padding: 5.5px 6px; font-size: 8.8px; color: #0f172a; vertical-align: middle; }
    tbody tr:nth-child(even) td { background: #f8fafc; }
    .num { text-align: right; font-family: Consolas, 'Courier New', monospace; }
    .ctr { text-align: center; }
    .mono { font-family: Consolas, 'Courier New', monospace; }
    .summary-wrap { display: grid; grid-template-columns: 1.35fr 1fr; gap: 14px; align-items: start; page-break-inside: avoid; }
    .notes-box { border: 1.2px solid #334155; border-top: 3.5px solid ${accent}; border-radius: 9px; padding: 8px 11px; font-size: 8.8px; color: #334155; white-space: pre-line; background: #fff; }
    .totals-box { border: 1.2px solid #334155; border-top: 3.5px solid ${accent}; border-radius: 9px; overflow: hidden; background: #fff; }
    .t-row { display: flex; justify-content: space-between; padding: 5px 10px; font-size: 8.9px; border-bottom: 1px solid #e2e8f0; }
    .t-grand { background: ${accent}; color: #ffffff; border-bottom: none; font-size: 11px; font-weight: 900; padding: 7px 10px; }
    .signatures { display: grid; grid-template-columns: 1fr 1fr; gap: 36px; margin-top: 28px; text-align: center; page-break-inside: avoid; }
    .sig-line { border-top: 1.2px solid #475569; padding-top: 5px; font-size: 8.8px; color: #334155; }
    .footer-wrap { margin-top: 14px; }
    .footer-bar { height: 5px; background: ${accent}; border-radius: 3px; margin-bottom: 6px; }
    .letters-line { text-align: center; font-size: 9.6px; font-weight: 900; color: #0f172a; text-transform: uppercase; margin-bottom: 4px; }
    .footer { font-size: 8.4px; color: #64748b; text-align: center; }
  `;
}

function renderLetterHeader(branding: PrintBranding, docBadge: string, docNumber: string, dateStr: string, extraMeta = ''): string {
  const fiscalLine = [
    branding.nit ? `NIT: ${esc(branding.nit)}` : '',
    branding.nrc ? `NRC: ${esc(branding.nrc)}` : ''
  ]
    .filter(Boolean)
    .join(' · ');

  return `
    <div class="header">
      <div class="brand">
        ${
          branding.showLogo && branding.logoUrl
            ? `<img src="${esc(branding.logoUrl)}" alt="Logo" />`
            : `<div class="brand-monogram">${esc((branding.companyName || 'N').trim().charAt(0).toUpperCase())}</div>`
        }
        <div class="company-name">${esc(branding.companyName)}</div>
        ${branding.razonSocial && branding.razonSocial !== branding.companyName ? `<div class="company-sub"><strong>${esc(branding.razonSocial)}</strong></div>` : ''}
      </div>
      <div class="title-center">
        <div class="title-kicker">DOCUMENTO COMERCIAL · ERP NEXWAY</div>
        <div class="title-main">${esc(docBadge)}</div>
        <div class="doc-badge">Formato Oficial Ver. 3</div>
        ${fiscalLine ? `<div class="company-sub mono">${fiscalLine}</div>` : ''}
        ${branding.address ? `<div class="company-sub">${esc(branding.address)}</div>` : ''}
        ${branding.phone || branding.email ? `<div class="company-sub">${[branding.phone, branding.email].filter(Boolean).map(esc).join(' · ')}</div>` : ''}
      </div>
      <div class="doc-box">
        <div class="doc-meta" style="font-weight:800;text-transform:uppercase;color:#334155;">Folio / Correlativo</div>
        <div class="doc-number">${esc(docNumber)}</div>
        <div class="doc-meta"><strong>Fecha:</strong> ${esc(dateStr)}</div>
        <div class="doc-meta"><strong>Moneda:</strong> USD</div>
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
          <div class="info-row"><strong>${esc(params.customerName || 'Cliente Consumidor Final')}</strong></div>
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

      <div class="footer-wrap">
        <div class="footer-bar"></div>
        <div class="letters-line">Valor en letras (USD): ${esc(amountToSpanishWordsGeneric(params.total))}</div>
        <div class="footer">${esc(branding.companyName)} — Documento informativo sin afectación de inventario hasta facturación en caja · Página 1 de 1</div>
      </div>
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
  customerPhone?: string;
  customerEmail?: string;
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
  codigoGeneracion?: string;
  numeroControl?: string;
  selloRecepcion?: string;
  selloRecibido?: string;
  fecEmi?: string;
  horEmi?: string;
  ambiente?: string;
  isContingency?: boolean;
  contingencyReason?: string;
}): string {
  const { branding, paperSize } = params;
  const nowSv = new Date();
  const svDateYmd =
    params.fecEmi ||
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/El_Salvador',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(nowSv);
  const svTimeHms =
    params.horEmi ||
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'America/El_Salvador',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(nowSv);
  const dateStr = params.dateStr || `${svDateYmd} ${svTimeHms}`;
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

  const buildFallbackUuid = (seed: string) => {
    const clean = (seed || 'NEXWAY').replace(/[^A-Z0-9]/gi, '').toUpperCase().padEnd(32, 'A9F4E2C1B8D7');
    let h = 2166136261;
    let hex = '';
    for (let i = 0; i < 32; i++) {
      h ^= clean.charCodeAt(i % clean.length) + i * 31;
      h = Math.imul(h, 16777619) >>> 0;
      hex += (h % 16).toString(16).toUpperCase();
    }
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-A${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
  };
  const codGen = (params.codigoGeneracion && params.codigoGeneracion.length >= 20
    ? params.codigoGeneracion
    : buildFallbackUuid(params.correlative)
  ).toUpperCase();
  const numControl = (
    params.numeroControl ||
    `DTE-${isCcf ? '03' : '01'}-M001P001-${String(params.correlative || '000001').replace(/\D/g, '').padStart(15, '0').slice(-15)}`
  ).toUpperCase();
  const ambienteCode = params.ambiente === '01' ? '01' : '00';
  const isContingencyDoc = Boolean(params.isContingency);
  const rawSello = params.selloRecibido || params.selloRecepcion || '';
  const selloRec = isContingencyDoc
    ? 'PENDIENTE (EMITIDO EN CONTINGENCIA MH)'
    : (
        rawSello && rawSello.length >= 12
          ? rawSello
          : `${nowSv.getFullYear()}${codGen.replace(/-/g, '').slice(0, 36)}`
      )
        .slice(0, 40)
        .toUpperCase();
  const officialQrUrl = `https://admin.factura.gob.sv/consultaPublica?ambiente=${ambienteCode}&codGen=${encodeURIComponent(codGen)}&fechaEmi=${encodeURIComponent(svDateYmd)}`;
  const qrPayload = encodeURIComponent(officialQrUrl);
  const qrImgUrl = `https://api.qrserver.com/v1/create-qr-code/?size=160x160&margin=2&data=${qrPayload}`;

  if (branding.visualTemplate?.enabled) {
    const templateWithPaper: VisualTemplateConfig = {
      ...branding.visualTemplate,
      paperSize: paperSize || branding.visualTemplate.paperSize,
    };
    return renderVisualTemplateHtml(
      templateWithPaper,
      {
        docTitle,
        docNumber: numControl,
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
        qrData: officialQrUrl,
        selloMh: selloRec,
        codGeneracion: codGen,
      },
      branding
    );
  }

  // FORMATO TICKET TÉRMICO (80mm / 58mm) — RESUMEN VISUAL DEL PDF CON QR HACIENDA
  if (paperSize === '80mm' || paperSize === '58mm') {
    const is58 = paperSize === '58mm';
    const pageWidthMm = is58 ? '58mm' : '80mm';
    const contentWidthMm = is58 ? '52mm' : '74mm';
    const qrSizePx = is58 ? 96 : 118;
    const accent = branding.accentColor || '#0f172a';
    const shortBadgeTitle = isCcf ? 'CRÉDITO FISCAL (DTE-03)' : 'FACTURA (DTE-01)';

    const itemRows = params.items
      .map(
        (it) => {
          const qty = Number(it.quantity || 0);
          const price = Number(it.price || 0);
          const lineTot = qty * price;
          return `
        <tr class="item-row">
          <td class="col-qty">${qty}</td>
          <td class="col-desc">
            <div class="item-name">${esc(it.name)}</div>
            <div class="item-sub">${esc(it.sku || 'S/C')} · $${price.toFixed(2)} c/u</div>
          </td>
          <td class="col-amt">$${lineTot.toFixed(2)}</td>
        </tr>`;
        }
      )
      .join('');

    const ticketInnerHtml = `
        <div class="hdr">
          ${branding.showLogo && branding.logoUrl ? `<img src="${esc(branding.logoUrl)}" alt="Logo" class="logo" />` : ''}
          <div class="co-name">${esc(branding.companyName)}</div>
          ${branding.razonSocial && branding.razonSocial !== branding.companyName ? `<div class="co-sub">${esc(branding.razonSocial)}</div>` : ''}
          ${branding.nit || branding.nrc ? `<div class="co-meta">${branding.nit ? `NIT: ${esc(branding.nit)}` : ''}${branding.nit && branding.nrc ? ' · ' : ''}${branding.nrc ? `NRC: ${esc(branding.nrc)}` : ''}</div>` : ''}
          ${branding.address ? `<div class="co-meta">${esc(branding.address)}</div>` : ''}
          ${branding.phone ? `<div class="co-meta">Tel: ${esc(branding.phone)}</div>` : ''}
        </div>

        <div class="doc-badge">
          <div class="doc-title">${shortBadgeTitle}</div>
          <div class="doc-correl">${esc(params.correlative)}</div>
          <div class="doc-date">Emisión: ${esc(svDateYmd)} ${esc(svTimeHms)}</div>
        </div>

        <div class="meta-box">
          <div class="meta-line"><span>Cliente:</span><strong>${esc(params.customerName || 'Consumidor Final')}</strong></div>
          ${params.customerNit ? `<div class="meta-line"><span>NIT / DUI:</span><strong>${esc(params.customerNit)}</strong></div>` : ''}
          ${params.customerNrc ? `<div class="meta-line"><span>NRC:</span><strong>${esc(params.customerNrc)}</strong></div>` : ''}
          ${params.paymentMethod ? `<div class="meta-line"><span>Pago:</span><strong>${esc(params.paymentMethod)}</strong></div>` : ''}
          ${params.sellerName ? `<div class="meta-line"><span>Vendedor:</span><span>${esc(params.sellerName)}</span></div>` : ''}
        </div>

        <table class="items-tbl">
          <thead>
            <tr>
              <th class="col-qty">Cant.</th>
              <th class="col-desc">Descripción</th>
              <th class="col-amt">Subt.</th>
            </tr>
          </thead>
          <tbody>${itemRows}</tbody>
        </table>

        <div class="totals-box">
          ${
            isCcf
              ? `<div class="tot"><span>Subtotal Gravado:</span><span>$${subtotalGravado.toFixed(2)}</span></div>
                 <div class="tot"><span>IVA (13%):</span><span>$${ivaAmount.toFixed(2)}</span></div>`
              : `<div class="tot"><span>Subtotal Gravado:</span><span>$${params.total.toFixed(2)}</span></div>`
          }
          ${retention > 0 ? `<div class="tot"><span>Retención 1% IVA:</span><span>-$${retention.toFixed(2)}</span></div>` : ''}
          <div class="tot grand"><span>TOTAL A PAGAR</span><span>$${netPayable.toFixed(2)}</span></div>
          ${
            isCreditSale
              ? `<div class="credit-box">
                   <div class="credit-title">VENTA AL CRÉDITO</div>
                   <div class="credit-amt">Saldo CXC: $${creditAmountVal.toFixed(2)}</div>
                   <div>Plazo: ${esc(creditDaysLabel)}</div>
                   ${params.creditAuthorizedBy ? `<div>Autorizado por: ${esc(params.creditAuthorizedBy)}</div>` : ''}
                   ${params.creditAuthReason ? `<div>Motivo: ${esc(params.creditAuthReason)}</div>` : ''}
                   <div class="sig-line"></div>
                   <div class="ctr" style="font-size:9px;font-weight:700;">FIRMA Y SELLO DEL CLIENTE</div>
                   <div style="text-align:left;margin-top:4px;">Nombre: ______________________</div>
                   <div style="text-align:left;margin-top:3px;">DUI/NIT: _____________________</div>
                 </div>`
              : `${typeof params.cashReceived === 'number' && params.cashReceived > 0 ? `<div class="tot pay-line"><span>Recibido:</span><span>$${params.cashReceived.toFixed(2)}</span></div>` : ''}
                 ${typeof params.change === 'number' && params.change > 0 ? `<div class="tot pay-line"><span>Cambio:</span><span>$${params.change.toFixed(2)}</span></div>` : ''}`
          }
        </div>

        <div class="dte-box">
          <div class="dte-head">VERIFICACIÓN ELECTRÓNICA MH</div>
          <img src="${esc(qrImgUrl)}" alt="QR Hacienda DTE" width="${qrSizePx}" height="${qrSizePx}" class="qr-img" />
          <div class="dte-codes">
            <div><strong>Cód. Generación:</strong><br/>${esc(codGen)}</div>
            <div><strong>Número de Control:</strong><br/>${esc(numControl)}</div>
            <div><strong>Sello Recepción MH:</strong><br/>${esc(selloRec)}</div>
          </div>
          <div class="dte-hint">Escanee el QR para verificar en el portal oficial del Ministerio de Hacienda · DTE Ver. 2</div>
        </div>

        <div class="footer-note">¡Gracias por su preferencia!<br/>${esc(branding.companyName)} · ERP NexWay</div>`;

    const configuredCopies = Math.max(
      1,
      Math.min(5, Number((params as any).copies || getCachedDefaultPrinterSettings().ticketCopies || 1))
    );

    const buildTicketCopy = (copyIndex: number) => {
      const copyBanner =
        configuredCopies > 1
          ? `<div class="copy-tag">${
              copyIndex === 0 ? 'ORIGINAL — CLIENTE' : `COPIA ${copyIndex} — CONTROL INTERNO`
            }</div>`
          : '';
      const breakStyle = copyIndex < configuredCopies - 1 ? 'page-break-after:always;margin-bottom:14px;' : '';
      return `<div style="${breakStyle}"><div class="ticket">${copyBanner}${ticketInnerHtml}</div></div>`;
    };

    const allCopiesHtml = Array.from({ length: configuredCopies }, (_, idx) => buildTicketCopy(idx)).join('');

    return `<!DOCTYPE html>
    <html lang="es">
    <head>
      <meta charset="utf-8" />
      <title>${esc(params.correlative)}</title>
      <style>
        @page { size: ${pageWidthMm} auto; margin: 2mm; }
        * { box-sizing: border-box; }
        body {
          font-family: 'Arial', 'Helvetica Neue', sans-serif;
          font-size: ${is58 ? '11.5px' : '12.5px'};
          line-height: 1.32;
          margin: 0;
          padding: 0;
          color: #000;
          background: #fff;
        }
        .ticket { width: ${contentWidthMm}; margin: 0 auto; padding: 2px 0 6px; }
        .ctr { text-align: center; }
        .copy-tag { text-align: center; font-size: 9.5px; font-weight: 800; letter-spacing: 0.6px; border: 1.5px solid #000; padding: 2px 4px; margin-bottom: 6px; }
        .hdr { text-align: center; margin-bottom: 6px; }
        .logo { max-width: ${is58 ? '92px' : '116px'}; max-height: 44px; object-fit: contain; margin: 0 auto 4px; display: block; filter: contrast(1.15); }
        .co-name { font-size: ${is58 ? '14px' : '15.5px'}; font-weight: 900; letter-spacing: -0.2px; }
        .co-sub { font-size: ${is58 ? '10px' : '11px'}; font-weight: 700; margin-top: 1px; }
        .co-meta { font-size: ${is58 ? '9.5px' : '10.5px'}; margin-top: 1px; }
        .doc-badge { border: 1.8px solid #000; border-radius: 4px; text-align: center; padding: 5px 4px; margin: 6px 0; }
        .doc-title { font-size: ${is58 ? '11px' : '12px'}; font-weight: 900; letter-spacing: 0.3px; }
        .doc-correl { font-size: ${is58 ? '11px' : '12.5px'}; font-weight: 800; font-family: 'Courier New', monospace; margin-top: 1px; }
        .doc-date { font-size: ${is58 ? '9.5px' : '10.5px'}; margin-top: 1px; }
        .meta-box { border-top: 1px dashed #000; border-bottom: 1px dashed #000; padding: 5px 0; margin: 5px 0; font-size: ${is58 ? '10.5px' : '11.5px'}; }
        .meta-line { display: flex; justify-content: space-between; gap: 6px; margin: 1.5px 0; }
        .meta-line span:first-child { flex-shrink: 0; }
        .meta-line strong, .meta-line span:last-child { text-align: right; word-break: break-word; }
        .items-tbl { width: 100%; border-collapse: collapse; margin: 4px 0; }
        .items-tbl thead th { border-bottom: 1.5px solid #000; font-size: ${is58 ? '9.5px' : '10.5px'}; text-transform: uppercase; padding: 3px 2px; font-weight: 900; }
        .item-row td { padding: 4px 2px; border-bottom: 1px dotted #666; vertical-align: top; }
        .col-qty { width: 28px; text-align: center; font-weight: 800; }
        .col-desc { text-align: left; }
        .col-amt { width: ${is58 ? '48px' : '58px'}; text-align: right; font-weight: 800; white-space: nowrap; }
        .item-name { font-weight: 700; font-size: ${is58 ? '10.5px' : '11.5px'}; line-height: 1.22; }
        .item-sub { font-size: ${is58 ? '9px' : '10px'}; color: #222; margin-top: 1px; font-family: 'Courier New', monospace; }
        .totals-box { border-top: 1.5px solid #000; padding-top: 5px; margin-top: 4px; }
        .tot { display: flex; justify-content: space-between; margin: 2px 0; font-size: ${is58 ? '11px' : '12px'}; }
        .grand { font-weight: 900; font-size: ${is58 ? '14px' : '16px'}; border-top: 1.8px solid #000; border-bottom: 1.8px solid #000; padding: 4px 0; margin: 4px 0; }
        .pay-line { font-size: ${is58 ? '10.5px' : '11.5px'}; font-weight: 700; }
        .credit-box { border: 1.8px solid #000; padding: 6px; margin: 7px 0; text-align: center; font-size: 10px; }
        .credit-title { font-weight: 900; font-size: 11.5px; }
        .credit-amt { font-weight: 900; font-size: 12px; margin: 2px 0; }
        .sig-line { border-bottom: 1px solid #000; height: 26px; margin-top: 10px; }
        .dte-box { border: 1.5px solid #000; border-radius: 4px; padding: 6px; margin-top: 8px; text-align: center; page-break-inside: avoid; }
        .dte-head { font-size: ${is58 ? '9.5px' : '10px'}; font-weight: 900; letter-spacing: 0.4px; margin-bottom: 4px; }
        .qr-img { display: block; margin: 2px auto 5px; border: 1px solid #000; padding: 2px; background: #fff; image-rendering: pixelated; }
        .dte-codes { text-align: left; font-size: ${is58 ? '8.5px' : '9.5px'}; line-height: 1.3; word-break: break-all; font-family: 'Courier New', monospace; border-top: 1px dashed #000; padding-top: 4px; }
        .dte-codes > div { margin-bottom: 3px; }
        .dte-hint { font-size: 8.5px; margin-top: 3px; color: #111; line-height: 1.2; }
        .footer-note { text-align: center; font-size: ${is58 ? '9.5px' : '10.5px'}; font-weight: 700; margin-top: 8px; padding-top: 5px; border-top: 1px dashed #000; }
        @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
        .accent-bar { background: ${accent}; }
      </style>
    </head>
    <body>${allCopiesHtml}</body>
    </html>`;
  }

  // FORMATO HOJA CARTA / A4 — ESTÁNDAR OFICIAL HACIENDA (VER. 2) ELEVADO AL NIVEL NEXWAY PRO
  const amountToSpanishWords = (amount: number): string => {
    const units = ['', 'UNO', 'DOS', 'TRES', 'CUATRO', 'CINCO', 'SEIS', 'SIETE', 'OCHO', 'NUEVE'];
    const teens = ['DIEZ', 'ONCE', 'DOCE', 'TRECE', 'CATORCE', 'QUINCE', 'DIECISÉIS', 'DIECISIETE', 'DIECIOCHO', 'DIECINUEVE'];
    const tens = ['', 'DIEZ', 'VEINTE', 'TREINTA', 'CUARENTA', 'CINCUENTA', 'SESENTA', 'SETENTA', 'OCHENTA', 'NOVENTA'];
    const hundreds = ['', 'CIENTO', 'DOSCIENTOS', 'TRESCIENTOS', 'CUATROCIENTOS', 'QUINIENTOS', 'SEISCIENTOS', 'SETECIENTOS', 'OCHOCIENTOS', 'NOVECIENTOS'];
    const convertBelow1000 = (n: number): string => {
      if (n === 0) return '';
      if (n === 100) return 'CIEN';
      const h = Math.floor(n / 100);
      const rem = n % 100;
      let out = h > 0 ? hundreds[h] + (rem > 0 ? ' ' : '') : '';
      if (rem >= 10 && rem < 20) out += teens[rem - 10];
      else if (rem >= 20) {
        const t = Math.floor(rem / 10);
        const u = rem % 10;
        out += t === 2 && u > 0 ? `VEINTI${units[u]}` : tens[t] + (u > 0 ? ` Y ${units[u]}` : '');
      } else if (rem > 0) {
        out += units[rem];
      }
      return out.trim();
    };
    const safeVal = Math.max(0, Number(amount || 0));
    const integerPart = Math.floor(safeVal);
    const centsPart = Math.round((safeVal - integerPart) * 100);
    let words = '';
    if (integerPart === 0) {
      words = 'CERO';
    } else {
      const millions = Math.floor(integerPart / 1000000);
      const thousands = Math.floor((integerPart % 1000000) / 1000);
      const rest = integerPart % 1000;
      if (millions > 0) words += (millions === 1 ? 'UN MILLÓN ' : `${convertBelow1000(millions)} MILLONES `);
      if (thousands > 0) words += (thousands === 1 ? 'MIL ' : `${convertBelow1000(thousands)} MIL `);
      if (rest > 0) words += convertBelow1000(rest);
    }
    const centsWords = centsPart === 0 ? 'CON CERO CENTAVOS' : `CON ${String(centsPart).padStart(2, '0')}/100 CENTAVOS`;
    return `${words.trim()} DÓLARES ${centsWords}`;
  };

  const accent = branding.accentColor || '#1e3a8a';
  const shortDteTitle = isCcf ? 'CRÉDITO FISCAL (DTE-03)' : 'FACTURA (DTE-01)';
  const gravadasTotal = isCcf ? subtotalGravado : params.total;

  // 10 columnas exactas según estructura oficial solicitada:
  // N° | Cant. | Código | Descripción | Unidad | Precio unit. | No suj. | Exentas | Gravadas | No gravado
  const rows = params.items
    .map((it, i) => {
      const qty = Number(it.quantity || 0);
      const unitVal = isCcf ? Number(it.price || 0) / 1.13 : Number(it.price || 0);
      const lineTotal = unitVal * qty;
      return `
      <tr>
        <td class="ctr mono">${i + 1}</td>
        <td class="ctr mono">${Number.isInteger(qty) ? qty : qty.toFixed(2)}</td>
        <td class="ctr mono">${esc(it.sku || '—')}</td>
        <td><strong>${esc(it.name)}</strong></td>
        <td class="ctr">${esc((it as any).unit || 'UNID')}</td>
        <td class="num mono">$${unitVal.toFixed(2)}</td>
        <td class="num mono"><strong>$${lineTotal.toFixed(2)}</strong></td>
      </tr>`;
    })
    .join('');

  const localCode = (() => {
    const m = numControl.match(/-(M\d{3})(P\d{3})-/i);
    return m ? `${m[1]} / ${m[2]}` : 'M001 / P001';
  })();

  const obsLines = [
    params.creditAuthReason || '',
    isCreditSale
      ? `VENTA AL CRÉDITO (CXC): Saldo $${creditAmountVal.toFixed(2)} · Plazo ${creditDaysLabel}${
          params.creditAuthorizedBy ? ` · Autorizó: ${params.creditAuthorizedBy}` : ''
        }`
      : '',
    branding.termsConditions || '',
  ]
    .filter(Boolean)
    .join(' · ');

  return `<!DOCTYPE html>
  <html lang="es">
  <head>
    <meta charset="utf-8" />
    <title>${esc(params.correlative)}</title>
    <style>
      @page { size: ${paperSize === 'a4' ? 'A4' : 'letter'} portrait; margin: 10mm; }
      * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
      body { font-family: 'Segoe UI', Arial, Helvetica, sans-serif; font-size: 9.5px; color: #0f172a; margin: 0; background: #fff; }
      .page { min-height: 254mm; display: flex; flex-direction: column; justify-content: space-between; }
      .mono { font-family: Consolas, 'Courier New', monospace; }

      /* Encabezado 3 columnas exactas */
      .header-grid { display: grid; grid-template-columns: 165px 1fr 225px; gap: 12px; align-items: start; margin-bottom: 12px; }
      .brand-col { text-align: center; padding-top: 2px; }
      .brand-col img.logo { max-height: 54px; max-width: 145px; object-fit: contain; margin: 0 auto 5px auto; display: block; }
      .brand-monogram { width: 46px; height: 46px; margin: 0 auto 6px auto; border-radius: 10px; background: ${accent}; color: #fff; font-size: 24px; font-weight: 900; display: flex; align-items: center; justify-content: center; }
      .brand-col .brand-caption { font-size: 9px; font-weight: 800; color: #0f172a; line-height: 1.3; text-transform: uppercase; }

      .title-col { text-align: center; padding-top: 4px; }
      .title-col .kicker { font-size: 11px; font-weight: 800; color: #0f172a; letter-spacing: 0.4px; text-transform: uppercase; }
      .title-col .main-title { font-size: 19px; font-weight: 900; color: ${accent}; letter-spacing: 0.3px; margin: 2px 0 6px 0; text-transform: uppercase; }
      .title-col .sub-line { font-size: 9px; color: #1e293b; line-height: 1.5; }
      .title-col .sub-line strong { color: #0f172a; }

      .qr-col { text-align: right; }
      .qr-wrap { display: inline-block; padding: 5px; border: 1.5px solid #cbd5e1; border-radius: 6px; background: #fff; margin-bottom: 5px; }
      .qr-wrap img { width: 84px; height: 84px; display: block; }
      .qr-codes { font-size: 7.5px; line-height: 1.35; color: #1e293b; word-break: break-all; }
      .qr-codes .code-lbl { font-weight: 800; color: #0f172a; display: block; margin-top: 2px; }

      /* Tarjetas Emisor / Receptor lado a lado */
      .cards-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 12px; }
      .box-card { border: 1.2px solid #334155; border-top: 3.5px solid ${accent}; border-radius: 9px; overflow: hidden; background: #fff; }
      .box-head { background: #f1f5f9; border-bottom: 1px solid #cbd5e1; padding: 5px 10px; font-size: 9.5px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.5px; color: #0f172a; }
      .box-body { padding: 7px 10px; font-size: 8.8px; line-height: 1.48; color: #1e293b; }
      .box-body div { margin-bottom: 2px; }
      .box-body strong { color: #0f172a; }

      /* Tabla de 10 columnas */
      table.items { width: 100%; border-collapse: collapse; margin-bottom: 12px; border: 1.2px solid #334155; border-radius: 8px; overflow: hidden; }
      table.items th { background: ${accent}; color: #fff; font-size: 8.3px; font-weight: 800; padding: 6px 5px; border: 1px solid rgba(255,255,255,0.22); text-align: center; }
      table.items td { padding: 5.5px 5px; border: 1px solid #cbd5e1; font-size: 8.6px; vertical-align: middle; color: #0f172a; }
      table.items tbody tr:nth-child(even) td { background: #f8fafc; }
      .ctr { text-align: center; }
      .num { text-align: right; }

      /* Zona inferior 2 columnas: Izquierda (3 tarjetas) + Derecha (Resumen) */
      .bottom-grid { display: grid; grid-template-columns: 1.35fr 1fr; gap: 14px; align-items: start; }
      .left-stack { display: flex; flex-direction: column; gap: 9px; }

      table.resumen { width: 100%; border-collapse: collapse; }
      table.resumen td { padding: 4px 10px; font-size: 8.8px; border-bottom: 1px solid #e2e8f0; color: #1e293b; }
      table.resumen td.r-lbl { text-align: left; }
      table.resumen td.r-val { text-align: right; font-family: Consolas, monospace; font-weight: 700; width: 90px; }
      table.resumen tr.subtotal-row td { font-weight: 800; background: #f8fafc; color: #0f172a; }
      table.resumen tr.grand-row td { background: ${accent}; color: #fff; font-size: 11px; font-weight: 900; padding: 7px 10px; border-bottom: none; }

      /* Pie corporativo: barra acento + valor en letras */
      .footer-wrap { margin-top: 14px; }
      .footer-bar { height: 5px; background: ${accent}; border-radius: 3px; margin-bottom: 7px; }
      .letters-line { text-align: center; font-size: 10px; font-weight: 900; color: #0f172a; letter-spacing: 0.2px; text-transform: uppercase; margin-bottom: 5px; }
      .page-foot { text-align: center; font-size: 8.5px; color: #64748b; }
    </style>
  </head>
  <body>
    <div class="page">
      <div>
        <!-- ENCABEZADO 3 COLUMNAS -->
        <div class="header-grid">
          <div class="brand-col">
            ${
              branding.logoUrl
                ? `<img class="logo" src="${esc(branding.logoUrl)}" alt="Logo" />`
                : `<div class="brand-monogram">${esc((branding.companyName || 'N').charAt(0).toUpperCase())}</div>`
            }
            <div class="brand-caption">${esc(branding.companyName)}</div>
            ${
              branding.razonSocial && branding.razonSocial !== branding.companyName
                ? `<div style="font-size:8px;color:#475569;margin-top:1px;">${esc(branding.razonSocial)}</div>`
                : ''
            }
          </div>

          <div class="title-col">
            <div class="kicker">DOCUMENTO TRIBUTARIO ELECTRÓNICO Ver. 3</div>
            <div class="main-title">${esc(shortDteTitle)}</div>
            <div style="display:inline-block;font-size:8.2px;font-weight:800;color:#fff;background:${accent};padding:2px 9px;border-radius:999px;margin-bottom:5px;letter-spacing:0.4px;text-transform:uppercase;">${isCcf ? 'Crédito Fiscal · DTE-03' : 'Factura Consumidor Final · DTE-01'}</div>
            <div class="sub-line">
              <strong>Modelo:</strong> ${isContingencyDoc ? 'Diferido (Contingencia)' : 'Facturación previo'} ·
              <strong>Transmisión:</strong> ${isContingencyDoc ? 'Por Contingencia' : 'Normal'}
            </div>
            <div class="sub-line"><strong>Fecha de emisión:</strong> <span class="mono">${esc(dateStr)}</span></div>
            <div class="sub-line"><strong>Moneda:</strong> USD · <strong>Local:</strong> <span class="mono">${esc(localCode)}</span></div>
          </div>

          <div class="qr-col">
            <div class="qr-wrap">
              <img src="${qrImgUrl}" alt="QR DTE" />
            </div>
            <div class="qr-codes mono">
              <span class="code-lbl">Código de generación:</span>
              ${esc(codGen)}
              <span class="code-lbl">Número de control:</span>
              ${esc(numControl)}
              <span class="code-lbl">Sello de recepción:</span>
              ${esc(selloRec)}
            </div>
          </div>
        </div>

        ${
          isContingencyDoc
            ? `<div style="margin:0 0 10px 0;padding:7px 10px;border:1.5px dashed #d97706;background:#fffbeb;color:#92400e;border-radius:8px;font-size:9px;line-height:1.35;">
                <strong>⚠ DOCUMENTO EMITIDO EN CONTINGENCIA MH (MODELO DIFERIDO):</strong>
                Este documento se entrega sin Sello de Recepción por contingencia operativa${params.contingencyReason ? ` (${esc(params.contingencyReason)})` : ''}.
                Será transmitido al Ministerio de Hacienda con este mismo Código de Generación al restablecer el servicio (24h Evento + 72h DTE).
              </div>`
            : ''
        }

        <!-- EMISOR Y RECEPTOR -->
        <div class="cards-2">
          <div class="box-card">
            <div class="box-head">EMISOR</div>
            <div class="box-body">
              <div><strong>Razón social:</strong> ${esc(branding.razonSocial || branding.companyName)}</div>
              <div><strong>NIT / NRC:</strong> <span class="mono">${esc(branding.nit || '—')} · ${esc(branding.nrc || '—')}</span></div>
              <div><strong>Actividad econ.:</strong> ${esc(branding.actividadEconomica || (branding as any).giro || 'Comercio al por menor y mayor')}</div>
              <div><strong>Dirección:</strong> ${esc(branding.address || 'San Salvador, El Salvador')}</div>
              <div><strong>Tel.:</strong> ${esc(branding.phone || '—')} · <strong>Correo:</strong> ${esc(branding.email || '—')}</div>
            </div>
          </div>

          <div class="box-card">
            <div class="box-head">RECEPTOR</div>
            <div class="box-body">
              <div><strong>Razón social:</strong> ${esc(params.customerName || 'Consumidor Final')}</div>
              <div><strong>NIT / NRC:</strong> <span class="mono">${esc(params.customerNit || '00000000')} · ${esc(params.customerNrc || '—')}</span></div>
              <div><strong>Actividad econ.:</strong> ${esc(params.customerGiro || '—')}</div>
              <div><strong>Dirección:</strong> ${esc(params.customerAddress || '—')}</div>
              <div><strong>Tel.:</strong> ${esc(params.customerPhone || '—')} · <strong>Correo:</strong> ${esc(params.customerEmail || '—')}</div>
            </div>
          </div>
        </div>

        <!-- TABLA DE ÍTEMS LIMPIA (ESTILO VER. 3 SIMÉTRICO A NOTA DE CRÉDITO) -->
        <table class="items">
          <thead>
            <tr>
              <th style="width:32px;">N°</th>
              <th style="width:48px;">Cant.</th>
              <th style="width:88px;">Código</th>
              <th style="text-align:left;">Descripción</th>
              <th style="width:52px;">Unidad</th>
              <th style="width:82px;">Precio unit.</th>
              <th style="width:88px;">Gravadas</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>

        <!-- ZONA INFERIOR: OBSERVACIONES / CONDICIÓN / EXTENSIÓN + RESUMEN (USD) -->
        <div class="bottom-grid">
          <div class="left-stack">
            <div class="box-card">
              <div class="box-body">
                <div><strong>Observaciones:</strong></div>
                <div style="margin-top:2px;">${esc(obsLines || `CORRELATIVO INTERNO ${params.correlative} · SIN OBSERVACIONES ADICIONALES`)}</div>
              </div>
            </div>

            <div class="box-card">
              <div class="box-head">CONDICIÓN Y ENTREGA</div>
              <div class="box-body">
                <div>
                  <strong>Condición:</strong> ${isCreditSale ? `Crédito ${esc(creditDaysLabel)}` : 'Contado'} ·
                  <strong>Vendedor:</strong> ${esc(params.sellerName || 'Caja Principal')}
                </div>
                <div>
                  <strong>Forma de pago:</strong> ${esc(params.paymentMethod || 'Efectivo')} ($${netPayable.toFixed(2)})
                </div>
              </div>
            </div>

            <div class="box-card">
              <div class="box-head">EXTENSIÓN</div>
              <div class="box-body">
                <div><strong>Nombre entrega:</strong> ${esc(params.sellerName || branding.companyName)} · <strong>DUI:</strong> ____________________</div>
                <div style="margin-top:4px;"><strong>Nombre recibe:</strong> ${esc(isCreditSale ? params.customerName : '______________________')} · <strong>DUI:</strong> ____________________</div>
              </div>
            </div>
          </div>

          <div class="box-card">
            <div class="box-head">RESUMEN (USD)</div>
            <table class="resumen">
              <tr><td class="r-lbl">Subtotal gravado:</td><td class="r-val">$${gravadasTotal.toFixed(2)}</td></tr>
              <tr><td class="r-lbl">Ventas exentas / no sujetas:</td><td class="r-val">$0.00</td></tr>
              ${isCcf ? `<tr><td class="r-lbl">IVA (13%):</td><td class="r-val">$${ivaAmount.toFixed(2)}</td></tr>` : ''}
              ${retention > 0 ? `<tr><td class="r-lbl">IVA Retenido (1%):</td><td class="r-val">-$${retention.toFixed(2)}</td></tr>` : ''}
              <tr class="subtotal-row"><td class="r-lbl">Monto total de la operación:</td><td class="r-val">$${params.total.toFixed(2)}</td></tr>
              <tr class="grand-row">
                <td class="r-lbl">TOTAL A PAGAR (USD):</td>
                <td class="r-val">$${netPayable.toFixed(2)}</td>
              </tr>
            </table>
          </div>
        </div>
      </div>

      <!-- PIE CORPORATIVO -->
      <div class="footer-wrap">
        <div class="footer-bar"></div>
        <div class="letters-line">Valor en letras (USD): ${esc(amountToSpanishWords(netPayable))}</div>
        <div class="page-foot">ERP-NEXWAY · Documento Tributario Electrónico · Página 1 de 1</div>
      </div>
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

      <div class="footer-wrap">
        <div class="footer-bar"></div>
        <div class="letters-line">Valor en letras (USD): ${esc(amountToSpanishWordsGeneric(params.total))}</div>
        <div class="footer">${esc(branding.companyName)} — Orden de Compra generada desde ERP NEXWAY · Página 1 de 1</div>
      </div>
    </div>
  </body>
  </html>`;
}

/* ============================================================================
 * 4. REPORTE DE CUADRE DE CAJA OFICIAL (HOJA CARTA — ERP NEXWAY)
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
  const billKeys = ['100.00', '50.00', '20.00', '10.00', '5.00', '1.00'];
  const coinKeys = ['0.25', '0.10', '0.05', '0.01'];
  const denomKeys = [...billKeys, ...coinKeys];
  const combinedDenoms: Record<string, number> = {};
  const hasBaseDenoms = params.baseFloatDenominations && Object.values(params.baseFloatDenominations).some((v) => Number(v) > 0);
  const hasCashDenoms = params.denominations && Object.values(params.denominations).some((v) => Number(v) > 0);

  let totalDenomDist = 0;
  for (const key of denomKeys) {
    const qBase = hasBaseDenoms ? Number(params.baseFloatDenominations?.[key] || 0) : 0;
    const qCash = hasCashDenoms ? Number(params.denominations?.[key] || 0) : 0;
    combinedDenoms[key] = qBase + qCash;
    totalDenomDist += Number(((qBase + qCash) * parseFloat(key)).toFixed(2));
  }
  totalDenomDist = Number(totalDenomDist.toFixed(2));
  if (totalDenomDist === 0 && (params.baseFloat > 0 || params.physicalCash > 0)) {
    totalDenomDist = Number((params.baseFloat + params.physicalCash).toFixed(2));
  }

  const renderDenomChip = (key: string) => {
    const qty = combinedDenoms[key] || 0;
    const val = parseFloat(key);
    const sub = Number((qty * val).toFixed(2));
    const lbl = val >= 1 ? `$${val.toFixed(0)}` : `¢${Math.round(val * 100)}`;
    return `
      <div class="denom-row ${qty > 0 ? 'denom-active' : ''}">
        <span class="denom-tag">${lbl}</span>
        <span class="denom-qty">× ${qty}</span>
        <span class="denom-sub">$${sub.toFixed(2)}</span>
      </div>`;
  };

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
  const totalDetailDist = detailEntries.reduce((s, e) => s + Number(e.distribution || 0), 0);

  const classifyTag = (e: CashDeliveryEntry) => {
    const txt = `${e.concept} ${e.document}`.toUpperCase();
    if (txt.includes('GASTO') || txt.includes('EGRESO')) return { label: 'GASTO', cls: 'tag-rose' };
    if (txt.includes('POS') || txt.includes('TARJETA')) return { label: 'POS', cls: 'tag-sky' };
    if (txt.includes('TRANSFER') || txt.includes('BANCO') || txt.includes('DEPÓSITO')) return { label: 'BANCO', cls: 'tag-indigo' };
    return { label: 'ENTREGA', cls: 'tag-emerald' };
  };

  const detailRowsHtml = detailEntries
    .map((e) => {
      const t = classifyTag(e);
      return `
        <tr>
          <td><span class="tag ${t.cls}">${t.label}</span></td>
          <td>
            <div class="cell-main">${esc(e.concept)}</div>
            <div class="cell-sub">${esc(e.document)}</div>
          </td>
          <td class="num">${Number(e.bankOrExpense || 0) > 0 ? `$${Number(e.bankOrExpense).toFixed(2)}` : '—'}</td>
          <td class="num bold">$${Number(e.distribution || 0).toFixed(2)}</td>
        </tr>`;
    })
    .join('');

  const grandIncome = Number((params.baseFloat + totalVentaYRecup).toFixed(2));
  const grandDist = Number((params.baseFloat + totalDetailDist).toFixed(2));
  const cashPlusChecks = Number((totalCashIncome + totalCheckIncome).toFixed(2));
  const isBalanced = Math.abs(params.difference) < 0.01;
  const diffStatusText = isBalanced
    ? 'CUADRADO ($0.00)'
    : params.difference > 0
    ? `SOBRANTE +$${params.difference.toFixed(2)}`
    : `FALTANTE -$${Math.abs(params.difference).toFixed(2)}`;
  const accent = branding.accentColor || '#4f46e5';

  return `<!DOCTYPE html>
  <html lang="es">
  <head>
    <meta charset="utf-8" />
    <title>Cuadre de Caja - ${esc(params.stationName)}</title>
    <style>
      @page { size: letter portrait; margin: 9mm 10mm; }
      * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
      body { font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; font-size: 9.2px; line-height: 1.3; background: #fff; }
      .hero { background: linear-gradient(135deg, #0f172a 0%, #1e1b4b 65%, ${accent} 100%); color: #fff; border-radius: 14px; padding: 13px 16px; display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
      .hero-brand { font-size: 9px; text-transform: uppercase; letter-spacing: 1.2px; color: #c7d2fe; font-weight: 700; }
      .hero-title { font-size: 16px; font-weight: 900; letter-spacing: -0.2px; margin: 2px 0; }
      .hero-sub { font-size: 9.5px; color: #e2e8f0; display: flex; gap: 10px; align-items: center; }
      .hero-chip { background: rgba(255,255,255,0.14); border: 1px solid rgba(255,255,255,0.22); padding: 2px 8px; border-radius: 999px; font-weight: 700; font-size: 8.5px; }
      .status-pill { padding: 6px 12px; border-radius: 10px; font-weight: 900; font-size: 10px; letter-spacing: 0.3px; text-align: right; }
      .status-ok { background: #10b981; color: #fff; }
      .status-warn { background: #f59e0b; color: #0f172a; }
      .status-bad { background: #ef4444; color: #fff; }
      .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 10px; }
      .kpi { border: 1px solid #e2e8f0; border-radius: 11px; padding: 8px 10px; background: #f8fafc; border-top: 3px solid #6366f1; }
      .kpi.emerald { border-top-color: #10b981; background: #f0fdf4; }
      .kpi.sky { border-top-color: #0ea5e9; background: #f0f9ff; }
      .kpi.amber { border-top-color: #f59e0b; background: #fffbeb; }
      .kpi.rose { border-top-color: #ef4444; background: #fef2f2; }
      .kpi-lbl { font-size: 7.8px; text-transform: uppercase; font-weight: 800; color: #64748b; letter-spacing: 0.4px; }
      .kpi-val { font-family: ui-monospace, Consolas, monospace; font-size: 13.5px; font-weight: 900; color: #0f172a; margin-top: 2px; }
      .kpi-foot { font-size: 7.8px; color: #64748b; margin-top: 1px; }
      .bento { display: grid; grid-template-columns: 1fr 1.25fr; gap: 10px; margin-bottom: 10px; align-items: start; }
      .card { border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; background: #fff; margin-bottom: 9px; }
      .card:last-child { margin-bottom: 0; }
      .card-head { background: #f8fafc; border-bottom: 1px solid #e2e8f0; padding: 6px 10px; display: flex; justify-content: space-between; align-items: center; }
      .card-title { font-size: 8.8px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.5px; color: #1e293b; }
      .card-badge { font-family: ui-monospace, Consolas, monospace; font-size: 8.5px; font-weight: 800; background: #e0e7ff; color: #3730a3; padding: 1.5px 7px; border-radius: 999px; }
      .card-body { padding: 7px 10px; }
      table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
      th { font-size: 7.8px; text-transform: uppercase; color: #64748b; font-weight: 800; padding: 4px 5px; border-bottom: 1px solid #e2e8f0; text-align: left; }
      td { padding: 3.5px 5px; border-bottom: 1px solid #f1f5f9; font-size: 8.6px; vertical-align: middle; }
      tr:last-child td { border-bottom: none; }
      .num { text-align: right; font-family: ui-monospace, Consolas, monospace; }
      .bold { font-weight: 800; }
      .dot { display: inline-block; width: 7px; height: 7px; border-radius: 999px; margin-right: 5px; }
      .cell-main { font-weight: 700; color: #0f172a; font-size: 8.5px; }
      .cell-sub { font-size: 7.5px; color: #64748b; }
      .tag { display: inline-block; font-size: 7px; font-weight: 800; padding: 1.5px 5px; border-radius: 6px; letter-spacing: 0.3px; }
      .tag-emerald { background: #dcfce7; color: #166534; }
      .tag-indigo { background: #e0e7ff; color: #3730a3; }
      .tag-sky { background: #e0f2fe; color: #075985; }
      .tag-rose { background: #fee2e2; color: #991b1b; }
      .denom-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
      .denom-col-lbl { font-size: 7.5px; font-weight: 800; text-transform: uppercase; color: #64748b; margin-bottom: 3px; }
      .denom-row { display: flex; justify-content: space-between; align-items: center; padding: 2.5px 6px; border-radius: 6px; background: #f8fafc; margin-bottom: 2.5px; font-family: ui-monospace, Consolas, monospace; font-size: 8.3px; color: #64748b; }
      .denom-active { background: #ecfdf5; color: #065f46; font-weight: 800; border: 1px solid #a7f3d0; }
      .denom-tag { font-weight: 900; min-width: 28px; }
      .denom-qty { font-size: 8px; }
      .denom-sub { font-weight: 800; }
      .summary-strip { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 11px; padding: 8px 12px; display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; margin-bottom: 10px; }
      .sum-item-lbl { font-size: 7.5px; font-weight: 800; text-transform: uppercase; color: #64748b; }
      .sum-item-val { font-family: ui-monospace, Consolas, monospace; font-size: 10.5px; font-weight: 900; color: #0f172a; margin-top: 1px; }
      .notes-box { background: #fffbeb; border: 1px solid #fde68a; color: #92400e; border-radius: 10px; padding: 6px 10px; font-size: 8.5px; margin-bottom: 10px; }
      .sig-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; page-break-inside: avoid; }
      .sig-card { border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 14px 8px 14px; background: #f8fafc; }
      .sig-space { height: 26px; border-bottom: 1px dashed #94a3b8; margin-bottom: 5px; }
      .sig-role { font-size: 8.5px; font-weight: 900; color: #0f172a; text-transform: uppercase; }
      .sig-name { font-size: 8.5px; color: #475569; }
      .footer { margin-top: 8px; display: flex; justify-content: space-between; font-size: 7.8px; color: #94a3b8; }
    </style>
  </head>
  <body>
    <div class="hero">
      <div>
        <div class="hero-brand">${esc(branding.companyName)} · ERP NEXWAY</div>
        <div class="hero-title">Reporte Ejecutivo de Cuadre de Caja</div>
        <div class="hero-sub">
          <span class="hero-chip">Estación: ${esc(params.stationName)}</span>
          <span>Período: <strong>${esc(displayDate)}</strong>${displayDateTo !== displayDate ? ` al <strong>${esc(displayDateTo)}</strong>` : ''}</span>
        </div>
      </div>
      <div>
        <div class="status-pill ${isBalanced ? 'status-ok' : params.difference > 0 ? 'status-warn' : 'status-bad'}">${diffStatusText}</div>
        <div style="font-size:7.8px;color:#cbd5e1;text-align:right;margin-top:4px;">Emitido: ${esc(new Date().toLocaleString('es-SV'))}</div>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi">
        <div class="kpi-lbl">1. Saldo Inicial (Fondo)</div>
        <div class="kpi-val">$${params.baseFloat.toFixed(2)}</div>
        <div class="kpi-foot">Fondo base de apertura</div>
      </div>
      <div class="kpi sky">
        <div class="kpi-lbl">2. Venta + Recuperación</div>
        <div class="kpi-val">$${totalVentaYRecup.toFixed(2)}</div>
        <div class="kpi-foot">Total ingresos cobrados</div>
      </div>
      <div class="kpi emerald">
        <div class="kpi-lbl">Efectivo + Cheques Caja</div>
        <div class="kpi-val">$${cashPlusChecks.toFixed(2)}</div>
        <div class="kpi-foot">Físico contado: $${totalDenomDist.toFixed(2)}</div>
      </div>
      <div class="kpi ${isBalanced ? 'emerald' : params.difference > 0 ? 'amber' : 'rose'}">
        <div class="kpi-lbl">Bancos / Entregas</div>
        <div class="kpi-val">$${totalDetailBanks.toFixed(2)}</div>
        <div class="kpi-foot">Distribución total: $${grandDist.toFixed(2)}</div>
      </div>
    </div>

    <div class="bento">
      <!-- COLUMNA IZQUIERDA -->
      <div>
        <div class="card">
          <div class="card-head">
            <span class="card-title">Ingresos por Medio de Pago</span>
            <span class="card-badge">$${totalVentaYRecup.toFixed(2)}</span>
          </div>
          <div class="card-body" style="padding:4px 8px;">
            <table>
              <tbody>
                <tr>
                  <td><span class="dot" style="background:#10b981;"></span><strong>Efectivo</strong>${(params.recoveryCash || 0) > 0 ? `<div class="cell-sub">Ventas $${params.salesCash.toFixed(2)} + Abonos $${(params.recoveryCash || 0).toFixed(2)}</div>` : ''}</td>
                  <td class="num bold">$${totalCashIncome.toFixed(2)}</td>
                </tr>
                <tr>
                  <td><span class="dot" style="background:#0ea5e9;"></span><strong>Tarjeta (POS)</strong>${(params.recoveryCard || 0) > 0 ? `<div class="cell-sub">Ventas $${params.salesCard.toFixed(2)} + Abonos $${(params.recoveryCard || 0).toFixed(2)}</div>` : ''}</td>
                  <td class="num bold">$${totalCardIncome.toFixed(2)}</td>
                </tr>
                <tr>
                  <td><span class="dot" style="background:#6366f1;"></span><strong>Transferencia Bancaria</strong>${(params.recoveryTransfer || 0) > 0 ? `<div class="cell-sub">Ventas $${params.salesTransfer.toFixed(2)} + Abonos $${(params.recoveryTransfer || 0).toFixed(2)}</div>` : ''}</td>
                  <td class="num bold">$${totalTransferIncome.toFixed(2)}</td>
                </tr>
                <tr>
                  <td><span class="dot" style="background:#f59e0b;"></span><strong>Cheque / Anticipo</strong></td>
                  <td class="num">$${totalCheckIncome.toFixed(2)}</td>
                </tr>
                <tr>
                  <td><span class="dot" style="background:#94a3b8;"></span>Autoconsumo / Cortesía</td>
                  <td class="num">$${totalAutoCort.toFixed(2)}</td>
                </tr>
                <tr style="background:#f8fafc;">
                  <td style="color:#475569;">Ventas al Crédito (CxC — No entra a caja)</td>
                  <td class="num" style="color:#475569;">$${params.salesCredit.toFixed(2)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <span class="card-title">Arqueo Físico (Billetes y Monedas)</span>
            <span class="card-badge">$${totalDenomDist.toFixed(2)}</span>
          </div>
          <div class="card-body">
            <div class="denom-cols">
              <div>
                <div class="denom-col-lbl">Billetes</div>
                ${billKeys.map(renderDenomChip).join('')}
              </div>
              <div>
                <div class="denom-col-lbl">Monedas</div>
                ${coinKeys.map(renderDenomChip).join('')}
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- COLUMNA DERECHA -->
      <div>
        <div class="card">
          <div class="card-head">
            <span class="card-title">Entregas, Remesas, Vouchers POS y Gastos</span>
            <span class="card-badge">${detailEntries.length} mov · $${totalDetailDist.toFixed(2)}</span>
          </div>
          <div class="card-body" style="padding:4px 8px;">
            <table>
              <thead>
                <tr>
                  <th style="width:54px;">Tipo</th>
                  <th>Concepto / Referencia</th>
                  <th class="num" style="width:68px;">Bancos/Egr.</th>
                  <th class="num" style="width:68px;">Distribución</th>
                </tr>
              </thead>
              <tbody>
                ${detailRowsHtml || '<tr><td colspan="4" style="text-align:center;padding:14px;color:#94a3b8;">Sin remesas ni vouchers detallados en este turno.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>

    <div class="summary-strip">
      <div>
        <div class="sum-item-lbl">Total Ingreso (Fondo+Vta)</div>
        <div class="sum-item-val">$${grandIncome.toFixed(2)}</div>
      </div>
      <div>
        <div class="sum-item-lbl">Total Distribución</div>
        <div class="sum-item-val">$${grandDist.toFixed(2)}</div>
      </div>
      <div>
        <div class="sum-item-lbl">Gastos Caja Menor</div>
        <div class="sum-item-val" style="color:#dc2626;">-$${params.expensesTotal.toFixed(2)}</div>
      </div>
      <div>
        <div class="sum-item-lbl">Efectivo + Cheques</div>
        <div class="sum-item-val" style="color:#059669;">$${cashPlusChecks.toFixed(2)}</div>
      </div>
      <div>
        <div class="sum-item-lbl">Sobrante / Faltante</div>
        <div class="sum-item-val" style="color:${isBalanced ? '#059669' : '#dc2626'};">${params.difference >= 0 ? '+' : '-'}$${Math.abs(params.difference).toFixed(2)}</div>
      </div>
    </div>

    ${params.notes ? `<div class="notes-box"><strong>Observaciones / Justificación:</strong> ${esc(params.notes)}</div>` : ''}

    <div class="sig-grid">
      <div class="sig-card">
        <div class="sig-space"></div>
        <div class="sig-role">Cajero Responsable</div>
        <div class="sig-name">${esc(params.outgoingCashier)}</div>
      </div>
      <div class="sig-card">
        <div class="sig-space"></div>
        <div class="sig-role">Contador / Auditoría</div>
        <div class="sig-name">${esc(params.incomingCashier || 'Revisión y Visto Bueno')}</div>
      </div>
    </div>

    <div class="footer">
      <span>${esc(branding.companyName)} · Sistema ERP NEXWAY</span>
      <span>Caja: ${esc(params.stationName)} · Documento oficial de auditoría</span>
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

  const renderSection = (title: string, labelShort: string, badgeCls: string, list: TaxTypeDocumentRow[]) => {
    if (list.length === 0) return '';
    const st = sumGroup(list);
    const bodyHtml = list
      .map(
        (r) => `
        <tr class="${r.isNull ? 'null-row' : ''}">
          <td class="cust">${esc(r.customerName)}</td>
          <td class="mono muted">${esc(r.nrcOrNit || '—')}</td>
          <td class="ctr muted">${esc(r.dateStr)}</td>
          <td class="mono bold">${esc(r.documentNumber)}</td>
          <td class="num">${r.isNull ? '0.00' : r.neto.toFixed(2)}</td>
          <td class="num">${r.isNull ? '0.00' : r.impuesto.toFixed(2)}</td>
          <td class="num muted">${r.isNull ? '0.00' : r.exento.toFixed(2)}</td>
          <td class="num muted">${r.isNull ? '0.00' : r.noSujeto.toFixed(2)}</td>
          <td class="num muted">${r.isNull ? '0.00' : r.percRet.toFixed(2)}</td>
          <td class="num bold">${r.isNull ? '0.00' : r.total.toFixed(2)}</td>
          <td class="num ${r.credito > 0 ? 'amber bold' : 'muted'}">${r.isNull ? '0.00' : r.credito.toFixed(2)}</td>
          <td class="num ${r.efectivo > 0 ? 'emerald bold' : 'muted'}">${r.isNull ? '0.00' : r.efectivo.toFixed(2)}</td>
          <td class="num ${r.tarjetaTransferencia > 0 ? 'indigo bold' : 'muted'}">${r.isNull ? '0.00' : r.tarjetaTransferencia.toFixed(2)}</td>
          <td class="num muted">${r.isNull ? '0.00' : r.cheque.toFixed(2)}</td>
          <td class="ctr">${r.isNull ? '<span class="chip-null">NULA</span>' : ''}</td>
        </tr>`
      )
      .join('');

    return `
      <tr class="group-title">
        <td colspan="15">
          <div class="group-bar">
            <span class="sec-pill ${badgeCls}">${esc(title)}</span>
            <span class="group-meta">Rango: <strong class="mono">${esc(st.firstDoc)}</strong> → <strong class="mono">${esc(st.lastDoc)}</strong> · <strong>${st.count}</strong> doc(s) · Nulos: <strong>${st.nullCount}</strong></span>
          </div>
        </td>
      </tr>
      ${bodyHtml}
      <tr class="group-subtotal">
        <td colspan="4"><strong>Subtotal ${esc(labelShort)} (${st.count} líneas)</strong></td>
        <td class="num bold">${st.neto.toFixed(2)}</td>
        <td class="num bold">${st.impuesto.toFixed(2)}</td>
        <td class="num">${st.exento.toFixed(2)}</td>
        <td class="num">${st.noSujeto.toFixed(2)}</td>
        <td class="num">${st.percRet.toFixed(2)}</td>
        <td class="num bold">$${st.total.toFixed(2)}</td>
        <td class="num bold">${st.credito.toFixed(2)}</td>
        <td class="num bold emerald">${st.efectivo.toFixed(2)}</td>
        <td class="num bold indigo">${st.tarjetaTransferencia.toFixed(2)}</td>
        <td class="num">${st.cheque.toFixed(2)}</td>
        <td></td>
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
  const accent = branding.accentColor || '#4f46e5';

  return `<!DOCTYPE html>
  <html lang="es">
  <head>
    <meta charset="utf-8" />
    <title>Listado Fiscal de Facturas (${dFrom} al ${dTo})</title>
    <style>
      @page { size: letter landscape; margin: 8mm 9mm; }
      * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
      body { font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; font-size: 8.3px; line-height: 1.25; }
      .hero { background: linear-gradient(135deg, #0f172a 0%, #1e293b 65%, ${accent} 100%); color: #fff; border-radius: 12px; padding: 10px 14px; display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
      .hero-brand { font-size: 8px; text-transform: uppercase; letter-spacing: 1px; color: #c7d2fe; font-weight: 700; }
      .hero-title { font-size: 14px; font-weight: 900; margin-top: 1px; }
      .hero-right { text-align: right; font-size: 8.3px; color: #e2e8f0; }
      .hero-pill { display: inline-block; background: rgba(255,255,255,0.16); border: 1px solid rgba(255,255,255,0.22); border-radius: 999px; padding: 2px 9px; font-weight: 800; font-size: 8.5px; margin-bottom: 2px; }
      .kpi-strip { display: grid; grid-template-columns: repeat(5, 1fr); gap: 7px; margin-bottom: 9px; }
      .kpi { border: 1px solid #e2e8f0; border-radius: 9px; padding: 6px 9px; background: #f8fafc; border-left: 3px solid #6366f1; }
      .kpi.emerald { border-left-color: #10b981; background: #ecfdf5; }
      .kpi.sky { border-left-color: #0ea5e9; background: #f0f9ff; }
      .kpi.amber { border-left-color: #f59e0b; background: #fffbeb; }
      .kpi-lbl { font-size: 7.2px; font-weight: 800; text-transform: uppercase; color: #64748b; letter-spacing: 0.4px; }
      .kpi-val { font-family: ui-monospace, Consolas, monospace; font-size: 12px; font-weight: 900; color: #0f172a; margin-top: 1px; }
      .table-card { border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden; margin-bottom: 10px; }
      table.list { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
      table.list thead th { background: #0f172a; color: #f8fafc; padding: 4.5px 4px; font-size: 7.6px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.3px; text-align: left; }
      table.list thead th.num, td.num { text-align: right; font-family: ui-monospace, Consolas, monospace; }
      table.list thead th.ctr, td.ctr { text-align: center; }
      table.list tbody td { padding: 2.5px 4px; border-bottom: 1px solid #f1f5f9; white-space: nowrap; }
      table.list tbody tr:nth-child(even) td { background: #fafbfd; }
      td.cust { max-width: 155px; overflow: hidden; text-overflow: ellipsis; font-weight: 600; }
      .mono { font-family: ui-monospace, Consolas, monospace; }
      .bold { font-weight: 800; }
      .muted { color: #64748b; }
      .emerald { color: #059669; }
      .indigo { color: #4338ca; }
      .amber { color: #b45309; }
      .null-row td { color: #94a3b8; text-decoration: line-through; background: #fef2f2 !important; }
      .chip-null { background: #fee2e2; color: #991b1b; font-size: 6.8px; font-weight: 900; padding: 1px 4px; border-radius: 4px; }
      .group-title td { background: #f1f5f9 !important; padding: 4px 6px !important; border-top: 1px solid #cbd5e1; border-bottom: 1px solid #cbd5e1; }
      .group-bar { display: flex; justify-content: space-between; align-items: center; }
      .sec-pill { font-size: 7.8px; font-weight: 900; padding: 2px 8px; border-radius: 999px; letter-spacing: 0.3px; }
      .pill-abono { background: #d1fae5; color: #065f46; }
      .pill-ccf { background: #e0e7ff; color: #3730a3; }
      .pill-cf { background: #e0f2fe; color: #075985; }
      .pill-nc { background: #ffe4e6; color: #9f1239; }
      .group-meta { font-size: 7.6px; color: #475569; }
      .group-subtotal td { background: #eef2ff !important; border-top: 1px solid #c7d2fe; border-bottom: 1.5px solid #cbd5e1; padding: 3.5px 4px !important; font-size: 8.2px; }
      .summary-wrap { page-break-inside: avoid; border: 1px solid #cbd5e1; border-radius: 11px; overflow: hidden; }
      .summary-head { background: #0f172a; color: #fff; padding: 6px 12px; display: flex; justify-content: space-between; align-items: center; }
      .summary-head-title { font-size: 9.5px; font-weight: 900; letter-spacing: 0.6px; text-transform: uppercase; }
      .caja-pill { background: #10b981; color: #fff; font-family: ui-monospace, Consolas, monospace; font-size: 10px; font-weight: 900; padding: 3px 10px; border-radius: 999px; }
      table.summary { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
      table.summary th { background: #f8fafc; border-bottom: 1px solid #e2e8f0; padding: 4px 5px; font-size: 7.5px; text-transform: uppercase; color: #475569; text-align: right; }
      table.summary th:first-child { text-align: left; }
      table.summary td { padding: 3.5px 5px; font-size: 8.3px; border-bottom: 1px solid #f1f5f9; }
      .sum-line td { background: #f8fafc; font-weight: 800; border-top: 1px solid #cbd5e1; }
      .sum-grand td { background: #eef2ff; font-weight: 900; font-size: 8.8px; border-top: 1.5px solid #6366f1; }
      .footer-bar { margin-top: 7px; display: flex; justify-content: space-between; font-size: 7.6px; color: #94a3b8; }
    </style>
  </head>
  <body>
    <div class="hero">
      <div>
        <div class="hero-brand">${esc(branding.companyName)} · ERP NEXWAY</div>
        <div class="hero-title">Listado Fiscal de Facturas y Recuperación</div>
      </div>
      <div class="hero-right">
        <div class="hero-pill">${esc(dFrom)} al ${esc(dTo)} · ${esc(stationName)}</div>
        <div>Expresado en Dólares (USD) · ${rows.length} movimientos</div>
      </div>
    </div>

    <div class="kpi-strip">
      <div class="kpi sky">
        <div class="kpi-lbl">Ventas Netas (CCF + CF)</div>
        <div class="kpi-val">$${totalVentasTotal.toFixed(2)}</div>
      </div>
      <div class="kpi">
        <div class="kpi-lbl">IVA Débito Fiscal</div>
        <div class="kpi-val">$${totalVentasIva.toFixed(2)}</div>
      </div>
      <div class="kpi emerald">
        <div class="kpi-lbl">Recuperación (Abonos)</div>
        <div class="kpi-val">$${stAbono.total.toFixed(2)}</div>
      </div>
      <div class="kpi amber">
        <div class="kpi-lbl">Ventas al Crédito</div>
        <div class="kpi-val">$${grandCredito.toFixed(2)}</div>
      </div>
      <div class="kpi emerald">
        <div class="kpi-lbl">Total en Caja (Efec+Chq)</div>
        <div class="kpi-val" style="color:#047857;">$${totalEnCaja.toFixed(2)}</div>
      </div>
    </div>

    <div class="table-card">
      <table class="list">
        <thead>
          <tr>
            <th>Cliente</th>
            <th>Registro</th>
            <th class="ctr">Fecha</th>
            <th>Documento</th>
            <th class="num">Neto</th>
            <th class="num">IVA</th>
            <th class="num">Exento</th>
            <th class="num">No Suj.</th>
            <th class="num">Perc/Ret</th>
            <th class="num">TOTAL</th>
            <th class="num">Crédito</th>
            <th class="num">Efectivo</th>
            <th class="num">Tarj/Transf</th>
            <th class="num">Cheque</th>
            <th class="ctr">Est.</th>
          </tr>
        </thead>
        <tbody>
          ${renderSection(`Abonos / Recuperación · ${stationName}`, 'Abonos', 'pill-abono', abonos)}
          ${renderSection(`Comprobantes Crédito Fiscal (CCF) · ${stationName}`, 'CCF', 'pill-ccf', ccfs)}
          ${renderSection(`Facturas Consumidor Final (CF) · ${stationName}`, 'Factura CF', 'pill-cf', cfs)}
          ${renderSection(`Notas de Crédito / Devoluciones · ${stationName}`, 'NC / Dev.', 'pill-nc', ncs)}
          ${rows.length === 0 ? '<tr><td colspan="15" class="ctr" style="padding:18px;color:#94a3b8;">No existen documentos registrados en el rango de fechas seleccionado.</td></tr>' : ''}
        </tbody>
      </table>
    </div>

    <div class="summary-wrap">
      <div class="summary-head">
        <span class="summary-head-title">Cuadro Resumen Consolidado</span>
        <span class="caja-pill">TOTAL EN CAJA (EFECTIVO + CHEQUES): $${totalEnCaja.toFixed(2)}</span>
      </div>
      <table class="summary">
        <thead>
          <tr>
            <th style="width:22%;">Concepto</th>
            <th class="num">Valor Afecto</th>
            <th class="num">IVA</th>
            <th class="num">Exento</th>
            <th class="num">No Suj.</th>
            <th class="num">Perc/Ret</th>
            <th class="num">TOTAL</th>
            <th class="num">Crédito</th>
            <th class="num">Efectivo</th>
            <th class="num">Tarj./Transf.</th>
            <th class="num">Cheque</th>
            <th class="ctr">Nulos</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><strong>(-) Devoluciones, Notas de Crédito y Anulaciones</strong></td>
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
            <td><strong>Ventas Brutas (CCF + CF)</strong></td>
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
            <td class="num">$${totalVentasTotal.toFixed(2)}</td>
            <td class="num">${totalVentasCred.toFixed(2)}</td>
            <td class="num emerald">${totalVentasEfec.toFixed(2)}</td>
            <td class="num indigo">${totalVentasTarj.toFixed(2)}</td>
            <td class="num">${totalVentasChq.toFixed(2)}</td>
            <td class="ctr">${stSales.nullCount}</td>
          </tr>
          <tr>
            <td><strong>+ Recuperación de Cartera (Abonos)</strong></td>
            <td class="num">${stAbono.neto.toFixed(2)}</td>
            <td class="num">${stAbono.impuesto.toFixed(2)}</td>
            <td class="num">${stAbono.exento.toFixed(2)}</td>
            <td class="num">${stAbono.noSujeto.toFixed(2)}</td>
            <td class="num">${stAbono.percRet.toFixed(2)}</td>
            <td class="num bold">${stAbono.total.toFixed(2)}</td>
            <td class="num">${stAbono.credito.toFixed(2)}</td>
            <td class="num emerald">${stAbono.efectivo.toFixed(2)}</td>
            <td class="num indigo">${stAbono.tarjetaTransferencia.toFixed(2)}</td>
            <td class="num">${stAbono.cheque.toFixed(2)}</td>
            <td class="ctr">${stAbono.nullCount}</td>
          </tr>
          <tr class="sum-grand">
            <td>= TOTAL GENERAL DEL PERÍODO</td>
            <td colspan="5"></td>
            <td class="num">$${grandTotal.toFixed(2)}</td>
            <td class="num amber">$${grandCredito.toFixed(2)}</td>
            <td class="num emerald">$${grandEfectivo.toFixed(2)}</td>
            <td class="num indigo">$${grandTarjTrans.toFixed(2)}</td>
            <td class="num">$${grandCheque.toFixed(2)}</td>
            <td></td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="footer-bar">
      <span>ERP NEXWAY · ${esc(branding.companyName)} — Reporte Fiscal de Ventas y Recuperación</span>
      <span>Emitido: ${esc(printedAt)}</span>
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
      ? `Auxiliar Cronológico · ${esc(fmtSlash(dateFromIso))} al ${esc(fmtSlash(dateToIso))}`
      : `Saldos Pendientes y Antigüedad · Corte al ${esc(cutoffDateDisplay)}`;
  const heroSaldo = mode === 'GLOBAL' ? totalBalance : agingTotal;
  const overdueTotal = Number((aging.d30 + aging.d60 + aging.d90 + aging.d120 + aging.dOver120).toFixed(2));
  const accent = branding.accentColor || '#4f46e5';

  return `<!DOCTYPE html>
  <html lang="es">
  <head>
    <meta charset="utf-8" />
    <title>Estado de Cuenta - ${esc(params.customerName)}</title>
    <style>
      @page { size: letter portrait; margin: 9mm 10mm; }
      * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
      body { font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; font-size: 9.2px; line-height: 1.3; background: #fff; }
      .hero { background: linear-gradient(135deg, #0f172a 0%, #1e1b4b 60%, ${accent} 100%); color: #fff; border-radius: 14px; padding: 14px 16px; display: flex; justify-content: space-between; align-items: center; gap: 14px; margin-bottom: 10px; }
      .hero-eyebrow { font-size: 8px; text-transform: uppercase; letter-spacing: 1.2px; color: #c7d2fe; font-weight: 800; }
      .hero-client { font-size: 16px; font-weight: 900; letter-spacing: -0.2px; margin: 3px 0; }
      .hero-sub { font-size: 8.8px; color: #e2e8f0; }
      .hero-badges { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 6px; }
      .h-chip { background: rgba(255,255,255,0.14); border: 1px solid rgba(255,255,255,0.2); border-radius: 999px; padding: 1.5px 8px; font-size: 7.8px; font-weight: 700; color: #f8fafc; }
      .hero-balance { background: rgba(255,255,255,0.12); border: 1px solid rgba(255,255,255,0.24); border-radius: 12px; padding: 10px 14px; text-align: right; min-width: 170px; }
      .hb-lbl { font-size: 7.8px; text-transform: uppercase; letter-spacing: 0.7px; color: #c7d2fe; font-weight: 800; }
      .hb-val { font-family: ui-monospace, Consolas, monospace; font-size: 20px; font-weight: 900; color: #fff; margin: 2px 0; }
      .hb-status { display: inline-block; font-size: 7.5px; font-weight: 900; padding: 2px 7px; border-radius: 999px; }
      .hb-ok { background: #10b981; color: #fff; }
      .hb-late { background: #f43f5e; color: #fff; }
      .kpi-row { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 10px; }
      .kpi-card { border: 1px solid #e2e8f0; border-radius: 10px; padding: 7px 10px; background: #f8fafc; border-left: 3px solid #6366f1; }
      .kpi-card.green-b { border-left-color: #10b981; background: #f0fdf4; }
      .kpi-card.red-b { border-left-color: #ef4444; background: #fef2f2; }
      .kpi-card.sky-b { border-left-color: #0ea5e9; background: #f0f9ff; }
      .kpi-lbl { font-size: 7.5px; text-transform: uppercase; font-weight: 800; color: #64748b; letter-spacing: 0.3px; }
      .kpi-val { font-family: ui-monospace, Consolas, monospace; font-size: 13px; font-weight: 900; margin-top: 2px; color: #0f172a; }
      .table-shell { border: 1px solid #e2e8f0; border-radius: 11px; overflow: hidden; margin-bottom: 11px; }
      table.ledger { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
      table.ledger thead th { background: #0f172a; color: #f8fafc; padding: 5.5px 6px; font-size: 7.8px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.4px; text-align: left; }
      table.ledger td { padding: 4px 6px; border-bottom: 1px solid #f1f5f9; font-size: 8.6px; }
      table.ledger tbody tr:nth-child(even) td { background: #fafbfd; }
      .num { text-align: right; font-family: ui-monospace, Consolas, monospace; }
      .ctr { text-align: center; }
      .mono { font-family: ui-monospace, Consolas, monospace; }
      .bold { font-weight: 800; }
      .green { color: #059669; }
      .red { color: #dc2626; }
      .initial-row td { background: #eef2ff !important; border-bottom: 1px solid #c7d2fe; font-weight: 700; }
      .abono-row td { background: #ecfdf5 !important; }
      .totals-row td { background: #eef2ff !important; border-top: 1.5px solid #6366f1; font-weight: 900; font-size: 9.2px; padding: 6px; color: #0f172a; }
      .pill { display: inline-block; padding: 2px 7px; border-radius: 999px; font-size: 7.2px; font-weight: 900; }
      .pill-ok { background: #dcfce7; color: #166534; }
      .pill-normal { background: #e0f2fe; color: #075985; }
      .pill-late { background: #ffe4e6; color: #be123c; }
      .aging-wrap { page-break-inside: avoid; margin-bottom: 12px; }
      .aging-header { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 5px; }
      .aging-title { font-size: 9px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.5px; color: #1e293b; }
      .aging-sub { font-size: 7.8px; color: #64748b; }
      .aging-cards { display: grid; grid-template-columns: repeat(6, 1fr); gap: 6px; margin-bottom: 6px; }
      .ag-card { border: 1px solid #e2e8f0; border-radius: 9px; padding: 6px 7px; background: #fff; border-top: 3px solid #cbd5e1; text-align: right; }
      .ag-c0 { border-top-color: #10b981; background: #f0fdf4; }
      .ag-c1 { border-top-color: #f59e0b; }
      .ag-c2 { border-top-color: #f97316; }
      .ag-c3 { border-top-color: #ef4444; }
      .ag-c4 { border-top-color: #dc2626; }
      .ag-c5 { border-top-color: #991b1b; }
      .ag-head { font-size: 7.4px; font-weight: 800; text-transform: uppercase; color: #64748b; }
      .ag-amt { font-family: ui-monospace, Consolas, monospace; font-size: 10px; font-weight: 900; color: #0f172a; margin-top: 2px; }
      .ag-pct { font-family: ui-monospace, Consolas, monospace; font-size: 7.5px; color: #64748b; margin-top: 1px; }
      .aging-bar { display: flex; height: 6px; width: 100%; border-radius: 999px; overflow: hidden; background: #e2e8f0; }
      .sig-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; page-break-inside: avoid; margin-top: 14px; }
      .sig-card { border: 1px solid #e2e8f0; border-radius: 10px; padding: 8px 12px; background: #f8fafc; }
      .sig-space { height: 24px; border-bottom: 1px dashed #94a3b8; margin-bottom: 4px; }
      .sig-lbl { font-size: 8px; font-weight: 800; color: #1e293b; text-transform: uppercase; }
      .sig-sub { font-size: 7.8px; color: #64748b; }
      .footer { margin-top: 10px; display: flex; justify-content: space-between; font-size: 7.6px; color: #94a3b8; }
    </style>
  </head>
  <body>
    <div class="hero">
      <div style="min-width:0;flex:1;">
        <div class="hero-eyebrow">${esc(branding.companyName)} · ESTADO DE CUENTA</div>
        <div class="hero-client">${esc(params.customerName)}</div>
        <div class="hero-sub">${titleLine}</div>
        <div class="hero-badges">
          <span class="h-chip">ID/NRC: ${esc(clientCodeOrNrc)}</span>
          ${params.customerNit ? `<span class="h-chip">NIT: ${esc(params.customerNit)}</span>` : ''}
          ${params.customerPhone ? `<span class="h-chip">Tel: ${esc(params.customerPhone)}</span>` : ''}
          <span class="h-chip">Plazo: ${params.creditDays || 30} días</span>
          ${params.customerAddress ? `<span class="h-chip">${esc(params.customerAddress.slice(0, 48))}</span>` : ''}
        </div>
      </div>
      <div class="hero-balance">
        <div class="hb-lbl">Saldo Pendiente Actual</div>
        <div class="hb-val">$${heroSaldo.toFixed(2)}</div>
        <span class="hb-status ${overdueTotal > 0 ? 'hb-late' : 'hb-ok'}">
          ${overdueTotal > 0 ? `Vencido: $${overdueTotal.toFixed(2)}` : '✓ Crédito al Día'}
        </span>
      </div>
    </div>

    <div class="kpi-row">
      <div class="kpi-card">
        <div class="kpi-lbl">${mode === 'DESGLOSADO' ? 'Total Cargos' : 'Facturado Pendiente'}</div>
        <div class="kpi-val">$${totalBilled.toFixed(2)}</div>
      </div>
      <div class="kpi-card green-b">
        <div class="kpi-lbl">Total Abonado</div>
        <div class="kpi-val green">$${totalPaid.toFixed(2)}</div>
      </div>
      <div class="kpi-card sky-b">
        <div class="kpi-lbl">Saldo Vigente</div>
        <div class="kpi-val">$${aging.normal.toFixed(2)}</div>
      </div>
      <div class="kpi-card ${overdueTotal > 0 ? 'red-b' : 'green-b'}">
        <div class="kpi-lbl">Saldo en Mora</div>
        <div class="kpi-val ${overdueTotal > 0 ? 'red' : 'green'}">$${overdueTotal.toFixed(2)}</div>
      </div>
    </div>

    <div class="table-shell">
      ${mainTableHtml}
    </div>

    <div class="aging-wrap">
      <div class="aging-header">
        <span class="aging-title">Antigüedad de Saldos por Vencimiento</span>
        <span class="aging-sub">Total cartera abierta: <strong>$${agingTotal.toFixed(2)}</strong> (100%)</span>
      </div>
      <div class="aging-cards">
        <div class="ag-card ag-c0">
          <div class="ag-head" style="color:#059669;">Normal</div>
          <div class="ag-amt">$${aging.normal.toFixed(2)}</div>
          <div class="ag-pct">${pct(aging.normal)}%</div>
        </div>
        <div class="ag-card ag-c1">
          <div class="ag-head" style="color:#b45309;">1–30 días</div>
          <div class="ag-amt">$${aging.d30.toFixed(2)}</div>
          <div class="ag-pct">${pct(aging.d30)}%</div>
        </div>
        <div class="ag-card ag-c2">
          <div class="ag-head" style="color:#c2410c;">31–60 días</div>
          <div class="ag-amt">$${aging.d60.toFixed(2)}</div>
          <div class="ag-pct">${pct(aging.d60)}%</div>
        </div>
        <div class="ag-card ag-c3">
          <div class="ag-head" style="color:#dc2626;">61–90 días</div>
          <div class="ag-amt">$${aging.d90.toFixed(2)}</div>
          <div class="ag-pct">${pct(aging.d90)}%</div>
        </div>
        <div class="ag-card ag-c4">
          <div class="ag-head" style="color:#b91c1c;">91–120 días</div>
          <div class="ag-amt">$${aging.d120.toFixed(2)}</div>
          <div class="ag-pct">${pct(aging.d120)}%</div>
        </div>
        <div class="ag-card ag-c5">
          <div class="ag-head" style="color:#7f1d1d;">+120 días</div>
          <div class="ag-amt">$${aging.dOver120.toFixed(2)}</div>
          <div class="ag-pct">${pct(aging.dOver120)}%</div>
        </div>
      </div>
      <div class="aging-bar">
        <div style="width:${pctNormalNum.toFixed(1)}%;background:#10b981;"></div>
        <div style="width:${pctMidNum.toFixed(1)}%;background:#f59e0b;"></div>
        <div style="width:${pctHighNum.toFixed(1)}%;background:#ef4444;"></div>
      </div>
    </div>

    <div class="sig-grid">
      <div class="sig-card">
        <div class="sig-space"></div>
        <div class="sig-lbl">Créditos y Cobros</div>
        <div class="sig-sub">${esc(branding.companyName)}</div>
      </div>
      <div class="sig-card">
        <div class="sig-space"></div>
        <div class="sig-lbl">Recibido Conforme (Cliente)</div>
        <div class="sig-sub">Nombre, Firma y Fecha</div>
      </div>
    </div>

    <div class="footer">
      <span>${esc(branding.companyName)} · ERP NEXWAY — Estado de Cuenta Ejecutivo</span>
      <span>Emitido: ${esc(new Date().toLocaleString('es-SV'))}</span>
    </div>
  </body>
  </html>`;
}

export interface MultiClientReceivablesReportParams {
  branding: PrintBranding;
  title?: string;
  subtitle?: string;
  cutoffDateStr?: string;
  groups: Array<{
    clientName: string;
    nit?: string;
    nrc?: string;
    phone?: string;
    creditLimit?: number;
    creditDays?: number;
    totalBilled: number;
    totalPaid: number;
    totalPending: number;
    oldestIsoDate?: string;
    invoices: Array<{
      correlative: string;
      docType?: string;
      dateStr: string;
      isoDate?: string;
      dueDateStr?: string;
      dueIsoDate?: string;
      total: number;
      paid: number;
      balance: number;
      isOverdue: boolean;
      daysOverdue: number;
    }>;
  }>;
}

export function buildMultiClientReceivablesReportHtml(params: MultiClientReceivablesReportParams): string {
  const { branding, groups } = params;
  const accent = branding.accentColor || '#1e3a8a';
  const cutoffIso = new Date().toISOString().slice(0, 10);
  const cutoffDisplay = params.cutoffDateStr || new Date().toLocaleDateString('es-SV');
  const sortedGroups = [...groups].sort((a, b) => {
    const ta = a.oldestIsoDate ? new Date(a.oldestIsoDate).getTime() : Date.now();
    const tb = b.oldestIsoDate ? new Date(b.oldestIsoDate).getTime() : Date.now();
    return ta - tb;
  });

  const aging = { normal: 0, d30: 0, d60: 0, d90: 0, d120: 0, dOver120: 0 };
  let grandBilled = 0;
  let grandPaid = 0;
  let grandPending = 0;
  let grandDocs = 0;

  const clientBlocksHtml = sortedGroups
    .map((group) => {
      grandBilled += group.totalBilled;
      grandPaid += group.totalPaid;
      grandPending += group.totalPending;
      grandDocs += group.invoices.length;

      const hasOverdue = group.invoices.some((i) => i.isOverdue);
      const sortedInvs = [...group.invoices].sort((a, b) => {
        const ta = a.isoDate ? new Date(a.isoDate).getTime() : 0;
        const tb = b.isoDate ? new Date(b.isoDate).getTime() : 0;
        return ta - tb;
      });

      const rowsHtml = sortedInvs
        .map((inv) => {
          const d = inv.daysOverdue;
          if (!inv.isOverdue || d <= 0) aging.normal += inv.balance;
          else if (d <= 30) aging.d30 += inv.balance;
          else if (d <= 60) aging.d60 += inv.balance;
          else if (d <= 90) aging.d90 += inv.balance;
          else if (d <= 120) aging.d120 += inv.balance;
          else aging.dOver120 += inv.balance;

          const rowBg = inv.isOverdue ? 'background:#fef2f2;' : '';
          const statusHtml = inv.isOverdue
            ? `<span class="badge-late">VENCIDA (${d} d)</span>`
            : `<span class="badge-ok">PENDIENTE</span>`;

          return `
            <tr style="${rowBg}">
              <td class="mono bold">${esc(inv.correlative)}</td>
              <td>${esc(inv.docType || 'CRÉDITO')}</td>
              <td class="ctr">${esc(inv.dateStr)}</td>
              <td class="ctr">${esc(inv.dueDateStr || '—')}</td>
              <td class="num">$${inv.total.toFixed(2)}</td>
              <td class="num green">${inv.paid > 0 ? `$${inv.paid.toFixed(2)}` : '—'}</td>
              <td class="num bold ${inv.isOverdue ? 'red' : ''}">$${inv.balance.toFixed(2)}</td>
              <td class="ctr">${statusHtml}</td>
            </tr>`;
        })
        .join('');

      return `
        <div class="client-card ${hasOverdue ? 'card-late' : ''}">
          <div class="client-hdr ${hasOverdue ? 'hdr-late' : ''}">
            <div>
              <div class="client-name">${esc(group.clientName)}</div>
              <div class="client-meta">
                ${group.nit ? `NIT: ${esc(group.nit)}` : ''}${group.nit && group.nrc ? ' · ' : ''}${group.nrc ? `NRC: ${esc(group.nrc)}` : ''}
                ${group.phone ? ` · Tel: ${esc(group.phone)}` : ''}
                ${group.creditLimit ? ` · Límite: $${Number(group.creditLimit).toFixed(2)}` : ''}
              </div>
            </div>
            <div class="client-total">
              <div class="client-total-lbl">${group.invoices.length} doc. pendiente(s)</div>
              <div class="client-total-val">$${group.totalPending.toFixed(2)}</div>
            </div>
          </div>
          <table class="ledger">
            <thead>
              <tr>
                <th style="width:125px;">Documento / DTE</th>
                <th style="width:76px;">Tipo</th>
                <th class="ctr" style="width:72px;">Emisión</th>
                <th class="ctr" style="width:72px;">Vence</th>
                <th class="num" style="width:76px;">Total</th>
                <th class="num" style="width:76px;">Abonado</th>
                <th class="num" style="width:82px;">Saldo</th>
                <th class="ctr" style="width:94px;">Estado</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
              <tr class="subtotal-row">
                <td colspan="4" style="text-align:right;padding-right:8px;">Subtotal ${esc(group.clientName)}:</td>
                <td class="num">$${group.totalBilled.toFixed(2)}</td>
                <td class="num green">$${group.totalPaid.toFixed(2)}</td>
                <td class="num ${hasOverdue ? 'red' : ''}">$${group.totalPending.toFixed(2)}</td>
                <td></td>
              </tr>
            </tbody>
          </table>
        </div>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>${esc(params.title || 'Cartera General de Cuentas por Cobrar')}</title>
  <style>
    @page { size: letter; margin: 12mm; }
    * { box-sizing: border-box; }
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; font-size: 10.5px; }
    .hdr { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2.5px solid ${accent}; padding-bottom: 10px; margin-bottom: 12px; }
    .brand { display: flex; align-items: center; gap: 10px; }
    .brand img { max-height: 44px; max-width: 120px; object-fit: contain; }
    .co { font-size: 15px; font-weight: 900; color: ${accent}; }
    .co-sub { font-size: 10px; color: #475569; }
    .rep-box { text-align: right; }
    .rep-title { font-size: 13px; font-weight: 900; color: #0f172a; }
    .rep-meta { font-size: 10px; color: #475569; margin-top: 2px; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 12px; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 8px; padding: 7px 10px; background: #f8fafc; }
    .kpi-lbl { font-size: 9px; font-weight: 800; text-transform: uppercase; color: #64748b; }
    .kpi-val { font-size: 14px; font-weight: 900; font-family: 'Courier New', monospace; margin-top: 2px; }
    .client-card { border: 1.5px solid #cbd5e1; border-radius: 9px; overflow: hidden; margin-bottom: 12px; page-break-inside: avoid; }
    .card-late { border-color: #fca5a5; }
    .client-hdr { display: flex; justify-content: space-between; align-items: center; background: #f1f5f9; padding: 7px 11px; border-bottom: 1px solid #cbd5e1; }
    .hdr-late { background: #fee2e2; border-bottom-color: #fca5a5; color: #7f1d1d; }
    .client-name { font-size: 12px; font-weight: 900; }
    .client-meta { font-size: 9.5px; opacity: 0.85; margin-top: 1px; }
    .client-total { text-align: right; }
    .client-total-lbl { font-size: 9px; font-weight: 700; opacity: 0.8; }
    .client-total-val { font-size: 13px; font-weight: 900; font-family: 'Courier New', monospace; }
    .ledger { width: 100%; border-collapse: collapse; font-size: 10px; }
    .ledger th { background: #f8fafc; color: #334155; font-size: 9px; text-transform: uppercase; padding: 5px 6px; border-bottom: 1px solid #cbd5e1; text-align: left; }
    .ledger td { padding: 5px 6px; border-bottom: 1px solid #e2e8f0; }
    .subtotal-row td { background: #f8fafc; font-weight: 800; border-top: 1px solid #94a3b8; border-bottom: none; }
    .num { text-align: right; font-family: 'Courier New', monospace; }
    .ctr { text-align: center; }
    .mono { font-family: 'Courier New', monospace; }
    .bold { font-weight: 800; }
    .red { color: #b91c1c; }
    .green { color: #047857; }
    .badge-late { display: inline-block; padding: 2px 6px; border-radius: 99px; background: #fee2e2; color: #b91c1c; font-weight: 900; font-size: 8.5px; border: 1px solid #fca5a5; }
    .badge-ok { display: inline-block; padding: 2px 6px; border-radius: 99px; background: #e0f2fe; color: #0369a1; font-weight: 800; font-size: 8.5px; }
    .aging-box { margin-top: 14px; border: 1.5px solid ${accent}; border-radius: 8px; overflow: hidden; page-break-inside: avoid; }
    .aging-head { background: ${accent}; color: #fff; font-weight: 900; font-size: 10px; padding: 5px 10px; text-transform: uppercase; letter-spacing: 0.4px; }
    .aging-tbl { width: 100%; border-collapse: collapse; font-size: 10px; }
    .aging-tbl th, .aging-tbl td { border: 1px solid #cbd5e1; padding: 5px 6px; text-align: center; font-family: 'Courier New', monospace; }
    .aging-tbl th { background: #f1f5f9; font-family: 'Segoe UI', Arial, sans-serif; font-size: 9px; font-weight: 800; }
    .footer { display: flex; justify-content: space-between; font-size: 9px; color: #64748b; border-top: 1px solid #cbd5e1; margin-top: 14px; padding-top: 6px; }
    @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
  </style>
</head>
<body>
  <div class="hdr">
    <div class="brand">
      ${branding.showLogo && branding.logoUrl ? `<img src="${esc(branding.logoUrl)}" alt="Logo" />` : ''}
      <div>
        <div class="co">${esc(branding.companyName)}</div>
        <div class="co-sub">${esc(branding.razonSocial || '')}${branding.nit ? ` · NIT: ${esc(branding.nit)}` : ''}${branding.nrc ? ` · NRC: ${esc(branding.nrc)}` : ''}</div>
      </div>
    </div>
    <div class="rep-box">
      <div class="rep-title">${esc(params.title || 'CARTERA DE CLIENTES PENDIENTE (CXC)')}</div>
      <div class="rep-meta">${esc(params.subtitle || 'Agrupado por cliente · Ordenado de la deuda más antigua a la más nueva')}</div>
      <div class="rep-meta">Corte al: <strong>${esc(cutoffDisplay)}</strong> (${esc(cutoffIso)})</div>
    </div>
  </div>

  <div class="kpis">
    <div class="kpi"><div class="kpi-lbl">Clientes con Saldo</div><div class="kpi-val">${sortedGroups.length}</div></div>
    <div class="kpi"><div class="kpi-lbl">Documentos Pend.</div><div class="kpi-val">${grandDocs}</div></div>
    <div class="kpi"><div class="kpi-lbl">Total Facturado / Abonado</div><div class="kpi-val" style="font-size:11px;">$${grandBilled.toFixed(2)} / <span class="green">$${grandPaid.toFixed(2)}</span></div></div>
    <div class="kpi" style="border-color:#fca5a5;background:#fef2f2;"><div class="kpi-lbl" style="color:#b91c1c;">Saldo Total Pendiente</div><div class="kpi-val red">$${grandPending.toFixed(2)}</div></div>
  </div>

  ${clientBlocksHtml || '<div style="text-align:center;padding:24px;color:#64748b;border:1px dashed #cbd5e1;border-radius:8px;">No hay clientes con saldo pendiente.</div>'}

  <div class="aging-box">
    <div class="aging-head">Resumen de Antigüedad de Saldos (Aging)</div>
    <table class="aging-tbl">
      <thead>
        <tr>
          <th>Vigente (Al día)</th>
          <th>1 a 30 días mora</th>
          <th>31 a 60 días mora</th>
          <th>61 a 90 días mora</th>
          <th>91 a 120 días mora</th>
          <th>Más de 120 días</th>
          <th>TOTAL CARTERA</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>$${aging.normal.toFixed(2)}</td>
          <td class="${aging.d30 > 0 ? 'red bold' : ''}">$${aging.d30.toFixed(2)}</td>
          <td class="${aging.d60 > 0 ? 'red bold' : ''}">$${aging.d60.toFixed(2)}</td>
          <td class="${aging.d90 > 0 ? 'red bold' : ''}">$${aging.d90.toFixed(2)}</td>
          <td class="${aging.d120 > 0 ? 'red bold' : ''}">$${aging.d120.toFixed(2)}</td>
          <td class="${aging.dOver120 > 0 ? 'red bold' : ''}">$${aging.dOver120.toFixed(2)}</td>
          <td class="bold">$${grandPending.toFixed(2)}</td>
        </tr>
      </tbody>
    </table>
  </div>

  <div class="footer">
    <span>${esc(branding.companyName)} · ERP NexWay — Reporte Consolidado CXC</span>
    <span>Generado: ${esc(new Date().toLocaleString('es-SV'))}</span>
  </div>
</body>
</html>`;
}

export interface CreditNotePrintParams {
  branding: PrintBranding;
  docCode: string;
  noteType: 'CREDITO' | 'DEBITO';
  refDoc: string;
  refDocDate?: string;
  reason: string;
  customerName: string;
  customerNit?: string;
  customerNrc?: string;
  customerAddress?: string;
  customerPhone?: string;
  customerEmail?: string;
  codGeneracion?: string;
  numeroControl?: string;
  selloRecepcion?: string;
  ambiente?: '00' | '01';
  issuerActivity?: string;
  status?: string;
  dateStr?: string;
  items: Array<{ sku?: string; name: string; quantity: number; price: number }>;
  subtotal?: number;
  iva?: number;
  total: number;
  paperSize?: PaperSize;
}

function amountToSpanishWordsGeneric(amount: number): string {
  const units = ['', 'UNO', 'DOS', 'TRES', 'CUATRO', 'CINCO', 'SEIS', 'SIETE', 'OCHO', 'NUEVE'];
  const teens = ['DIEZ', 'ONCE', 'DOCE', 'TRECE', 'CATORCE', 'QUINCE', 'DIECISÉIS', 'DIECISIETE', 'DIECIOCHO', 'DIECINUEVE'];
  const tens = ['', 'DIEZ', 'VEINTE', 'TREINTA', 'CUARENTA', 'CINCUENTA', 'SESENTA', 'SETENTA', 'OCHENTA', 'NOVENTA'];
  const hundreds = ['', 'CIENTO', 'DOSCIENTOS', 'TRESCIENTOS', 'CUATROCIENTOS', 'QUINIENTOS', 'SEISCIENTOS', 'SETECIENTOS', 'OCHOCIENTOS', 'NOVECIENTOS'];
  const convertBelow1000 = (n: number): string => {
    if (n === 0) return '';
    if (n === 100) return 'CIEN';
    const h = Math.floor(n / 100);
    const rem = n % 100;
    let out = h > 0 ? hundreds[h] + (rem > 0 ? ' ' : '') : '';
    if (rem >= 10 && rem < 20) out += teens[rem - 10];
    else if (rem >= 20) {
      const t = Math.floor(rem / 10);
      const u = rem % 10;
      out += t === 2 && u > 0 ? `VEINTI${units[u]}` : tens[t] + (u > 0 ? ` Y ${units[u]}` : '');
    } else if (rem > 0) {
      out += units[rem];
    }
    return out.trim();
  };
  const safeVal = Math.max(0, Number(amount || 0));
  const integerPart = Math.floor(safeVal);
  const centsPart = Math.round((safeVal - integerPart) * 100);
  let words = '';
  if (integerPart === 0) words = 'CERO';
  else {
    const millions = Math.floor(integerPart / 1000000);
    const thousands = Math.floor((integerPart % 1000000) / 1000);
    const rest = integerPart % 1000;
    if (millions > 0) words += (millions === 1 ? 'UN MILLÓN ' : `${convertBelow1000(millions)} MILLONES `);
    if (thousands > 0) words += (thousands === 1 ? 'MIL ' : `${convertBelow1000(thousands)} MIL `);
    if (rest > 0) words += convertBelow1000(rest);
  }
  return `${words.trim()} ${String(centsPart).padStart(2, '0')}/100 DÓLARES`;
}

export function buildCreditNoteDocumentHtml(params: CreditNotePrintParams): string {
  const {
    branding,
    docCode,
    noteType,
    refDoc,
    refDocDate,
    reason,
    customerName,
    customerNit,
    customerNrc,
    customerAddress,
    customerPhone,
    customerEmail,
    status,
    items,
    total,
    paperSize = 'letter',
  } = params;

  const isCredit = noteType === 'CREDITO';
  const tipoDteCode = isCredit ? '05' : '06';
  const titleLabel = isCredit ? 'NOTA DE CRÉDITO (DTE-05)' : 'NOTA DE DÉBITO (DTE-06)';
  // Misma paleta corporativa sincronizada con Factura/CCF y Diseño de Impresión
  const accent = branding.accentColor || '#1e3a8a';
  const badgeColor = isCredit ? '#be123c' : '#b45309';
  const isAnnulled = String(status || '').toUpperCase().includes('ANUL');
  const nowSv = new Date();
  const svDateYmd = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/El_Salvador', year: 'numeric', month: '2-digit', day: '2-digit' }).format(nowSv);
  const svTimeHms = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/El_Salvador', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(nowSv);
  const dateText = params.dateStr || `${svDateYmd} ${svTimeHms}`;
  const netVal = params.subtotal !== undefined ? params.subtotal : Number((total / 1.13).toFixed(2));
  const ivaVal = params.iva !== undefined ? params.iva : Number((total - netVal).toFixed(2));
  const ambienteCode = params.ambiente === '01' ? '01' : '00';
  const seqDigits = String(docCode || '').replace(/\D/g, '').slice(-15).padStart(15, '0');
  const codGen = (params.codGeneracion && params.codGeneracion.length >= 20
    ? params.codGeneracion
    : `NC-${docCode}-0000-0000-000000000000`
  ).toUpperCase();
  const numControl = (params.numeroControl && params.numeroControl.length >= 20
    ? params.numeroControl
    : `DTE-${tipoDteCode}-M001P001-${seqDigits}`
  ).toUpperCase();
  const selloRec = (params.selloRecepcion && params.selloRecepcion.length >= 12
    ? params.selloRecepcion
    : `${nowSv.getFullYear()}${codGen.replace(/[^A-F0-9]/g, '').padEnd(36, '0').slice(0, 36)}`
  ).slice(0, 40).toUpperCase();
  const officialQrUrl = `https://admin.factura.gob.sv/consultaPublica?ambiente=${ambienteCode}&codGen=${encodeURIComponent(codGen)}&fechaEmi=${encodeURIComponent(svDateYmd)}`;
  const qrImgUrl = `https://api.qrserver.com/v1/create-qr-code/?size=160x160&margin=2&data=${encodeURIComponent(officialQrUrl)}`;

  if (branding.visualTemplate?.enabled) {
    return renderVisualTemplateHtml(
      branding.visualTemplate,
      {
        docTitle: titleLabel,
        docNumber: numControl,
        dateStr: dateText,
        customerName: customerName || 'Consumidor Final',
        customerNit,
        customerNrc,
        customerAddress,
        paymentMethod: `Doc. Relacionado: ${refDoc}`,
        observations: `Motivo: ${reason}`,
        items: items.map(it => ({
          qty: Number(it.quantity || 0),
          description: it.name,
          sku: it.sku,
          unitPrice: Number(it.price || 0),
          total: Number(it.quantity || 0) * Number(it.price || 0),
        })),
        subtotal: netVal,
        iva: ivaVal,
        total,
        qrData: officialQrUrl,
        selloMh: selloRec,
        codGeneracion: codGen,
      },
      {
        companyName: branding.companyName,
        razonSocial: branding.razonSocial,
        slogan: branding.slogan,
        nit: branding.nit,
        nrc: branding.nrc,
        address: branding.address,
        phone: branding.phone,
        email: branding.email,
        logoUrl: branding.logoUrl,
        accentColor: accent,
        termsConditions: branding.termsConditions,
      }
    );
  }

  const isThermal = paperSize === '80mm' || paperSize === '58mm';
  const rowsHtml = items
    .map(
      (it, idx) => `
      <tr>
        <td class="ctr">${idx + 1}</td>
        <td class="ctr bold">${Number(it.quantity || 0)}</td>
        <td class="mono">${esc(it.sku || '-')}</td>
        <td><strong>${esc(it.name)}</strong></td>
        <td class="num">$${Number(it.price || 0).toFixed(4)}</td>
        <td class="num"><strong>$${(Number(it.quantity || 0) * Number(it.price || 0)).toFixed(2)}</strong></td>
      </tr>`
    )
    .join('');

  if (isThermal) {
    const is58 = paperSize === '58mm';
    const pageW = is58 ? '58mm' : '80mm';
    const bodyW = is58 ? '52mm' : '74mm';
    const qrSz = is58 ? 96 : 116;
    return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>${esc(titleLabel)} ${esc(docCode)}</title>
  <style>
    @page { size: ${pageW} auto; margin: 2mm; }
    * { box-sizing: border-box; }
    body { margin: 0 auto; width: ${bodyW}; padding: 2px 0; font-family: 'Arial', 'Helvetica Neue', sans-serif; font-size: ${is58 ? '11px' : '12px'}; color: #000; background: #fff; line-height: 1.3; }
    .c { text-align: center; } .b { font-weight: 900; }
    .badge { border: 1.8px solid #000; border-radius: 4px; text-align: center; padding: 4px; margin: 5px 0; }
    .hr { border-top: 1px dashed #000; margin: 5px 0; }
    .row { display: flex; justify-content: space-between; margin: 2px 0; gap: 6px; }
    .grand { font-weight: 900; font-size: ${is58 ? '13.5px' : '15px'}; border-top: 1.8px solid #000; border-bottom: 1.8px solid #000; padding: 4px 0; margin: 4px 0; }
    .dte-box { border: 1.5px solid #000; border-radius: 4px; padding: 5px; margin-top: 7px; text-align: center; }
    .qr { display: block; margin: 3px auto; border: 1px solid #000; padding: 2px; image-rendering: pixelated; }
    .codes { text-align: left; font-size: 8.8px; font-family: 'Courier New', monospace; word-break: break-all; border-top: 1px dashed #000; padding-top: 4px; margin-top: 4px; }
    .stamp { border: 2px solid #b91c1c; color: #b91c1c; text-align: center; font-weight: 900; padding: 3px; margin: 4px 0; }
  </style>
</head>
<body>
  ${isAnnulled ? '<div class="stamp">DOCUMENTO ANULADO / INVALIDADO</div>' : ''}
  ${branding.showLogo && branding.logoUrl ? `<div class="c"><img src="${esc(branding.logoUrl)}" alt="Logo" style="max-width:100px;max-height:38px;object-fit:contain;" /></div>` : ''}
  <div class="c b" style="font-size:${is58 ? '13.5px' : '15px'};">${esc(branding.companyName)}</div>
  ${branding.nit ? `<div class="c" style="font-size:10px;">NIT: ${esc(branding.nit)} ${branding.nrc ? '· NRC: ' + esc(branding.nrc) : ''}</div>` : ''}
  <div class="badge">
    <div class="b">${esc(titleLabel)}</div>
    <div style="font-family:'Courier New',monospace;font-weight:800;">${esc(docCode)}</div>
    <div style="font-size:10px;">Emisión: ${esc(dateText)}</div>
  </div>
  <div><span class="b">Cliente:</span> ${esc(customerName || 'Consumidor Final')}</div>
  ${customerNit ? `<div><span class="b">NIT/DUI:</span> ${esc(customerNit)}</div>` : ''}
  <div><span class="b">Doc. Relacionado:</span> ${esc(refDoc)}</div>
  <div><span class="b">Motivo:</span> ${esc(reason)}</div>
  <div class="hr"></div>
  ${items
    .map(
      it => `
    <div style="margin-bottom:4px;">
      <div class="b">${esc(it.name)}</div>
      <div class="row"><span>${it.quantity} x $${Number(it.price).toFixed(2)}</span><span class="b">$${(Number(it.quantity) * Number(it.price)).toFixed(2)}</span></div>
    </div>`
    )
    .join('')}
  <div class="hr"></div>
  <div class="row"><span>Subtotal Gravado:</span><span>$${netVal.toFixed(2)}</span></div>
  <div class="row"><span>IVA (13%):</span><span>$${ivaVal.toFixed(2)}</span></div>
  <div class="row grand"><span>${isCredit ? 'TOTAL ACREDITADO' : 'TOTAL CARGADO'}</span><span>$${total.toFixed(2)}</span></div>
  <div class="dte-box">
    <div class="b" style="font-size:9.5px;">VERIFICACIÓN ELECTRÓNICA MH</div>
    <img src="${esc(qrImgUrl)}" alt="QR Hacienda" width="${qrSz}" height="${qrSz}" class="qr" />
    <div class="codes">
      <div><strong>Cód. Gen.:</strong> ${esc(codGen)}</div>
      <div><strong>N° Control:</strong> ${esc(numControl)}</div>
      <div><strong>Sello MH:</strong> ${esc(selloRec)}</div>
    </div>
  </div>
  <div class="c" style="margin-top:16px;font-size:10px;">__________________________<br/>Firma de Recibido</div>
</body>
</html>`;
  }

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>${esc(titleLabel)} ${esc(docCode)}</title>
  <style>
    @page { size: ${paperSize === 'a4' ? 'A4' : 'letter'} portrait; margin: 10mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { font-family: 'Segoe UI', Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; font-size: 9.5px; background: #fff; }
    .page { position: relative; min-height: 254mm; display: flex; flex-direction: column; justify-content: space-between; }
    .mono { font-family: Consolas, 'Courier New', monospace; }
    .watermark {
      position: fixed; top: 38%; left: 10%; right: 10%;
      text-align: center; font-size: 56px; font-weight: 900; letter-spacing: 6px;
      color: rgba(185, 28, 28, 0.14); border: 6px solid rgba(185, 28, 28, 0.18);
      padding: 12px; transform: rotate(-22deg); pointer-events: none; z-index: 50;
    }

    /* Encabezado 3 columnas idéntico a Factura / CCF (DTE-01 / 03) */
    .header-grid { display: grid; grid-template-columns: 165px 1fr 225px; gap: 12px; align-items: start; margin-bottom: 12px; }
    .brand-col { text-align: center; padding-top: 2px; }
    .brand-col img.logo { max-height: 54px; max-width: 145px; object-fit: contain; margin: 0 auto 5px auto; display: block; }
    .brand-monogram { width: 46px; height: 46px; margin: 0 auto 6px auto; border-radius: 10px; background: ${accent}; color: #fff; font-size: 24px; font-weight: 900; display: flex; align-items: center; justify-content: center; }
    .brand-col .brand-caption { font-size: 9px; font-weight: 800; color: #0f172a; line-height: 1.3; text-transform: uppercase; }

    .title-col { text-align: center; padding-top: 4px; }
    .title-col .kicker { font-size: 11px; font-weight: 800; color: #0f172a; letter-spacing: 0.4px; text-transform: uppercase; }
    .title-col .main-title { font-size: 18px; font-weight: 900; color: ${accent}; letter-spacing: 0.3px; margin: 2px 0 5px 0; text-transform: uppercase; }
    .title-col .kind-pill { display: inline-block; font-size: 8.2px; font-weight: 800; color: #fff; background: ${badgeColor}; padding: 2px 8px; border-radius: 999px; margin-bottom: 5px; letter-spacing: 0.4px; text-transform: uppercase; }
    .title-col .sub-line { font-size: 9px; color: #1e293b; line-height: 1.5; }

    .qr-col { text-align: right; }
    .qr-wrap { display: inline-block; padding: 5px; border: 1.5px solid #cbd5e1; border-radius: 6px; background: #fff; margin-bottom: 5px; }
    .qr-wrap img { width: 84px; height: 84px; display: block; image-rendering: pixelated; }
    .qr-codes { font-size: 7.5px; line-height: 1.35; color: #1e293b; word-break: break-all; }
    .qr-codes .code-lbl { font-weight: 800; color: #0f172a; display: block; margin-top: 2px; }

    /* Tarjetas Emisor / Receptor idénticas a Factura / CCF */
    .cards-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 12px; }
    .box-card { border: 1.2px solid #334155; border-top: 3.5px solid ${accent}; border-radius: 9px; overflow: hidden; background: #fff; }
    .box-head { background: #f1f5f9; border-bottom: 1px solid #cbd5e1; padding: 5px 10px; font-size: 9.5px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.5px; color: #0f172a; }
    .box-body { padding: 7px 10px; font-size: 8.8px; line-height: 1.48; color: #1e293b; }
    .box-body div { margin-bottom: 2px; }
    .box-body strong { color: #0f172a; }

    /* Banda Documento Relacionado */
    .ref-strip { border: 1.2px solid #334155; border-left: 4px solid ${accent}; background: #f8fafc; border-radius: 8px; padding: 7px 11px; margin-bottom: 12px; font-size: 9px; display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; }

    /* Tabla de ítems idéntica a Factura / CCF */
    table.items { width: 100%; border-collapse: collapse; margin-bottom: 12px; border: 1.2px solid #334155; border-radius: 8px; overflow: hidden; }
    table.items th { background: ${accent}; color: #fff; font-size: 8.3px; font-weight: 800; padding: 6px 5px; border: 1px solid rgba(255,255,255,0.22); text-align: center; text-transform: uppercase; }
    table.items td { padding: 5.5px 6px; border: 1px solid #cbd5e1; font-size: 8.6px; vertical-align: middle; color: #0f172a; }
    table.items tbody tr:nth-child(even) td { background: #f8fafc; }
    .ctr { text-align: center; } .num { text-align: right; font-family: Consolas, monospace; } .bold { font-weight: 800; }

    /* Zona inferior 2 columnas idéntica a Factura / CCF */
    .bottom-grid { display: grid; grid-template-columns: 1.35fr 1fr; gap: 14px; align-items: start; }
    .left-stack { display: flex; flex-direction: column; gap: 9px; }
    table.resumen { width: 100%; border-collapse: collapse; }
    table.resumen td { padding: 4.5px 10px; font-size: 8.8px; border-bottom: 1px solid #e2e8f0; color: #1e293b; }
    table.resumen td.r-val { text-align: right; font-family: Consolas, monospace; font-weight: 700; width: 95px; }
    table.resumen tr.subtotal-row td { font-weight: 800; background: #f8fafc; color: #0f172a; }
    table.resumen tr.grand-row td { background: ${accent}; color: #fff; font-size: 11px; font-weight: 900; padding: 7px 10px; border-bottom: none; }

    .sig-row { display: grid; grid-template-columns: 1fr 1fr; gap: 36px; margin-top: 26px; }
    .sig-box { border-top: 1.2px solid #475569; padding-top: 5px; text-align: center; font-size: 9px; color: #334155; }
    .footer-wrap { margin-top: 14px; }
    .footer-bar { height: 5px; background: ${accent}; border-radius: 3px; margin-bottom: 7px; }
    .letters-line { text-align: center; font-size: 10px; font-weight: 900; color: #0f172a; letter-spacing: 0.2px; text-transform: uppercase; margin-bottom: 5px; }
    .page-foot { text-align: center; font-size: 8.5px; color: #64748b; }
  </style>
</head>
<body>
  ${isAnnulled ? '<div class="watermark">ANULADA / INVALIDADA</div>' : ''}
  <div class="page">
    <div>
      <div class="header-grid">
        <div class="brand-col">
          ${
            branding.showLogo && branding.logoUrl
              ? `<img class="logo" src="${esc(branding.logoUrl)}" alt="Logo" />`
              : `<div class="brand-monogram">${esc((branding.companyName || 'N').trim().charAt(0).toUpperCase())}</div>`
          }
          <div class="brand-caption">${esc(branding.companyName)}</div>
          ${branding.slogan ? `<div style="font-size:8px;color:#64748b;margin-top:2px;">${esc(branding.slogan)}</div>` : ''}
        </div>
        <div class="title-col">
          <div class="kicker">DOCUMENTO TRIBUTARIO ELECTRÓNICO Ver. 3</div>
          <div class="main-title">${esc(titleLabel)}</div>
          <div class="kind-pill">${isCredit ? 'Rebaja / Devolución' : 'Cargo Adicional'}</div>
          <div class="sub-line">
            <div>Folio interno: <strong class="mono">${esc(docCode)}</strong> · Moneda: <strong>USD</strong></div>
            <div>Fecha y hora: <strong>${esc(dateText)}</strong> · Ambiente: <strong>${ambienteCode === '01' ? 'Producción' : 'Pruebas'}</strong></div>
          </div>
        </div>
        <div class="qr-col">
          <div class="qr-wrap"><img src="${esc(qrImgUrl)}" alt="QR Hacienda DTE" /></div>
          <div class="qr-codes">
            <span class="code-lbl">Código de generación:</span><span class="mono">${esc(codGen)}</span>
            <span class="code-lbl">Número de control:</span><span class="mono">${esc(numControl)}</span>
            <span class="code-lbl">Sello de recepción:</span><span class="mono">${esc(selloRec)}</span>
          </div>
        </div>
      </div>

      <div class="cards-2">
        <div class="box-card">
          <div class="box-head">EMISOR</div>
          <div class="box-body">
            <div><strong>Razón social:</strong> ${esc(branding.razonSocial || branding.companyName)}</div>
            <div><strong>NIT / NRC:</strong> <span class="mono">${esc(branding.nit || '—')}</span> · <span class="mono">${esc(branding.nrc || '—')}</span></div>
            ${params.issuerActivity ? `<div><strong>Actividad econ.:</strong> ${esc(params.issuerActivity)}</div>` : ''}
            <div><strong>Dirección:</strong> ${esc(branding.address || 'El Salvador')}</div>
            <div><strong>Tel.:</strong> ${esc(branding.phone || '—')} · <strong>Correo:</strong> ${esc(branding.email || '—')}</div>
          </div>
        </div>
        <div class="box-card">
          <div class="box-head">RECEPTOR</div>
          <div class="box-body">
            <div><strong>Razón social:</strong> ${esc(customerName || 'Consumidor Final')}</div>
            <div><strong>NIT / DUI:</strong> <span class="mono">${esc(customerNit || '—')}</span> · <strong>NRC:</strong> <span class="mono">${esc(customerNrc || '—')}</span></div>
            <div><strong>Dirección:</strong> ${esc(customerAddress || '—')}</div>
            <div><strong>Tel.:</strong> ${esc(customerPhone || '—')} · <strong>Correo:</strong> ${esc(customerEmail || '—')}</div>
          </div>
        </div>
      </div>

      <div class="ref-strip">
        <div><strong>Documento Relacionado:</strong> <span class="mono">${esc(refDoc)}</span>${refDocDate ? ` (${esc(refDocDate)})` : ''}</div>
        <div><strong>Tipo Ajuste:</strong> ${isCredit ? 'Nota de Crédito (DTE-05)' : 'Nota de Débito (DTE-06)'}</div>
        <div><strong>Estado:</strong> <strong style="color:${isAnnulled ? '#b91c1c' : '#047857'};">${isAnnulled ? 'ANULADA' : 'EMITIDA'}</strong></div>
      </div>

      <table class="items">
        <thead>
          <tr>
            <th style="width:34px;">N°</th>
            <th style="width:56px;">Cant.</th>
            <th style="width:105px;">Código</th>
            <th style="text-align:left;">Descripción</th>
            <th style="width:92px;">Precio unit.</th>
            <th style="width:96px;">Gravadas</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>

      <div class="bottom-grid">
        <div class="left-stack">
          <div class="box-card">
            <div class="box-head">MOTIVO Y OBSERVACIONES</div>
            <div class="box-body">
              <div>${esc(reason)}</div>
              ${branding.termsConditions ? `<div style="margin-top:6px;font-size:8.2px;color:#64748b;">${esc(branding.termsConditions)}</div>` : ''}
            </div>
          </div>
          <div class="sig-row">
            <div class="sig-box">Emitido por: ${esc(branding.companyName)}</div>
            <div class="sig-box">Recibido Conforme (Nombre, DUI y Firma)</div>
          </div>
        </div>

        <div class="box-card">
          <div class="box-head">RESUMEN (USD)</div>
          <table class="resumen">
            <tbody>
              <tr><td>Subtotal gravado:</td><td class="r-val">${netVal.toFixed(2)}</td></tr>
              <tr><td>IVA (13%):</td><td class="r-val">${ivaVal.toFixed(2)}</td></tr>
              <tr class="subtotal-row"><td>Monto total del ajuste:</td><td class="r-val">${total.toFixed(2)}</td></tr>
              <tr class="grand-row">
                <td>${isCredit ? 'TOTAL ACREDITADO (USD):' : 'TOTAL CARGADO (USD):'}</td>
                <td class="r-val">$${total.toFixed(2)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <div class="footer-wrap">
      <div class="footer-bar"></div>
      <div class="letters-line">Valor en letras (USD): ${amountToSpanishWordsGeneric(total)}</div>
      <div class="page-foot">${esc(branding.companyName)} · Representación gráfica de ${esc(titleLabel)} · Página 1 de 1</div>
    </div>
  </div>
</body>
</html>`;
}

export interface TransferGuidePrintParams {
  branding: PrintBranding;
  correlativo: string;
  estado: string;
  tipo?: string;
  origenNombre: string;
  destinoNombre: string;
  solicitadoPor: string;
  despachadoPor?: string;
  recibidoPor?: string;
  transportista?: string;
  vehiculoPlaca?: string;
  observaciones?: string;
  isFiscalDte04?: boolean;
  numeroControl?: string;
  codigoGeneracion?: string;
  selloRecibido?: string;
  createdAt: string;
  despachadoAt?: string;
  recibidoAt?: string;
  items: Array<{
    sku: string;
    name: string;
    quantity: number;
    unitPrice?: number;
    requestedQty?: number;
    receivedQty?: number;
  }>;
}

export function buildTransferGuideDocumentHtml(params: TransferGuidePrintParams): string {
  const {
    branding,
    correlativo,
    estado,
    tipo,
    origenNombre,
    destinoNombre,
    solicitadoPor,
    despachadoPor,
    recibidoPor,
    transportista,
    vehiculoPlaca,
    observaciones,
    isFiscalDte04,
    numeroControl,
    codigoGeneracion,
    selloRecibido,
    createdAt,
    despachadoAt,
    recibidoAt,
    items,
  } = params;

  if (branding.visualTemplate?.enabled) {
    const safeItemsVis = (items || []).map((it) => {
      const up = Number(it.unitPrice || 0);
      return {
        qty: Number(it.quantity || 0),
        description: it.name,
        sku: it.sku,
        unitPrice: up,
        total: Number((Number(it.quantity || 0) * up).toFixed(2)),
      };
    });
    const subtotalVis = safeItemsVis.reduce((s, i) => s + i.total, 0);
    return renderVisualTemplateHtml(
      branding.visualTemplate,
      {
        docTitle: isFiscalDte04 ? 'NOTA DE REMISIÓN ELECTRÓNICA (DTE-04)' : 'COMPROBANTE DE TRASLADO INTERNO',
        docNumber: numeroControl || correlativo,
        dateStr: new Date(createdAt || Date.now()).toLocaleDateString('es-SV'),
        customerName: destinoNombre || 'Bodega Destino',
        customerAddress: `Origen: ${origenNombre} → Destino: ${destinoNombre}`,
        paymentMethod: `Traslado · ${transportista || 'Personal Interno'}${vehiculoPlaca ? ` · Placa ${vehiculoPlaca}` : ''}`,
        observations: observaciones || `Estado: ${estado}`,
        items: safeItemsVis,
        subtotal: subtotalVis,
        iva: 0,
        total: subtotalVis,
        selloMh: selloRecibido,
        codGeneracion: codigoGeneracion,
        qrData: codigoGeneracion
          ? `https://admin.factura.gob.sv/consultaPublica?ambiente=00&codGen=${codigoGeneracion}`
          : undefined,
      },
      branding
    );
  }

  const accent = branding.accentColor || '#1b365d';
  const safeItems = Array.isArray(items) ? items : [];
  const hasPartialOrReceived = safeItems.some(
    (it) =>
      (typeof it.requestedQty === 'number' && it.requestedQty !== it.quantity) ||
      typeof it.receivedQty === 'number'
  );

  const fmtDate = (iso?: string) => {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleString('es-SV', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  const totalSent = safeItems.reduce((sum, it) => sum + Number(it.quantity || 0), 0);
  const totalReceived = safeItems.reduce(
    (sum, it) => sum + Number(it.receivedQty !== undefined ? it.receivedQty : it.quantity || 0),
    0
  );

  const rowsHtml = safeItems
    .map((it, idx) => {
      const req = typeof it.requestedQty === 'number' ? it.requestedQty : it.quantity;
      const sent = Number(it.quantity || 0);
      const hasRec = typeof it.receivedQty === 'number';
      const rec = hasRec ? Number(it.receivedQty) : null;
      const diff = hasRec ? rec! - sent : 0;
      const diffHtml = hasRec
        ? diff === 0
          ? '<span style="color:#047857;font-weight:700;">OK</span>'
          : `<span style="color:#be123c;font-weight:800;">${diff > 0 ? `+${diff}` : diff}</span>`
        : '<span style="color:#64748b;">—</span>';

      return `
        <tr>
          <td class="ctr">${idx + 1}</td>
          <td class="mono">${esc(it.sku)}</td>
          <td>${esc(it.name)}</td>
          ${hasPartialOrReceived ? `<td class="num mono">${req}</td>` : ''}
          <td class="num mono" style="font-weight:700;">${sent}</td>
          ${hasPartialOrReceived ? `<td class="num mono">${hasRec ? rec : '—'}</td>` : ''}
          ${hasPartialOrReceived ? `<td class="ctr">${diffHtml}</td>` : ''}
        </tr>
      `;
    })
    .join('');

  const dte04QrUrl =
    isFiscalDte04 && codigoGeneracion
      ? `https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${encodeURIComponent(
          `https://admin.factura.gob.sv/consultaPublica?ambiente=00&codGen=${codigoGeneracion}`
        )}`
      : '';

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>${isFiscalDte04 ? 'Nota de Remisión DTE-04' : 'Comprobante de Traslado Interno'} ${esc(correlativo)}</title>
  <style>
    @page { size: letter portrait; margin: 10mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { font-family: 'Segoe UI', Arial, Helvetica, sans-serif; color: #0f172a; background: #fff; font-size: 9.6px; line-height: 1.45; }
    .doc { max-width: 790px; min-height: 252mm; margin: 0 auto; display: flex; flex-direction: column; justify-content: space-between; }
    .header-grid { display: grid; grid-template-columns: 160px 1fr 220px; gap: 12px; align-items: start; margin-bottom: 12px; }
    .brand-col { text-align: center; padding-top: 2px; }
    .brand-col img { max-height: 52px; max-width: 140px; object-fit: contain; margin: 0 auto 5px auto; display: block; }
    .brand-monogram { width: 44px; height: 44px; margin: 0 auto 5px auto; border-radius: 10px; background: ${esc(accent)}; color: #fff; font-size: 22px; font-weight: 900; display: flex; align-items: center; justify-content: center; }
    .company-name { font-size: 9.2px; font-weight: 900; color: #0f172a; text-transform: uppercase; }
    .company-sub { font-size: 8.2px; color: #475569; margin-top: 2px; }
    .title-col { text-align: center; padding-top: 3px; }
    .title-col .kicker { font-size: 9.5px; font-weight: 800; color: #334155; text-transform: uppercase; letter-spacing: 0.4px; }
    .title-col .main-title { font-size: 16.5px; font-weight: 900; color: ${esc(accent)}; margin: 2px 0 5px 0; text-transform: uppercase; }
    .doc-badge { display: inline-block; background: ${esc(accent)}; color: #fff; font-size: 8px; font-weight: 800; letter-spacing: 0.4px; text-transform: uppercase; padding: 2.5px 9px; border-radius: 999px; margin-bottom: 5px; }
    .doc-box { text-align: right; }
    .qr-wrap { display: inline-block; padding: 4px; border: 1.4px solid #cbd5e1; border-radius: 6px; background: #fff; margin-bottom: 4px; }
    .qr-wrap img { width: 78px; height: 78px; display: block; }
    .doc-number { font-family: Consolas, monospace; font-size: 12px; font-weight: 900; color: #0f172a; }
    .doc-meta { font-size: 8.2px; color: #334155; margin-top: 2px; word-break: break-all; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 12px; }
    .info-card { border: 1.2px solid #334155; border-top: 3.5px solid ${esc(accent)}; border-radius: 9px; overflow: hidden; background: #fff; }
    .info-card h4 { background: #f1f5f9; border-bottom: 1px solid #cbd5e1; padding: 5px 10px; font-size: 9px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.5px; color: #0f172a; }
    .info-card-body { padding: 7px 10px; }
    .info-row { font-size: 8.8px; color: #1e293b; margin-bottom: 2.5px; }
    .info-row strong { color: #0f172a; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 12px; border: 1.2px solid #334155; border-radius: 8px; overflow: hidden; }
    th { background: ${esc(accent)}; color: #fff; font-size: 8.3px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.4px; padding: 6px 6px; text-align: left; border: 1px solid rgba(255,255,255,0.22); }
    td { padding: 5.5px 6px; border: 1px solid #cbd5e1; color: #0f172a; font-size: 8.8px; }
    tbody tr:nth-child(even) td { background: #f8fafc; }
    .ctr { text-align: center; }
    .num { text-align: right; }
    .mono { font-family: Consolas, monospace; font-variant-numeric: tabular-nums; }
    .summary-bar { display: flex; justify-content: space-between; align-items: center; background: #f8fafc; border: 1.2px solid #334155; border-left: 4px solid ${esc(accent)}; border-radius: 8px; padding: 7px 12px; margin-bottom: 12px; font-size: 9.2px; }
    .notes-box { border: 1.2px solid #334155; border-top: 3.5px solid ${esc(accent)}; background: #fff; border-radius: 9px; padding: 8px 11px; margin-bottom: 14px; font-size: 8.9px; color: #1e293b; white-space: pre-line; }
    .sig-row { display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px; margin-top: 28px; }
    .sig-box { border-top: 1.2px solid #475569; padding-top: 5px; text-align: center; font-size: 8.8px; color: #334155; }
    .sig-sub { display: block; font-size: 8px; color: #64748b; margin-top: 2px; }
    .footer-wrap { margin-top: 14px; }
    .footer-bar { height: 5px; background: ${esc(accent)}; border-radius: 3px; margin-bottom: 5px; }
    .page-foot { text-align: center; font-size: 8.3px; color: #64748b; }
  </style>
</head>
<body>
  <div class="doc">
    <div>
      <div class="header-grid">
        <div class="brand-col">
          ${
            branding.showLogo && branding.logoUrl
              ? `<img src="${esc(branding.logoUrl)}" alt="Logo" />`
              : `<div class="brand-monogram">${esc((branding.companyName || 'N').trim().charAt(0).toUpperCase())}</div>`
          }
          <div class="company-name">${esc(branding.companyName)}</div>
          ${branding.razonSocial && branding.razonSocial !== branding.companyName ? `<div class="company-sub">${esc(branding.razonSocial)}</div>` : ''}
        </div>
        <div class="title-col">
          <div class="kicker">${isFiscalDte04 ? 'DOCUMENTO TRIBUTARIO ELECTRÓNICO Ver. 3' : 'LOGÍSTICA INTERNA · ERP NEXWAY'}</div>
          <div class="main-title">${isFiscalDte04 ? 'NOTA DE REMISIÓN' : 'COMPROBANTE DE TRASLADO'}</div>
          <div class="doc-badge">${esc(estado)}${tipo ? ` · ${esc(tipo)}` : ''}</div>
          <div class="company-sub">${branding.nit || branding.nrc ? `NIT: ${esc(branding.nit || '-')} · NRC: ${esc(branding.nrc || '-')}` : ''}</div>
          ${branding.address ? `<div class="company-sub">${esc(branding.address)}</div>` : ''}
          <div class="company-sub"><strong>Emitida:</strong> ${esc(fmtDate(createdAt))}</div>
        </div>
        <div class="doc-box">
          ${dte04QrUrl ? `<div class="qr-wrap"><img src="${esc(dte04QrUrl)}" alt="QR DTE-04" /></div>` : ''}
          <div class="doc-number">${esc(numeroControl || correlativo)}</div>
          ${codigoGeneracion ? `<div class="doc-meta mono"><strong>Cód. Gen.:</strong> ${esc(codigoGeneracion)}</div>` : ''}
          ${selloRecibido ? `<div class="doc-meta mono" style="color:#059669;"><strong>Sello MH:</strong> ${esc(selloRecibido)}</div>` : ''}
        </div>
      </div>

      <div class="grid-2">
        <div class="info-card">
          <h4>ORIGEN Y DESPACHO</h4>
          <div class="info-card-body">
            <div class="info-row"><strong>Bodega Origen:</strong> ${esc(origenNombre)}</div>
            <div class="info-row"><strong>Solicitado por:</strong> ${esc(solicitadoPor || '—')}</div>
            <div class="info-row"><strong>Despachado por:</strong> ${esc(despachadoPor || 'Pendiente')}</div>
            <div class="info-row"><strong>Fecha Despacho:</strong> ${esc(fmtDate(despachadoAt))}</div>
          </div>
        </div>
        <div class="info-card">
          <h4>DESTINO Y TRANSPORTE</h4>
          <div class="info-card-body">
            <div class="info-row"><strong>Destino / Receptor:</strong> ${esc(destinoNombre)}</div>
            <div class="info-row"><strong>Transportista / Chofer:</strong> ${esc(transportista || 'No asignado')}</div>
            <div class="info-row"><strong>Placa / Vehículo:</strong> <span class="mono">${esc(vehiculoPlaca || '—')}</span></div>
            <div class="info-row"><strong>Recibido por:</strong> ${esc(recibidoPor || 'Pendiente')} ${recibidoAt ? `(${esc(fmtDate(recibidoAt))})` : ''}</div>
          </div>
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th class="ctr" style="width:32px;">N°</th>
            <th style="width:108px;">Código</th>
            <th>Descripción del Producto</th>
            ${hasPartialOrReceived ? '<th class="num" style="width:72px;">Solicitado</th>' : ''}
            <th class="num" style="width:72px;">Enviado</th>
            ${hasPartialOrReceived ? '<th class="num" style="width:72px;">Recibido</th>' : ''}
            ${hasPartialOrReceived ? '<th class="ctr" style="width:64px;">Dif.</th>' : ''}
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>

      <div class="summary-bar">
        <div><strong>Líneas de producto:</strong> ${safeItems.length}</div>
        <div>
          <strong>Total Enviado:</strong> <span class="mono">${totalSent} uds</span>
          ${hasPartialOrReceived ? `&nbsp; · &nbsp;<strong>Total Recibido:</strong> <span class="mono">${totalReceived} uds</span>` : ''}
        </div>
      </div>

      ${observaciones ? `<div class="notes-box"><strong>Observaciones / Incidencias:</strong>\n${esc(observaciones)}</div>` : ''}

      <div class="sig-row">
        <div class="sig-box">
          <strong>Entregado por (Origen)</strong>
          <span class="sig-sub">${esc(despachadoPor || origenNombre)}</span>
        </div>
        <div class="sig-box">
          <strong>Transportista / Chofer</strong>
          <span class="sig-sub">${esc(transportista || 'Nombre y Firma')}</span>
        </div>
        <div class="sig-box">
          <strong>Recibido Conforme (Destino)</strong>
          <span class="sig-sub">${esc(recibidoPor || destinoNombre)}</span>
        </div>
      </div>
    </div>

    <div class="footer-wrap">
      <div class="footer-bar"></div>
      <div class="page-foot">${esc(branding.companyName)} · ${isFiscalDte04 ? 'Nota de Remisión Electrónica (DTE-04)' : 'Comprobante de Traslado Interno'} · Página 1 de 1</div>
    </div>
  </div>
</body>
</html>`;
}

export interface TreasuryReceiptPrintParams {
  branding: PrintBranding;
  type: 'CXC_RECIBO' | 'CXP_EGRESO';
  correlative: string;
  entityName: string;
  entityNit?: string;
  totalAmount: number;
  paymentMethod: string;
  bankAccountName?: string;
  reference: string;
  notes?: string;
  authorizedBy?: string;
  createdAt: string;
  appliedDocs: Array<{
    docLabel: string;
    previousBalance: number;
    appliedAmount: number;
    newBalance: number;
    statusAfter: 'PAGADO' | 'PARCIAL';
  }>;
}

export function buildTreasuryReceiptHtml(params: TreasuryReceiptPrintParams): string {
  const {
    branding,
    type,
    correlative,
    entityName,
    entityNit,
    totalAmount,
    paymentMethod,
    bankAccountName,
    reference,
    notes,
    authorizedBy,
    createdAt,
    appliedDocs,
  } = params;

  const esc = (v: any) =>
    String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const isReceipt = type === 'CXC_RECIBO';
  const accent = isReceipt ? (branding.accentColor || '#059669') : (branding.accentColor || '#4f46e5');
  const titleBadge = isReceipt ? 'RECIBO OFICIAL DE CAJA (CXC)' : 'COMPROBANTE DE EGRESO / PAGO (CXP)';
  const partyLabel = isReceipt ? 'Recibimos de (Cliente)' : 'Pagado a la orden de (Proveedor)';
  const formattedDate = (() => {
    const d = new Date(createdAt);
    return isNaN(d.getTime())
      ? createdAt
      : d.toLocaleString('es-SV', {
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        });
  })();

  const rowsHtml = (appliedDocs || [])
    .map(
      (doc, idx) => `
      <tr>
        <td class="ctr">${idx + 1}</td>
        <td class="mono"><strong>${esc(doc.docLabel)}</strong></td>
        <td class="num mono">$${Number(doc.previousBalance || 0).toFixed(2)}</td>
        <td class="num mono" style="font-weight:800;color:${isReceipt ? '#047857' : '#4338ca'};">$${Number(doc.appliedAmount || 0).toFixed(2)}</td>
        <td class="num mono">$${Number(doc.newBalance || 0).toFixed(2)}</td>
        <td class="ctr">
          <span style="display:inline-block;padding:2px 7px;border-radius:999px;font-size:9px;font-weight:800;background:${
            doc.statusAfter === 'PAGADO' ? '#dcfce7;color:#166534' : '#fef3c7;color:#92400e'
          };">${doc.statusAfter === 'PAGADO' ? 'LIQUIDADA' : 'ABONO PARCIAL'}</span>
        </td>
      </tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>${esc(titleBadge)} ${esc(correlative)}</title>
  <style>${baseLetterStyles(accent, 'letter')}
    .amount-banner { display: flex; justify-content: space-between; align-items: center; background: #f8fafc; border: 1.2px solid #334155; border-left: 4.5px solid ${esc(accent)}; border-radius: 9px; padding: 9px 14px; margin-bottom: 12px; }
    .amount-label { font-size: 8.3px; text-transform: uppercase; letter-spacing: 0.5px; color: #475569; font-weight: 800; }
    .amount-value { font-family: Consolas, monospace; font-size: 20px; font-weight: 900; color: ${esc(accent)}; }
    .sig-row-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px; margin-top: 28px; }
    .sig-sub { display: block; font-size: 8px; color: #64748b; margin-top: 2px; }
  </style>
</head>
<body>
  <div class="doc">
    <div>
      ${renderLetterHeader(branding, titleBadge, correlative, formattedDate, `<div class="doc-meta"><strong>Docs aplicados:</strong> ${(appliedDocs || []).length}</div>`)}

      <div class="amount-banner">
        <div>
          <div class="amount-label">${esc(partyLabel)}</div>
          <div style="font-size:13.5px;font-weight:900;color:#0f172a;margin-top:2px;">${esc(entityName)}</div>
          ${entityNit ? `<div style="font-size:8.6px;color:#475569;">NIT / Doc: ${esc(entityNit)}</div>` : ''}
        </div>
        <div style="text-align:right;">
          <div class="amount-label">${isReceipt ? 'Monto Total Recibido' : 'Monto Total Desembolsado'}</div>
          <div class="amount-value">$${Number(totalAmount || 0).toFixed(2)}</div>
        </div>
      </div>

      <div class="grid-2">
        <div class="info-card">
          <h4>DETALLE DE PAGO / TESORERÍA</h4>
          <div class="info-row"><strong>Forma de Pago:</strong> ${esc(paymentMethod)}</div>
          <div class="info-row"><strong>Cuenta / Caja:</strong> ${esc(bankAccountName || (paymentMethod.toLowerCase().includes('efectivo') ? 'Caja General' : 'Cuenta Principal'))}</div>
          <div class="info-row"><strong>Referencia / Cheque / ID:</strong> <span class="mono">${esc(reference || 'N/A')}</span></div>
        </div>
        <div class="info-card">
          <h4>AUDITORÍA Y CONTABILIDAD</h4>
          <div class="info-row"><strong>Autorizado / Emitido por:</strong> ${esc(authorizedBy || 'Tesorería / Finanzas')}</div>
          <div class="info-row"><strong>Asiento Contable:</strong> Partida Doble Automática</div>
          <div class="info-row"><strong>Estado:</strong> Registrado y Conciliado ✓</div>
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th class="ctr" style="width:32px;">N°</th>
            <th>Documento / Factura</th>
            <th class="num">Saldo Anterior</th>
            <th class="num">Monto Aplicado</th>
            <th class="num">Saldo Nuevo</th>
            <th class="ctr">Estado</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>

      ${notes ? `<div class="notes-box"><strong>Concepto / Observaciones:</strong>\n${esc(notes)}</div>` : ''}

      <div class="sig-row-3">
        <div class="sig-line"><strong>Elaborado por</strong><span class="sig-sub">Tesorería / Finanzas</span></div>
        <div class="sig-line"><strong>Autorizado por</strong><span class="sig-sub">${esc(authorizedBy || 'Gerencia')}</span></div>
        <div class="sig-line"><strong>${isReceipt ? 'Entregado por (Cliente)' : 'Recibido Conforme (Proveedor)'}</strong><span class="sig-sub">${esc(entityName)}</span></div>
      </div>
    </div>

    <div class="footer-wrap">
      <div class="footer-bar"></div>
      <div class="letters-line">Valor en letras (USD): ${esc(amountToSpanishWordsGeneric(Number(totalAmount || 0)))}</div>
      <div class="footer">${esc(branding.companyName)} · ${esc(titleBadge)} · Página 1 de 1</div>
    </div>
  </div>
</body>
</html>`;
}


// ============================================================================
// FORMATOS FISCALES DTE EL SALVADOR ADICIONALES Y BOLETA DE PLANILLA
// ============================================================================

export interface ExcludedSubjectPrintParams {
  branding: PrintBranding;
  numeroControl: string;
  codigoGeneracion?: string;
  selloRecibido?: string | null;
  dateIso: string;
  subjectName: string;
  subjectDocType?: 'DUI' | 'NIT';
  subjectDocNumber: string;
  subjectActivity?: string;
  subjectAddress?: string;
  subjectPhone?: string;
  subjectEmail?: string;
  paymentMethod: string;
  applyRenta10: boolean;
  notes?: string;
  items: Array<{
    sku?: string;
    description: string;
    quantity: number;
    unitPrice: number;
  }>;
}

export function buildExcludedSubjectDocumentHtml(params: ExcludedSubjectPrintParams): string {
  const {
    branding,
    numeroControl,
    codigoGeneracion,
    selloRecibido,
    dateIso,
    subjectName,
    subjectDocType = 'DUI',
    subjectDocNumber,
    subjectActivity,
    subjectAddress,
    subjectPhone,
    subjectEmail,
    paymentMethod,
    applyRenta10,
    notes,
    items,
  } = params;

  const totalCompra = Number(
    items.reduce((s, it) => s + (Number(it.quantity) || 0) * (Number(it.unitPrice) || 0), 0).toFixed(2)
  );
  const reteRenta = applyRenta10 ? Number((totalCompra * 0.1).toFixed(2)) : 0;
  const totalPagar = Number((totalCompra - reteRenta).toFixed(2));
  const formattedDate = new Date(dateIso || Date.now()).toLocaleString('es-SV', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  if (branding.visualTemplate?.enabled) {
    return renderVisualTemplateHtml(
      branding.visualTemplate,
      {
        docTitle: 'FACTURA DE SUJETO EXCLUIDO (DTE-14)',
        docNumber: numeroControl,
        dateStr: formattedDate,
        customerName: subjectName,
        customerNit: `${subjectDocType}: ${subjectDocNumber}`,
        customerAddress: subjectAddress || 'El Salvador',
        paymentMethod,
        observations:
          notes ||
          (applyRenta10
            ? 'Retención de Impuesto sobre la Renta 10% aplicada conforme al Art. 156 Código Tributario.'
            : 'Compra a Sujeto Excluido sin retención ISR.'),
        items: items.map((it) => ({
          qty: Number(it.quantity) || 0,
          description: it.description,
          sku: it.sku || '',
          unitPrice: Number(it.unitPrice) || 0,
          total: Number(((Number(it.quantity) || 0) * (Number(it.unitPrice) || 0)).toFixed(2)),
        })),
        subtotal: totalCompra,
        iva: 0,
        retention: reteRenta,
        total: totalPagar,
        selloMh: selloRecibido || undefined,
        codGeneracion: codigoGeneracion,
        qrData: codigoGeneracion
          ? `https://admin.factura.gob.sv/consultaPublica?ambiente=00&codGen=${codigoGeneracion}`
          : undefined,
      },
      branding
    );
  }

  const accent = branding.accentColor || '#b45309';
  const rowsHtml = items
    .map((it, idx) => {
      const qty = Number(it.quantity) || 0;
      const up = Number(it.unitPrice) || 0;
      const sub = qty * up;
      return `
        <tr>
          <td class="ctr">${idx + 1}</td>
          <td class="mono">${esc(it.sku || `FSE-${idx + 1}`)}</td>
          <td><strong>${esc(it.description)}</strong></td>
          <td class="ctr mono">${qty}</td>
          <td class="num mono">$${up.toFixed(2)}</td>
          <td class="num mono"><strong>$${sub.toFixed(2)}</strong></td>
        </tr>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>Factura Sujeto Excluido ${esc(numeroControl)}</title>
  <style>
    @page { size: letter; margin: 12mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: 'Segoe UI', Inter, Arial, sans-serif; color: #0f172a; font-size: 11px; background: #fff; }
    .doc { max-width: 780px; margin: 0 auto; padding: 14px 18px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; border-bottom: 2.5px solid ${accent}; padding-bottom: 12px; margin-bottom: 14px; }
    .brand { display: flex; align-items: center; gap: 12px; }
    .brand img { max-height: 52px; max-width: 130px; object-fit: contain; }
    .company-name { font-size: 17px; font-weight: 900; color: #0f172a; letter-spacing: -0.01em; }
    .company-sub { font-size: 10px; color: #475569; margin-top: 2px; }
    .doc-box { text-align: right; min-width: 245px; }
    .doc-badge { display: inline-block; background: ${accent}; color: #fff; font-weight: 800; font-size: 9.5px; padding: 4px 10px; border-radius: 6px; letter-spacing: 0.05em; }
    .doc-number { font-size: 13px; font-weight: 900; font-family: Consolas, monospace; margin-top: 5px; color: #0f172a; }
    .doc-meta { font-size: 9.5px; color: #475569; margin-top: 2px; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 14px; }
    .info-card { border: 1px solid #cbd5e1; border-radius: 9px; padding: 10px 12px; background: #f8fafc; }
    .info-card h4 { margin: 0 0 6px 0; font-size: 9.5px; text-transform: uppercase; letter-spacing: 0.06em; color: ${accent}; }
    .info-row { font-size: 10.5px; margin-bottom: 3px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
    th { background: ${accent}; color: #fff; font-size: 9.5px; font-weight: 800; text-transform: uppercase; padding: 8px 9px; text-align: left; }
    td { padding: 7px 9px; border-bottom: 1px solid #e2e8f0; font-size: 10.5px; }
    .ctr { text-align: center; }
    .num { text-align: right; }
    .mono { font-family: ui-monospace, Consolas, monospace; }
    .totals-wrap { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; margin-top: 8px; }
    .notes-box { flex: 1; border: 1px solid #e2e8f0; background: #f8fafc; border-radius: 8px; padding: 10px 12px; font-size: 10px; color: #334155; }
    .totals-box { width: 265px; border: 1px solid #cbd5e1; border-radius: 9px; overflow: hidden; }
    .t-row { display: flex; justify-content: space-between; padding: 7px 11px; border-bottom: 1px solid #e2e8f0; font-size: 10.5px; }
    .t-row.grand { background: ${accent}; color: #fff; font-weight: 900; font-size: 13px; border-bottom: 0; }
    .sig-row { display: grid; grid-template-columns: 1fr 1fr; gap: 28px; margin-top: 42px; }
    .sig-box { border-top: 1px solid #475569; padding-top: 6px; text-align: center; font-size: 10px; color: #334155; }
    @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
  </style>
</head>
<body>
  <div class="doc">
    <div class="header">
      <div class="brand">
        ${branding.showLogo && branding.logoUrl ? `<img src="${esc(branding.logoUrl)}" alt="Logo" />` : ''}
        <div>
          <div class="company-name">${esc(branding.companyName)}</div>
          ${branding.razonSocial ? `<div class="company-sub">${esc(branding.razonSocial)}</div>` : ''}
          ${branding.address ? `<div class="company-sub">${esc(branding.address)}</div>` : ''}
          <div class="company-sub">NIT: ${esc(branding.nit || '—')} · NRC: ${esc(branding.nrc || '—')}</div>
        </div>
      </div>
      <div class="doc-box">
        <div class="doc-badge">FACTURA DE SUJETO EXCLUIDO (DTE-14)</div>
        <div class="doc-number">${esc(numeroControl)}</div>
        <div class="doc-meta"><strong>Fecha:</strong> ${esc(formattedDate)}</div>
        ${codigoGeneracion ? `<div class="doc-meta mono"><strong>UUID:</strong> ${esc(codigoGeneracion)}</div>` : ''}
        ${selloRecibido ? `<div class="doc-meta mono" style="color:#059669;font-weight:700;"><strong>Sello MH:</strong> ${esc(selloRecibido)}</div>` : ''}
      </div>
    </div>

    <div class="grid-2">
      <div class="info-card">
        <h4>Datos del Sujeto Excluido (Proveedor sin NRC)</h4>
        <div class="info-row"><strong>Nombre:</strong> ${esc(subjectName)}</div>
        <div class="info-row"><strong>${esc(subjectDocType)}:</strong> <span class="mono">${esc(subjectDocNumber)}</span></div>
        ${subjectActivity ? `<div class="info-row"><strong>Actividad:</strong> ${esc(subjectActivity)}</div>` : ''}
        <div class="info-row"><strong>Dirección:</strong> ${esc(subjectAddress || 'El Salvador')}</div>
      </div>
      <div class="info-card">
        <h4>Condiciones Fiscales y Pago</h4>
        <div class="info-row"><strong>Forma de Pago:</strong> ${esc(paymentMethod)}</div>
        <div class="info-row"><strong>Retención Renta (10%):</strong> ${applyRenta10 ? 'APLICADA (Art. 156 CT)' : 'NO APLICA'}</div>
        ${subjectPhone ? `<div class="info-row"><strong>Teléfono:</strong> ${esc(subjectPhone)}</div>` : ''}
        ${subjectEmail ? `<div class="info-row"><strong>Correo:</strong> ${esc(subjectEmail)}</div>` : ''}
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th class="ctr" style="width:32px;">#</th>
          <th style="width:90px;">Código</th>
          <th>Descripción del Bien o Servicio</th>
          <th class="ctr" style="width:65px;">Cant.</th>
          <th class="num" style="width:90px;">Precio Uni.</th>
          <th class="num" style="width:95px;">Compra</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>

    <div class="totals-wrap">
      <div class="notes-box">
        <strong>Observaciones / Base Legal:</strong><br/>
        ${esc(notes || 'Documento tributario electrónico emitido por compra de bienes o servicios a Sujeto Excluido del IVA.')}
      </div>
      <div class="totals-box">
        <div class="t-row"><span>Total Compra:</span><span class="mono">$${totalCompra.toFixed(2)}</span></div>
        <div class="t-row" style="color:#b45309;font-weight:700;"><span>(-) Retención ISR 10%:</span><span class="mono">-$${reteRenta.toFixed(2)}</span></div>
        <div class="t-row grand"><span>TOTAL A PAGAR:</span><span class="mono">$${totalPagar.toFixed(2)}</span></div>
      </div>
    </div>

    <div class="sig-row">
      <div class="sig-box">
        <strong>Firma del Emisor / Empresa</strong><br/>
        <span style="color:#64748b;font-size:9px;">${esc(branding.companyName)}</span>
      </div>
      <div class="sig-box">
        <strong>Firma del Sujeto Excluido (Recibido Conforme)</strong><br/>
        <span style="color:#64748b;font-size:9px;">${esc(subjectName)} · ${esc(subjectDocType)} ${esc(subjectDocNumber)}</span>
      </div>
    </div>
  </div>
</body>
</html>`;
}

export interface RetentionReceiptPrintParams {
  branding: PrintBranding;
  numeroControl: string;
  codigoGeneracion?: string;
  selloRecibido?: string | null;
  dateIso: string;
  supplierName: string;
  supplierNit: string;
  supplierNrc: string;
  supplierEmail?: string;
  notes?: string;
  retainedDocs: Array<{
    docNumber: string;
    docDate: string;
    montoSujetoGrav: number;
    ivaRetenido: number;
    description: string;
  }>;
}

export function buildRetentionReceiptDocumentHtml(params: RetentionReceiptPrintParams): string {
  const {
    branding,
    numeroControl,
    codigoGeneracion,
    selloRecibido,
    dateIso,
    supplierName,
    supplierNit,
    supplierNrc,
    supplierEmail,
    notes,
    retainedDocs,
  } = params;

  const totalBase = Number(
    retainedDocs.reduce((s, d) => s + (Number(d.montoSujetoGrav) || 0), 0).toFixed(2)
  );
  const totalRetained = Number(
    retainedDocs.reduce((s, d) => s + (Number(d.ivaRetenido) || 0), 0).toFixed(2)
  );
  const formattedDate = new Date(dateIso || Date.now()).toLocaleString('es-SV', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  if (branding.visualTemplate?.enabled) {
    return renderVisualTemplateHtml(
      branding.visualTemplate,
      {
        docTitle: 'COMPROBANTE DE RETENCIÓN 1% IVA (DTE-07)',
        docNumber: numeroControl,
        dateStr: formattedDate,
        customerName: supplierName,
        customerNit: supplierNit,
        customerNrc: supplierNrc,
        paymentMethod: 'Retención IVA 1% (Código MH 22)',
        observations: notes || 'Comprobante oficial de retención del 1% de IVA.',
        items: retainedDocs.map((d) => ({
          qty: 1,
          sku: d.docNumber,
          description: `${d.description} (Base gravada $${Number(d.montoSujetoGrav).toFixed(2)})`,
          unitPrice: Number(d.ivaRetenido) || 0,
          total: Number(d.ivaRetenido) || 0,
        })),
        subtotal: totalBase,
        iva: 0,
        retention: totalRetained,
        total: totalRetained,
        selloMh: selloRecibido || undefined,
        codGeneracion: codigoGeneracion,
      },
      branding
    );
  }

  const accent = branding.accentColor || '#0f766e';
  const rowsHtml = retainedDocs
    .map(
      (d, idx) => `
      <tr>
        <td class="ctr">${idx + 1}</td>
        <td class="mono"><strong>${esc(d.docNumber)}</strong></td>
        <td class="ctr">${esc(d.docDate)}</td>
        <td>${esc(d.description)}</td>
        <td class="num mono">$${Number(d.montoSujetoGrav || 0).toFixed(2)}</td>
        <td class="num mono" style="color:${accent};font-weight:800;">$${Number(d.ivaRetenido || 0).toFixed(2)}</td>
      </tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>Comprobante de Retención 1% ${esc(numeroControl)}</title>
  <style>
    @page { size: letter; margin: 12mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: 'Segoe UI', Inter, Arial, sans-serif; color: #0f172a; font-size: 11px; background: #fff; }
    .doc { max-width: 780px; margin: 0 auto; padding: 14px 18px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; border-bottom: 2.5px solid ${accent}; padding-bottom: 12px; margin-bottom: 14px; }
    .company-name { font-size: 17px; font-weight: 900; }
    .company-sub { font-size: 10px; color: #475569; margin-top: 2px; }
    .doc-box { text-align: right; min-width: 250px; }
    .doc-badge { display: inline-block; background: ${accent}; color: #fff; font-weight: 800; font-size: 9.5px; padding: 4px 10px; border-radius: 6px; }
    .doc-number { font-size: 13px; font-weight: 900; font-family: Consolas, monospace; margin-top: 5px; }
    .doc-meta { font-size: 9.5px; color: #475569; margin-top: 2px; }
    .info-card { border: 1px solid #cbd5e1; border-radius: 9px; padding: 10px 12px; background: #f8fafc; margin-bottom: 14px; }
    .info-card h4 { margin: 0 0 6px 0; font-size: 9.5px; text-transform: uppercase; color: ${accent}; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
    th { background: ${accent}; color: #fff; font-size: 9.5px; font-weight: 800; text-transform: uppercase; padding: 8px 9px; text-align: left; }
    td { padding: 7px 9px; border-bottom: 1px solid #e2e8f0; font-size: 10.5px; }
    .ctr { text-align: center; } .num { text-align: right; } .mono { font-family: ui-monospace, Consolas, monospace; }
    .summary { margin-left: auto; width: 290px; border: 1px solid #cbd5e1; border-radius: 9px; overflow: hidden; }
    .s-row { display: flex; justify-content: space-between; padding: 7px 11px; border-bottom: 1px solid #e2e8f0; }
    .s-row.grand { background: ${accent}; color: #fff; font-weight: 900; font-size: 12.5px; border-bottom: 0; }
    .sig-row { display: grid; grid-template-columns: 1fr 1fr; gap: 28px; margin-top: 44px; }
    .sig-box { border-top: 1px solid #475569; padding-top: 6px; text-align: center; font-size: 10px; }
    @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
  </style>
</head>
<body>
  <div class="doc">
    <div class="header">
      <div>
        <div class="company-name">${esc(branding.companyName)}</div>
        <div class="company-sub">${esc(branding.address || 'El Salvador')}</div>
        <div class="company-sub">NIT: ${esc(branding.nit || '—')} · NRC: ${esc(branding.nrc || '—')}</div>
      </div>
      <div class="doc-box">
        <div class="doc-badge">COMPROBANTE DE RETENCIÓN 1% (DTE-07)</div>
        <div class="doc-number">${esc(numeroControl)}</div>
        <div class="doc-meta"><strong>Fecha:</strong> ${esc(formattedDate)}</div>
        ${codigoGeneracion ? `<div class="doc-meta mono"><strong>UUID:</strong> ${esc(codigoGeneracion)}</div>` : ''}
        ${selloRecibido ? `<div class="doc-meta mono" style="color:#059669;font-weight:700;"><strong>Sello MH:</strong> ${esc(selloRecibido)}</div>` : ''}
      </div>
    </div>

    <div class="info-card">
      <h4>Proveedor Sujeto de Retención</h4>
      <div><strong>Razón Social:</strong> ${esc(supplierName)} &nbsp;|&nbsp; <strong>NIT:</strong> <span class="mono">${esc(supplierNit)}</span> &nbsp;|&nbsp; <strong>NRC:</strong> <span class="mono">${esc(supplierNrc)}</span></div>
      ${supplierEmail ? `<div style="margin-top:3px;color:#475569;"><strong>Correo DTE:</strong> ${esc(supplierEmail)}</div>` : ''}
    </div>

    <table>
      <thead>
        <tr>
          <th class="ctr" style="width:32px;">#</th>
          <th>No. Documento / CCF</th>
          <th class="ctr">Fecha Doc.</th>
          <th>Descripción</th>
          <th class="num">Monto Sujeto</th>
          <th class="num">IVA Retenido (1%)</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>

    <div class="summary">
      <div class="s-row"><span>Total Sujeto a Retención:</span><span class="mono">$${totalBase.toFixed(2)}</span></div>
      <div class="s-row grand"><span>TOTAL IVA RETENIDO (1%):</span><span class="mono">$${totalRetained.toFixed(2)}</span></div>
    </div>

    ${notes ? `<p style="font-size:10px;color:#475569;margin-top:12px;"><strong>Observaciones:</strong> ${esc(notes)}</p>` : ''}

    <div class="sig-row">
      <div class="sig-box"><strong>Agente de Retención</strong><br/>${esc(branding.companyName)}</div>
      <div class="sig-box"><strong>Recibido Conforme (Proveedor)</strong><br/>${esc(supplierName)}</div>
    </div>
  </div>
</body>
</html>`;
}

export interface ExportInvoicePrintParams {
  branding: PrintBranding;
  numeroControl: string;
  codigoGeneracion?: string;
  selloRecibido?: string | null;
  dateIso: string;
  customerName: string;
  customerDoc?: string;
  countryName?: string;
  customerAddress?: string;
  incoterms?: string;
  paymentMethod: string;
  notes?: string;
  items: Array<{
    sku?: string;
    description: string;
    quantity: number;
    unitPrice: number;
  }>;
}

export function buildExportInvoiceDocumentHtml(params: ExportInvoicePrintParams): string {
  const {
    branding,
    numeroControl,
    codigoGeneracion,
    selloRecibido,
    dateIso,
    customerName,
    customerDoc,
    countryName = 'ESTADOS UNIDOS',
    customerAddress,
    incoterms = 'EXW - En fábrica',
    paymentMethod,
    notes,
    items,
  } = params;

  const total = Number(
    items.reduce((s, it) => s + (Number(it.quantity) || 0) * (Number(it.unitPrice) || 0), 0).toFixed(2)
  );
  const formattedDate = new Date(dateIso || Date.now()).toLocaleString('es-SV', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

  if (branding.visualTemplate?.enabled) {
    return renderVisualTemplateHtml(
      branding.visualTemplate,
      {
        docTitle: 'FACTURA DE EXPORTACIÓN (DTE-11)',
        docNumber: numeroControl,
        dateStr: formattedDate,
        customerName,
        customerNit: customerDoc || 'EXTRANJERO',
        customerAddress: `${customerAddress || ''} (${countryName})`,
        paymentMethod: `${paymentMethod} · ${incoterms}`,
        observations: notes || 'Operación de exportación gravada con tasa 0% IVA (Código C3).',
        items: items.map((it) => ({
          qty: Number(it.quantity) || 0,
          sku: it.sku || '',
          description: it.description,
          unitPrice: Number(it.unitPrice) || 0,
          total: Number(((Number(it.quantity) || 0) * (Number(it.unitPrice) || 0)).toFixed(2)),
        })),
        subtotal: total,
        iva: 0,
        total,
        selloMh: selloRecibido || undefined,
        codGeneracion: codigoGeneracion,
      },
      branding
    );
  }

  const accent = branding.accentColor || '#0369a1';
  const rowsHtml = items
    .map(
      (it, idx) => `
      <tr>
        <td class="ctr">${idx + 1}</td>
        <td class="mono">${esc(it.sku || `EXP-${idx + 1}`)}</td>
        <td><strong>${esc(it.description)}</strong></td>
        <td class="ctr mono">${Number(it.quantity) || 0}</td>
        <td class="num mono">$${Number(it.unitPrice || 0).toFixed(2)}</td>
        <td class="num mono"><strong>$${((Number(it.quantity) || 0) * (Number(it.unitPrice) || 0)).toFixed(2)}</strong></td>
      </tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>Factura de Exportación ${esc(numeroControl)}</title>
  <style>
    @page { size: letter; margin: 12mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: 'Segoe UI', Inter, Arial, sans-serif; color: #0f172a; font-size: 11px; background: #fff; }
    .doc { max-width: 780px; margin: 0 auto; padding: 14px 18px; }
    .header { display: flex; justify-content: space-between; border-bottom: 2.5px solid ${accent}; padding-bottom: 12px; margin-bottom: 14px; }
    .doc-badge { display: inline-block; background: ${accent}; color: #fff; font-weight: 800; font-size: 9.5px; padding: 4px 10px; border-radius: 6px; }
    .doc-number { font-size: 13px; font-weight: 900; font-family: Consolas, monospace; margin-top: 5px; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 14px; }
    .info-card { border: 1px solid #cbd5e1; border-radius: 9px; padding: 10px 12px; background: #f8fafc; }
    .info-card h4 { margin: 0 0 6px 0; font-size: 9.5px; text-transform: uppercase; color: ${accent}; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
    th { background: ${accent}; color: #fff; font-size: 9.5px; padding: 8px 9px; text-align: left; }
    td { padding: 7px 9px; border-bottom: 1px solid #e2e8f0; }
    .ctr { text-align: center; } .num { text-align: right; } .mono { font-family: ui-monospace, Consolas, monospace; }
    .summary { margin-left: auto; width: 265px; border: 1px solid #cbd5e1; border-radius: 9px; overflow: hidden; }
    .s-row { display: flex; justify-content: space-between; padding: 7px 11px; border-bottom: 1px solid #e2e8f0; }
    .s-row.grand { background: ${accent}; color: #fff; font-weight: 900; font-size: 13px; border-bottom: 0; }
    @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
  </style>
</head>
<body>
  <div class="doc">
    <div class="header">
      <div>
        <div style="font-size:17px;font-weight:900;">${esc(branding.companyName)}</div>
        <div style="font-size:10px;color:#475569;">${esc(branding.address || 'El Salvador')} · NIT: ${esc(branding.nit || '—')}</div>
      </div>
      <div style="text-align:right;">
        <div class="doc-badge">FACTURA DE EXPORTACIÓN (DTE-11 · 0% IVA)</div>
        <div class="doc-number">${esc(numeroControl)}</div>
        <div style="font-size:9.5px;color:#475569;">Fecha: ${esc(formattedDate)}</div>
        ${codigoGeneracion ? `<div class="mono" style="font-size:9px;color:#475569;">UUID: ${esc(codigoGeneracion)}</div>` : ''}
        ${selloRecibido ? `<div class="mono" style="font-size:9px;color:#059669;font-weight:700;">Sello MH: ${esc(selloRecibido)}</div>` : ''}
      </div>
    </div>

    <div class="grid-2">
      <div class="info-card">
        <h4>Receptor / Importador</h4>
        <div><strong>${esc(customerName)}</strong></div>
        <div>Doc / Tax ID: <span class="mono">${esc(customerDoc || '—')}</span></div>
        <div>País Destino: <strong>${esc(countryName)}</strong></div>
        <div>Dirección: ${esc(customerAddress || '—')}</div>
      </div>
      <div class="info-card">
        <h4>Condiciones de Exportación</h4>
        <div>Incoterm: <strong>${esc(incoterms)}</strong></div>
        <div>Forma de Pago: ${esc(paymentMethod)}</div>
        <div>Régimen Tributario: Exportación 0% IVA (C3)</div>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th class="ctr" style="width:32px;">#</th>
          <th style="width:90px;">Código</th>
          <th>Descripción</th>
          <th class="ctr" style="width:65px;">Cant.</th>
          <th class="num" style="width:90px;">Precio USD</th>
          <th class="num" style="width:95px;">Total USD</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>

    <div class="summary">
      <div class="s-row"><span>Exportación Gravada (0% IVA):</span><span class="mono">$${total.toFixed(2)}</span></div>
      <div class="s-row grand"><span>TOTAL EXPORTACIÓN USD:</span><span class="mono">$${total.toFixed(2)}</span></div>
    </div>
    ${notes ? `<p style="font-size:10px;color:#475569;margin-top:12px;"><strong>Observaciones:</strong> ${esc(notes)}</p>` : ''}
  </div>
</body>
</html>`;
}

export interface PayrollSlipPrintParams {
  branding: PrintBranding;
  periodLabel: string;
  slipNumber: string;
  employeeName: string;
  employeeEmail: string;
  employeeRole: string;
  baseSalary: number;
  bonusTotal: number;
  isss: number;
  afp: number;
  renta: number;
  loanDeduction: number;
  netPaid: number;
}

export function buildPayrollSlipDocumentHtml(params: PayrollSlipPrintParams): string {
  const {
    branding,
    periodLabel,
    slipNumber,
    employeeName,
    employeeEmail,
    employeeRole,
    baseSalary,
    bonusTotal,
    isss,
    afp,
    renta,
    loanDeduction,
    netPaid,
  } = params;

  const totalIngresos = Number((baseSalary + bonusTotal).toFixed(2));
  const totalDeducciones = Number((isss + afp + renta + loanDeduction).toFixed(2));
  const dateStr = new Date().toLocaleDateString('es-SV');

  if (branding.visualTemplate?.enabled) {
    return renderVisualTemplateHtml(
      branding.visualTemplate,
      {
        docTitle: 'BOLETA DE PAGO DE PLANILLA',
        docNumber: slipNumber,
        dateStr,
        customerName: `${employeeName} (${employeeRole})`,
        customerAddress: employeeEmail,
        paymentMethod: `Período: ${periodLabel}`,
        observations: 'Comprobante de pago salarial conforme al Código de Trabajo de El Salvador.',
        items: [
          { qty: 1, sku: 'ING-01', description: 'Salario Base Devengado', unitPrice: baseSalary, total: baseSalary },
          ...(bonusTotal > 0 ? [{ qty: 1, sku: 'ING-02', description: 'Bonificaciones / Comisiones', unitPrice: bonusTotal, total: bonusTotal }] : []),
          { qty: 1, sku: 'DED-ISSS', description: 'Cotización ISSS (3%)', unitPrice: -isss, total: -isss },
          { qty: 1, sku: 'DED-AFP', description: 'Cotización AFP (7.25%)', unitPrice: -afp, total: -afp },
          { qty: 1, sku: 'DED-ISR', description: 'Retención Renta (ISR)', unitPrice: -renta, total: -renta },
          ...(loanDeduction > 0 ? [{ qty: 1, sku: 'DED-PREST', description: 'Cuota Préstamo / Anticipo', unitPrice: -loanDeduction, total: -loanDeduction }] : []),
        ],
        subtotal: totalIngresos,
        iva: 0,
        retention: totalDeducciones,
        total: netPaid,
      },
      branding
    );
  }

  const accent = branding.accentColor || '#065f46';

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>Boleta de Pago ${esc(slipNumber)} — ${esc(employeeName)}</title>
  <style>
    @page { size: letter; margin: 14mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: 'Segoe UI', Inter, Arial, sans-serif; color: #0f172a; font-size: 11px; background: #fff; }
    .doc { max-width: 740px; margin: 0 auto; padding: 16px 20px; border: 1px solid #cbd5e1; border-radius: 12px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2.5px solid ${accent}; padding-bottom: 10px; margin-bottom: 14px; }
    .doc-badge { display: inline-block; background: ${accent}; color: #fff; font-weight: 800; font-size: 9.5px; padding: 4px 10px; border-radius: 6px; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 14px; }
    .box { border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px; background: #f8fafc; }
    .box h4 { margin: 0 0 6px 0; font-size: 9.5px; text-transform: uppercase; color: ${accent}; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
    th { background: #f1f5f9; color: #334155; font-size: 9.5px; text-transform: uppercase; padding: 7px 10px; text-align: left; border-bottom: 1.5px solid #cbd5e1; }
    td { padding: 7px 10px; border-bottom: 1px solid #e2e8f0; }
    .num { text-align: right; font-family: ui-monospace, Consolas, monospace; }
    .net-banner { display: flex; justify-content: space-between; align-items: center; background: ${accent}; color: #fff; padding: 12px 16px; border-radius: 9px; margin-bottom: 24px; }
    .sig-row { display: grid; grid-template-columns: 1fr 1fr; gap: 28px; margin-top: 38px; }
    .sig-box { border-top: 1px solid #475569; padding-top: 6px; text-align: center; font-size: 10px; }
    @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
  </style>
</head>
<body>
  <div class="doc">
    <div class="header">
      <div>
        <div style="font-size:16px;font-weight:900;">${esc(branding.companyName)}</div>
        <div style="font-size:10px;color:#475569;">${esc(branding.address || 'El Salvador')} · NIT: ${esc(branding.nit || '—')}</div>
      </div>
      <div style="text-align:right;">
        <div class="doc-badge">BOLETA DE PAGO DE PLANILLA</div>
        <div style="font-family:Consolas,monospace;font-weight:800;font-size:12px;margin-top:4px;">${esc(slipNumber)}</div>
        <div style="font-size:9.5px;color:#475569;">Período: ${esc(periodLabel)} · Emisión: ${esc(dateStr)}</div>
      </div>
    </div>

    <div class="grid-2">
      <div class="box">
        <h4>Colaborador</h4>
        <div><strong>${esc(employeeName)}</strong></div>
        <div style="color:#475569;font-size:10px;">${esc(employeeEmail)}</div>
      </div>
      <div class="box">
        <h4>Cargo / Referencia</h4>
        <div>Cargo: <strong style="text-transform:uppercase;">${esc(employeeRole)}</strong></div>
        <div>Moneda: <strong>Dólares (USD)</strong></div>
      </div>
    </div>

    <div class="grid-2">
      <div>
        <table>
          <thead><tr><th>Ingresos Devengados</th><th class="num">Monto</th></tr></thead>
          <tbody>
            <tr><td>Salario Base</td><td class="num">$${baseSalary.toFixed(2)}</td></tr>
            <tr><td>Bonificaciones / Comisiones</td><td class="num">$${bonusTotal.toFixed(2)}</td></tr>
            <tr style="font-weight:800;background:#f8fafc;"><td>Total Ingresos</td><td class="num">$${totalIngresos.toFixed(2)}</td></tr>
          </tbody>
        </table>
      </div>
      <div>
        <table>
          <thead><tr><th>Deducciones de Ley y Varios</th><th class="num">Monto</th></tr></thead>
          <tbody>
            <tr><td>ISSS (3% tope $30)</td><td class="num" style="color:#be123c;">-$${isss.toFixed(2)}</td></tr>
            <tr><td>AFP (7.25%)</td><td class="num" style="color:#be123c;">-$${afp.toFixed(2)}</td></tr>
            <tr><td>Retención Renta (ISR)</td><td class="num" style="color:#be123c;">-$${renta.toFixed(2)}</td></tr>
            <tr><td>Préstamos / Anticipos</td><td class="num" style="color:#b45309;">-$${loanDeduction.toFixed(2)}</td></tr>
            <tr style="font-weight:800;background:#f8fafc;"><td>Total Deducciones</td><td class="num" style="color:#be123c;">-$${totalDeducciones.toFixed(2)}</td></tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="net-banner">
      <div>
        <div style="font-size:10px;text-transform:uppercase;opacity:0.85;">Líquido a Recibir</div>
        <div style="font-size:12px;font-weight:600;">Recibí conforme el valor neto correspondiente al período ${esc(periodLabel)}</div>
      </div>
      <div style="font-size:22px;font-weight:900;font-family:Consolas,monospace;">$${netPaid.toFixed(2)}</div>
    </div>

    <div class="sig-row">
      <div class="sig-box"><strong>Firma y Sello Empleador</strong><br/>${esc(branding.companyName)}</div>
      <div class="sig-box"><strong>Firma del Colaborador (Recibido)</strong><br/>${esc(employeeName)}</div>
    </div>
  </div>
</body>
</html>`;
}

export interface CompactPayrollSlipItem {
  slipNumber: string;
  employeeName: string;
  employeeRole: string;
  periodLabel: string;
  paymentMethodLabel: string;
  baseSalary: number;
  bonusTotal: number;
  isss: number;
  afp: number;
  renta: number;
  loanDeduction: number;
  netPaid: number;
}

/**
 * Genera una hoja tamaño Carta con 6 boletas de pago compactas (cuadrícula 2×3)
 * con líneas punteadas de corte, optimizada para ahorro de papel.
 */
export function buildCompactPayrollSlipsGridHtml(
  slips: CompactPayrollSlipItem[],
  branding: PrintBranding
): string {
  const esc = (s: any) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const chunks: CompactPayrollSlipItem[][] = [];
  for (let i = 0; i < slips.length; i += 6) {
    chunks.push(slips.slice(i, i + 6));
  }

  const pagesHtml = chunks
    .map((chunk) => {
      const cards = chunk
        .map((s) => {
          const totalIng = s.baseSalary + s.bonusTotal;
          const totalDed = s.isss + s.afp + s.renta + s.loanDeduction;
          return `
            <div class="slip-card">
              <div class="slip-head">
                <div>
                  <div class="co">${esc(branding.companyName)}</div>
                  <div class="sub">BOLETA DE PAGO · ${esc(s.periodLabel)}</div>
                </div>
                <div class="badge">${esc(s.paymentMethodLabel)}</div>
              </div>
              <div class="emp-bar">
                <strong>${esc(s.employeeName)}</strong>
                <span>${esc(s.employeeRole)} · ${esc(s.slipNumber)}</span>
              </div>
              <div class="cols">
                <table>
                  <tr><th colspan="2">Ingresos</th></tr>
                  <tr><td>Base/Extras</td><td class="num">$${s.baseSalary.toFixed(2)}</td></tr>
                  <tr><td>Comis./Bono</td><td class="num">$${s.bonusTotal.toFixed(2)}</td></tr>
                  <tr class="tot"><td>Total Ing.</td><td class="num">$${totalIng.toFixed(2)}</td></tr>
                </table>
                <table>
                  <tr><th colspan="2">Deducciones</th></tr>
                  <tr><td>ISSS / AFP</td><td class="num">-$${(s.isss + s.afp).toFixed(2)}</td></tr>
                  <tr><td>ISR / Otros</td><td class="num">-$${(s.renta + s.loanDeduction).toFixed(2)}</td></tr>
                  <tr class="tot"><td>Total Ded.</td><td class="num">-$${totalDed.toFixed(2)}</td></tr>
                </table>
              </div>
              <div class="net-bar">
                <span>NETO A RECIBIR</span>
                <strong>$${s.netPaid.toFixed(2)}</strong>
              </div>
              <div class="sig">
                <div><span>Firma Empleador</span></div>
                <div><span>Firma Recibido</span></div>
              </div>
            </div>
          `;
        })
        .join('');

      return `<div class="sheet-page">${cards}</div>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>Boletas de Pago Compactas (6 por hoja)</title>
<style>
  @page { size: letter portrait; margin: 7mm; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 0; font-family: Arial, Helvetica, sans-serif; color: #0f172a; background: #fff; }
  .sheet-page {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    grid-template-rows: repeat(3, 1fr);
    gap: 5mm;
    width: 100%;
    height: 263mm;
    page-break-after: always;
  }
  .sheet-page:last-child { page-break-after: auto; }
  .slip-card {
    border: 1px dashed #64748b;
    border-radius: 6px;
    padding: 7px 9px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    overflow: hidden;
  }
  .slip-head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; }
  .co { font-size: 10px; font-weight: 900; text-transform: uppercase; color: #0f172a; }
  .sub { font-size: 7.5px; color: #475569; margin-top: 1px; }
  .badge { font-size: 7.5px; font-weight: 800; padding: 2px 5px; border-radius: 4px; background: #e0e7ff; color: #3730a3; text-transform: uppercase; }
  .emp-bar { display: flex; justify-content: space-between; align-items: baseline; background: #f8fafc; padding: 4px 6px; border-radius: 4px; margin: 4px 0; font-size: 9px; }
  .emp-bar span { font-size: 7.5px; color: #64748b; font-family: monospace; }
  .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 5px; }
  table { width: 100%; border-collapse: collapse; font-size: 8px; }
  th { text-align: left; background: #f1f5f9; padding: 2px 4px; font-size: 7.5px; text-transform: uppercase; border-bottom: 1px solid #cbd5e1; }
  td { padding: 2px 4px; border-bottom: 1px solid #f1f5f9; }
  td.num { text-align: right; font-family: Consolas, monospace; font-weight: 600; }
  tr.tot td { font-weight: 800; background: #f8fafc; border-top: 1px solid #cbd5e1; }
  .net-bar { display: flex; justify-content: space-between; align-items: center; background: #0f172a; color: #fff; padding: 4px 8px; border-radius: 4px; margin: 4px 0; font-size: 9px; }
  .net-bar strong { font-size: 12px; font-family: Consolas, monospace; }
  .sig { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 10px; text-align: center; }
  .sig div { border-top: 1px solid #475569; padding-top: 2px; font-size: 7.5px; color: #475569; }
</style>
</head>
<body>${pagesHtml}</body>
</html>`;
}

export interface ExecutiveRemittanceReportParams {
  branding: PrintBranding;
  periodLabel: string;
  fromDate: string;
  toDate: string;
  generatedBy?: string;
  closings: Array<{
    date: string;
    closedBy: string;
    systemCashSales: number;
    expenses: number;
    deliveryCashCounted: number;
    physicalCheckFound: number;
    remittableTotal: number;
    physicalCardFound: number;
    physicalTransferFound: number;
    systemCreditSales: number;
    cashDifference: number;
    remittanceCode?: string;
    voucherNumber?: string;
  }>;
  remittances: Array<{
    code: string;
    depositDate: string;
    bankAccountName: string;
    voucherNumber: string;
    depositedBy: string;
    closingDates: string[];
    expectedTotal: number;
    depositedAmount: number;
    difference: number;
    reviewStatus: string;
    reviewedBy?: string;
  }>;
}

export function buildExecutiveRemittanceReportHtml(params: ExecutiveRemittanceReportParams): string {
  const { branding, periodLabel, fromDate, toDate, generatedBy, closings, remittances } = params;
  const accent = branding.accentColor || '#1e3a8a';

  const sum = (fn: (c: ExecutiveRemittanceReportParams['closings'][number]) => number) =>
    closings.reduce((acc, c) => acc + Number(fn(c) || 0), 0);

  const totCashSales = sum((c) => c.systemCashSales);
  const totExpenses = sum((c) => c.expenses);
  const totDeliveryCash = sum((c) => c.deliveryCashCounted);
  const totChecks = sum((c) => c.physicalCheckFound);
  const totRemittable = sum((c) => c.remittableTotal);
  const totCard = sum((c) => c.physicalCardFound);
  const totTransfer = sum((c) => c.physicalTransferFound);
  const totCredit = sum((c) => c.systemCreditSales);
  const totCashDiff = sum((c) => c.cashDifference);

  const totDeposited = remittances.reduce((s, r) => s + Number(r.depositedAmount || 0), 0);
  const pendingRemittanceAmt = Number((totRemittable - totDeposited).toFixed(2));

  const closingRowsHtml =
    closings.length === 0
      ? `<tr><td colspan="12" style="text-align:center;padding:18px;color:#64748b;">No hay cierres diarios registrados en este rango.</td></tr>`
      : closings
          .map(
            (c) => `
          <tr>
            <td style="font-weight:700;white-space:nowrap;">${esc(c.date)}</td>
            <td>${esc(c.closedBy)}</td>
            <td class="num">$${c.systemCashSales.toFixed(2)}</td>
            <td class="num">$${c.expenses.toFixed(2)}</td>
            <td class="num strong">$${c.deliveryCashCounted.toFixed(2)}</td>
            <td class="num">$${c.physicalCheckFound.toFixed(2)}</td>
            <td class="num strong" style="color:${accent};">$${c.remittableTotal.toFixed(2)}</td>
            <td class="num">$${c.physicalCardFound.toFixed(2)}</td>
            <td class="num">$${c.physicalTransferFound.toFixed(2)}</td>
            <td class="num">$${c.systemCreditSales.toFixed(2)}</td>
            <td class="num" style="color:${Math.abs(c.cashDifference) < 0.01 ? '#047857' : c.cashDifference < 0 ? '#be123c' : '#b45309'};font-weight:700;">
              ${c.cashDifference >= 0 ? '+' : '-'}$${Math.abs(c.cashDifference).toFixed(2)}
            </td>
            <td style="font-size:8.5px;white-space:nowrap;">
              ${
                c.remittanceCode
                  ? `<span class="pill ok">${esc(c.remittanceCode)} · #${esc(c.voucherNumber || '')}</span>`
                  : `<span class="pill warn">Pendiente</span>`
              }
            </td>
          </tr>`
          )
          .join('');

  const remittanceRowsHtml =
    remittances.length === 0
      ? `<tr><td colspan="8" style="text-align:center;padding:14px;color:#64748b;">Sin boletas de remesa vinculadas a este bloque.</td></tr>`
      : remittances
          .map(
            (r) => `
          <tr>
            <td class="strong">${esc(r.code)}</td>
            <td>${esc(r.depositDate)}</td>
            <td>${esc(r.bankAccountName)}</td>
            <td style="font-family:Consolas,monospace;font-weight:700;">#${esc(r.voucherNumber)}</td>
            <td>${esc(r.closingDates.join(', '))}</td>
            <td class="num">$${r.expectedTotal.toFixed(2)}</td>
            <td class="num strong">$${r.depositedAmount.toFixed(2)}</td>
            <td>
              <span class="pill ${r.reviewStatus === 'APROBADO' ? 'ok' : r.reviewStatus === 'OBSERVADO' ? 'bad' : 'warn'}">
                ${esc(r.reviewStatus === 'APROBADO' ? 'Aprobado' : r.reviewStatus === 'OBSERVADO' ? 'Observado' : 'Por Revisar')}
              </span>
            </td>
          </tr>`
          )
          .join('');

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8" />
<title>Reporte Ejecutivo de Cortes y Remesas (${esc(fromDate)} a ${esc(toDate)})</title>
<style>
  @page { size: letter landscape; margin: 10mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; font-size: 10px; }
  .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2.5px solid ${accent}; padding-bottom: 10px; margin-bottom: 12px; }
  .brand { display: flex; align-items: center; gap: 12px; }
  .brand img { max-height: 46px; max-width: 150px; object-fit: contain; }
  .brand h1 { margin: 0; font-size: 16px; font-weight: 900; color: #0f172a; }
  .brand p { margin: 2px 0 0; font-size: 9px; color: #475569; }
  .meta { text-align: right; }
  .meta .badge { display: inline-block; background: ${accent}; color: #fff; padding: 4px 10px; border-radius: 6px; font-weight: 800; font-size: 10px; letter-spacing: 0.4px; }
  .meta .dates { margin-top: 4px; font-size: 9.5px; font-weight: 700; color: #334155; }
  .kpis { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; margin-bottom: 12px; }
  .kpi { border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 10px; background: #f8fafc; }
  .kpi .lbl { font-size: 8px; text-transform: uppercase; font-weight: 700; color: #64748b; letter-spacing: 0.4px; }
  .kpi .val { font-size: 14px; font-weight: 900; font-family: Consolas, monospace; margin-top: 3px; color: #0f172a; }
  .section-title { font-size: 10px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.5px; color: ${accent}; margin: 12px 0 5px; }
  table { width: 100%; border-collapse: collapse; font-size: 9px; }
  th { background: ${accent}; color: #fff; padding: 5px 6px; text-align: left; font-weight: 700; font-size: 8px; text-transform: uppercase; }
  th.num, td.num { text-align: right; font-family: Consolas, monospace; }
  td { padding: 5px 6px; border-bottom: 1px solid #e2e8f0; }
  td.strong { font-weight: 800; }
  tr.totals td { background: #f1f5f9; border-top: 2px solid ${accent}; font-weight: 900; font-size: 9.5px; }
  .pill { display: inline-block; padding: 2px 6px; border-radius: 99px; font-size: 8px; font-weight: 800; }
  .pill.ok { background: #dcfce7; color: #166534; }
  .pill.warn { background: #fef3c7; color: #92400e; }
  .pill.bad { background: #ffe4e6; color: #9f1239; }
  .sigs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 28px; margin-top: 26px; text-align: center; }
  .sigs div { border-top: 1px solid #475569; padding-top: 4px; font-size: 9px; color: #334155; font-weight: 700; }
  .foot { margin-top: 14px; font-size: 8px; color: #64748b; display: flex; justify-content: space-between; }
</style>
</head>
<body>
  <div class="header">
    <div class="brand">
      ${branding.showLogo && branding.logoUrl ? `<img src="${esc(branding.logoUrl)}" alt="Logo" />` : ''}
      <div>
        <h1>${esc(branding.companyName || 'ERP NEXWAY')}</h1>
        <p>${esc(branding.address || '')} ${branding.nit ? `· NIT: ${esc(branding.nit)}` : ''}</p>
      </div>
    </div>
    <div class="meta">
      <div class="badge">REPORTE EJECUTIVO DE CORTES Y REMESAS</div>
      <div class="dates">${esc(periodLabel)} · Del ${esc(fromDate)} al ${esc(toDate)}</div>
    </div>
  </div>

  <div class="kpis">
    <div class="kpi">
      <div class="lbl">Efectivo + Cheques (Remesable)</div>
      <div class="val" style="color:${accent};">$${totRemittable.toFixed(2)}</div>
    </div>
    <div class="kpi">
      <div class="lbl">Remesado en Banco</div>
      <div class="val" style="color:#047857;">$${totDeposited.toFixed(2)}</div>
    </div>
    <div class="kpi">
      <div class="lbl">Pendiente / Diferencia</div>
      <div class="val" style="color:${Math.abs(pendingRemittanceAmt) < 0.01 ? '#047857' : '#be123c'};">$${pendingRemittanceAmt.toFixed(2)}</div>
    </div>
    <div class="kpi">
      <div class="lbl">Tarjetas POS + Transf.</div>
      <div class="val">$${(totCard + totTransfer).toFixed(2)}</div>
    </div>
    <div class="kpi">
      <div class="lbl">Dif. Acumulada Caja</div>
      <div class="val" style="color:${Math.abs(totCashDiff) < 0.01 ? '#047857' : '#be123c'};">${totCashDiff >= 0 ? '+' : '-'}$${Math.abs(totCashDiff).toFixed(2)}</div>
    </div>
  </div>

  <div class="section-title">1. Detalle Diario de Arqueos de Caja (${closings.length} día(s))</div>
  <table>
    <thead>
      <tr>
        <th>Fecha</th>
        <th>Cajero</th>
        <th class="num">Vta Efec.</th>
        <th class="num">Gastos</th>
        <th class="num">Efec. Entr.</th>
        <th class="num">Cheques</th>
        <th class="num">Total Remes.</th>
        <th class="num">Tarj. POS</th>
        <th class="num">Transf.</th>
        <th class="num">Crédito</th>
        <th class="num">Dif. Caja</th>
        <th>Estado Remesa</th>
      </tr>
    </thead>
    <tbody>
      ${closingRowsHtml}
      <tr class="totals">
        <td colspan="2">TOTAL CONSOLIDADO</td>
        <td class="num">$${totCashSales.toFixed(2)}</td>
        <td class="num">$${totExpenses.toFixed(2)}</td>
        <td class="num">$${totDeliveryCash.toFixed(2)}</td>
        <td class="num">$${totChecks.toFixed(2)}</td>
        <td class="num" style="color:${accent};">$${totRemittable.toFixed(2)}</td>
        <td class="num">$${totCard.toFixed(2)}</td>
        <td class="num">$${totTransfer.toFixed(2)}</td>
        <td class="num">$${totCredit.toFixed(2)}</td>
        <td class="num">${totCashDiff >= 0 ? '+' : '-'}$${Math.abs(totCashDiff).toFixed(2)}</td>
        <td></td>
      </tr>
    </tbody>
  </table>

  <div class="section-title">2. Remesas Bancarias Vinculadas (${remittances.length})</div>
  <table>
    <thead>
      <tr>
        <th>Lote</th>
        <th>Fecha Dep.</th>
        <th>Banco Destino</th>
        <th>Boleta</th>
        <th>Cierres Cubiertos</th>
        <th class="num">Esperado</th>
        <th class="num">Depositado</th>
        <th>Revisión Gerencia</th>
      </tr>
    </thead>
    <tbody>
      ${remittanceRowsHtml}
    </tbody>
  </table>

  <div class="sigs">
    <div>Elaborado / Finanzas</div>
    <div>Revisado / Gerencia</div>
    <div>Auditoría / Archivo</div>
  </div>

  <div class="foot">
    <span>Emitido: ${new Date().toLocaleString('es-SV')} ${generatedBy ? `· Por: ${esc(generatedBy)}` : ''}</span>
    <span>ERP NEXWAY — Control Interno de Efectivo y Remesas</span>
  </div>
</body>
</html>`;
}

export interface PayrollSignatureSheetRow {
  employeeName: string;
  employeeRole: string;
  fiscalRegime?: string;
  dui?: string;
  paymentMethodLabel: 'TRANSF.' | 'EFEC.' | string;
  baseSalary: number;
  overtimeBonus: number;
  commissionsBonus: number;
  isss: number;
  afp: number;
  renta: number;
  loanDeduction: number;
  otherDeductions: number;
  netPaid: number;
}

export interface PayrollSignatureSheetParams {
  branding: PrintBranding;
  periodLabel: string;
  folio: string;
  paymentAccountLabel: string;
  issuedDateLabel?: string;
  generatedBy?: string;
  rows: PayrollSignatureSheetRow[];
}

/**
 * Genera la Planilla General de Pago de Salarios en formato Carta Horizontal (Landscape)
 * con desglose completo de devengos, deducciones de ley, neto a pagar, columna de firma
 * de recibido por colaborador, totales consolidados y firmas de autorización.
 */
export function buildPayrollSignatureSheetHtml(params: PayrollSignatureSheetParams): string {
  const { branding, periodLabel, folio, paymentAccountLabel, issuedDateLabel, generatedBy, rows } = params;
  const accent = branding.accentColor && /^#[0-9a-fA-F]{6}$/.test(branding.accentColor)
    ? branding.accentColor
    : '#312e81';

  const fmt = (n: number) =>
    '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const sum = (fn: (r: PayrollSignatureSheetRow) => number) =>
    rows.reduce((acc, r) => acc + Number(fn(r) || 0), 0);

  const totBase = sum((r) => r.baseSalary);
  const totExtra = sum((r) => r.overtimeBonus);
  const totBonus = sum((r) => r.commissionsBonus);
  const totIsss = sum((r) => r.isss);
  const totAfp = sum((r) => r.afp);
  const totRenta = sum((r) => r.renta);
  const totLoan = sum((r) => r.loanDeduction);
  const totOther = sum((r) => r.otherDeductions);
  const totNet = sum((r) => r.netPaid);

  const transferRows = rows.filter((r) => String(r.paymentMethodLabel || '').toUpperCase().includes('TRANS'));
  const cashRows = rows.filter((r) => !String(r.paymentMethodLabel || '').toUpperCase().includes('TRANS'));
  const transferNet = transferRows.reduce((s, r) => s + Number(r.netPaid || 0), 0);
  const cashNet = cashRows.reduce((s, r) => s + Number(r.netPaid || 0), 0);

  // Referencia de aportes patronales El Salvador (ISSS Patronal 7.50% tope $1,000, AFP Patronal 8.75%)
  const planillaRows = rows.filter((r) => !String(r.fiscalRegime || '').toUpperCase().includes('EXCLUIDO'));
  const isssPatronal = planillaRows.reduce((acc, r) => {
    const grav = Math.max(0, Number(r.baseSalary || 0) + Number(r.overtimeBonus || 0) + Number(r.commissionsBonus || 0));
    const capped = Math.min(grav, 1000);
    return acc + Number((capped * 0.075).toFixed(2));
  }, 0);
  const afpPatronal = planillaRows.reduce((acc, r) => {
    const grav = Math.max(0, Number(r.baseSalary || 0) + Number(r.overtimeBonus || 0) + Number(r.commissionsBonus || 0));
    return acc + Number((grav * 0.0875).toFixed(2));
  }, 0);
  const totalPatronal = Number((isssPatronal + afpPatronal).toFixed(2));

  const issuedStr = issuedDateLabel || new Date().toLocaleDateString('es-SV');
  const companyTitle = branding.razonSocial || branding.companyName || 'ERP NEXWAY';
  const companyMeta = [
    branding.nit ? `NIT: ${esc(branding.nit)}` : '',
    branding.nrc ? `NRC: ${esc(branding.nrc)}` : '',
    branding.address ? esc(branding.address) : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const rowsHtml =
    rows.length === 0
      ? `<tr><td colspan="14" style="text-align:center;padding:20px;color:#64748b;">No hay colaboradores activos con montos en esta planilla.</td></tr>`
      : rows
          .map((r, idx) => {
            const isCash = !String(r.paymentMethodLabel || '').toUpperCase().includes('TRANS');
            return `
              <tr>
                <td style="text-align:center;font-weight:700;color:#64748b;">${idx + 1}</td>
                <td>
                  <div style="font-weight:800;color:#0f172a;line-height:1.2;">${esc(r.employeeName)}</div>
                  <div style="font-size:8.5px;color:#64748b;margin-top:1px;">${esc(r.employeeRole)}${r.fiscalRegime ? ` · ${esc(r.fiscalRegime)}` : ''}</div>
                </td>
                <td style="text-align:center;font-family:Consolas,monospace;font-size:9px;color:#334155;">${esc(r.dui || '—')}</td>
                <td style="text-align:center;">
                  <span class="pill ${isCash ? 'efec' : 'transf'}">${esc(isCash ? 'EFEC.' : 'TRANSF.')}</span>
                </td>
                <td class="num strong">${fmt(r.baseSalary)}</td>
                <td class="num" style="color:#334155;">${r.overtimeBonus > 0 ? `+${fmt(r.overtimeBonus)}` : '—'}</td>
                <td class="num" style="color:#1d4ed8;">${r.commissionsBonus > 0 ? `+${fmt(r.commissionsBonus)}` : '—'}</td>
                <td class="num neg">${r.isss > 0 ? `-${fmt(r.isss)}` : '$0.00'}</td>
                <td class="num neg">${r.afp > 0 ? `-${fmt(r.afp)}` : '$0.00'}</td>
                <td class="num neg">${r.renta > 0 ? `-${fmt(r.renta)}` : '$0.00'}</td>
                <td class="num warn">${r.loanDeduction > 0 ? `-${fmt(r.loanDeduction)}` : '—'}</td>
                <td class="num warn">${r.otherDeductions > 0 ? `-${fmt(r.otherDeductions)}` : '—'}</td>
                <td class="num net-cell">${fmt(r.netPaid)}</td>
                <td style="padding:3px 7px;">
                  <div class="sig-box">Firma / Recibido</div>
                </td>
              </tr>`;
          })
          .join('');

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8" />
<title>Planilla General de Pago — ${esc(folio)} (${esc(periodLabel)})</title>
<style>
  @page { size: letter landscape; margin: 9mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Segoe UI', Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; padding: 0; background: #fff; font-size: 10px; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; gap: 14px; border-bottom: 2.5px solid ${accent}; padding-bottom: 10px; margin-bottom: 12px; }
  .brand { display: flex; align-items: center; gap: 11px; }
  .brand img { max-height: 46px; max-width: 140px; object-fit: contain; }
  .brand-initials { width: 42px; height: 42px; border-radius: 9px; background: ${accent}; color: #fff; display: flex; align-items: center; justify-content: center; font-weight: 900; font-size: 15px; flex-shrink: 0; }
  .brand h1 { margin: 0; font-size: 14.5px; font-weight: 900; text-transform: uppercase; letter-spacing: -0.2px; color: #0f172a; }
  .brand .meta-line { font-size: 9px; color: #475569; margin-top: 2px; }
  .brand .doc-title { font-size: 10px; font-weight: 800; color: ${accent}; margin-top: 3px; text-transform: uppercase; letter-spacing: 0.3px; }
  .meta-box { display: grid; grid-template-columns: auto auto; gap: 2px 14px; font-size: 9.5px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 7px 11px; flex-shrink: 0; }
  .meta-box .k { color: #64748b; font-weight: 600; }
  .meta-box .v { text-align: right; font-weight: 800; color: #0f172a; font-family: Consolas, monospace; }

  table.sheet { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
  table.sheet thead { display: table-header-group; }
  table.sheet tr { break-inside: avoid; page-break-inside: avoid; }
  table.sheet th { background: #0f172a; color: #fff; font-size: 8.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.25px; padding: 6px 5px; border: 1px solid #1e293b; white-space: nowrap; }
  table.sheet th.net-th { background: ${accent}; }
  table.sheet td { padding: 6px 5px; border: 1px solid #cbd5e1; font-size: 9.5px; vertical-align: middle; }
  table.sheet tbody tr:nth-child(even) { background: #f8fafc; }
  table.sheet td.num { text-align: right; font-family: Consolas, monospace; white-space: nowrap; }
  table.sheet td.strong { font-weight: 800; }
  table.sheet td.neg { color: #be123c; }
  table.sheet td.warn { color: #b45309; }
  table.sheet td.net-cell { font-weight: 900; color: #047857; background: #ecfdf5; font-size: 10.5px; }
  table.sheet tfoot td { background: #eef2ff; border-top: 2px solid ${accent}; font-weight: 900; font-size: 10px; padding: 7px 5px; }
  table.sheet tfoot td.net-total { background: #d1fae5; color: #065f46; font-size: 11px; }

  .pill { display: inline-block; font-size: 8px; font-weight: 800; padding: 1px 5px; border-radius: 4px; border: 1px solid #cbd5e1; text-transform: uppercase; }
  .pill.transf { background: #e0f2fe; border-color: #7dd3fc; color: #0369a1; }
  .pill.efec { background: #dcfce7; border-color: #86efac; color: #15803d; }

  .sig-box { min-width: 145px; height: 28px; border-bottom: 1px dashed #64748b; display: flex; align-items: flex-end; justify-content: center; font-size: 7.5px; color: #94a3b8; padding-bottom: 2px; }

  .summary-grid { display: grid; grid-template-columns: 5fr 4fr 3fr; gap: 10px; margin-top: 12px; break-inside: avoid; page-break-inside: avoid; }
  .sum-box { border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 10px; background: #f8fafc; }
  .sum-box.legal { background: #fffbeb; border-color: #fde68a; }
  .sum-box h4 { margin: 0 0 6px; font-size: 8.5px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.4px; color: #334155; }
  .sum-box.legal h4 { color: #92400e; }
  .sum-row { display: flex; justify-content: space-between; font-size: 9.5px; margin-bottom: 3px; }
  .sum-row .amt { font-family: Consolas, monospace; font-weight: 800; }
  .sum-row.total { border-top: 1px solid #cbd5e1; padding-top: 4px; margin-top: 4px; font-weight: 900; font-size: 10px; }
  .legal-text { margin: 0; font-size: 8.5px; line-height: 1.4; color: #78350f; }

  .auth-sigs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 30px; margin-top: 28px; break-inside: avoid; page-break-inside: avoid; }
  .auth-sig { text-align: center; }
  .auth-sig .line { border-bottom: 1px solid #334155; height: 26px; margin: 0 12px; }
  .auth-sig .role { font-size: 9.5px; font-weight: 900; text-transform: uppercase; margin-top: 5px; color: #0f172a; }
  .auth-sig .sub { font-size: 8.5px; color: #64748b; }

  .foot { margin-top: 14px; padding-top: 6px; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; font-size: 8.5px; color: #64748b; }
</style>
</head>
<body>
  <div class="header">
    <div class="brand">
      ${
        branding.showLogo && branding.logoUrl
          ? `<img src="${esc(branding.logoUrl)}" alt="Logo" />`
          : `<div class="brand-initials">${esc(companyTitle.slice(0, 2).toUpperCase())}</div>`
      }
      <div>
        <h1>${esc(companyTitle)}</h1>
        ${companyMeta ? `<div class="meta-line">${companyMeta}</div>` : ''}
        <div class="doc-title">Planilla General de Pago de Salarios y Constancia de Recibido</div>
      </div>
    </div>
    <div class="meta-box">
      <span class="k">Período:</span><span class="v">${esc(periodLabel)}</span>
      <span class="k">Folio / Corrida:</span><span class="v" style="color:${accent};">${esc(folio)}</span>
      <span class="k">Cuenta de Pago:</span><span class="v">${esc(paymentAccountLabel)}</span>
      <span class="k">Fecha Emisión:</span><span class="v">${esc(issuedStr)}</span>
    </div>
  </div>

  <table class="sheet">
    <thead>
      <tr>
        <th style="width:24px;text-align:center;">#</th>
        <th style="text-align:left;min-width:155px;">Colaborador / Cargo</th>
        <th style="width:74px;text-align:center;">DUI</th>
        <th style="width:56px;text-align:center;">Pago</th>
        <th style="width:64px;text-align:right;">Base ($)</th>
        <th style="width:60px;text-align:right;">H. Extra (+)</th>
        <th style="width:64px;text-align:right;">Comis./Bono</th>
        <th style="width:56px;text-align:right;">ISSS (3%)</th>
        <th style="width:60px;text-align:right;">AFP (7.25%)</th>
        <th style="width:52px;text-align:right;">ISR</th>
        <th style="width:58px;text-align:right;">Préstamo</th>
        <th style="width:58px;text-align:right;">Otros Desc.</th>
        <th class="net-th" style="width:72px;text-align:right;">Neto ($)</th>
        <th style="width:155px;text-align:center;">Firma de Recibido</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
    <tfoot>
      <tr>
        <td colspan="4" style="text-align:right;text-transform:uppercase;color:${accent};">TOTALES PLANILLA (${rows.length} colab.)</td>
        <td class="num">${fmt(totBase)}</td>
        <td class="num">${fmt(totExtra)}</td>
        <td class="num">${fmt(totBonus)}</td>
        <td class="num neg">-${fmt(totIsss)}</td>
        <td class="num neg">-${fmt(totAfp)}</td>
        <td class="num neg">-${fmt(totRenta)}</td>
        <td class="num warn">-${fmt(totLoan)}</td>
        <td class="num warn">-${fmt(totOther)}</td>
        <td class="num net-total">${fmt(totNet)}</td>
        <td style="text-align:center;font-size:8.5px;color:#475569;">VERIFICADO</td>
      </tr>
    </tfoot>
  </table>

  <div class="summary-grid">
    <div class="sum-box">
      <h4>Resumen de Desembolso por Modalidad</h4>
      <div class="sum-row"><span>Transferencia Bancaria (${transferRows.length} colab.):</span><span class="amt" style="color:#0369a1;">${fmt(transferNet)}</span></div>
      <div class="sum-row"><span>Pago en Efectivo / Caja (${cashRows.length} colab.):</span><span class="amt" style="color:#15803d;">${fmt(cashNet)}</span></div>
      <div class="sum-row total"><span>TOTAL LÍQUIDO A DESEMBOLSAR:</span><span class="amt">${fmt(totNet)}</span></div>
    </div>
    <div class="sum-box">
      <h4>Provisiones Patronales de Ley (Referencia SV)</h4>
      <div class="sum-row"><span>ISSS Patronal (7.50%):</span><span class="amt">${fmt(isssPatronal)}</span></div>
      <div class="sum-row"><span>AFP Patronal (8.75%):</span><span class="amt">${fmt(afpPatronal)}</span></div>
      <div class="sum-row total"><span>Total Aporte Patronal:</span><span class="amt" style="color:${accent};">${fmt(totalPatronal)}</span></div>
    </div>
    <div class="sum-box legal">
      <h4>Constancia de Conformidad</h4>
      <p class="legal-text">Con mi firma declaro haber recibido a entera satisfacción el monto neto correspondiente al período indicado, conforme al detalle de devengos y deducciones de ley.</p>
    </div>
  </div>

  <div class="auth-sigs">
    <div class="auth-sig">
      <div class="line"></div>
      <div class="role">Elaborado por</div>
      <div class="sub">Recursos Humanos / Planillas</div>
    </div>
    <div class="auth-sig">
      <div class="line"></div>
      <div class="role">Revisado por</div>
      <div class="sub">Contabilidad y Finanzas</div>
    </div>
    <div class="auth-sig">
      <div class="line"></div>
      <div class="role">Autorizado por</div>
      <div class="sub">Gerencia General / Administración</div>
    </div>
  </div>

  <div class="foot">
    <span>Emitido: ${new Date().toLocaleString('es-SV')}${generatedBy ? ` · Por: ${esc(generatedBy)}` : ''}</span>
    <span>ERP NEXWAY — Planilla General Oficial (${rows.length} colaborador(es))</span>
  </div>
</body>
</html>`;
}
