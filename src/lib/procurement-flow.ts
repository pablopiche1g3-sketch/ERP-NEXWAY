import { supabase } from '@/supabase/client';
import { verifySecurityPin } from '@/lib/credit-authorization';
import { logAuditEvent } from '@/lib/audit-trail';
import { DEFAULT_TENANT_ID } from '@/lib/tenant-plans';
import type { PrintBranding } from '@/lib/print-engine';

export type RequisitionOriginArea = 'BODEGA' | 'SALA_VENTAS';
export type RequisitionPriority = 'NORMAL' | 'URGENTE';
export type RequisitionLineStatus =
  | 'PENDIENTE'
  | 'EN_OC'
  | 'ENVIADA'
  | 'RECIBIDA_PARCIAL'
  | 'RECIBIDA'
  | 'CANCELADA';

export type FormalPoStatus =
  | 'BORRADOR'
  | 'APROBADA'
  | 'ENVIADA'
  | 'RECIBIDA_PARCIAL'
  | 'RECIBIDA'
  | 'CANCELADA';

export type PoSentChannel = 'EMAIL' | 'WHATSAPP' | 'AMBOS';

export interface RequisitionItemRecord {
  id: string;
  requisition_id: string;
  tenant_id: string;
  origin_area: RequisitionOriginArea;
  sucursal_id?: string | null;
  supplier_id?: string | null;
  supplier_name: string;
  product_sku: string;
  product_name: string;
  presentation: string;
  current_stock: number;
  requested_qty: number;
  estimated_unit_cost: number;
  priority: RequisitionPriority;
  note?: string | null;
  status: RequisitionLineStatus;
  linked_po_id?: string | null;
  linked_po_number?: string | null;
  requested_by?: string | null;
  created_at: string;
}

export interface FormalPurchaseOrderItem {
  id: string;
  po_id: string;
  sku: string;
  description: string;
  presentation: string;
  qty_bodega: number;
  qty_sala: number;
  ordered_qty: number;
  agreed_unit_cost: number;
  received_qty: number;
  dte_unit_cost?: number | null;
  discrepancy_flag: boolean;
  discrepancy_note?: string | null;
  requisition_item_ids: string[];
}

export interface FormalPurchaseOrder {
  id: string;
  tenant_id: string;
  sucursal_id?: string | null;
  po_number: string;
  supplier_id?: string | null;
  supplier_name: string;
  supplier_nit?: string | null;
  supplier_email?: string | null;
  supplier_phone?: string | null;
  destination_warehouse: string;
  origin_scope: 'BODEGA' | 'SALA_VENTAS' | 'CONSOLIDADA';
  payment_terms: string;
  expected_date?: string | null;
  subtotal: number;
  iva: number;
  total: number;
  status: FormalPoStatus;
  approved_by?: string | null;
  approved_at?: string | null;
  sent_channel?: PoSentChannel | null;
  sent_at?: string | null;
  sent_by?: string | null;
  has_discrepancy: boolean;
  discrepancy_summary?: string | null;
  linked_purchase_ids: string[];
  notes?: string | null;
  created_by?: string | null;
  created_at: string;
  items: FormalPurchaseOrderItem[];
}

export const PROCUREMENT_UPDATED_EVENT = 'nexway:procurement-updated';

const REQ_FALLBACK_CONFIG_KEY = 'erp_procurement_requisitions_v2';
const PO_FALLBACK_CONFIG_KEY = 'erp_procurement_pos_v2';
const SKU_SUPPLIER_MAP_KEY = 'sku_default_suppliers';
const CXP_DISCREPANCY_HOLDS_KEY = 'cxp_discrepancy_holds';

function notifyProcurementUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(PROCUREMENT_UPDATED_EVENT));
  }
}

function isMissingRelationError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === 'PGRST204' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('schema cache')
  );
}

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// ============================================================================
// PROVEEDOR HABITUAL POR SKU
// ============================================================================
export interface SkuSupplierBinding {
  supplier_id?: string | null;
  supplier_name: string;
  presentation?: string;
}

export async function loadSkuDefaultSuppliers(): Promise<Record<string, SkuSupplierBinding>> {
  try {
    const { data } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', SKU_SUPPLIER_MAP_KEY)
      .maybeSingle();
    if (data?.value && typeof data.value === 'object') {
      return data.value as Record<string, SkuSupplierBinding>;
    }
  } catch {
    // ignore
  }
  return {};
}

export async function saveSkuDefaultSupplier(
  sku: string,
  supplierId: string | null,
  supplierName: string,
  presentation?: string
): Promise<void> {
  const key = String(sku || '').trim().toUpperCase();
  if (!key || !supplierName.trim()) return;
  const current = await loadSkuDefaultSuppliers();
  const next = {
    ...current,
    [key]: {
      supplier_id: supplierId || null,
      supplier_name: supplierName.trim(),
      presentation: presentation || current[key]?.presentation || 'Unidad',
    },
  };
  await supabase
    .from('system_config')
    .upsert({ key: SKU_SUPPLIER_MAP_KEY, value: next }, { onConflict: 'key' });
}

// ============================================================================
// HOJAS DE PEDIDO POR ÁREA (BODEGA / SALA_VENTAS)
// ============================================================================
async function loadFallbackRequisitionItems(): Promise<RequisitionItemRecord[]> {
  try {
    const { data } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', REQ_FALLBACK_CONFIG_KEY)
      .maybeSingle();
    return Array.isArray(data?.value) ? (data.value as RequisitionItemRecord[]) : [];
  } catch {
    return [];
  }
}

async function saveFallbackRequisitionItems(items: RequisitionItemRecord[]): Promise<void> {
  await supabase
    .from('system_config')
    .upsert({ key: REQ_FALLBACK_CONFIG_KEY, value: items }, { onConflict: 'key' });
}

export async function loadRequisitionItems(
  originArea?: RequisitionOriginArea
): Promise<RequisitionItemRecord[]> {
  try {
    let q = supabase
      .from('purchase_requisition_items')
      .select('*')
      .neq('status', 'CANCELADA')
      .order('created_at', { ascending: false })
      .limit(500);
    if (originArea) {
      q = q.eq('origin_area', originArea);
    }
    const { data, error } = await q;
    if (!error && Array.isArray(data)) {
      return data.map((r: any) => ({
        ...r,
        current_stock: Number(r.current_stock || 0),
        requested_qty: Number(r.requested_qty || 0),
        estimated_unit_cost: Number(r.estimated_unit_cost || 0),
        presentation: r.presentation || 'Unidad',
        priority: r.priority === 'URGENTE' ? 'URGENTE' : 'NORMAL',
      }));
    }
    if (!isMissingRelationError(error)) {
      console.warn('Error leyendo purchase_requisition_items:', error?.message);
    }
  } catch {
    // fallback below
  }

  const fallback = await loadFallbackRequisitionItems();
  return fallback.filter(
    (r) => r.status !== 'CANCELADA' && (!originArea || r.origin_area === originArea)
  );
}

export interface AddRequisitionItemInput {
  originArea: RequisitionOriginArea;
  sucursalId?: string | null;
  warehouseId?: string | null;
  supplierId?: string | null;
  supplierName: string;
  productSku: string;
  productName: string;
  presentation?: string;
  currentStock: number;
  requestedQty: number;
  estimatedUnitCost?: number;
  priority?: RequisitionPriority;
  note?: string;
  requestedBy: string;
  tenantId?: string;
}

export async function addRequisitionItem(
  input: AddRequisitionItemInput
): Promise<{ ok: boolean; item?: RequisitionItemRecord; error?: string }> {
  const cleanSku = String(input.productSku || '').trim().toUpperCase();
  const cleanName = String(input.productName || '').trim();
  const cleanSupplier = String(input.supplierName || '').trim() || 'SIN PROVEEDOR ASIGNADO';
  const qty = Math.max(1, Math.ceil(Number(input.requestedQty) || 1));
  const tenantId = input.tenantId || DEFAULT_TENANT_ID;

  if (!cleanSku || !cleanName) {
    return { ok: false, error: 'SKU y descripción del producto son obligatorios.' };
  }

  // Guardar proveedor habitual para este SKU si es un proveedor real
  if (cleanSupplier !== 'SIN PROVEEDOR ASIGNADO') {
    void saveSkuDefaultSupplier(cleanSku, input.supplierId || null, cleanSupplier, input.presentation);
  }

  const nowIso = new Date().toISOString();
  const newItem: RequisitionItemRecord = {
    id: makeUuid(),
    requisition_id: makeUuid(),
    tenant_id: tenantId,
    origin_area: input.originArea,
    sucursal_id: input.sucursalId || null,
    supplier_id: input.supplierId || null,
    supplier_name: cleanSupplier,
    product_sku: cleanSku,
    product_name: cleanName,
    presentation: input.presentation?.trim() || 'Unidad',
    current_stock: Number(input.currentStock || 0),
    requested_qty: qty,
    estimated_unit_cost: Number(input.estimatedUnitCost || 0),
    priority: input.priority || 'NORMAL',
    note: input.note?.trim() || null,
    status: 'PENDIENTE',
    linked_po_id: null,
    linked_po_number: null,
    requested_by: input.requestedBy,
    created_at: nowIso,
  };

  try {
    // Validación anti-duplicado en servidor: evitar 2 líneas abiertas del mismo SKU en la misma área
    const { data: dupCheck, error: dupErr } = await supabase
      .from('purchase_requisition_items')
      .select('id, status, linked_po_number')
      .eq('origin_area', input.originArea)
      .eq('product_sku', cleanSku)
      .in('status', ['PENDIENTE', 'EN_OC', 'ENVIADA'])
      .limit(1);

    if (dupErr && isMissingRelationError(dupErr)) {
      throw dupErr;
    }
    if (!dupErr && Array.isArray(dupCheck) && dupCheck.length > 0) {
      const existing = dupCheck[0];
      return {
        ok: false,
        error: `${cleanSku} ya está registrado en la Hoja de Pedido (${existing.status}${
          existing.linked_po_number ? ` · ${existing.linked_po_number}` : ''
        }).`,
      };
    }

    // Buscar o crear hoja ABIERTA del área
    const { data: openReq, error: reqQueryErr } = await supabase
      .from('purchase_requisitions')
      .select('id')
      .eq('origin_area', input.originArea)
      .eq('status', 'ABIERTA')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (reqQueryErr && isMissingRelationError(reqQueryErr)) {
      throw reqQueryErr;
    }

    let reqId = openReq?.id;
    if (!reqId) {
      const prefix = input.originArea === 'BODEGA' ? 'REQ-BOD' : 'REQ-SAL';
      const code = `${prefix}-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;
      const { data: createdReq, error: createReqErr } = await supabase
        .from('purchase_requisitions')
        .insert({
          tenant_id: tenantId,
          sucursal_id: input.sucursalId || null,
          warehouse_id: input.warehouseId || null,
          code,
          origin_area: input.originArea,
          status: 'ABIERTA',
          created_by: input.requestedBy,
        })
        .select('id')
        .single();
      if (createReqErr) throw createReqErr;
      reqId = createdReq.id;
    }

    newItem.requisition_id = reqId;
    const { data: inserted, error: insErr } = await supabase
      .from('purchase_requisition_items')
      .insert({
        id: newItem.id,
        tenant_id: tenantId,
        requisition_id: reqId,
        origin_area: newItem.origin_area,
        sucursal_id: newItem.sucursal_id,
        supplier_id: newItem.supplier_id,
        supplier_name: newItem.supplier_name,
        product_sku: newItem.product_sku,
        product_name: newItem.product_name,
        presentation: newItem.presentation,
        current_stock: newItem.current_stock,
        requested_qty: newItem.requested_qty,
        estimated_unit_cost: newItem.estimated_unit_cost,
        priority: newItem.priority,
        note: newItem.note,
        status: 'PENDIENTE',
        requested_by: newItem.requested_by,
      })
      .select('*')
      .single();

    if (insErr) throw insErr;
    notifyProcurementUpdated();
    return { ok: true, item: inserted as RequisitionItemRecord };
  } catch (err: any) {
    if (!isMissingRelationError(err)) {
      return { ok: false, error: err?.message || 'Error guardando línea de pedido.' };
    }
    // Fallback automático a system_config mientras se ejecuta el SQL en Supabase
    const list = await loadFallbackRequisitionItems();
    const existingFallback = list.find(
      (it) =>
        it.origin_area === input.originArea &&
        String(it.product_sku || '').trim().toUpperCase() === cleanSku &&
        ['PENDIENTE', 'EN_OC', 'ENVIADA'].includes(it.status)
    );
    if (existingFallback) {
      return {
        ok: false,
        error: `${cleanSku} ya está en la Hoja de Pedido (${existingFallback.status}).`,
      };
    }
    await saveFallbackRequisitionItems([newItem, ...list]);
    notifyProcurementUpdated();
    return { ok: true, item: newItem };
  }
}

export async function updateRequisitionItem(
  itemId: string,
  originArea: RequisitionOriginArea,
  patch: Partial<Pick<RequisitionItemRecord, 'requested_qty' | 'priority' | 'note' | 'supplier_id' | 'supplier_name' | 'presentation'>>
): Promise<{ ok: boolean; error?: string }> {
  try {
    const { error } = await supabase
      .from('purchase_requisition_items')
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('id', itemId)
      .eq('origin_area', originArea)
      .eq('status', 'PENDIENTE');

    if (error && isMissingRelationError(error)) throw error;
    if (error) return { ok: false, error: error.message };
    notifyProcurementUpdated();
    return { ok: true };
  } catch (err: any) {
    if (!isMissingRelationError(err)) {
      return { ok: false, error: err?.message || 'No se pudo actualizar.' };
    }
    const list = await loadFallbackRequisitionItems();
    const next = list.map((it) =>
      it.id === itemId && it.origin_area === originArea && it.status === 'PENDIENTE'
        ? { ...it, ...patch }
        : it
    );
    await saveFallbackRequisitionItems(next);
    notifyProcurementUpdated();
    return { ok: true };
  }
}

export async function deleteRequisitionItem(
  itemId: string,
  originArea: RequisitionOriginArea
): Promise<{ ok: boolean; error?: string }> {
  try {
    const { error } = await supabase
      .from('purchase_requisition_items')
      .delete()
      .eq('id', itemId)
      .eq('origin_area', originArea)
      .eq('status', 'PENDIENTE');

    if (error && isMissingRelationError(error)) throw error;
    if (error) return { ok: false, error: error.message };
    notifyProcurementUpdated();
    return { ok: true };
  } catch (err: any) {
    if (!isMissingRelationError(err)) {
      return { ok: false, error: err?.message || 'No se pudo eliminar.' };
    }
    const list = await loadFallbackRequisitionItems();
    const next = list.filter(
      (it) => !(it.id === itemId && it.origin_area === originArea && it.status === 'PENDIENTE')
    );
    await saveFallbackRequisitionItems(next);
    notifyProcurementUpdated();
    return { ok: true };
  }
}

/**
 * Elimina automáticamente líneas PENDIENTES duplicadas (misma área + mismo SKU),
 * conservando únicamente la más reciente.
 */
export async function deduplicatePendingRequisitionItems(): Promise<{ removed: number }> {
  const all = await loadRequisitionItems();
  const seen = new Set<string>();
  const duplicateRows: RequisitionItemRecord[] = [];

  all
    .filter((r) => r.status === 'PENDIENTE')
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .forEach((r) => {
      const k = `${r.origin_area}::${String(r.product_sku || '').trim().toUpperCase()}`;
      if (seen.has(k)) {
        duplicateRows.push(r);
      } else {
        seen.add(k);
      }
    });

  if (duplicateRows.length === 0) return { removed: 0 };

  let removed = 0;
  for (const dup of duplicateRows) {
    const res = await deleteRequisitionItem(dup.id, dup.origin_area);
    if (res.ok) removed++;
  }
  return { removed };
}

/**
 * Marca como RECIBIDA cualquier línea abierta (PENDIENTE / EN_OC / ENVIADA) en Hojas de Pedido
 * cuyos SKUs acaban de ser ingresados en una compra cerrada (OC Rápida o compra directa).
 */
export async function markRequisitionItemsReceivedBySkus(skus: string[]): Promise<void> {
  const cleanSkus = Array.from(
    new Set((skus || []).map((s) => String(s || '').trim().toUpperCase()).filter(Boolean))
  );
  if (cleanSkus.length === 0) return;

  try {
    const { error } = await supabase
      .from('purchase_requisition_items')
      .update({ status: 'RECIBIDA' })
      .in('product_sku', cleanSkus)
      .in('status', ['PENDIENTE', 'EN_OC', 'ENVIADA']);
    if (error && isMissingRelationError(error)) throw error;
    notifyProcurementUpdated();
  } catch (err: any) {
    if (!isMissingRelationError(err)) return;
    const list = await loadFallbackRequisitionItems();
    const skuSet = new Set(cleanSkus);
    let changed = false;
    const next = list.map((it) => {
      if (
        skuSet.has(String(it.product_sku || '').trim().toUpperCase()) &&
        ['PENDIENTE', 'EN_OC', 'ENVIADA'].includes(it.status)
      ) {
        changed = true;
        return { ...it, status: 'RECIBIDA' as RequisitionLineStatus };
      }
      return it;
    });
    if (changed) {
      await saveFallbackRequisitionItems(next);
      notifyProcurementUpdated();
    }
  }
}

// ============================================================================
// ÓRDENES DE COMPRA FORMALES ("DE RIGOR" — OC-YYYY-NNNN)
// ============================================================================
async function loadFallbackPOs(): Promise<FormalPurchaseOrder[]> {
  try {
    const { data } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', PO_FALLBACK_CONFIG_KEY)
      .maybeSingle();
    return Array.isArray(data?.value) ? (data.value as FormalPurchaseOrder[]) : [];
  } catch {
    return [];
  }
}

async function saveFallbackPOs(list: FormalPurchaseOrder[]): Promise<void> {
  await supabase
    .from('system_config')
    .upsert({ key: PO_FALLBACK_CONFIG_KEY, value: list }, { onConflict: 'key' });
}

export async function loadFormalPurchaseOrders(): Promise<FormalPurchaseOrder[]> {
  try {
    const [poRes, itemsRes] = await Promise.all([
      supabase
        .from('purchase_orders')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(150),
      supabase.from('purchase_order_items').select('*').limit(1500),
    ]);

    if (poRes.error && isMissingRelationError(poRes.error)) {
      throw poRes.error;
    }

    const itemsByPo: Record<string, FormalPurchaseOrderItem[]> = {};
    (itemsRes.data || []).forEach((it: any) => {
      if (!itemsByPo[it.po_id]) itemsByPo[it.po_id] = [];
      itemsByPo[it.po_id].push({
        ...it,
        qty_bodega: Number(it.qty_bodega || 0),
        qty_sala: Number(it.qty_sala || 0),
        ordered_qty: Number(it.ordered_qty || 0),
        agreed_unit_cost: Number(it.agreed_unit_cost || 0),
        received_qty: Number(it.received_qty || 0),
        dte_unit_cost: it.dte_unit_cost != null ? Number(it.dte_unit_cost) : null,
        discrepancy_flag: Boolean(it.discrepancy_flag),
        requisition_item_ids: Array.isArray(it.requisition_item_ids) ? it.requisition_item_ids : [],
      });
    });

    return (poRes.data || []).map((po: any) => ({
      ...po,
      subtotal: Number(po.subtotal || 0),
      iva: Number(po.iva || 0),
      total: Number(po.total || 0),
      has_discrepancy: Boolean(po.has_discrepancy),
      linked_purchase_ids: Array.isArray(po.linked_purchase_ids) ? po.linked_purchase_ids : [],
      items: itemsByPo[po.id] || [],
    }));
  } catch (err: any) {
    if (!isMissingRelationError(err)) {
      console.warn('Error cargando purchase_orders:', err?.message);
    }
    return loadFallbackPOs();
  }
}

export interface CreateFormalPoInput {
  supplierId?: string | null;
  supplierName: string;
  supplierNit?: string | null;
  supplierEmail?: string | null;
  supplierPhone?: string | null;
  destinationWarehouse: string;
  originScope: 'BODEGA' | 'SALA_VENTAS' | 'CONSOLIDADA';
  paymentTerms?: string;
  expectedDate?: string | null;
  includeIva?: boolean;
  notes?: string;
  createdBy: string;
  sucursalId?: string | null;
  tenantId?: string;
  items: Array<{
    sku: string;
    description: string;
    presentation?: string;
    qty_bodega: number;
    qty_sala: number;
    ordered_qty: number;
    agreed_unit_cost: number;
    requisition_item_ids?: string[];
  }>;
}

export async function createFormalPurchaseOrder(
  input: CreateFormalPoInput
): Promise<{ ok: boolean; po?: FormalPurchaseOrder; error?: string }> {
  if (!input.supplierName.trim()) return { ok: false, error: 'Selecciona un proveedor.' };
  if (!input.items || input.items.length === 0) return { ok: false, error: 'Agrega al menos un producto a la OC.' };

  const existing = await loadFormalPurchaseOrders();
  const year = new Date().getFullYear();
  const seqNum =
    existing.filter((p) => String(p.po_number || '').startsWith(`OC-${year}-`)).length + 1;
  const poNumber = `OC-${year}-${String(seqNum).padStart(4, '0')}`;

  const subtotal = Number(
    input.items
      .reduce((acc, it) => acc + Number(it.ordered_qty || 0) * Number(it.agreed_unit_cost || 0), 0)
      .toFixed(2)
  );
  const iva = input.includeIva === false ? 0 : Number((subtotal * 0.13).toFixed(2));
  const total = Number((subtotal + iva).toFixed(2));
  const tenantId = input.tenantId || DEFAULT_TENANT_ID;
  const poId = makeUuid();
  const nowIso = new Date().toISOString();

  const poItems: FormalPurchaseOrderItem[] = input.items.map((it) => {
    const intBod = Math.max(0, Math.ceil(Number(it.qty_bodega || 0)));
    const intSal = Math.max(0, Math.ceil(Number(it.qty_sala || 0)));
    const intOrdered = Math.max(1, Math.ceil(Number(it.ordered_qty || intBod + intSal || 1)));
    return {
      id: makeUuid(),
      po_id: poId,
      sku: String(it.sku || '').trim().toUpperCase(),
      description: String(it.description || '').trim(),
      presentation: it.presentation?.trim() || 'Unidad',
      qty_bodega: intBod,
      qty_sala: intSal,
      ordered_qty: intOrdered,
      agreed_unit_cost: Number(it.agreed_unit_cost || 0),
      received_qty: 0,
      dte_unit_cost: null,
      discrepancy_flag: false,
      discrepancy_note: null,
      requisition_item_ids: Array.isArray(it.requisition_item_ids) ? it.requisition_item_ids : [],
    };
  });

  const newPo: FormalPurchaseOrder = {
    id: poId,
    tenant_id: tenantId,
    sucursal_id: input.sucursalId || null,
    po_number: poNumber,
    supplier_id: input.supplierId || null,
    supplier_name: input.supplierName.trim(),
    supplier_nit: input.supplierNit || null,
    supplier_email: input.supplierEmail || null,
    supplier_phone: input.supplierPhone || null,
    destination_warehouse: input.destinationWarehouse || 'Bodega Principal',
    origin_scope: input.originScope,
    payment_terms: input.paymentTerms || 'Crédito 30 días',
    expected_date: input.expectedDate || null,
    subtotal,
    iva,
    total,
    status: 'BORRADOR',
    approved_by: null,
    approved_at: null,
    sent_channel: null,
    sent_at: null,
    sent_by: null,
    has_discrepancy: false,
    discrepancy_summary: null,
    linked_purchase_ids: [],
    notes: input.notes || null,
    created_by: input.createdBy,
    created_at: nowIso,
    items: poItems,
  };

  const allReqItemIds = poItems.flatMap((i) => i.requisition_item_ids).filter(Boolean);

  try {
    const { error: poErr } = await supabase.from('purchase_orders').insert({
      id: newPo.id,
      tenant_id: tenantId,
      sucursal_id: newPo.sucursal_id,
      po_number: newPo.po_number,
      supplier_id: newPo.supplier_id,
      supplier_name: newPo.supplier_name,
      supplier_nit: newPo.supplier_nit,
      supplier_email: newPo.supplier_email,
      supplier_phone: newPo.supplier_phone,
      destination_warehouse: newPo.destination_warehouse,
      origin_scope: newPo.origin_scope,
      payment_terms: newPo.payment_terms,
      expected_date: newPo.expected_date,
      subtotal: newPo.subtotal,
      iva: newPo.iva,
      total: newPo.total,
      status: 'BORRADOR',
      notes: newPo.notes,
      created_by: newPo.created_by,
    });
    if (poErr) throw poErr;

    const { error: itemsErr } = await supabase.from('purchase_order_items').insert(
      poItems.map((it) => ({
        id: it.id,
        tenant_id: tenantId,
        po_id: poId,
        sku: it.sku,
        description: it.description,
        presentation: it.presentation,
        qty_bodega: it.qty_bodega,
        qty_sala: it.qty_sala,
        ordered_qty: it.ordered_qty,
        agreed_unit_cost: it.agreed_unit_cost,
        received_qty: 0,
        requisition_item_ids: it.requisition_item_ids,
      }))
    );
    if (itemsErr) throw itemsErr;

    if (allReqItemIds.length > 0) {
      await supabase
        .from('purchase_requisition_items')
        .update({
          status: 'EN_OC',
          linked_po_id: poId,
          linked_po_number: poNumber,
          updated_at: nowIso,
        })
        .in('id', allReqItemIds);
    }
  } catch (err: any) {
    if (!isMissingRelationError(err)) {
      return { ok: false, error: err?.message || 'Error creando Orden de Compra.' };
    }
    const prevPos = await loadFallbackPOs();
    await saveFallbackPOs([newPo, ...prevPos]);

    if (allReqItemIds.length > 0) {
      const reqList = await loadFallbackRequisitionItems();
      const idSet = new Set(allReqItemIds);
      await saveFallbackRequisitionItems(
        reqList.map((r) =>
          idSet.has(r.id)
            ? { ...r, status: 'EN_OC', linked_po_id: poId, linked_po_number: poNumber }
            : r
        )
      );
    }
  }

  // Espejo ligero en supplier_orders para mantener sincronizado el contador de BMS sin romper historial
  try {
    await supabase.from('supplier_orders').insert({
      code: poNumber,
      supplier_name: newPo.supplier_name,
      destination_warehouse: newPo.destination_warehouse,
      requested_by: newPo.created_by || 'Compras',
      supplier_email: newPo.supplier_email,
      supplier_phone: newPo.supplier_phone,
      total: newPo.total,
      status: 'PENDIENTE',
      items: poItems.map((it) => ({
        sku: it.sku,
        name: it.description,
        quantity: it.ordered_qty,
        cost: it.agreed_unit_cost,
      })),
    });
  } catch {
    // ignore mirror errors
  }

  notifyProcurementUpdated();
  return { ok: true, po: newPo };
}

export async function updateDraftPurchaseOrderItems(
  poId: string,
  updatedItems: Array<{ id: string; ordered_qty: number; agreed_unit_cost: number; presentation: string }>,
  includeIva = true
): Promise<{ ok: boolean; error?: string }> {
  const sanitized = updatedItems.map((it) => ({
    ...it,
    ordered_qty: Math.max(1, Math.ceil(Number(it.ordered_qty) || 1)),
    agreed_unit_cost: Math.max(0, Number(it.agreed_unit_cost) || 0),
  }));
  const subtotal = Number(
    sanitized
      .reduce((acc, it) => acc + it.ordered_qty * it.agreed_unit_cost, 0)
      .toFixed(2)
  );
  const iva = includeIva && subtotal > 0 ? Number((subtotal * 0.13).toFixed(2)) : 0;
  const total = Number((subtotal + iva).toFixed(2));

  try {
    const { data: poCheck, error: checkErr } = await supabase
      .from('purchase_orders')
      .select('status')
      .eq('id', poId)
      .maybeSingle();
    if (checkErr && isMissingRelationError(checkErr)) throw checkErr;
    if (poCheck && poCheck.status !== 'BORRADOR') {
      return { ok: false, error: 'Solo se pueden editar cantidades o costos mientras la OC está en BORRADOR.' };
    }

    for (const it of sanitized) {
      await supabase
        .from('purchase_order_items')
        .update({
          ordered_qty: it.ordered_qty,
          agreed_unit_cost: it.agreed_unit_cost,
          presentation: it.presentation,
        })
        .eq('id', it.id)
        .eq('po_id', poId);
    }

    await supabase
      .from('purchase_orders')
      .update({ subtotal, iva, total, updated_at: new Date().toISOString() })
      .eq('id', poId);

    notifyProcurementUpdated();
    return { ok: true };
  } catch (err: any) {
    if (!isMissingRelationError(err)) {
      return { ok: false, error: err?.message || 'No se pudo actualizar el borrador.' };
    }
    const list = await loadFallbackPOs();
    const byId = new Map(sanitized.map((u) => [u.id, u]));
    const next = list.map((po) => {
      if (po.id !== poId || po.status !== 'BORRADOR') return po;
      return {
        ...po,
        subtotal,
        iva,
        total,
        items: po.items.map((it) => {
          const patch = byId.get(it.id);
          return patch ? { ...it, ...patch } : it;
        }),
      };
    });
    await saveFallbackPOs(next);
    notifyProcurementUpdated();
    return { ok: true };
  }
}

export async function deleteFormalPurchaseOrder(
  po: FormalPurchaseOrder
): Promise<{ ok: boolean; error?: string }> {
  if (po.status !== 'BORRADOR' && po.status !== 'CANCELADA') {
    return { ok: false, error: 'Solo se pueden borrar Órdenes de Compra en BORRADOR o CANCELADA.' };
  }

  const nowIso = new Date().toISOString();
  try {
    // Restaurar líneas de requisición vinculadas a PENDIENTE
    await supabase
      .from('purchase_requisition_items')
      .update({
        status: 'PENDIENTE',
        linked_po_id: null,
        linked_po_number: null,
        updated_at: nowIso,
      })
      .eq('linked_po_id', po.id);

    await supabase.from('purchase_order_items').delete().eq('po_id', po.id);
    const { error } = await supabase.from('purchase_orders').delete().eq('id', po.id);
    if (error && isMissingRelationError(error)) throw error;
    if (error) return { ok: false, error: error.message };
  } catch (err: any) {
    if (!isMissingRelationError(err)) {
      return { ok: false, error: err?.message || 'No se pudo borrar la Orden de Compra.' };
    }
    const prevPos = await loadFallbackPOs();
    await saveFallbackPOs(prevPos.filter((p) => p.id !== po.id));

    const reqList = await loadFallbackRequisitionItems();
    await saveFallbackRequisitionItems(
      reqList.map((r) =>
        r.linked_po_id === po.id
          ? { ...r, status: 'PENDIENTE', linked_po_id: null, linked_po_number: null }
          : r
      )
    );
  }

  try {
    await supabase.from('supplier_orders').delete().eq('code', po.po_number);
  } catch {
    // ignore mirror errors
  }

  notifyProcurementUpdated();
  return { ok: true };
}

export async function approvePurchaseOrderWithPin(
  po: FormalPurchaseOrder,
  pin: string,
  operatorEmail?: string
): Promise<{ ok: boolean; approvedBy?: string; error?: string }> {
  if (po.status !== 'BORRADOR') {
    return { ok: false, error: 'Esta Orden de Compra ya no está en estado BORRADOR.' };
  }

  const pinRes = await verifySecurityPin(pin, operatorEmail);
  if (!pinRes.valid) {
    return { ok: false, error: 'PIN de seguridad inválido. Requiere autorización con PIN interno.' };
  }

  // Separación de Funciones (SoD): el creador de la OC no puede auto-aprobarla con su propio PIN
  const creatorClean = String(po.created_by || '').trim().toLowerCase();
  const approverEmailClean = String(pinRes.authorizedByEmail || '').trim().toLowerCase();
  const isMasterPin = pinRes.source === 'master_pin';
  if (!isMasterPin && creatorClean && approverEmailClean && creatorClean === approverEmailClean) {
    return {
      ok: false,
      error: 'Separación de funciones: quien elaboró la Orden de Compra no puede auto-aprobarla. Solicita el PIN de otro Encargado o Gerencia.',
    };
  }

  const approvedBy = pinRes.authorizedByName || pinRes.authorizedByEmail || operatorEmail || 'Gerencia';
  const approvedAt = new Date().toISOString();

  try {
    const { error } = await supabase
      .from('purchase_orders')
      .update({
        status: 'APROBADA',
        approved_by: approvedBy,
        approved_at: approvedAt,
        updated_at: approvedAt,
      })
      .eq('id', po.id);
    if (error && isMissingRelationError(error)) throw error;
    if (error) return { ok: false, error: error.message };
  } catch (err: any) {
    if (!isMissingRelationError(err)) {
      return { ok: false, error: err?.message || 'Error aprobando OC.' };
    }
    const list = await loadFallbackPOs();
    await saveFallbackPOs(
      list.map((p) =>
        p.id === po.id ? { ...p, status: 'APROBADA', approved_by: approvedBy, approved_at: approvedAt } : p
      )
    );
  }

  await logAuditEvent({
    module: 'COMPRAS',
    action: 'OC_APROBADA_PIN',
    entity: po.po_number,
    summary: `Orden de Compra ${po.po_number} (${po.supplier_name}) por $${po.total.toFixed(2)} aprobada y congelada con PIN.`,
    userEmail: operatorEmail || approvedBy,
    severity: 'INFO',
    metadata: { authorizedBy: approvedBy, poNumber: po.po_number, total: po.total },
  });

  notifyProcurementUpdated();
  return { ok: true, approvedBy };
}

export async function markPurchaseOrderSent(
  po: FormalPurchaseOrder,
  channel: 'EMAIL' | 'WHATSAPP',
  sentBy: string
): Promise<{ ok: boolean; nextChannel?: PoSentChannel; error?: string }> {
  if (po.status === 'BORRADOR' || po.status === 'CANCELADA') {
    return { ok: false, error: 'Debes aprobar la OC con PIN antes de enviarla al proveedor.' };
  }

  const nextChannel: PoSentChannel =
    po.sent_channel && po.sent_channel !== channel ? 'AMBOS' : channel;
  const sentAt = new Date().toISOString();
  const nextStatus: FormalPoStatus =
    po.status === 'APROBADA' ? 'ENVIADA' : po.status;

  try {
    const { error } = await supabase
      .from('purchase_orders')
      .update({
        status: nextStatus,
        sent_channel: nextChannel,
        sent_at: sentAt,
        sent_by: sentBy,
        updated_at: sentAt,
      })
      .eq('id', po.id);
    if (error && isMissingRelationError(error)) throw error;
    if (error) return { ok: false, error: error.message };

    await supabase
      .from('purchase_requisition_items')
      .update({ status: 'ENVIADA', updated_at: sentAt })
      .eq('linked_po_id', po.id)
      .eq('status', 'EN_OC');
  } catch (err: any) {
    if (!isMissingRelationError(err)) {
      return { ok: false, error: err?.message || 'No se pudo actualizar bitácora de envío.' };
    }
    const list = await loadFallbackPOs();
    await saveFallbackPOs(
      list.map((p) =>
        p.id === po.id
          ? { ...p, status: nextStatus, sent_channel: nextChannel, sent_at: sentAt, sent_by: sentBy }
          : p
      )
    );
    const reqList = await loadFallbackRequisitionItems();
    await saveFallbackRequisitionItems(
      reqList.map((r) =>
        r.linked_po_id === po.id && r.status === 'EN_OC' ? { ...r, status: 'ENVIADA' } : r
      )
    );
  }

  // Espejo en supplier_orders
  try {
    await supabase
      .from('supplier_orders')
      .update({ status: 'ENVIADA' })
      .eq('code', po.po_number);
  } catch {}

  await logAuditEvent({
    module: 'COMPRAS',
    action: channel === 'EMAIL' ? 'OC_ENVIADA_CORREO' : 'OC_ENVIADA_WHATSAPP',
    entity: po.po_number,
    summary: `Respaldo PDF de ${po.po_number} (${po.supplier_name}) enviado vía ${channel}.`,
    userEmail: sentBy,
    severity: 'INFO',
    metadata: { channel: nextChannel, poNumber: po.po_number, supplier: po.supplier_name },
  });

  notifyProcurementUpdated();
  return { ok: true, nextChannel };
}

export interface ReceptionMatchLineInput {
  poItemId?: string;
  sku: string;
  receivedQty: number;
  dteUnitCost: number;
  discrepancyFlag: boolean;
  discrepancyNote?: string;
}

export async function recordPurchaseOrderReception(
  po: FormalPurchaseOrder,
  lines: ReceptionMatchLineInput[],
  purchaseId: string,
  operatorEmail: string
): Promise<{
  ok: boolean;
  nextStatus?: FormalPoStatus;
  hasDiscrepancy?: boolean;
  error?: string;
}> {
  const bySku = new Map<string, ReceptionMatchLineInput>();
  lines.forEach((l) => bySku.set(String(l.sku || '').trim().toUpperCase(), l));

  const updatedItems = po.items.map((it) => {
    const match = bySku.get(it.sku.toUpperCase());
    if (!match) return it;
    const nextReceived = Number((Number(it.received_qty || 0) + Number(match.receivedQty || 0)).toFixed(2));
    return {
      ...it,
      received_qty: nextReceived,
      dte_unit_cost: Number(match.dteUnitCost || it.agreed_unit_cost),
      discrepancy_flag: Boolean(it.discrepancy_flag || match.discrepancyFlag),
      discrepancy_note: match.discrepancyNote?.trim() || it.discrepancy_note || null,
    };
  });

  const allFulfilled = updatedItems.every((it) => it.received_qty >= it.ordered_qty - 0.001);
  const anyReceived = updatedItems.some((it) => it.received_qty > 0);
  const hasDiscrepancy = updatedItems.some((it) => it.discrepancy_flag);
  const discrepancySummary = updatedItems
    .filter((it) => it.discrepancy_flag)
    .map((it) => `[${it.sku}] ${it.discrepancy_note || 'Diferencia contra OC'}`)
    .join(' | ');

  const nextStatus: FormalPoStatus = allFulfilled
    ? 'RECIBIDA'
    : anyReceived
    ? 'RECIBIDA_PARCIAL'
    : po.status;

  const nextPurchaseIds = Array.from(new Set([...(po.linked_purchase_ids || []), purchaseId].filter(Boolean)));
  const nowIso = new Date().toISOString();

  try {
    for (const it of updatedItems) {
      await supabase
        .from('purchase_order_items')
        .update({
          received_qty: it.received_qty,
          dte_unit_cost: it.dte_unit_cost,
          discrepancy_flag: it.discrepancy_flag,
          discrepancy_note: it.discrepancy_note,
        })
        .eq('id', it.id);
    }

    const { error: poErr } = await supabase
      .from('purchase_orders')
      .update({
        status: nextStatus,
        has_discrepancy: hasDiscrepancy,
        discrepancy_summary: discrepancySummary || null,
        linked_purchase_ids: nextPurchaseIds,
        updated_at: nowIso,
      })
      .eq('id', po.id);
    if (poErr && isMissingRelationError(poErr)) throw poErr;

    await supabase
      .from('purchase_requisition_items')
      .update({
        status: nextStatus === 'RECIBIDA' ? 'RECIBIDA' : 'RECIBIDA_PARCIAL',
        updated_at: nowIso,
      })
      .eq('linked_po_id', po.id);
  } catch (err: any) {
    if (!isMissingRelationError(err)) {
      return { ok: false, error: err?.message || 'Error actualizando recepción de OC.' };
    }
    const list = await loadFallbackPOs();
    await saveFallbackPOs(
      list.map((p) =>
        p.id === po.id
          ? {
              ...p,
              status: nextStatus,
              has_discrepancy: hasDiscrepancy,
              discrepancy_summary: discrepancySummary || null,
              linked_purchase_ids: nextPurchaseIds,
              items: updatedItems,
            }
          : p
      )
    );
    const reqList = await loadFallbackRequisitionItems();
    await saveFallbackRequisitionItems(
      reqList.map((r) =>
        r.linked_po_id === po.id
          ? { ...r, status: nextStatus === 'RECIBIDA' ? 'RECIBIDA' : 'RECIBIDA_PARCIAL' }
          : r
      )
    );
  }

  // Si hubo discrepancia, registrar retención preventiva de pago en CXP (system_config.cxp_discrepancy_holds)
  if (hasDiscrepancy && purchaseId) {
    try {
      const { data: holdRow } = await supabase
        .from('system_config')
        .select('value')
        .eq('key', CXP_DISCREPANCY_HOLDS_KEY)
        .maybeSingle();
      const prevHolds =
        holdRow?.value && typeof holdRow.value === 'object' ? (holdRow.value as Record<string, any>) : {};
      const nextHolds = {
        ...prevHolds,
        [purchaseId]: {
          purchaseId,
          poNumber: po.po_number,
          supplierName: po.supplier_name,
          summary: discrepancySummary,
          flaggedBy: operatorEmail,
          flaggedAt: nowIso,
          status: 'RETENIDA_DISCREPANCIA',
        },
      };
      await supabase
        .from('system_config')
        .upsert({ key: CXP_DISCREPANCY_HOLDS_KEY, value: nextHolds }, { onConflict: 'key' });
    } catch {
      // ignore
    }
  }

  // Espejo en supplier_orders
  try {
    await supabase
      .from('supplier_orders')
      .update({ status: nextStatus === 'RECIBIDA' ? 'RECIBIDA' : 'ENVIADA' })
      .eq('code', po.po_number);
  } catch {}

  await logAuditEvent({
    module: 'COMPRAS',
    action: hasDiscrepancy ? 'RECEPCION_OC_CON_DISCREPANCIA' : 'RECEPCION_OC_COMPLETADA',
    entity: po.po_number,
    summary: hasDiscrepancy
      ? `Recepción ${nextStatus} de ${po.po_number} con DISCREPANCIA (CXP en revisión): ${discrepancySummary}`
      : `Recepción ${nextStatus} de ${po.po_number} (${po.supplier_name}) validada sin discrepancias.`,
    userEmail: operatorEmail,
    severity: hasDiscrepancy ? 'WARNING' : 'INFO',
    metadata: { poNumber: po.po_number, purchaseId, hasDiscrepancy, discrepancySummary },
  });

  notifyProcurementUpdated();
  return { ok: true, nextStatus, hasDiscrepancy };
}

/**
 * Descarga el PDF binario oficial de la OC desde /api/compras/po-pdf (generado con pdf-lib).
 */
export async function downloadFormalPoPdf(
  po: FormalPurchaseOrder,
  branding: PrintBranding
): Promise<boolean> {
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData?.session?.access_token;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch('/api/compras/po-pdf', {
      method: 'POST',
      headers,
      credentials: 'same-origin',
      body: JSON.stringify({ po, branding }),
    });
    if (!res.ok) return false;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${po.po_number}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return true;
  } catch {
    return false;
  }
}

/**
 * Genera y descarga un archivo Excel (.xlsx) con el mismo orden y estructura del PDF oficial de OC,
 * incluyendo encabezado de empresa, datos del proveedor, tabla de ítems, totales y bloque de autorización PIN.
 */
export async function exportFormalPoExcel(
  po: FormalPurchaseOrder,
  branding: PrintBranding
): Promise<boolean> {
  try {
    const XLSX = await import('xlsx');
    const companyName = (branding?.companyName || (branding as any)?.legalName || 'EMPRESA').trim();
    const legalName = ((branding as any)?.legalName || '').trim();
    const hasPrices = Number(po.total || 0) > 0 || po.items.some((i) => Number(i.agreed_unit_cost || 0) > 0);

    const rows: (string | number)[][] = [
      [companyName.toUpperCase()],
      ...(legalName && legalName.toUpperCase() !== companyName.toUpperCase() ? [[legalName]] : []),
      [
        `NIT: ${branding?.nit || '—'}   |   NRC: ${branding?.nrc || '—'}   |   Tel: ${branding?.phone || '—'}`,
      ],
      ...(branding?.address ? [[`Dirección: ${branding.address}`]] : []),
      [],
      ['ORDEN DE COMPRA OFICIAL', po.po_number, '', 'ESTADO:', po.status],
      [
        'Fecha Emisión:',
        po.created_at ? new Date(po.created_at).toLocaleString('es-SV') : new Date().toLocaleDateString('es-SV'),
        '',
        'Entrega Esperada:',
        po.expected_date || 'Según coordinación',
      ],
      ['Alcance / Origen:', po.origin_scope, '', 'Bodega / Destino:', po.destination_warehouse || 'Bodega Principal'],
      ['Condición de Pago:', po.payment_terms || 'Crédito 30 días', '', 'Modalidad:', hasPrices ? 'Con costos referenciales' : 'Solo cantidades (Precio según DTE)'],
      [],
      ['PROVEEDOR', po.supplier_name || '—', '', 'NIT Proveedor:', po.supplier_nit || '—'],
      ['Correo Proveedor:', po.supplier_email || '—', '', 'Teléfono / WhatsApp:', po.supplier_phone || '—'],
      [],
      ['#', 'SKU', 'Descripción', 'Presentación', 'Bodega', 'Sala', 'Pedido Total', 'Costo Unit. ($)', 'Subtotal ($)'],
    ];

    po.items.forEach((it, idx) => {
      const qty = Math.max(1, Math.ceil(Number(it.ordered_qty || 1)));
      const unitCost = Number(it.agreed_unit_cost || 0);
      const sub = unitCost > 0 ? Number((qty * unitCost).toFixed(2)) : 0;
      rows.push([
        idx + 1,
        it.sku,
        it.description,
        it.presentation || 'Unidad',
        it.qty_bodega > 0 ? Math.ceil(it.qty_bodega) : 0,
        it.qty_sala > 0 ? Math.ceil(it.qty_sala) : 0,
        qty,
        unitCost > 0 ? unitCost : 'Según DTE',
        unitCost > 0 ? sub : '—',
      ]);
    });

    rows.push([]);
    if (hasPrices) {
      rows.push(['', '', '', '', '', '', '', 'SUBTOTAL:', Number(po.subtotal || 0)]);
      rows.push(['', '', '', '', '', '', '', 'IVA (13%):', Number(po.iva || 0)]);
      rows.push(['', '', '', '', '', '', '', 'TOTAL OC ($):', Number(po.total || 0)]);
    } else {
      rows.push([
        '',
        '',
        '',
        '',
        '',
        '',
        'TOTAL UNIDADES:',
        po.items.reduce((s, it) => s + Math.max(1, Math.ceil(Number(it.ordered_qty || 1))), 0),
        'Precio según DTE',
      ]);
    }

    rows.push([]);
    rows.push(['AUTORIZACIÓN Y TRAZABILIDAD DE RESPALDO']);
    rows.push(['Elaborada por:', po.created_by || 'Compras', '', 'Autorizada con PIN por:', po.approved_by || 'Pendiente de autorización PIN']);
    rows.push([
      'Fecha Autorización PIN:',
      po.approved_at ? new Date(po.approved_at).toLocaleString('es-SV') : '—',
      '',
      'Canal de Envío:',
      po.sent_channel ? `${po.sent_channel} (${po.sent_at ? new Date(po.sent_at).toLocaleString('es-SV') : ''})` : 'Pendiente',
    ]);
    if (po.notes) {
      rows.push(['Observaciones:', po.notes]);
    }

    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [
      { wch: 5 },
      { wch: 16 },
      { wch: 38 },
      { wch: 14 },
      { wch: 9 },
      { wch: 9 },
      { wch: 13 },
      { wch: 15 },
      { wch: 15 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, po.po_number.slice(0, 31));

    const safePart = (v: string) =>
      String(v || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 28);

    const fileName = `${po.po_number}_${safePart(companyName) || 'EMPRESA'}_${safePart(po.supplier_name || 'PROVEEDOR')}.xlsx`;
    XLSX.writeFile(wb, fileName);
    return true;
  } catch (err) {
    console.error('Error exportando Excel de OC:', err);
    return false;
  }
}
