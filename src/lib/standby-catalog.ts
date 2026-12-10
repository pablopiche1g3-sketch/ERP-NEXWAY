import { supabase } from '@/supabase/client';

export const STANDBY_CATALOG_CONFIG_KEY = 'erp_standby_product_catalog';
const LOCAL_CACHE_KEY = 'nexway_standby_catalog_cache_v1';
const PENDING_ORDER_ITEMS_KEY = 'nexway_pending_order_standby_items_v1';

export type StandbyCatalogStatus = 'EN_ESPERA' | 'ACTIVADO_ROTACION';

export interface StandbyCatalogItem {
  id: string;
  sku: string;
  name: string;
  supplierName: string;
  category?: string;
  unit?: string;
  cost: number;
  suggestedPrice: number;
  status: StandbyCatalogStatus;
  orderedCount: number;
  firstOrderedAt?: string;
  firstOrderCode?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PendingStandbyOrderTransfer {
  supplierName?: string;
  sourceQuoteNumber?: string;
  items: Array<{
    sku: string;
    name: string;
    quantity: number;
    cost: number;
    suggestedPrice?: number;
  }>;
  createdAt: string;
}

export function normalizeStandbySku(raw: string): string {
  return String(raw || '').trim().toUpperCase();
}

function sanitizeCatalogList(raw: unknown): StandbyCatalogItem[] {
  if (!Array.isArray(raw)) return [];
  const bySku = new Map<string, StandbyCatalogItem>();
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Partial<StandbyCatalogItem>;
    const sku = normalizeStandbySku(item.sku || '');
    const name = String(item.name || '').trim();
    if (!sku || !name) continue;
    const cost = Math.max(0, Number(item.cost) || 0);
    const suggestedPrice =
      Number(item.suggestedPrice) > 0
        ? Number(item.suggestedPrice)
        : Number((cost * 1.35).toFixed(2));
    const status: StandbyCatalogStatus =
      item.status === 'ACTIVADO_ROTACION' ? 'ACTIVADO_ROTACION' : 'EN_ESPERA';
    const nowIso = new Date().toISOString();
    bySku.set(sku, {
      id: item.id || `stb-${sku}-${Date.now()}`,
      sku,
      name,
      supplierName: String(item.supplierName || 'PROVEEDOR GENERAL').trim().toUpperCase(),
      category: String(item.category || 'Catálogo Bajo Pedido').trim(),
      unit: String(item.unit || 'Unidad').trim(),
      cost: Number(cost.toFixed(4)),
      suggestedPrice: Number(suggestedPrice.toFixed(2)),
      status,
      orderedCount: Math.max(0, Number(item.orderedCount) || 0),
      firstOrderedAt: item.firstOrderedAt,
      firstOrderCode: item.firstOrderCode,
      createdAt: item.createdAt || nowIso,
      updatedAt: item.updatedAt || nowIso,
    });
  }
  return Array.from(bySku.values()).sort((a, b) => a.name.localeCompare(b.name));
}

function readLocalCache(): StandbyCatalogItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_CACHE_KEY);
    if (!raw) return [];
    return sanitizeCatalogList(JSON.parse(raw));
  } catch {
    return [];
  }
}

function writeLocalCache(items: StandbyCatalogItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

export async function loadStandbyCatalog(): Promise<StandbyCatalogItem[]> {
  try {
    const { data, error } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', STANDBY_CATALOG_CONFIG_KEY)
      .maybeSingle();

    if (error) {
      return readLocalCache();
    }
    const items = sanitizeCatalogList(data?.value);
    writeLocalCache(items);
    return items;
  } catch {
    return readLocalCache();
  }
}

export async function saveStandbyCatalog(items: StandbyCatalogItem[]): Promise<StandbyCatalogItem[]> {
  const sanitized = sanitizeCatalogList(items);
  writeLocalCache(sanitized);

  // Regla AGENTS.md: public.system_config solo acepta { key, value } (sin updated_at)
  const { error } = await supabase
    .from('system_config')
    .upsert({ key: STANDBY_CATALOG_CONFIG_KEY, value: sanitized }, { onConflict: 'key' });

  if (error) {
    throw error;
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('nexway:standby-catalog-updated'));
  }
  return sanitized;
}

export async function upsertStandbyItems(
  incoming: Array<{
    sku: string;
    name: string;
    supplierName?: string;
    category?: string;
    unit?: string;
    cost: number;
    suggestedPrice?: number;
  }>
): Promise<{ catalog: StandbyCatalogItem[]; added: number; updated: number }> {
  const existing = await loadStandbyCatalog();
  const map = new Map<string, StandbyCatalogItem>();
  existing.forEach((it) => map.set(normalizeStandbySku(it.sku), it));

  const nowIso = new Date().toISOString();
  let added = 0;
  let updated = 0;

  for (const row of incoming) {
    const sku = normalizeStandbySku(row.sku);
    const name = String(row.name || '').trim();
    if (!sku || !name) continue;
    const cost = Math.max(0, Number(row.cost) || 0);
    const suggestedPrice =
      Number(row.suggestedPrice) > 0
        ? Number(row.suggestedPrice)
        : Number((cost * 1.35).toFixed(2));
    const supplierName = String(row.supplierName || 'PROVEEDOR GENERAL').trim().toUpperCase();

    const prev = map.get(sku);
    if (prev) {
      map.set(sku, {
        ...prev,
        name,
        supplierName: supplierName || prev.supplierName,
        category: row.category?.trim() || prev.category || 'Catálogo Bajo Pedido',
        unit: row.unit?.trim() || prev.unit || 'Unidad',
        cost: Number(cost.toFixed(4)),
        suggestedPrice: Number(suggestedPrice.toFixed(2)),
        updatedAt: nowIso,
      });
      updated++;
    } else {
      map.set(sku, {
        id: `stb-${sku}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        sku,
        name,
        supplierName,
        category: row.category?.trim() || 'Catálogo Bajo Pedido',
        unit: row.unit?.trim() || 'Unidad',
        cost: Number(cost.toFixed(4)),
        suggestedPrice: Number(suggestedPrice.toFixed(2)),
        status: 'EN_ESPERA',
        orderedCount: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      added++;
    }
  }

  const catalog = await saveStandbyCatalog(Array.from(map.values()));
  return { catalog, added, updated };
}

export async function deleteStandbyItem(sku: string): Promise<StandbyCatalogItem[]> {
  const target = normalizeStandbySku(sku);
  const existing = await loadStandbyCatalog();
  const next = existing.filter((it) => normalizeStandbySku(it.sku) !== target);
  return saveStandbyCatalog(next);
}

export async function deleteStandbyItemsBySupplier(
  supplierName: string,
  onlyStandby = true
): Promise<StandbyCatalogItem[]> {
  const supUp = String(supplierName || '').trim().toUpperCase();
  const existing = await loadStandbyCatalog();
  const next = existing.filter((it) => {
    const matchSup = it.supplierName.toUpperCase() === supUp;
    if (!matchSup) return true;
    if (onlyStandby && it.status === 'ACTIVADO_ROTACION') return true;
    return false;
  });
  return saveStandbyCatalog(next);
}

/**
 * Devuelve el conjunto de SKUs que siguen EN_ESPERA (nunca han sido pedidos).
 * Cualquier motor de rotación, reabastecimiento, BMS o stock estancado debe excluirlos.
 */
export async function loadStandbyExcludedSkuSet(): Promise<Set<string>> {
  const catalog = await loadStandbyCatalog();
  const set = new Set<string>();
  for (const item of catalog) {
    if (item.status === 'EN_ESPERA') {
      set.add(normalizeStandbySku(item.sku));
    }
  }
  return set;
}

/**
 * Opción A: Al pedir un producto del catálogo bajo pedido por primera vez
 * (al emitir una Orden de Compra o al registrar una Compra directa),
 * se promueve automáticamente a ACTIVADO_ROTACION y se da de alta en `inventory`
 * para que empiece a participar en la rotación de inventario, BMS y Kardex.
 */
export async function promoteStandbySkusToActiveRotation(params: {
  items: Array<{ sku: string; name?: string; cost?: number; price?: number }>;
  orderCode: string;
}): Promise<{ promotedSkus: string[]; totalMatched: number }> {
  const catalog = await loadStandbyCatalog();
  if (catalog.length === 0 || !params.items.length) {
    return { promotedSkus: [], totalMatched: 0 };
  }

  const incomingBySku = new Map<string, { sku: string; name?: string; cost?: number; price?: number }>();
  for (const it of params.items) {
    const sku = normalizeStandbySku(it.sku);
    if (sku) incomingBySku.set(sku, it);
  }

  const nowIso = new Date().toISOString();
  const promotedItems: StandbyCatalogItem[] = [];
  let totalMatched = 0;

  const updatedCatalog = catalog.map((item) => {
    const sku = normalizeStandbySku(item.sku);
    const ordered = incomingBySku.get(sku);
    if (!ordered) return item;

    totalMatched++;
    const wasStandby = item.status === 'EN_ESPERA';
    const nextCost = Number(ordered.cost) > 0 ? Number(ordered.cost) : item.cost;
    const nextPrice = Number(ordered.price) > 0 ? Number(ordered.price) : item.suggestedPrice;

    const updatedItem: StandbyCatalogItem = {
      ...item,
      cost: Number(nextCost.toFixed(4)),
      suggestedPrice: Number(nextPrice.toFixed(2)),
      status: 'ACTIVADO_ROTACION',
      orderedCount: (item.orderedCount || 0) + 1,
      firstOrderedAt: item.firstOrderedAt || nowIso,
      firstOrderCode: item.firstOrderCode || params.orderCode,
      updatedAt: nowIso,
    };

    if (wasStandby) {
      promotedItems.push(updatedItem);
    }
    return updatedItem;
  });

  if (totalMatched === 0) {
    return { promotedSkus: [], totalMatched: 0 };
  }

  await saveStandbyCatalog(updatedCatalog);

  // Dar de alta en la tabla maestra `inventory` los SKUs recién promovidos si aún no existen
  if (promotedItems.length > 0) {
    const skusToCheck = promotedItems.map((it) => it.sku);
    const { data: existingInv } = await supabase
      .from('inventory')
      .select('sku')
      .in('sku', skusToCheck);

    const existingSet = new Set<string>(
      (existingInv || []).map((r: any) => normalizeStandbySku(r.sku))
    );

    const toInsert = promotedItems
      .filter((it) => !existingSet.has(normalizeStandbySku(it.sku)))
      .map((it) => ({
        sku: it.sku,
        name: it.name,
        category: it.category || 'General',
        cost: Number(it.cost || 0),
        price: Number(it.suggestedPrice || Number((it.cost * 1.35).toFixed(2))),
        stock: 0,
        min_stock: 1,
        reorder_point: 1,
        is_service: false,
      }));

    if (toInsert.length > 0) {
      const { error: insertErr } = await supabase.from('inventory').insert(toInsert);
      if (insertErr) {
        // Fallback minimal insert por si alguna columna opcional difiere
        for (const row of toInsert) {
          await supabase
            .from('inventory')
            .insert({
              sku: row.sku,
              name: row.name,
              category: row.category,
              cost: row.cost,
              price: row.price,
            })
            .then(() => {}, () => {});
        }
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('nexway:inventory-updated'));
      window.dispatchEvent(new CustomEvent('nexway:bms-sync'));
    }
  }

  return {
    promotedSkus: promotedItems.map((it) => it.sku),
    totalMatched,
  };
}

/**
 * Puente rápido: envía productos Bajo Pedido desde Cotizaciones hacia Orden de Compra
 */
export function queueStandbyItemsForPurchaseOrder(payload: PendingStandbyOrderTransfer): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PENDING_ORDER_ITEMS_KEY, JSON.stringify(payload));
  } catch {
    // ignore
  }
}

export function consumeQueuedStandbyItemsForPurchaseOrder(): PendingStandbyOrderTransfer | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(PENDING_ORDER_ITEMS_KEY);
    if (!raw) return null;
    window.localStorage.removeItem(PENDING_ORDER_ITEMS_KEY);
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.items) && parsed.items.length > 0) {
      return parsed as PendingStandbyOrderTransfer;
    }
    return null;
  } catch {
    return null;
  }
}
