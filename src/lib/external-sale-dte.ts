import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { parseHaciendaDteObject, parseHaciendaDteText, type ParsedHaciendaDte } from '@/lib/mail/dte-parser';

export const EXTERNAL_DTE_SYNC_CONFIG_KEY = 'external_dte_sync_config';
const FALLBACK_LOGS_CONFIG_KEY = 'external_sale_dte_logs_store';
const FALLBACK_MAPPINGS_CONFIG_KEY = 'external_sku_mappings_store';

export type ExternalSaleSource = 'AUTO_EMAIL' | 'DRAG_DROP' | 'MANUAL' | 'API';
export type ExternalSaleDirection = 'OUTBOUND_SALE' | 'RETURN_NC' | 'INVALIDATION';
export type ExternalSaleStatus =
  | 'DESCONTADO'
  | 'REINGRESADO'
  | 'REQUIERE_MAPEO'
  | 'STOCK_INSUFICIENTE'
  | 'PENDIENTE_CONFIRMACION'
  | 'DUPLICADO'
  | 'OMITIDO_SIN_ALMACEN'
  | 'REVERTIDO';

export interface ExternalDteSyncConfig {
  enabled: boolean;
  auto_deduct_on_email: boolean;
  default_warehouse_id: string;
  deduct_on_dte_04: boolean;
  auto_restore_on_invalidation: boolean;
  sales_inbound_alias: string;
  api_key: string;
}

export const DEFAULT_EXTERNAL_DTE_SYNC_CONFIG: ExternalDteSyncConfig = {
  enabled: true,
  auto_deduct_on_email: true,
  default_warehouse_id: '',
  deduct_on_dte_04: false,
  auto_restore_on_invalidation: false,
  sales_inbound_alias: '',
  api_key: '',
};

export interface ExternalSkuMappingRecord {
  id?: string;
  tenant_id: string;
  external_code: string;
  external_name?: string | null;
  internal_sku?: string | null;
  unit_factor: number;
  ignore_stock: boolean;
  updated_at?: string;
}

export interface ExternalSaleLineResult {
  numItem: number;
  externalCode: string;
  description: string;
  invoicedQty: number;
  unitFactor: number;
  deductQty: number;
  unitPrice: number;
  lineTotal: number;
  matchType: 'EXACT_SKU' | 'MAPPED' | 'BARCODE' | 'IGNORED' | 'UNMAPPED';
  internalSku: string | null;
  internalName: string | null;
  stockBefore: number;
  stockAfter: number;
  insufficientStock: boolean;
  missingQty: number;
  omitNoStorage?: boolean;
}

export interface ExternalSaleDteLogRecord {
  id: string;
  tenant_id: string;
  source: ExternalSaleSource;
  direction: ExternalSaleDirection;
  tipo_dte: string;
  codigo_generacion: string | null;
  numero_control: string | null;
  fecha_emision: string | null;
  customer_name: string | null;
  customer_nit: string | null;
  warehouse_id: string | null;
  warehouse_name: string | null;
  status: ExternalSaleStatus;
  total_amount: number;
  items: ExternalSaleLineResult[];
  payload_json?: Record<string, any> | null;
  email_from?: string | null;
  error_detail?: string | null;
  processed_by?: string | null;
  processed_at?: string | null;
  reverted_at?: string | null;
  reverted_by?: string | null;
  revert_reason?: string | null;
  created_at: string;
}

export function normalizeNitDigits(raw?: string | null): string {
  return String(raw || '').replace(/\D/g, '').trim();
}

export function normalizeCodeKey(raw?: string | null): string {
  return String(raw || '').trim().toUpperCase();
}

function isMissingTableError(err: any): boolean {
  const msg = String(err?.message || err?.details || '').toLowerCase();
  return (
    msg.includes('could not find the table') ||
    msg.includes('schema cache') ||
    msg.includes('does not exist') ||
    err?.code === '42P01' ||
    err?.code === 'PGRST205'
  );
}

// ============================================================================
// Configuración en system_config ({ key, value } únicamente)
// ============================================================================
export async function loadExternalDteSyncConfig(sb: SupabaseClient): Promise<ExternalDteSyncConfig> {
  try {
    const { data } = await sb
      .from('system_config')
      .select('value')
      .eq('key', EXTERNAL_DTE_SYNC_CONFIG_KEY)
      .maybeSingle();
    if (data?.value && typeof data.value === 'object') {
      return {
        ...DEFAULT_EXTERNAL_DTE_SYNC_CONFIG,
        ...(data.value as Partial<ExternalDteSyncConfig>),
      };
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_EXTERNAL_DTE_SYNC_CONFIG };
}

export async function saveExternalDteSyncConfig(
  sb: SupabaseClient,
  patch: Partial<ExternalDteSyncConfig>
): Promise<ExternalDteSyncConfig> {
  const current = await loadExternalDteSyncConfig(sb);
  const next: ExternalDteSyncConfig = {
    ...current,
    ...patch,
  };
  await sb.from('system_config').upsert(
    { key: EXTERNAL_DTE_SYNC_CONFIG_KEY, value: next },
    { onConflict: 'key' }
  );
  return next;
}

// ============================================================================
// Storage resilient para logs y mapeos (tabla SQL dedicada -> fallback system_config)
// ============================================================================
export async function listExternalSaleLogs(
  sb: SupabaseClient,
  tenantId: string,
  limit = 150
): Promise<{ logs: ExternalSaleDteLogRecord[]; usingFallback: boolean }> {
  const { data, error } = await sb
    .from('external_sale_dte_logs')
    .select('*')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (!error && Array.isArray(data)) {
    return { logs: data as ExternalSaleDteLogRecord[], usingFallback: false };
  }
  if (error && !isMissingTableError(error)) {
    console.warn('[external-sale-dte] Error cargando logs:', error.message);
  }

  const { data: cfg } = await sb
    .from('system_config')
    .select('value')
    .eq('key', FALLBACK_LOGS_CONFIG_KEY)
    .maybeSingle();
  const arr = Array.isArray(cfg?.value) ? (cfg.value as ExternalSaleDteLogRecord[]) : [];
  return {
    logs: arr.filter((r) => !tenantId || r.tenant_id === tenantId).slice(0, limit),
    usingFallback: true,
  };
}

async function upsertExternalSaleLog(
  sb: SupabaseClient,
  record: ExternalSaleDteLogRecord
): Promise<void> {
  const { error } = await sb
    .from('external_sale_dte_logs')
    .upsert(record, { onConflict: 'id' });

  if (!error) return;
  if (!isMissingTableError(error)) {
    throw new Error(error.message || 'No se pudo guardar el registro de descargo DTE.');
  }

  const { data: cfg } = await sb
    .from('system_config')
    .select('value')
    .eq('key', FALLBACK_LOGS_CONFIG_KEY)
    .maybeSingle();
  const prev = Array.isArray(cfg?.value) ? (cfg.value as ExternalSaleDteLogRecord[]) : [];
  const filtered = prev.filter((r) => r.id !== record.id);
  const next = [record, ...filtered].slice(0, 300);
  await sb.from('system_config').upsert(
    { key: FALLBACK_LOGS_CONFIG_KEY, value: next },
    { onConflict: 'key' }
  );
}

async function findLogByCodigoGeneracion(
  sb: SupabaseClient,
  tenantId: string,
  codigoGeneracion: string
): Promise<ExternalSaleDteLogRecord | null> {
  const cleanCod = normalizeCodeKey(codigoGeneracion);
  if (!cleanCod) return null;

  const { data, error } = await sb
    .from('external_sale_dte_logs')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('codigo_generacion', cleanCod)
    .maybeSingle();

  if (!error) {
    return (data as ExternalSaleDteLogRecord) || null;
  }
  if (!isMissingTableError(error)) return null;

  const { logs } = await listExternalSaleLogs(sb, tenantId, 300);
  return logs.find((l) => normalizeCodeKey(l.codigo_generacion) === cleanCod) || null;
}

export async function listExternalSkuMappings(
  sb: SupabaseClient,
  tenantId: string
): Promise<ExternalSkuMappingRecord[]> {
  const { data, error } = await sb
    .from('external_sku_mappings')
    .select('*')
    .eq('tenant_id', tenantId)
    .order('updated_at', { ascending: false });

  if (!error && Array.isArray(data)) {
    return data as ExternalSkuMappingRecord[];
  }
  if (error && !isMissingTableError(error)) {
    console.warn('[external-sale-dte] Error cargando mapeos:', error.message);
  }

  const { data: cfg } = await sb
    .from('system_config')
    .select('value')
    .eq('key', FALLBACK_MAPPINGS_CONFIG_KEY)
    .maybeSingle();
  const arr = Array.isArray(cfg?.value) ? (cfg.value as ExternalSkuMappingRecord[]) : [];
  return arr.filter((m) => !tenantId || m.tenant_id === tenantId);
}

export async function saveExternalSkuMapping(
  sb: SupabaseClient,
  mapping: Omit<ExternalSkuMappingRecord, 'updated_at'>
): Promise<ExternalSkuMappingRecord> {
  const normalized: ExternalSkuMappingRecord = {
    tenant_id: mapping.tenant_id || 'tenant-principal',
    external_code: normalizeCodeKey(mapping.external_code),
    external_name: mapping.external_name || null,
    internal_sku: mapping.ignore_stock ? null : mapping.internal_sku ? String(mapping.internal_sku).trim() : null,
    unit_factor: Math.max(0.0001, Number(mapping.unit_factor) || 1),
    ignore_stock: Boolean(mapping.ignore_stock),
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await sb
    .from('external_sku_mappings')
    .upsert(normalized, { onConflict: 'tenant_id,external_code' })
    .select('*')
    .single();

  if (!error && data) {
    return data as ExternalSkuMappingRecord;
  }
  if (error && !isMissingTableError(error)) {
    throw new Error(error.message || 'No se pudo guardar la equivalencia de código.');
  }

  const { data: cfg } = await sb
    .from('system_config')
    .select('value')
    .eq('key', FALLBACK_MAPPINGS_CONFIG_KEY)
    .maybeSingle();
  const prev = Array.isArray(cfg?.value) ? (cfg.value as ExternalSkuMappingRecord[]) : [];
  const next = [
    { ...normalized, id: mapping.id || crypto.randomUUID() },
    ...prev.filter(
      (m) => !(m.tenant_id === normalized.tenant_id && normalizeCodeKey(m.external_code) === normalized.external_code)
    ),
  ];
  await sb.from('system_config').upsert(
    { key: FALLBACK_MAPPINGS_CONFIG_KEY, value: next },
    { onConflict: 'key' }
  );
  return next[0];
}

// ============================================================================
// Detección de Compra vs. Venta Externa vs. Evento de Invalidación
// ============================================================================
export interface DetectedExternalDte {
  kind: 'PURCHASE_INBOUND' | 'OUTBOUND_SALE' | 'RETURN_NC' | 'INVALIDATION' | 'INVALID';
  parsed?: ParsedHaciendaDte | null;
  invalidationTargetCodGen?: string;
  invalidationReason?: string;
  rawJson?: Record<string, any>;
}

export function detectExternalDte(params: {
  rawText?: string;
  rawObject?: Record<string, any>;
  tenantNit?: string | null;
  forceOutbound?: boolean;
  filename?: string;
}): DetectedExternalDte {
  let obj: Record<string, any> | null = params.rawObject || null;
  if (!obj && params.rawText) {
    try {
      const clean = String(params.rawText).replace(/^\uFEFF/, '').trim();
      if (!clean.startsWith('{')) return { kind: 'INVALID' };
      obj = JSON.parse(clean);
    } catch {
      return { kind: 'INVALID' };
    }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { kind: 'INVALID' };
  }

  // 1. Detectar Evento de Invalidación DTE MH (tiene documento.codigoGeneracion + motivo)
  if (obj.documento && typeof obj.documento === 'object' && obj.motivo && obj.documento.codigoGeneracion) {
    const emisorNit = normalizeNitDigits(obj.emisor?.nit);
    const tenantNit = normalizeNitDigits(params.tenantNit);
    if (params.forceOutbound || !tenantNit || !emisorNit || emisorNit === tenantNit) {
      return {
        kind: 'INVALIDATION',
        invalidationTargetCodGen: normalizeCodeKey(obj.documento.codigoGeneracion),
        invalidationReason: String(obj.motivo?.motivoAnulacion || 'Invalidación DTE externa'),
        rawJson: obj,
      };
    }
    return { kind: 'PURCHASE_INBOUND', rawJson: obj };
  }

  // 2. Parsear DTE estándar
  const parsed = params.rawObject
    ? parseHaciendaDteObject(params.rawObject, params.filename || 'DTE.json')
    : parseHaciendaDteText(params.rawText || '', params.filename || 'DTE.json');

  if (!parsed) return { kind: 'INVALID' };

  const emisorNit = normalizeNitDigits(parsed.proveedor_nit);
  const tenantNit = normalizeNitDigits(params.tenantNit);
  const isOwnEmission =
    Boolean(params.forceOutbound) ||
    (Boolean(tenantNit) && Boolean(emisorNit) && emisorNit === tenantNit);

  if (!isOwnEmission) {
    return { kind: 'PURCHASE_INBOUND', parsed, rawJson: obj };
  }

  if (parsed.tipo_dte === '05') {
    return { kind: 'RETURN_NC', parsed, rawJson: obj };
  }

  return { kind: 'OUTBOUND_SALE', parsed, rawJson: obj };
}

// ============================================================================
// Helper: Notificación a Mi Buzón cuando falla auto-descargo por correo
// ============================================================================
async function notifyInboxAlert(
  sb: SupabaseClient,
  params: {
    tenantId: string;
    warehouseId?: string | null;
    subject: string;
    message: string;
    priority?: 'NORMAL' | 'ALTA' | 'URGENTE';
    entityId: string;
    entityLabel: string;
  }
) {
  try {
    const nowIso = new Date().toISOString();
    const { data: thread } = await sb
      .from('erp_inbox_threads')
      .insert({
        tenant_id: params.tenantId || 'tenant-principal',
        warehouse_id: params.warehouseId || null,
        entity_type: 'MODULO_LOGISTICA',
        entity_id: params.entityId,
        entity_label: params.entityLabel,
        entity_route: '/logistica?tab=descargos-dte',
        category: 'BODEGA',
        priority: params.priority || 'ALTA',
        status: 'ABIERTO',
        created_by_email: 'sistema@erp-nexway.local',
        created_by_name: 'Motor Descargo DTE Externo',
        target_area: 'BODEGA',
        subject: params.subject,
        summary_payload: { source: 'EXTERNAL_SALE_DTE' },
        last_message_preview: params.message.slice(0, 140),
        last_message_at: nowIso,
        created_at: nowIso,
      })
      .select('id')
      .single();

    if (thread?.id) {
      await sb.from('erp_inbox_messages').insert({
        thread_id: thread.id,
        tenant_id: params.tenantId || 'tenant-principal',
        sender_email: 'sistema@erp-nexway.local',
        sender_name: 'Motor Descargo DTE Externo',
        sender_role: 'sistema',
        message_type: 'SYSTEM_EVENT',
        body: params.message,
        created_at: nowIso,
      });
    }
  } catch (err) {
    console.warn('[external-sale-dte] No se pudo crear aviso en Mi Buzón:', err);
  }
}

// ============================================================================
// Helper: Aplicar cambio de inventario + Kárdex (strict non-negative en salidas)
// ============================================================================
async function applyStockDeltaAtomic(
  sb: SupabaseClient,
  params: {
    warehouseId: string;
    warehouseName: string;
    documentRef: string;
    movementType: string;
    direction: 'OUT' | 'IN';
    deltas: Array<{ sku: string; qty: number; unitCost?: number }>;
  }
) {
  const skus = Array.from(new Set(params.deltas.map((d) => d.sku)));
  const { data: currentRows } = await sb
    .from('inventory_stock')
    .select('sku, quantity')
    .eq('warehouse_id', params.warehouseId)
    .in('sku', skus);

  const stockMap: Record<string, number> = {};
  (currentRows || []).forEach((r: any) => {
    stockMap[String(r.sku)] = parseFloat(r.quantity) || 0;
  });

  // Doble verificación anti-negativo a nivel de escritura
  if (params.direction === 'OUT') {
    for (const d of params.deltas) {
      const cur = stockMap[d.sku] ?? 0;
      if (cur < d.qty - 0.0001) {
        throw new Error(`Stock insuficiente para ${d.sku}: disponible ${cur}, requerido ${d.qty}. No se permiten negativos.`);
      }
    }
  }

  const stockUpdates: any[] = [];
  const kardexInserts: any[] = [];

  for (const d of params.deltas) {
    const cur = stockMap[d.sku] ?? 0;
    const nextQty =
      params.direction === 'OUT'
        ? Math.max(0, Number((cur - d.qty).toFixed(4)))
        : Number((cur + d.qty).toFixed(4));
    stockMap[d.sku] = nextQty;

    stockUpdates.push({
      action: 'UPSERT',
      sku: d.sku,
      warehouse_id: params.warehouseId,
      quantity: nextQty,
    });
    kardexInserts.push({
      sku: d.sku,
      movement_type: params.movementType,
      location: params.warehouseName,
      document_ref: params.documentRef,
      qty_in: params.direction === 'IN' ? d.qty : 0,
      qty_out: params.direction === 'OUT' ? d.qty : 0,
      balance: nextQty,
      unit_cost: Number(d.unitCost || 0),
    });
  }

  try {
    const { error: rpcErr } = await sb.rpc('process_inventory_transaction', {
      p_stock_updates: stockUpdates,
      p_kardex_inserts: kardexInserts,
    });
    if (rpcErr) throw rpcErr;
  } catch {
    for (const upd of stockUpdates) {
      const { error: upErr } = await sb.from('inventory_stock').upsert(
        { sku: upd.sku, warehouse_id: upd.warehouse_id, quantity: upd.quantity },
        { onConflict: 'sku,warehouse_id' }
      );
      if (upErr) throw upErr;
    }
    for (const k of kardexInserts) {
      await sb.from('kardex').insert(k);
    }
  }
}

// ============================================================================
// MOTOR ÚNICO: Procesar DTE de Venta Externa (Correo / Drag & Drop / Reintento / API)
// ============================================================================
export async function processExternalSaleDteServer(
  sb: SupabaseClient,
  params: {
    tenantId: string;
    source: ExternalSaleSource;
    rawText?: string;
    rawObject?: Record<string, any>;
    filename?: string;
    emailFrom?: string;
    warehouseId?: string;
    processedBy?: string;
    dryRun?: boolean;
    forceOutbound?: boolean;
    existingLogId?: string;
    omitInsufficientItems?: boolean; // Si el usuario elige "Omitir líneas sin almacén y descontar las válidas"
    tenantNit?: string | null;
  }
): Promise<{
  ok: boolean;
  isPurchaseInbound?: boolean;
  log?: ExternalSaleDteLogRecord;
  error?: string;
}> {
  const tenantId = params.tenantId || 'tenant-principal';
  const cfg = await loadExternalDteSyncConfig(sb);
  const detected = detectExternalDte({
    rawText: params.rawText,
    rawObject: params.rawObject,
    tenantNit: params.tenantNit,
    forceOutbound: params.forceOutbound,
    filename: params.filename,
  });

  if (detected.kind === 'INVALID') {
    return { ok: false, error: 'El archivo JSON no corresponde a un DTE oficial de Hacienda (El Salvador).' };
  }
  if (detected.kind === 'PURCHASE_INBOUND') {
    return { ok: true, isPurchaseInbound: true };
  }

  // Resolver bodega de salida (1 sucursal: usa la elegida o la bodega por defecto o la primera bodega)
  const { data: warehouses } = await sb.from('warehouses').select('id, name').order('name');
  const whList = warehouses || [];
  const chosenWh =
    whList.find((w: any) => w.id === params.warehouseId) ||
    whList.find((w: any) => w.id === cfg.default_warehouse_id) ||
    whList[0] ||
    null;

  if (!chosenWh) {
    return { ok: false, error: 'No hay ninguna bodega registrada en el sistema para descontar inventario.' };
  }

  // Caso A: Evento de Invalidación DTE
  if (detected.kind === 'INVALIDATION') {
    const targetCod = detected.invalidationTargetCodGen || '';
    const origLog = await findLogByCodigoGeneracion(sb, tenantId, targetCod);
    const invId = params.existingLogId || `EXT-INV-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const invRecord: ExternalSaleDteLogRecord = {
      id: invId,
      tenant_id: tenantId,
      source: params.source,
      direction: 'INVALIDATION',
      tipo_dte: 'INV',
      codigo_generacion: `INV-${targetCod}`,
      numero_control: origLog?.numero_control || targetCod,
      fecha_emision: new Date().toISOString().slice(0, 10),
      customer_name: origLog?.customer_name || 'Anulación DTE externa',
      customer_nit: origLog?.customer_nit || null,
      warehouse_id: origLog?.warehouse_id || chosenWh.id,
      warehouse_name: origLog?.warehouse_name || chosenWh.name,
      status: 'PENDIENTE_CONFIRMACION',
      total_amount: origLog?.total_amount || 0,
      items: origLog?.items || [],
      payload_json: detected.rawJson || null,
      email_from: params.emailFrom || null,
      error_detail: origLog
        ? `Invalidación detectada para ${origLog.numero_control || targetCod}. Confirma para reingresar existencias.`
        : `Evento de invalidación recibido (${targetCod}), sin descargo previo encontrado.`,
      processed_by: params.processedBy || 'SISTEMA',
      created_at: new Date().toISOString(),
    };
    if (!params.dryRun) {
      await upsertExternalSaleLog(sb, invRecord);
      if (params.source === 'AUTO_EMAIL') {
        await notifyInboxAlert(sb, {
          tenantId,
          warehouseId: invRecord.warehouse_id,
          subject: `Invalidación DTE Externa detectada (${invRecord.numero_control})`,
          message: invRecord.error_detail || 'Revisar reingreso en Descargos DTE.',
          priority: 'ALTA',
          entityId: invRecord.id,
          entityLabel: invRecord.numero_control || invRecord.id,
        });
      }
    }
    return { ok: true, log: invRecord };
  }

  const parsed = detected.parsed!;
  const codGen = normalizeCodeKey(parsed.codigo_generacion);
  const nowIso = new Date().toISOString();

  // Deduplicación estricta por (tenant_id, codigo_generacion)
  const existing = codGen ? await findLogByCodigoGeneracion(sb, tenantId, codGen) : null;
  if (
    existing &&
    existing.id !== params.existingLogId &&
    ['DESCONTADO', 'REINGRESADO', 'OMITIDO_SIN_ALMACEN'].includes(existing.status)
  ) {
    const dupPreview: ExternalSaleDteLogRecord = {
      ...existing,
      status: 'DUPLICADO',
      error_detail: `Ya procesado previamente el ${new Date(existing.processed_at || existing.created_at).toLocaleString('es-SV')} (${existing.status}). No se descuenta doble.`,
    };
    return { ok: true, log: dupPreview };
  }

  // Cargar inventario + stock de la bodega seleccionada + mapeos guardados
  const [invRes, stockRes, mappings] = await Promise.all([
    sb.from('inventory').select('sku, name, barcode, cost, is_service'),
    sb.from('inventory_stock').select('sku, quantity').eq('warehouse_id', chosenWh.id),
    listExternalSkuMappings(sb, tenantId),
  ]);

  const invList = invRes.data || [];
  const invBySkuUpper = new Map<string, any>();
  const invByBarcodeUpper = new Map<string, any>();
  invList.forEach((p: any) => {
    if (p.sku) invBySkuUpper.set(normalizeCodeKey(p.sku), p);
    if (p.barcode) invByBarcodeUpper.set(normalizeCodeKey(p.barcode), p);
  });

  const mappingByExtCode = new Map<string, ExternalSkuMappingRecord>();
  mappings.forEach((m) => {
    mappingByExtCode.set(normalizeCodeKey(m.external_code), m);
  });

  const stockBySku: Record<string, number> = {};
  (stockRes.data || []).forEach((s: any) => {
    stockBySku[String(s.sku)] = parseFloat(s.quantity) || 0;
  });

  // Evaluar cada línea del JSON
  const runningRemaining: Record<string, number> = { ...stockBySku };
  const lineResults: ExternalSaleLineResult[] = parsed.items.map((it) => {
    const extKey = normalizeCodeKey(it.codigo);
    const invoicedQty = Math.max(0, Number(it.cantidad || 0));
    const mapped = mappingByExtCode.get(extKey);

    let matchType: ExternalSaleLineResult['matchType'] = 'UNMAPPED';
    let prod: any = null;
    let unitFactor = 1;

    if (mapped) {
      if (mapped.ignore_stock) {
        matchType = 'IGNORED';
      } else if (mapped.internal_sku) {
        prod = invBySkuUpper.get(normalizeCodeKey(mapped.internal_sku)) || null;
        if (prod) {
          matchType = 'MAPPED';
          unitFactor = Math.max(0.0001, Number(mapped.unit_factor || 1));
        }
      }
    } else {
      const exact = invBySkuUpper.get(extKey);
      if (exact) {
        prod = exact;
        matchType = exact.is_service ? 'IGNORED' : 'EXACT_SKU';
      } else {
        const byBarcode = invByBarcodeUpper.get(extKey);
        if (byBarcode) {
          prod = byBarcode;
          matchType = byBarcode.is_service ? 'IGNORED' : 'BARCODE';
        }
      }
    }

    const deductQty = matchType === 'IGNORED' ? 0 : Number((invoicedQty * unitFactor).toFixed(4));
    const internalSku = prod?.sku ? String(prod.sku) : null;
    const stockBefore = internalSku ? runningRemaining[internalSku] ?? 0 : 0;

    let insufficientStock = false;
    let missingQty = 0;
    let stockAfter = stockBefore;

    if (detected.kind === 'OUTBOUND_SALE' && internalSku && matchType !== 'IGNORED' && deductQty > 0) {
      if (stockBefore < deductQty - 0.0001) {
        insufficientStock = true;
        missingQty = Number((deductQty - stockBefore).toFixed(4));
        stockAfter = stockBefore; // Nunca negativo
      } else {
        stockAfter = Number((stockBefore - deductQty).toFixed(4));
        runningRemaining[internalSku] = stockAfter;
      }
    } else if (detected.kind === 'RETURN_NC' && internalSku && matchType !== 'IGNORED') {
      stockAfter = Number((stockBefore + deductQty).toFixed(4));
      runningRemaining[internalSku] = stockAfter;
    }

    return {
      numItem: it.numItem,
      externalCode: it.codigo,
      description: it.descripcion,
      invoicedQty,
      unitFactor,
      deductQty,
      unitPrice: it.precioUni,
      lineTotal: it.total,
      matchType,
      internalSku,
      internalName: prod?.name || null,
      stockBefore,
      stockAfter,
      insufficientStock,
      missingQty,
    };
  });

  // DTE-06 Nota de Débito o DTE-04 desactivado -> omitido sin afectar stock
  if (parsed.tipo_dte === '06' || (parsed.tipo_dte === '04' && !cfg.deduct_on_dte_04)) {
    const logId = params.existingLogId || existing?.id || `EXT-DTE-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const skippedLog: ExternalSaleDteLogRecord = {
      id: logId,
      tenant_id: tenantId,
      source: params.source,
      direction: 'OUTBOUND_SALE',
      tipo_dte: parsed.tipo_dte,
      codigo_generacion: codGen || null,
      numero_control: parsed.documento_numero,
      fecha_emision: parsed.fecha_emision,
      customer_name: parsed.receptor_nombre,
      customer_nit: parsed.receptor_nit || null,
      warehouse_id: chosenWh.id,
      warehouse_name: chosenWh.name,
      status: 'OMITIDO_SIN_ALMACEN',
      total_amount: parsed.total,
      items: lineResults,
      payload_json: detected.rawJson || null,
      email_from: params.emailFrom || null,
      error_detail: parsed.tipo_dte === '06' ? 'Nota de Débito (solo cargo financiero, sin movimiento de stock).' : 'Nota de Remisión DTE-04 desactivada en configuración.',
      processed_by: params.processedBy || 'SISTEMA',
      processed_at: nowIso,
      created_at: existing?.created_at || nowIso,
    };
    if (!params.dryRun) await upsertExternalSaleLog(sb, skippedLog);
    return { ok: true, log: skippedLog };
  }

  const unmappedCount = lineResults.filter((l) => l.matchType === 'UNMAPPED').length;
  const insufficientLines = lineResults.filter((l) => l.insufficientStock);
  const logId =
    params.existingLogId ||
    existing?.id ||
    `EXT-DTE-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

  // Determinar estado resultante
  let nextStatus: ExternalSaleStatus = 'DESCONTADO';
  let errorDetail: string | null = null;

  if (detected.kind === 'RETURN_NC') {
    nextStatus = unmappedCount > 0 ? 'REQUIERE_MAPEO' : 'PENDIENTE_CONFIRMACION';
    errorDetail =
      unmappedCount > 0
        ? `${unmappedCount} código(s) sin vincular en Nota de Crédito.`
        : 'Nota de Crédito externa: confirma si hubo devolución física para reingresar al inventario.';
  } else if (unmappedCount > 0) {
    nextStatus = 'REQUIERE_MAPEO';
    const codes = lineResults.filter((l) => l.matchType === 'UNMAPPED').map((l) => l.externalCode).join(', ');
    errorDetail = `Códigos sin registrar/vincular en inventario: ${codes}. Vincúlalos, créalos o márcalos como "Sin almacén".`;
  } else if (insufficientLines.length > 0 && !params.omitInsufficientItems) {
    nextStatus = 'STOCK_INSUFICIENTE';
    errorDetail =
      'Sin existencias suficientes (prohibido saldo negativo): ' +
      insufficientLines
        .map((l) => `${l.internalSku || l.externalCode} (hay ${l.stockBefore}, facturado ${l.deductQty})`)
        .join(' · ');
  } else {
    // O se descuentan todos los válidos, o todo era sin almacén
    const effectiveLines = lineResults.map((l) =>
      l.insufficientStock && params.omitInsufficientItems
        ? { ...l, omitNoStorage: true, deductQty: 0 }
        : l
    );
    const deltasMap = new Map<string, { sku: string; qty: number; unitCost: number }>();
    effectiveLines.forEach((l) => {
      if (l.internalSku && l.matchType !== 'IGNORED' && !l.omitNoStorage && l.deductQty > 0) {
        const prod = invBySkuUpper.get(normalizeCodeKey(l.internalSku));
        const prev = deltasMap.get(l.internalSku) || {
          sku: l.internalSku,
          qty: 0,
          unitCost: Number(prod?.cost || 0),
        };
        prev.qty = Number((prev.qty + l.deductQty).toFixed(4));
        deltasMap.set(l.internalSku, prev);
      }
    });
    const deltas = Array.from(deltasMap.values());
    if (deltas.length === 0) {
      nextStatus = 'OMITIDO_SIN_ALMACEN';
      errorDetail = 'Todos los conceptos de la factura corresponden a ítems sin almacenamiento.';
    } else {
      nextStatus = 'DESCONTADO';
      if (params.omitInsufficientItems && insufficientLines.length > 0) {
        errorDetail = `Descontado omitiendo ${insufficientLines.length} línea(s) facturadas sin almacenamiento.`;
      }
      if (!params.dryRun) {
        await applyStockDeltaAtomic(sb, {
          warehouseId: chosenWh.id,
          warehouseName: chosenWh.name,
          documentRef: parsed.documento_numero || codGen.slice(0, 12),
          movementType: 'VENTA_EXTERNA',
          direction: 'OUT',
          deltas,
        });
      }
    }
    lineResults.splice(0, lineResults.length, ...effectiveLines);
  }

  const finalRecord: ExternalSaleDteLogRecord = {
    id: logId,
    tenant_id: tenantId,
    source: params.source,
    direction: detected.kind === 'RETURN_NC' ? 'RETURN_NC' : 'OUTBOUND_SALE',
    tipo_dte: parsed.tipo_dte,
    codigo_generacion: codGen || null,
    numero_control: parsed.documento_numero,
    fecha_emision: parsed.fecha_emision,
    customer_name: parsed.receptor_nombre || 'Consumidor Final',
    customer_nit: parsed.receptor_nit || null,
    warehouse_id: chosenWh.id,
    warehouse_name: chosenWh.name,
    status: nextStatus,
    total_amount: parsed.total,
    items: lineResults,
    payload_json: detected.rawJson || null,
    email_from: params.emailFrom || null,
    error_detail: errorDetail,
    processed_by: params.processedBy || (params.source === 'AUTO_EMAIL' ? 'CORREO_AUTO' : 'OPERADOR'),
    processed_at: ['DESCONTADO', 'OMITIDO_SIN_ALMACEN'].includes(nextStatus) ? nowIso : null,
    created_at: existing?.created_at || nowIso,
  };

  if (!params.dryRun) {
    await upsertExternalSaleLog(sb, finalRecord);

    // Disparar alerta en Mi Buzón si quedó retenido desde correo automático
    if (
      params.source === 'AUTO_EMAIL' &&
      (nextStatus === 'REQUIERE_MAPEO' || nextStatus === 'STOCK_INSUFICIENTE' || nextStatus === 'PENDIENTE_CONFIRMACION')
    ) {
      await notifyInboxAlert(sb, {
        tenantId,
        warehouseId: chosenWh.id,
        subject:
          nextStatus === 'STOCK_INSUFICIENTE'
            ? `⚠ Factura externa sin stock suficiente (${parsed.documento_numero})`
            : nextStatus === 'REQUIERE_MAPEO'
            ? `🔗 Códigos sin vincular en factura externa (${parsed.documento_numero})`
            : `↩ Nota de Crédito externa pendiente de confirmar (${parsed.documento_numero})`,
        message: `${errorDetail || 'Requiere revisión.'} Cliente: ${finalRecord.customer_name}. Total: $${parsed.total.toFixed(2)}.`,
        priority: nextStatus === 'STOCK_INSUFICIENTE' ? 'URGENTE' : 'ALTA',
        entityId: finalRecord.id,
        entityLabel: `${parsed.documento_numero} (${finalRecord.customer_name})`,
      });
    }
  }

  return { ok: true, log: finalRecord };
}

// ============================================================================
// Confirmar Reingreso por Nota de Crédito (DTE-05) o Invalidación externa
// ============================================================================
export async function confirmExternalReturnReentryServer(
  sb: SupabaseClient,
  params: {
    tenantId: string;
    logId: string;
    processedBy: string;
    onlyRecordWithoutStock?: boolean;
  }
): Promise<{ ok: boolean; log?: ExternalSaleDteLogRecord; error?: string }> {
  const { logs } = await listExternalSaleLogs(sb, params.tenantId, 300);
  const record = logs.find((l) => l.id === params.logId);
  if (!record) return { ok: false, error: 'Registro no encontrado.' };
  if (record.status !== 'PENDIENTE_CONFIRMACION') {
    return { ok: false, error: `El registro ya está en estado ${record.status}.` };
  }

  const nowIso = new Date().toISOString();
  if (!params.onlyRecordWithoutStock && record.warehouse_id) {
    const deltas = (record.items || [])
      .filter((it) => it.internalSku && it.matchType !== 'IGNORED' && it.deductQty > 0)
      .map((it) => ({ sku: it.internalSku!, qty: it.deductQty }));
    if (deltas.length > 0) {
      await applyStockDeltaAtomic(sb, {
        warehouseId: record.warehouse_id,
        warehouseName: record.warehouse_name || 'Bodega Principal',
        documentRef: `${record.direction === 'INVALIDATION' ? 'ANUL-EXT' : 'NC-EXT'}-${record.numero_control || record.id}`,
        movementType: record.direction === 'INVALIDATION' ? 'ANULACION_EXTERNA' : 'DEVOLUCION_EXTERNA',
        direction: 'IN',
        deltas,
      });
    }
  }

  const updated: ExternalSaleDteLogRecord = {
    ...record,
    status: params.onlyRecordWithoutStock ? 'OMITIDO_SIN_ALMACEN' : 'REINGRESADO',
    error_detail: params.onlyRecordWithoutStock
      ? 'Confirmado sin reingreso físico (rebaja de precio / sin almacén).'
      : 'Existencias reingresadas correctamente al inventario.',
    processed_by: params.processedBy,
    processed_at: nowIso,
  };
  await upsertExternalSaleLog(sb, updated);
  return { ok: true, log: updated };
}

// ============================================================================
// Revertir un Descargo ya aplicado (reintegra stock + Kárdex)
// ============================================================================
export async function revertExternalSaleDteServer(
  sb: SupabaseClient,
  params: {
    tenantId: string;
    logId: string;
    revertedBy: string;
    reason: string;
  }
): Promise<{ ok: boolean; log?: ExternalSaleDteLogRecord; error?: string }> {
  const { logs } = await listExternalSaleLogs(sb, params.tenantId, 300);
  const record = logs.find((l) => l.id === params.logId);
  if (!record) return { ok: false, error: 'Registro no encontrado.' };
  if (record.status !== 'DESCONTADO') {
    return { ok: false, error: 'Solo se pueden revertir descargos en estado DESCONTADO.' };
  }
  if (!record.warehouse_id) {
    return { ok: false, error: 'El registro no tiene bodega asociada.' };
  }

  const deltas = (record.items || [])
    .filter((it) => it.internalSku && it.matchType !== 'IGNORED' && !it.omitNoStorage && it.deductQty > 0)
    .map((it) => ({ sku: it.internalSku!, qty: it.deductQty }));

  if (deltas.length > 0) {
    await applyStockDeltaAtomic(sb, {
      warehouseId: record.warehouse_id,
      warehouseName: record.warehouse_name || 'Bodega Principal',
      documentRef: `REV-${record.numero_control || record.id.slice(-8)}`,
      movementType: 'AJUSTE',
      direction: 'IN',
      deltas,
    });
  }

  const updated: ExternalSaleDteLogRecord = {
    ...record,
    status: 'REVERTIDO',
    reverted_at: new Date().toISOString(),
    reverted_by: params.revertedBy,
    revert_reason: params.reason,
  };
  await upsertExternalSaleLog(sb, updated);
  return { ok: true, log: updated };
}

// ============================================================================
// Registro Manual de Contingencia (sin JSON, con bloqueo estricto de negativos)
// ============================================================================
export async function registerManualExternalSaleServer(
  sb: SupabaseClient,
  params: {
    tenantId: string;
    warehouseId: string;
    tipoDte: string;
    numeroControl: string;
    codigoGeneracion?: string;
    fechaEmision?: string;
    customerName?: string;
    reason?: string;
    processedBy: string;
    items: Array<{ sku: string; name: string; quantity: number; unitPrice?: number }>;
  }
): Promise<{ ok: boolean; log?: ExternalSaleDteLogRecord; error?: string }> {
  const tenantId = params.tenantId || 'tenant-principal';
  const cleanCodGen = params.codigoGeneracion ? normalizeCodeKey(params.codigoGeneracion) : '';

  if (cleanCodGen) {
    const dup = await findLogByCodigoGeneracion(sb, tenantId, cleanCodGen);
    if (dup && ['DESCONTADO', 'OMITIDO_SIN_ALMACEN'].includes(dup.status)) {
      return { ok: false, error: `El Código de Generación ${cleanCodGen} ya fue descontado previamente.` };
    }
  }

  const { data: wh } = await sb.from('warehouses').select('id, name').eq('id', params.warehouseId).maybeSingle();
  if (!wh) return { ok: false, error: 'Bodega no válida.' };

  const skus = Array.from(new Set(params.items.map((i) => i.sku)));
  const { data: stRows } = await sb
    .from('inventory_stock')
    .select('sku, quantity')
    .eq('warehouse_id', wh.id)
    .in('sku', skus);

  const stockMap: Record<string, number> = {};
  (stRows || []).forEach((r: any) => {
    stockMap[String(r.sku)] = parseFloat(r.quantity) || 0;
  });

  // Regla estricta: cero inventario negativo
  const running: Record<string, number> = { ...stockMap };
  const lineResults: ExternalSaleLineResult[] = [];
  const insufficient: string[] = [];

  params.items.forEach((it, idx) => {
    const qty = Math.max(0, Number(it.quantity || 0));
    const before = running[it.sku] ?? 0;
    const isLow = before < qty - 0.0001;
    if (isLow) {
      insufficient.push(`${it.sku} (hay ${before}, solicitas ${qty})`);
    } else {
      running[it.sku] = Number((before - qty).toFixed(4));
    }
    lineResults.push({
      numItem: idx + 1,
      externalCode: it.sku,
      description: it.name,
      invoicedQty: qty,
      unitFactor: 1,
      deductQty: qty,
      unitPrice: Number(it.unitPrice || 0),
      lineTotal: Number((qty * Number(it.unitPrice || 0)).toFixed(2)),
      matchType: 'EXACT_SKU',
      internalSku: it.sku,
      internalName: it.name,
      stockBefore: before,
      stockAfter: isLow ? before : running[it.sku],
      insufficientStock: isLow,
      missingQty: isLow ? Number((qty - before).toFixed(4)) : 0,
    });
  });

  if (insufficient.length > 0) {
    return {
      ok: false,
      error: `No se permiten existencias negativas. Stock insuficiente en: ${insufficient.join(' · ')}`,
    };
  }

  await applyStockDeltaAtomic(sb, {
    warehouseId: wh.id,
    warehouseName: wh.name,
    documentRef: params.numeroControl || `MAN-${Date.now().toString().slice(-6)}`,
    movementType: 'VENTA_EXTERNA',
    direction: 'OUT',
    deltas: params.items.map((it) => ({ sku: it.sku, qty: Number(it.quantity || 0) })),
  });

  const nowIso = new Date().toISOString();
  const totalAmount = lineResults.reduce((s, l) => s + l.lineTotal, 0);
  const record: ExternalSaleDteLogRecord = {
    id: `EXT-MAN-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    tenant_id: tenantId,
    source: 'MANUAL',
    direction: 'OUTBOUND_SALE',
    tipo_dte: params.tipoDte || '01',
    codigo_generacion: cleanCodGen || null,
    numero_control: params.numeroControl,
    fecha_emision: params.fechaEmision || nowIso.slice(0, 10),
    customer_name: params.customerName || 'Venta Externa Manual',
    customer_nit: null,
    warehouse_id: wh.id,
    warehouse_name: wh.name,
    status: 'DESCONTADO',
    total_amount: Number(totalAmount.toFixed(2)),
    items: lineResults,
    payload_json: null,
    email_from: null,
    error_detail: params.reason || null,
    processed_by: params.processedBy,
    processed_at: nowIso,
    created_at: nowIso,
  };
  await upsertExternalSaleLog(sb, record);
  return { ok: true, log: record };
}
