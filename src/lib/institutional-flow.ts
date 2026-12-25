import { supabase } from '@/supabase/client';
import { postDoubleEntryJournal } from '@/lib/accounting-journal';

export const INSTITUTIONAL_REMISSIONS_KEY = 'erp_institutional_remissions';
export const INSTITUTIONAL_INVOICE_META_KEY = 'erp_institutional_invoice_meta';
export const INSTITUTIONAL_UPDATED_EVENT = 'nexway:institutional-updated';

export type InstitutionalRemissionStatus =
  | 'EMITIDA'
  | 'EN_TRANSITO'
  | 'ENTREGA_PARCIAL'
  | 'ENTREGADA_COMPLETA'
  | 'CON_DEVOLUCION'
  | 'FACTURADA';

export interface InstitutionalInvoiceMeta {
  docNumber: string;
  docType: 'CF' | 'CCF';
  paymentMethod: string;
  creditDays?: number;
  ivaRetention1?: number;
  customerNit?: string;
  customerNrc?: string;
  customerAddress?: string;
  remissionId?: string;
  remissionCorrelative?: string;
  voidedAt?: string;
  voidedBy?: string;
  voidReasonType?: string;
  voidReason?: string;
}

export interface InstitutionalProjectItem {
  id: string;
  lineNo: number;
  sku: string;
  description: string;
  unit: string;
  awardedQty: number;
  remittedQty: number;
  invoicedQty: number;
  unitPrice: number;
  isTempCode?: boolean;
  notes?: string;
}

export interface InstitutionalRemissionItem {
  itemId: string;
  sku: string;
  description: string;
  unit: string;
  qty: number;
  unitPrice: number;
  note?: string;
  /** Cantidad realmente recibida/aceptada en el sitio de entrega */
  deliveredQty?: number;
  /** Faltante no entregado por proveedor o transporte */
  shortageQty?: number;
  /** Unidades devueltas o rechazadas en el sitio */
  returnedQty?: number;
  /** Unidades enviadas de más / dobles */
  duplicateOrExcessQty?: number;
  /** Proveedor involucrado (cuando entrega directo en sitio) */
  supplierName?: string;
  /** Observación específica de la incidencia en campo */
  incidenceNote?: string;
}

export interface InstitutionalRemissionDeliveryRow {
  sku: string;
  description: string;
  unit: string;
  awardedQty: number;
  previousDeliveredQty: number;
  deliveredNowQty: number;
  pendingAfterQty: number;
  note?: string;
}

export interface InstitutionalRemissionRecord {
  id: string;
  projectId: string;
  projectName: string;
  purchaseOrder?: string;
  customerName: string;
  correlative: string;
  date: string;
  scheduledDeliveryDate?: string;
  destination: string;
  driverName?: string;
  vehiclePlate?: string;
  notes?: string;
  status: InstitutionalRemissionStatus;
  invoicedDocNumber?: string;
  parentRemissionId?: string;
  parentCorrelative?: string;
  deliverySequence?: number;
  siteReceiverName?: string;
  siteCheckedAt?: string;
  fieldObservations?: string;
  items: InstitutionalRemissionItem[];
  deliverySummary?: InstitutionalRemissionDeliveryRow[];
  total: number;
  createdAt: string;
}

export interface InstitutionalProjectRecord {
  id: string;
  name: string;
  purchaseOrder: string;
  totalBudget: number;
  customerName: string;
  items: InstitutionalProjectItem[];
  status: string;
  documents: any[];
  createdAt: string;
}

export function notifyInstitutionalUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(INSTITUTIONAL_UPDATED_EVENT));
    window.dispatchEvent(new Event('nexway:bms-sync'));
  }
}

/**
 * Normaliza arreglos legacy o nuevos de `institutional_projects.items` a `InstitutionalProjectItem[]`.
 */
export function normalizeProjectItems(rawItems: any): InstitutionalProjectItem[] {
  if (!Array.isArray(rawItems)) return [];
  return rawItems.map((it: any, idx: number) => {
    const awarded = Number(it.awardedQty ?? it.quantity ?? it.qty ?? 0) || 0;
    const remitted = Number(it.remittedQty ?? 0) || 0;
    const invoiced = Number(it.invoicedQty ?? 0) || 0;
    const unitPrice = Number(it.unitPrice ?? it.price ?? 0) || 0;
    const skuVal = String(it.sku || `TMP-PRJ-${String(idx + 1).padStart(3, '0')}`)
      .trim()
      .toUpperCase();
    return {
      id: String(it.id || `line-${idx + 1}-${skuVal.replace(/\s+/g, '')}`),
      lineNo: Number(it.lineNo || idx + 1),
      sku: skuVal,
      description: String(it.description || it.name || `Concepto ${idx + 1}`).trim(),
      unit: String(it.unit || 'UNID').trim(),
      awardedQty: awarded,
      remittedQty: remitted,
      invoicedQty: invoiced,
      unitPrice,
      isTempCode: Boolean(it.isTempCode) || skuVal.startsWith('TMP-'),
      notes: it.notes ? String(it.notes) : undefined,
    };
  });
}

function parseNumericCell(val: any): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  const cleaned = String(val ?? '')
    .replace(/\$/g, '')
    .replace(/USD/gi, '')
    .replace(/,/g, '')
    .replace(/\s+/g, '')
    .trim();
  const num = parseFloat(cleaned);
  return Number.isFinite(num) ? num : 0;
}

function normalizeHeaderText(val: any): string {
  return String(val ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Genera un código temporal exclusivo de proyecto (sin afectar el catálogo global de inventario)
 * para asociar facturas de compra del proyecto con la Hoja Viva.
 */
export function buildTempProjectCode(ocHint: string | undefined, lineNo: number): string {
  const clean = String(ocHint || 'PRJ')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(-6) || 'PRJ';
  return `TMP-${clean}-${String(lineNo).padStart(3, '0')}`;
}

/**
 * Lee un archivo Excel (.xlsx / .xls / .csv) de Orden de Compra o Licitación
 * y detecta automáticamente encabezados, columnas y filas de productos.
 * Si una línea no trae código o trae solo número de ítem, asigna un código temporal TMP- exclusivo del proyecto.
 */
export async function parseTenderExcelFile(
  file: File,
  ocHint?: string
): Promise<{
  items: InstitutionalProjectItem[];
  totalBudget: number;
  sheetName: string;
  detectedRows: number;
  tempCodesCreated: number;
}> {
  const XLSX = await import('xlsx');
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheetName = wb.SheetNames[0] || 'Hoja1';
  const sheet = wb.Sheets[sheetName];
  const matrix: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' }) as any[][];

  if (!matrix || matrix.length === 0) {
    return { items: [], totalBudget: 0, sheetName, detectedRows: 0, tempCodesCreated: 0 };
  }

  // Detectar fila de encabezados (escanea primeras 20 filas)
  let headerRowIdx = -1;
  let colSku = -1;
  let colDesc = -1;
  let colUnit = -1;
  let colQty = -1;
  let colPrice = -1;
  let colTotal = -1;

  for (let r = 0; r < Math.min(20, matrix.length); r++) {
    const row = matrix[r] || [];
    let foundDesc = -1;
    let foundQty = -1;
    let foundPrice = -1;
    let foundSku = -1;
    let foundUnit = -1;
    let foundTotal = -1;

    row.forEach((cell, cIdx) => {
      const h = normalizeHeaderText(cell);
      if (!h) return;
      if (
        foundDesc === -1 &&
        (h.includes('descrip') || h.includes('concepto') || h.includes('producto') || h.includes('detalle') || h.includes('bien') || h.includes('articulo') || h.includes('nombre'))
      ) {
        foundDesc = cIdx;
      } else if (
        foundQty === -1 &&
        (h.includes('cant') || h.includes('adjudic') || h === 'qty' || h.includes('solicit'))
      ) {
        foundQty = cIdx;
      } else if (
        foundPrice === -1 &&
        (h.includes('precio') || h.includes('p unit') || h.includes('unitario') || h.includes('valor unit') || h.includes('costo'))
      ) {
        foundPrice = cIdx;
      } else if (
        foundSku === -1 &&
        (h.includes('cod') || h.includes('sku') || h.includes('ref') || h === 'item' || h === 'no' || h === 'num')
      ) {
        foundSku = cIdx;
      } else if (
        foundUnit === -1 &&
        (h.includes('unid') || h === 'um' || h === 'u m' || h.includes('medida') || h.includes('pres'))
      ) {
        foundUnit = cIdx;
      } else if (
        foundTotal === -1 &&
        (h.includes('subtot') || h.includes('total') || h.includes('monto') || h.includes('importe'))
      ) {
        foundTotal = cIdx;
      }
    });

    if (foundDesc !== -1 && (foundQty !== -1 || foundPrice !== -1 || foundTotal !== -1)) {
      headerRowIdx = r;
      colSku = foundSku;
      colDesc = foundDesc;
      colUnit = foundUnit;
      colQty = foundQty;
      colPrice = foundPrice;
      colTotal = foundTotal;
      break;
    }
  }

  // Fallback si el Excel no trae encabezados reconocibles: asumir [Código, Descripción, Cantidad, Precio] o [Descripción, Cantidad, Precio]
  if (headerRowIdx === -1) {
    headerRowIdx = 0;
    const sample = matrix[0] || [];
    if (sample.length >= 4) {
      colSku = 0;
      colDesc = 1;
      colQty = 2;
      colPrice = 3;
    } else {
      colDesc = 0;
      colQty = 1;
      colPrice = 2;
    }
  }

  const items: InstitutionalProjectItem[] = [];
  for (let r = headerRowIdx + 1; r < matrix.length; r++) {
    const row = matrix[r] || [];
    const rawDesc = colDesc >= 0 ? String(row[colDesc] ?? '').trim() : '';
    const descNorm = normalizeHeaderText(rawDesc);

    // Ignorar filas vacías o filas de totales al pie del Excel
    if (!rawDesc || descNorm === 'total' || descNorm.startsWith('total ') || descNorm.startsWith('subtotal') || descNorm.startsWith('iva ')) {
      continue;
    }

    const qty = colQty >= 0 ? parseNumericCell(row[colQty]) : 1;
    let unitPrice = colPrice >= 0 ? parseNumericCell(row[colPrice]) : 0;
    const rowTotal = colTotal >= 0 ? parseNumericCell(row[colTotal]) : 0;

    if (unitPrice <= 0 && rowTotal > 0 && qty > 0) {
      unitPrice = Number((rowTotal / qty).toFixed(4));
    }

    // Si no tiene cantidad ni precio ni total, probablemente es un subtítulo de sección
    if (qty <= 0 && unitPrice <= 0 && rowTotal <= 0) {
      continue;
    }

    const rawSku = colSku >= 0 ? String(row[colSku] ?? '').trim() : '';
    const rawUnit = colUnit >= 0 ? String(row[colUnit] ?? '').trim() : '';
    const lineNo = items.length + 1;
    const isMissingOrNumericOnly = !rawSku || /^\d{1,4}$/.test(rawSku);
    const finalSku = isMissingOrNumericOnly
      ? buildTempProjectCode(ocHint || file.name.replace(/\.[^.]+$/, ''), lineNo)
      : rawSku.toUpperCase();
    const isTempCode = isMissingOrNumericOnly || finalSku.startsWith('TMP-');

    items.push({
      id: `xl-${Date.now()}-${lineNo}-${Math.random().toString(36).slice(2, 5)}`,
      lineNo,
      sku: finalSku,
      description: rawDesc,
      unit: rawUnit || 'UNID',
      awardedQty: qty > 0 ? qty : 1,
      remittedQty: 0,
      invoicedQty: 0,
      unitPrice: Number(unitPrice.toFixed(4)),
      isTempCode,
    });
  }

  const totalBudget = Number(
    items.reduce((sum, it) => sum + it.awardedQty * it.unitPrice, 0).toFixed(2)
  );
  const tempCodesCreated = items.filter((it) => it.isTempCode).length;

  return {
    items,
    totalBudget,
    sheetName,
    detectedRows: items.length,
    tempCodesCreated,
  };
}

/**
 * Construye el texto estructurado de Control de Entregas (Entregado vs. Pendiente + Observaciones)
 * para imprimir en el pie de la Nota de Remisión (DTE-04).
 */
export function buildRemissionSummaryText(rem: InstitutionalRemissionRecord): string {
  const parts: string[] = [];
  if (rem.parentCorrelative) {
    parts.push(
      `SEGUIMIENTO DE ENTREGA #${rem.deliverySequence || 2}: Complemento de saldo pendiente de la Nota de Remisión ${rem.parentCorrelative}.`
    );
  }
  if (rem.notes && rem.notes.trim()) {
    parts.push(`OBSERVACIONES: ${rem.notes.trim()}`);
  }
  if (rem.siteReceiverName || rem.fieldObservations) {
    const checkHeader = [
      rem.siteReceiverName ? `Recibió en sitio: ${rem.siteReceiverName}` : '',
      rem.siteCheckedAt ? `Verificado: ${new Date(rem.siteCheckedAt).toLocaleString('es-SV')}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
    const obsLine = rem.fieldObservations ? `Notas de campo: ${rem.fieldObservations}` : '';
    parts.push(['ACTA DE RECEPCIÓN EN SITIO:', checkHeader, obsLine].filter(Boolean).join('\n'));
  }
  const incidenceLines = (rem.items || [])
    .filter(
      (it) =>
        Number(it.shortageQty || 0) > 0 ||
        Number(it.returnedQty || 0) > 0 ||
        Number(it.duplicateOrExcessQty || 0) > 0 ||
        Boolean(it.incidenceNote?.trim())
    )
    .map((it) => {
      const flags: string[] = [];
      if (typeof it.deliveredQty === 'number') flags.push(`Recibido: ${it.deliveredQty}/${it.qty}`);
      if (Number(it.shortageQty || 0) > 0) flags.push(`Faltante: ${it.shortageQty}`);
      if (Number(it.returnedQty || 0) > 0) flags.push(`Devuelto: ${it.returnedQty}`);
      if (Number(it.duplicateOrExcessQty || 0) > 0) flags.push(`Doble/Sobrante: +${it.duplicateOrExcessQty}`);
      if (it.supplierName) flags.push(`Prov.: ${it.supplierName}`);
      if (it.incidenceNote?.trim()) flags.push(`Obs.: ${it.incidenceNote.trim()}`);
      return `• [${it.sku}] ${it.description} — ${flags.join(' | ')}`;
    });
  if (incidenceLines.length > 0) {
    parts.push(`INCIDENCIAS / DIFERENCIAS REGISTRADAS EN SITIO:\n${incidenceLines.join('\n')}`);
  }
  const summary = Array.isArray(rem.deliverySummary) ? rem.deliverySummary : [];
  if (summary.length > 0) {
    const lines = summary.map((row) => {
      const obs = row.note?.trim() ? ` (${row.note.trim()})` : '';
      return `• [${row.sku}] ${row.description}: Adjud=${row.awardedQty} | Ant=${row.previousDeliveredQty} | Hoy=${row.deliveredNowQty} | Pend=${row.pendingAfterQty}${obs}`;
    });
    const totalPending = summary.reduce((s, r) => s + Number(r.pendingAfterQty || 0), 0);
    parts.push(
      `CUADRO CONTROL DE ENTREGAS (${totalPending > 0 ? `Saldo Pendiente: ${totalPending} u.` : 'OC Entregada al 100%'}):\n${lines.join('\n')}`
    );
  }
  return parts.join('\n\n');
}

/**
 * Verifica el PIN interno de seguridad en el servidor (/api/auth/verify-pin)
 * para autorizar el cierre o reapertura de proyectos institucionales.
 */
export async function verifyInternalSecurityPin(pin: string): Promise<{
  valid: boolean;
  authorizedByName: string;
  authorizedByEmail: string;
  error?: string;
}> {
  try {
    const res = await fetch('/api/auth/verify-pin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: String(pin || '').trim() }),
    });
    const data = await res.json().catch(() => ({}));
    return {
      valid: Boolean(data?.valid),
      authorizedByName: String(data?.authorizedByName || ''),
      authorizedByEmail: String(data?.authorizedByEmail || ''),
      error: data?.error ? String(data.error) : undefined,
    };
  } catch (err: any) {
    return {
      valid: false,
      authorizedByName: '',
      authorizedByEmail: '',
      error: err?.message || 'Error de conexión al verificar el PIN.',
    };
  }
}

/**
 * Descarga una plantilla Excel de ejemplo lista para llenar e importar al módulo Institucional.
 */
export async function downloadTenderExcelTemplate(): Promise<void> {
  const XLSX = await import('xlsx');
  const rows = [
    {
      Codigo: 'PNT-014',
      Descripcion: 'Pintura Látex Acrílica Blanco Mate Galón',
      Unidad: 'Galón',
      Cantidad: 40,
      'Precio Unitario': 24.5,
      Subtotal: 980.0,
    },
    {
      Codigo: 'HRR-088',
      Descripcion: 'Rodillo Industrial 9 pulgadas Felpa Alta',
      Unidad: 'UNID',
      Cantidad: 25,
      'Precio Unitario': 4.8,
      Subtotal: 120.0,
    },
    {
      Codigo: 'INS-010',
      Descripcion: 'Diluyente Mineral Galón',
      Unidad: 'Galón',
      Cantidad: 15,
      'Precio Unitario': 11.2,
      Subtotal: 168.0,
    },
  ];
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Orden_Compra_OC');
  XLSX.writeFile(wb, 'Plantilla_Orden_Compra_Institucional_NexWay.xlsx');
}

/**
 * Exporta la Hoja Viva de un proyecto con su avance real (Adjudicado / Remisionado / Facturado / Pendiente).
 */
export async function exportTenderSheetToExcel(project: InstitutionalProjectRecord): Promise<void> {
  const XLSX = await import('xlsx');
  const rows = (project.items || []).map((it, idx) => {
    const pending = Math.max(0, Number((it.awardedQty - it.invoicedQty).toFixed(4)));
    return {
      '#': idx + 1,
      Codigo: it.sku,
      'Producto / Concepto': it.description,
      Unidad: it.unit,
      Adjudicado: it.awardedQty,
      Remisionado: it.remittedQty,
      Facturado: it.invoicedQty,
      'Pendiente Facturar': pending,
      'Precio Unit. ($)': it.unitPrice,
      'Total Adjudicado ($)': Number((it.awardedQty * it.unitPrice).toFixed(2)),
      'Total Facturado ($)': Number((it.invoicedQty * it.unitPrice).toFixed(2)),
    };
  });
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Hoja_Licitacion');
  const safeName = (project.purchaseOrder || project.name || 'Proyecto').replace(/[^a-zA-Z0-9_-]/g, '_');
  XLSX.writeFile(wb, `Hoja_${safeName}.xlsx`);
}

/**
 * Persistencia de Notas de Remisión Institucionales (DTE-04) en Supabase system_config ({ key, value }) + localStorage.
 */
export async function loadInstitutionalRemissions(): Promise<InstitutionalRemissionRecord[]> {
  let localList: InstitutionalRemissionRecord[] = [];
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(INSTITUTIONAL_REMISSIONS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) localList = parsed;
      }
    } catch {}
  }

  try {
    const { data } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', INSTITUTIONAL_REMISSIONS_KEY)
      .maybeSingle();
    if (Array.isArray(data?.value)) {
      return data.value as InstitutionalRemissionRecord[];
    }
  } catch {}

  return localList;
}

export async function saveInstitutionalRemissions(list: InstitutionalRemissionRecord[]): Promise<void> {
  const trimmed = (list || []).slice(0, 300);
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(INSTITUTIONAL_REMISSIONS_KEY, JSON.stringify(trimmed));
    } catch {}
  }
  const { error } = await supabase
    .from('system_config')
    .upsert({ key: INSTITUTIONAL_REMISSIONS_KEY, value: trimmed }, { onConflict: 'key' });
  if (error) {
    console.error('Error guardando erp_institutional_remissions:', error);
  }
  notifyInstitutionalUpdated();
}

export async function loadInstitutionalInvoiceMeta(): Promise<Record<string, InstitutionalInvoiceMeta>> {
  let localMap: Record<string, InstitutionalInvoiceMeta> = {};
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(INSTITUTIONAL_INVOICE_META_KEY);
      if (raw) localMap = JSON.parse(raw) || {};
    } catch {}
  }
  try {
    const { data } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', INSTITUTIONAL_INVOICE_META_KEY)
      .maybeSingle();
    if (data?.value && typeof data.value === 'object') {
      return { ...localMap, ...(data.value as Record<string, InstitutionalInvoiceMeta>) };
    }
  } catch {}
  return localMap;
}

export async function saveInstitutionalInvoiceMeta(
  saleKey: string,
  meta: InstitutionalInvoiceMeta
): Promise<void> {
  const current = await loadInstitutionalInvoiceMeta();
  const next = { ...current, [saleKey]: meta };
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(INSTITUTIONAL_INVOICE_META_KEY, JSON.stringify(next));
    } catch {}
  }
  await supabase
    .from('system_config')
    .upsert({ key: INSTITUTIONAL_INVOICE_META_KEY, value: next }, { onConflict: 'key' });
}

/**
 * Invalida (anula) una factura del Módulo Institucional:
 * 1. Marca institutional_sales.status = 'ANULADA'
 * 2. Guarda trazabilidad de invalidación en institutional_invoice_meta
 * 3. Si estaba vinculada a una Nota de Remisión, la libera a ENTREGADA_COMPLETA para poder re-facturar
 * 4. Si existe espejo en public.sales con el mismo correlativo, lo marca ANULADA
 */
export async function voidInstitutionalInvoice(params: {
  saleId: string;
  docNumber: string;
  remissionCorrelative?: string;
  reasonType: string;
  reasonDetail: string;
  approvedBy: string;
}): Promise<{ ok: boolean; error?: string; releasedRemission?: string | null }> {
  const { saleId, docNumber, remissionCorrelative, reasonType, reasonDetail, approvedBy } = params;
  const nowIso = new Date().toISOString();

  const { error: updErr } = await supabase
    .from('institutional_sales')
    .update({ status: 'ANULADA' })
    .eq('id', saleId);

  if (updErr) {
    return { ok: false, error: updErr.message || 'No se pudo actualizar el estado de la factura.' };
  }

  try {
    const currentMeta = await loadInstitutionalInvoiceMeta();
    const existing = currentMeta[saleId] || currentMeta[docNumber] || {
      docNumber,
      docType: 'CCF' as const,
      paymentMethod: 'Credito',
    };
    const updatedMeta: InstitutionalInvoiceMeta = {
      ...existing,
      docNumber: existing.docNumber || docNumber,
      voidedAt: nowIso,
      voidedBy: approvedBy,
      voidReasonType: reasonType,
      voidReason: reasonDetail,
    };
    await saveInstitutionalInvoiceMeta(saleId, updatedMeta);
    if (docNumber && docNumber !== saleId) {
      await saveInstitutionalInvoiceMeta(docNumber, updatedMeta);
    }
  } catch {
    // non-fatal
  }

  let releasedRemission: string | null = null;
  try {
    const remList = await loadInstitutionalRemissions();
    const docUp = String(docNumber || '').trim().toUpperCase();
    const remCorrUp = String(remissionCorrelative || '').trim().toUpperCase();
    let changed = false;
    const nextRems = remList.map((r) => {
      const matchByDoc = docUp && String(r.invoicedDocNumber || '').trim().toUpperCase() === docUp;
      const matchByCorr = remCorrUp && String(r.correlative || '').trim().toUpperCase() === remCorrUp;
      if (matchByDoc || matchByCorr) {
        changed = true;
        releasedRemission = r.correlative;
        return {
          ...r,
          status: 'ENTREGADA_COMPLETA' as InstitutionalRemissionStatus,
          invoicedDocNumber: undefined,
        };
      }
      return r;
    });
    if (changed) {
      await saveInstitutionalRemissions(nextRems);
    }
  } catch {
    // non-fatal
  }

  if (docNumber) {
    try {
      await supabase.from('sales').update({ status: 'ANULADA' }).eq('correlative', docNumber);
    } catch {
      // non-fatal
    }
  }

  notifyInstitutionalUpdated();
  return { ok: true, releasedRemission };
}

/**
 * Registra asiento contable de doble entrada en Libro Diario para una Factura Institucional.
 */
export async function postInstitutionalSaleJournal(params: {
  projectId: string;
  projectName: string;
  docNumber: string;
  customerName: string;
  total: number;
  ivaRetention1?: number;
  paymentMethod: string;
  branchId?: string | null;
}): Promise<void> {
  const total = Number(params.total || 0);
  if (total <= 0) return;

  const gravada = Number((total / 1.13).toFixed(2));
  const ivaDebito = Number((total - gravada).toFixed(2));
  const retention = Number(params.ivaRetention1 || 0);
  const netReceivable = Number(Math.max(0, total - retention).toFixed(2));
  const pmLower = (params.paymentMethod || '').toLowerCase();

  const debitAccount = pmLower.includes('cred')
    ? { code: '1103', name: 'Cuentas por Cobrar Clientes (Institucional)' }
    : pmLower.includes('transf') || pmLower.includes('cheq')
    ? { code: '1102', name: 'Bancos e Instituciones Financieras' }
    : { code: '1101', name: 'Efectivo y Equivalentes de Efectivo' };

  const lines: Array<{ account_code: string; account_name: string; debit: number; credit: number }> = [
    { account_code: debitAccount.code, account_name: debitAccount.name, debit: netReceivable, credit: 0 },
  ];
  if (retention > 0) {
    lines.push({
      account_code: '1104',
      account_name: 'IVA Retenido por Clientes (1%)',
      debit: retention,
      credit: 0,
    });
  }
  lines.push(
    { account_code: '2102', account_name: 'IVA Débito Fiscal (13%)', debit: 0, credit: ivaDebito },
    { account_code: '4101', account_name: 'Ventas Institucionales / Licitaciones', debit: 0, credit: gravada }
  );

  await postDoubleEntryJournal({
    description: `[INSTITUCIONAL · ${params.projectName}] Factura ${params.docNumber} — ${params.customerName} (${params.paymentMethod})`,
    amount: total,
    type: 'Avanzado',
    branchId: params.branchId || null,
    lines,
  });
}

/**
 * Registra asiento contable de doble entrada en Libro Diario para una Factura de Compra cargada a un Proyecto.
 */
export async function postInstitutionalPurchaseJournal(params: {
  projectName: string;
  supplierName: string;
  docNumber: string;
  total: number;
  branchId?: string | null;
}): Promise<void> {
  const total = Number(params.total || 0);
  if (total <= 0) return;

  const gravada = Number((total / 1.13).toFixed(2));
  const ivaCredito = Number((total - gravada).toFixed(2));

  await postDoubleEntryJournal({
    description: `[COSTO LICITACIÓN · ${params.projectName}] Compra ${params.docNumber || 'S/N'} — ${params.supplierName || 'Proveedor'}`,
    amount: total,
    type: 'Avanzado',
    branchId: params.branchId || null,
    lines: [
      { account_code: '5101', account_name: 'Costo de Ventas / Suministros de Licitaciones', debit: gravada, credit: 0 },
      { account_code: '1104', account_name: 'IVA Crédito Fiscal (13%)', debit: ivaCredito, credit: 0 },
      { account_code: '2101', account_name: 'Proveedores Locales C/P', debit: 0, credit: total },
    ],
  });
}
