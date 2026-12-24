import { supabase } from '@/supabase/client';

export type QuoteCommercialState =
  | 'BORRADOR'
  | 'ENVIADA'
  | 'NEGOCIACION'
  | 'LISTA_PARA_CAJA'
  | 'FACTURADA'
  | 'PERDIDA'
  | 'VENCIDA';

export type QuoteLossReason =
  | 'PRECIO'
  | 'SIN_STOCK'
  | 'DEMORA'
  | 'CREDITO_RECHAZADO'
  | 'COMPRO_OTRO_LADO'
  | 'OTRO';

export type QuoteFollowupType =
  | 'CREADA'
  | 'ENVIADA'
  | 'RECORDATORIO'
  | 'LLAMADA'
  | 'WHATSAPP'
  | 'EMAIL'
  | 'CAMBIO_VERSION'
  | 'APROBACION_PIN'
  | 'REASIGNACION'
  | 'LISTA_CAJA'
  | 'FACTURADA'
  | 'PERDIDA';

export type PromoType = 'COMBO' | 'VOLUMEN' | 'FABRICA' | 'REACTIVACION' | 'DESCUENTO_LINEA';

export interface CommercialSettings {
  tenant_id: string;
  default_quote_validity_days: number;
  default_followup_hours: number;
  min_margin_pct: number;
  stagnant_quote_hours: number;
  factory_discount_pct: number;
}

export interface CommercialPromotion {
  id: string;
  tenant_id: string;
  nombre: string;
  tipo: PromoType;
  regla_json?: Record<string, any>;
  descuento_max_pct: number;
  fecha_inicio: string;
  fecha_fin?: string | null;
  activa: boolean;
}

export interface QuoteFollowupRecord {
  id: string;
  cotizacion_id?: string | null;
  cliente_id?: string | null;
  tipo: QuoteFollowupType;
  usuario_id?: string | null;
  usuario_nombre?: string | null;
  nota?: string | null;
  proxima_accion_fecha?: string | null;
  created_at: string;
}

export interface QuoteVersionRecord {
  id: string;
  cotizacion_id: string;
  version_num: number;
  items_json: any[];
  subtotal: number;
  iva: number;
  total: number;
  descuento_total_pct: number;
  margen_estimado_pct?: number | null;
  nota?: string | null;
  created_by?: string | null;
  created_at: string;
}

export const LOSS_REASON_LABELS: Record<QuoteLossReason, string> = {
  PRECIO: 'Precio',
  SIN_STOCK: 'Sin stock',
  DEMORA: 'Demora en entrega',
  CREDITO_RECHAZADO: 'Crédito rechazado',
  COMPRO_OTRO_LADO: 'Compró en otro lado',
  OTRO: 'Otro motivo',
};

export const DEFAULT_COMMERCIAL_SETTINGS: CommercialSettings = {
  tenant_id: 'tenant-principal',
  default_quote_validity_days: 5,
  default_followup_hours: 48,
  min_margin_pct: 15,
  stagnant_quote_hours: 72,
  factory_discount_pct: 12,
};

async function getAuthHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export async function verifyRolePinClient(params: {
  pin: string;
  requireSupervisorOnly?: boolean;
  email?: string;
}): Promise<{
  valid: boolean;
  authorizedByName: string;
  authorizedByEmail: string;
  verifiedUserId?: string;
  verifiedRole?: string;
  source?: string;
  error?: string;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/auth/verify-pin', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      pin: String(params.pin || '').trim(),
      requireSupervisorOnly: Boolean(params.requireSupervisorOnly),
      email: params.email,
    }),
  });
  const data = await res.json().catch(() => ({}));
  return {
    valid: Boolean(data?.valid),
    authorizedByName: String(data?.authorizedByName || ''),
    authorizedByEmail: String(data?.authorizedByEmail || ''),
    verifiedUserId: data?.verifiedUserId ? String(data.verifiedUserId) : undefined,
    verifiedRole: data?.verifiedRole ? String(data.verifiedRole) : undefined,
    source: data?.source ? String(data.source) : undefined,
    error: data?.error ? String(data.error) : undefined,
  };
}

export async function callQuoteActionApi(payload: Record<string, any>): Promise<any> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/quotes/action', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err: any = new Error(data?.error || 'Error procesando acción de cotización');
    err.status = res.status;
    err.requiresSupervisorPin = Boolean(data?.requiresSupervisorPin);
    err.minMarginPct = data?.minMarginPct;
    err.estimatedMarginPct = data?.estimatedMarginPct;
    throw err;
  }
  return data;
}

export async function fetchExecutiveCrmData(): Promise<any> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/crm/executive', {
    method: 'GET',
    headers,
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || 'No tienes autorización para consultar el CRM Ejecutivo.');
  }
  return data;
}

export async function fetchCommercialPromotionsAndSettings(): Promise<{
  promotions: CommercialPromotion[];
  settings: CommercialSettings;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/crm/promotions', {
    method: 'GET',
    headers,
    cache: 'no-store',
  });
  if (!res.ok) {
    return { promotions: [], settings: DEFAULT_COMMERCIAL_SETTINGS };
  }
  const data = await res.json().catch(() => ({}));
  return {
    promotions: Array.isArray(data?.promotions) ? data.promotions : [],
    settings: data?.settings ? { ...DEFAULT_COMMERCIAL_SETTINGS, ...data.settings } : DEFAULT_COMMERCIAL_SETTINGS,
  };
}

export async function saveCommercialPromotionApi(payload: Record<string, any>): Promise<any> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/crm/promotions', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || 'Error guardando promoción comercial');
  return data;
}

export async function saveCommercialSettingsApi(settings: Partial<CommercialSettings>): Promise<any> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/crm/promotions', {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ settings }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || 'Error guardando ajustes comerciales');
  return data;
}

export function openQuoteWhatsapp(params: {
  phone?: string | null;
  customerName: string;
  quoteNumber: string;
  total: number;
  validityDate?: string | null;
  itemsSummary?: string;
  isReminder?: boolean;
}) {
  const digits = String(params.phone || '').replace(/\D/g, '');
  const phonePrefix = digits.length === 8 ? `503${digits}` : digits;
  const greeting = params.isReminder
    ? `Hola ${params.customerName}, le saludamos dando seguimiento a su cotización *${params.quoteNumber}* por *$${Number(params.total || 0).toFixed(2)}*.`
    : `Hola ${params.customerName}, compartimos su cotización *${params.quoteNumber}* por un total de *$${Number(params.total || 0).toFixed(2)}*.`;
  const validityLine = params.validityDate
    ? `\nVigencia hasta: ${String(params.validityDate).slice(0, 10)}.`
    : '';
  const detailLine = params.itemsSummary ? `\nDetalle: ${params.itemsSummary}` : '';
  const closing = '\n¿Desea que la pasemos a Caja para facturar y coordinar su entrega?';
  const text = `${greeting}${validityLine}${detailLine}${closing}`;
  const url = phonePrefix
    ? `https://wa.me/${phonePrefix}?text=${encodeURIComponent(text)}`
    : `https://wa.me/?text=${encodeURIComponent(text)}`;
  if (typeof window !== 'undefined') {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

export async function exportFlatTableToExcel(
  rows: Record<string, any>[],
  sheetName: string,
  filePrefix: string
): Promise<void> {
  const XLSX = await import('xlsx');
  const ws = XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [{ SinDatos: 'Sin registros' }]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, `${filePrefix}_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportFlatTableToCsv(
  rows: Record<string, any>[],
  filePrefix: string
): void {
  if (typeof window === 'undefined') return;
  const safeRows = rows.length > 0 ? rows : [{ SinDatos: 'Sin registros' }];
  const headers = Object.keys(safeRows[0]);
  const escapeCsv = (val: any) => {
    const s = String(val ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csvBody = [
    headers.map(escapeCsv).join(','),
    ...safeRows.map((r) => headers.map((h) => escapeCsv(r[h])).join(',')),
  ].join('\r\n');
  const blob = new Blob(['\uFEFF' + csvBody], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filePrefix}_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
