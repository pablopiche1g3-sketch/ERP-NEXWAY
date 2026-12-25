import { supabase } from '@/supabase/client';
import type { PrintBranding } from '@/lib/print-engine';

export type CreditGuaranteeType =
  | 'NINGUNA'
  | 'PAGARE'
  | 'CHEQUE_GARANTIA'
  | 'FIADOR'
  | 'DEPOSITO_GARANTIA'
  | 'CONTRATO_CREDITO';

export const GUARANTEE_TYPE_LABELS: Record<CreditGuaranteeType, string> = {
  NINGUNA: 'Sin garantía adicional',
  PAGARE: 'Pagaré firmado',
  CHEQUE_GARANTIA: 'Cheque en garantía',
  FIADOR: 'Fiador / Codeudor solidario',
  DEPOSITO_GARANTIA: 'Depósito en garantía',
  CONTRATO_CREDITO: 'Contrato comercial de crédito',
};

export interface CustomerCreditDossier {
  guaranteeType: CreditGuaranteeType;
  guaranteeDetail?: string;
  guarantorName?: string;
  guarantorDui?: string;
  guarantorPhone?: string;
  lateFeeRatePct?: number;
  reqDuiNit?: boolean;
  reqNrcIva?: boolean;
  reqAddressProof?: boolean;
  reqFinancials?: boolean;
  commercialRef1?: string;
  commercialRef2?: string;
  updatedAt?: string;
}

export const DEFAULT_CREDIT_DOSSIER: CustomerCreditDossier = {
  guaranteeType: 'NINGUNA',
  guaranteeDetail: '',
  guarantorName: '',
  guarantorDui: '',
  guarantorPhone: '',
  lateFeeRatePct: 0,
  reqDuiNit: false,
  reqNrcIva: false,
  reqAddressProof: false,
  reqFinancials: false,
  commercialRef1: '',
  commercialRef2: '',
};

export async function loadAllCustomerCreditDossiers(): Promise<Record<string, CustomerCreditDossier>> {
  try {
    const { data } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', 'customers_extended_metadata')
      .maybeSingle();
    const raw = data?.value && typeof data.value === 'object' ? (data.value as Record<string, any>) : {};
    const out: Record<string, CustomerCreditDossier> = {};
    Object.entries(raw).forEach(([custId, meta]) => {
      if (meta && typeof meta === 'object' && meta.credit_dossier && typeof meta.credit_dossier === 'object') {
        out[custId] = { ...DEFAULT_CREDIT_DOSSIER, ...meta.credit_dossier };
      }
    });
    return out;
  } catch {
    return {};
  }
}

function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Genera el formato oficial imprimible (Carta) de Solicitud, Aprobación y Garantía de Línea de Crédito.
 */
export function buildCreditApplicationContractHtml(params: {
  branding: PrintBranding | null;
  customer: {
    name: string;
    commercial_name?: string;
    nit?: string;
    nrc?: string;
    giro?: string;
    phone?: string;
    email?: string;
    address?: string;
    credit_limit: number;
    credit_days: number;
  };
  dossier: CustomerCreditDossier;
}): string {
  const { branding, customer, dossier } = params;
  const companyName = branding?.companyName || 'EMPRESA';
  const todayStr = new Date().toLocaleDateString('es-SV', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  const guaranteeLabel = GUARANTEE_TYPE_LABELS[dossier.guaranteeType] || GUARANTEE_TYPE_LABELS.NINGUNA;
  const chk = (v?: boolean) => (v ? '☑' : '☐');
  const lateRate = Number(dossier.lateFeeRatePct || 0);

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>Solicitud y Contrato de Crédito — ${esc(customer.name)}</title>
  <style>
    @page { size: letter; margin: 14mm; }
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; font-size: 11px; line-height: 1.45; margin: 0; }
    .hdr { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #1e3a8a; padding-bottom: 10px; margin-bottom: 14px; }
    .co-name { font-size: 16px; font-weight: 900; color: #1e3a8a; text-transform: uppercase; }
    .doc-title { font-size: 13px; font-weight: 900; text-transform: uppercase; text-align: right; color: #0f172a; }
    .badge { display: inline-block; background: #eef2ff; color: #1e3a8a; border: 1px solid #c7d2fe; border-radius: 6px; padding: 2px 8px; font-size: 10px; font-weight: 700; margin-top: 4px; }
    .sec { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 12px; margin-bottom: 11px; }
    .sec-title { font-size: 10.5px; font-weight: 900; text-transform: uppercase; color: #1e3a8a; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; margin-bottom: 8px; letter-spacing: 0.4px; }
    .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 14px; }
    .grid3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px 12px; }
    .k { font-size: 9.5px; color: #64748b; text-transform: uppercase; font-weight: 700; display: block; }
    .v { font-size: 11px; font-weight: 700; color: #0f172a; }
    .highlight { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; text-align: center; }
    .highlight .big { font-size: 15px; font-weight: 900; color: #1e3a8a; font-family: monospace; }
    .checks { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 12px; font-size: 10.5px; }
    .clause { font-size: 10px; color: #334155; text-align: justify; margin: 6px 0; }
    .sigs { display: grid; grid-template-columns: ${dossier.guaranteeType === 'FIADOR' ? '1fr 1fr 1fr' : '1fr 1fr'}; gap: 24px; margin-top: 38px; text-align: center; }
    .sig-line { border-top: 1px solid #334155; padding-top: 5px; font-size: 10px; }
  </style>
</head>
<body>
  <div class="hdr">
    <div>
      <div class="co-name">${esc(companyName)}</div>
      <div style="font-size:10px;color:#475569;">NIT: ${esc(branding?.nit || '—')} · NRC: ${esc(branding?.nrc || '—')}</div>
      <div style="font-size:10px;color:#475569;">${esc(branding?.address || '')}</div>
    </div>
    <div style="text-align:right;">
      <div class="doc-title">Solicitud y Contrato de Línea de Crédito</div>
      <div style="font-size:10px;color:#475569;">Fecha de emisión: ${esc(todayStr)}</div>
      <div class="badge">EXPEDIENTE COMERCIAL Y GARANTÍA</div>
    </div>
  </div>

  <div class="sec">
    <div class="sec-title">1. Datos Generales del Solicitante</div>
    <div class="grid2">
      <div><span class="k">Razón Social / Nombre</span><span class="v">${esc(customer.name)}</span></div>
      <div><span class="k">Nombre Comercial</span><span class="v">${esc(customer.commercial_name || '—')}</span></div>
      <div><span class="k">NIT / DUI</span><span class="v">${esc(customer.nit || '—')}</span></div>
      <div><span class="k">NRC</span><span class="v">${esc(customer.nrc || '—')}</span></div>
      <div><span class="k">Giro / Actividad Económica</span><span class="v">${esc(customer.giro || '—')}</span></div>
      <div><span class="k">Teléfono / Correo</span><span class="v">${esc(customer.phone || '—')} · ${esc(customer.email || '—')}</span></div>
    </div>
    <div style="margin-top:6px;"><span class="k">Dirección Comercial</span><span class="v">${esc(customer.address || '—')}</span></div>
  </div>

  <div class="sec">
    <div class="sec-title">2. Condiciones de la Línea de Crédito Autorizada</div>
    <div class="grid3">
      <div class="highlight">
        <span class="k">Límite de Crédito</span>
        <div class="big">$${Number(customer.credit_limit || 0).toFixed(2)}</div>
      </div>
      <div class="highlight">
        <span class="k">Plazo Máximo de Pago</span>
        <div class="big">${Number(customer.credit_days || 30)} días</div>
      </div>
      <div class="highlight">
        <span class="k">Interés Moratorio Mensual</span>
        <div class="big">${lateRate > 0 ? `${lateRate.toFixed(2)}%` : 'Según Ley'}</div>
      </div>
    </div>
  </div>

  <div class="sec">
    <div class="sec-title">3. Requisitos Documentales y Referencias Comerciales</div>
    <div class="checks">
      <div>${chk(dossier.reqDuiNit)} Copia de DUI / NIT vigente</div>
      <div>${chk(dossier.reqNrcIva)} Tarjeta de Registro IVA (NRC)</div>
      <div>${chk(dossier.reqAddressProof)} Comprobante de domicilio / recibo</div>
      <div>${chk(dossier.reqFinancials)} Constancia de ingresos / Estados financieros</div>
    </div>
    <div class="grid2" style="margin-top:8px;">
      <div><span class="k">Referencia Comercial 1</span><span class="v">${esc(dossier.commercialRef1 || '____________________________')}</span></div>
      <div><span class="k">Referencia Comercial 2</span><span class="v">${esc(dossier.commercialRef2 || '____________________________')}</span></div>
    </div>
  </div>

  <div class="sec">
    <div class="sec-title">4. Garantía por Incumplimiento de Pago</div>
    <div class="grid2">
      <div><span class="k">Tipo de Garantía Acordada</span><span class="v">${esc(guaranteeLabel)}</span></div>
      <div><span class="k">Referencia / Detalle de Garantía</span><span class="v">${esc(dossier.guaranteeDetail || '—')}</span></div>
      ${
        dossier.guaranteeType === 'FIADOR'
          ? `<div><span class="k">Nombre del Fiador / Codeudor</span><span class="v">${esc(dossier.guarantorName || '________________')}</span></div>
             <div><span class="k">DUI / Teléfono del Fiador</span><span class="v">${esc(dossier.guarantorDui || '—')} · ${esc(dossier.guarantorPhone || '—')}</span></div>`
          : ''
      }
    </div>
    <p class="clause">
      <strong>Compromiso de Pago y Cláusula de Incumplimiento:</strong> El solicitante reconoce y acepta las condiciones de límite de crédito y plazo aquí estipuladas, obligándose a cancelar cada factura electrónica (DTE) emitida al crédito dentro del plazo acordado. En caso de mora o incumplimiento, <strong>${esc(companyName)}</strong> queda facultada para suspender despachos al crédito, aplicar el cargo moratorio convenido y ejecutar la garantía respaldada en el presente expediente conforme a las leyes mercantiles vigentes de la República de El Salvador.
    </p>
  </div>

  <div class="sigs">
    <div class="sig-line">
      <strong>Firma del Cliente / Representante Legal</strong><br/>
      ${esc(customer.name)}<br/>
      DUI/NIT: ${esc(customer.nit || '________________')}
    </div>
    ${
      dossier.guaranteeType === 'FIADOR'
        ? `<div class="sig-line">
            <strong>Firma del Fiador Solidario</strong><br/>
            ${esc(dossier.guarantorName || '________________')}<br/>
            DUI: ${esc(dossier.guarantorDui || '________________')}
          </div>`
        : ''
    }
    <div class="sig-line">
      <strong>Aprobación Gerencia / Finanzas</strong><br/>
      ${esc(companyName)}<br/>
      Sello y Firma Autorizada
    </div>
  </div>
</body>
</html>`;
}
