import { supabase } from '@/supabase/client';
import { logAuditEvent } from '@/lib/audit-trail';
import { postDoubleEntryJournal } from '@/lib/accounting-journal';

export const INVENTORY_CATEGORIES_KEY = 'inventory_categories';
export const PHYSICAL_COUNTS_HISTORY_KEY = 'physical_counts_history';

export const DEFAULT_INVENTORY_CATEGORIES = [
  'General',
  'Ferretería',
  'Fontanería',
  'Electricidad',
  'Herramientas',
  'Mantenimiento',
  'Automotriz',
  'Repuestos de Vehículos',
  'Accesorios',
  'Lubricantes',
];

export type PhysicalCountScope = 'ALL' | 'WITH_STOCK' | 'MOVED_TODAY' | 'CATEGORY';

export interface PhysicalCountItemRecord {
  sku: string;
  name: string;
  category: string;
  location: string;
  systemStock: number;
  countedQty: number | null;
  difference: number;
  adjusted?: boolean;
}

export interface PhysicalCountRecord {
  id: string;
  code: string; // TF-YYYYMMDD-XXX
  date: string; // YYYY-MM-DD
  warehouseId: string;
  warehouseName: string;
  scope: PhysicalCountScope;
  categoryFilter?: string;
  mode: 'SUPERVISOR' | 'CONTEO_CIEGO_BODEGA';
  approvalStatus: 'APROBADO' | 'APROBADO_CON_PIN' | 'PENDIENTE_APROBACION';
  countedBy: string;
  approvedBy?: string | null;
  appliedToStock: boolean;
  adjustedSkusCount: number;
  totalItems: number;
  countedItems: number;
  exactCount: number;
  surplusCount: number;
  shortageCount: number;
  netDifference: number;
  notes?: string;
  createdAt: string;
  items: PhysicalCountItemRecord[];
}

export async function loadInventoryCategories(
  productCategories: string[] = []
): Promise<string[]> {
  let saved: string[] = [];
  try {
    const { data } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', INVENTORY_CATEGORIES_KEY)
      .maybeSingle();
    if (Array.isArray(data?.value)) {
      saved = data.value.map((x: any) => String(x || '').trim()).filter(Boolean);
    }
  } catch (err) {
    console.warn('No se pudo cargar inventory_categories:', err);
  }

  const base = saved.length > 0 ? saved : DEFAULT_INVENTORY_CATEGORIES;
  const set = new Set<string>(['General']);
  base.forEach((c) => {
    const clean = String(c || '').trim();
    if (clean) set.add(clean);
  });
  productCategories.forEach((c) => {
    const clean = String(c || '').trim();
    if (clean) set.add(clean);
  });

  const rest = Array.from(set)
    .filter((c) => c !== 'General')
    .sort((a, b) => a.localeCompare(b, 'es'));
  return ['General', ...rest];
}

export async function saveInventoryCategories(categories: string[]): Promise<string[]> {
  const unique = Array.from(
    new Set(['General', ...categories.map((c) => String(c || '').trim()).filter(Boolean)])
  );
  const sorted = [
    'General',
    ...unique.filter((c) => c !== 'General').sort((a, b) => a.localeCompare(b, 'es')),
  ];

  const { error } = await supabase
    .from('system_config')
    .upsert({ key: INVENTORY_CATEGORIES_KEY, value: sorted }, { onConflict: 'key' });
  if (error) throw error;
  return sorted;
}

export async function renameInventoryCategory(
  oldName: string,
  newName: string,
  currentList: string[]
): Promise<string[]> {
  const cleanOld = oldName.trim();
  const cleanNew = newName.trim();
  if (!cleanOld || !cleanNew || cleanOld === 'General') {
    throw new Error('Nombre de categoría inválido.');
  }

  // Actualizar productos existentes que pertenezcan a la categoría anterior
  try {
    await supabase
      .from('inventory')
      .update({ category: cleanNew })
      .eq('category', cleanOld);
  } catch (err) {
    console.warn('No se pudieron reasignar productos al renombrar categoría:', err);
  }

  const nextList = currentList.map((c) => (c === cleanOld ? cleanNew : c));
  return saveInventoryCategories(nextList);
}

export async function deleteInventoryCategory(
  categoryName: string,
  currentList: string[]
): Promise<string[]> {
  const clean = categoryName.trim();
  if (!clean || clean === 'General') {
    throw new Error('La categoría General no se puede eliminar.');
  }

  try {
    await supabase
      .from('inventory')
      .update({ category: 'General' })
      .eq('category', clean);
  } catch (err) {
    console.warn('No se pudieron mover productos a General:', err);
  }

  const nextList = currentList.filter((c) => c !== clean);
  return saveInventoryCategories(nextList);
}

export async function loadPhysicalCountHistory(): Promise<PhysicalCountRecord[]> {
  try {
    const { data } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', PHYSICAL_COUNTS_HISTORY_KEY)
      .maybeSingle();

    if (Array.isArray(data?.value)) {
      return (data.value as PhysicalCountRecord[]).sort((a, b) =>
        String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
      );
    }
    return [];
  } catch (err) {
    console.warn('Error cargando historial de tomas físicas:', err);
    return [];
  }
}

export async function loadTodayMovedSkus(dateIso: string): Promise<Set<string>> {
  const moved = new Set<string>();
  const dayPrefix = String(dateIso || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const startIso = `${dayPrefix}T00:00:00`;
  const endIso = `${dayPrefix}T23:59:59`;

  try {
    const [salesRes, transfersRes] = await Promise.all([
      supabase
        .from('sales')
        .select('items, created_at, status')
        .gte('created_at', startIso)
        .lte('created_at', endIso)
        .limit(250),
      supabase
        .from('transfers')
        .select('sku, created_at')
        .gte('created_at', startIso)
        .lte('created_at', endIso)
        .limit(250),
    ]);

    (salesRes.data || []).forEach((s: any) => {
      const items = Array.isArray(s?.items) ? s.items : [];
      items.forEach((it: any) => {
        if (it?.sku) moved.add(String(it.sku));
      });
    });

    (transfersRes.data || []).forEach((t: any) => {
      if (t?.sku) moved.add(String(t.sku));
    });
  } catch (err) {
    console.warn('No se pudieron cargar SKUs movidos hoy:', err);
  }

  return moved;
}

export interface SavePhysicalCountInput {
  date: string;
  warehouseId: string;
  warehouseName: string;
  scope: PhysicalCountScope;
  categoryFilter?: string;
  mode: 'SUPERVISOR' | 'CONTEO_CIEGO_BODEGA';
  approvalStatus: 'APROBADO' | 'APROBADO_CON_PIN' | 'PENDIENTE_APROBACION';
  countedBy: string;
  approvedBy?: string | null;
  applyStockAdjustment: boolean;
  notes?: string;
  items: PhysicalCountItemRecord[];
}

export async function savePhysicalCountSession(
  input: SavePhysicalCountInput
): Promise<PhysicalCountRecord> {
  const countedItemsList = input.items.filter((i) => i.countedQty !== null);
  if (countedItemsList.length === 0) {
    throw new Error('Ingresa al menos un producto contado antes de finalizar.');
  }

  const existingHistory = await loadPhysicalCountHistory();
  const dateStamp = (input.date || new Date().toISOString().slice(0, 10)).replace(/-/g, '');
  const seq = String(existingHistory.length + 1).padStart(3, '0');
  const code = `TF-${dateStamp}-${seq}`;

  const canApplyToStock =
    input.applyStockAdjustment &&
    input.warehouseId !== 'ALL' &&
    input.approvalStatus !== 'PENDIENTE_APROBACION';

  let adjustedSkusCount = 0;
  let totalShortageCost = 0;
  let totalSurplusCost = 0;
  const finalItems: PhysicalCountItemRecord[] = [];

  for (const item of countedItemsList) {
    let adjusted = false;
    if (canApplyToStock && item.countedQty !== null && Math.abs(item.difference) > 0.0001) {
      try {
        const [{ data: existingStock }, { data: invCostRow }] = await Promise.all([
          supabase
            .from('inventory_stock')
            .select('id, quantity')
            .eq('warehouse_id', input.warehouseId)
            .eq('sku', item.sku)
            .maybeSingle(),
          supabase
            .from('inventory')
            .select('cost')
            .eq('sku', item.sku)
            .maybeSingle(),
        ]);

        const unitCost = Number(invCostRow?.cost || 0);
        const diffQty = Number(item.difference || 0);

        if (existingStock?.id) {
          const { error: updErr } = await supabase
            .from('inventory_stock')
            .update({ quantity: Number(item.countedQty) })
            .eq('id', existingStock.id);
          if (!updErr) {
            adjusted = true;
            adjustedSkusCount++;
          }
        } else {
          const { error: insErr } = await supabase.from('inventory_stock').insert({
            warehouse_id: input.warehouseId,
            sku: item.sku,
            quantity: Number(item.countedQty),
          });
          if (!insErr) {
            adjusted = true;
            adjustedSkusCount++;
          }
        }

        if (adjusted) {
          await supabase.from('kardex').insert({
            sku: item.sku,
            warehouse_id: input.warehouseId,
            movement_type: diffQty > 0 ? 'AJUSTE_CONTEO_SOBRANTE' : 'AJUSTE_CONTEO_FALTANTE',
            location: input.warehouseName,
            document_ref: code,
            qty_in: diffQty > 0 ? Math.abs(diffQty) : 0,
            qty_out: diffQty < 0 ? Math.abs(diffQty) : 0,
            balance: Number(item.countedQty),
            unit_cost: unitCost,
          });
          if (unitCost > 0) {
            if (diffQty < 0) totalShortageCost += Math.abs(diffQty) * unitCost;
            else totalSurplusCost += Math.abs(diffQty) * unitCost;
          }
        }
      } catch (err) {
        console.warn(`Error ajustando stock de ${item.sku}:`, err);
      }
    }
    finalItems.push({ ...item, adjusted });
  }

  // Asiento contable automático de diferencias valorizadas de conteo físico
  const shortageAmt = Number(totalShortageCost.toFixed(2));
  const surplusAmt = Number(totalSurplusCost.toFixed(2));
  if (canApplyToStock && (shortageAmt > 0 || surplusAmt > 0)) {
    try {
      if (shortageAmt > 0) {
        await postDoubleEntryJournal({
          description: `Ajuste Faltante Conteo Físico [${code}] · ${input.warehouseName}`,
          amount: shortageAmt,
          type: 'Avanzado',
          lines: [
            { account_code: '5205', account_name: 'Pérdidas y Faltantes de Inventario', debit: shortageAmt, credit: 0 },
            { account_code: '1105', account_name: 'Inventarios de Mercadería', debit: 0, credit: shortageAmt },
          ],
        });
      }
      if (surplusAmt > 0) {
        await postDoubleEntryJournal({
          description: `Ajuste Sobrante Conteo Físico [${code}] · ${input.warehouseName}`,
          amount: surplusAmt,
          type: 'Avanzado',
          lines: [
            { account_code: '1105', account_name: 'Inventarios de Mercadería', debit: surplusAmt, credit: 0 },
            { account_code: '4103', account_name: 'Otros Ingresos / Sobrantes de Inventario', debit: 0, credit: surplusAmt },
          ],
        });
      }
    } catch {
      // non-blocking
    }
  }

  const exactCount = finalItems.filter((i) => Math.abs(i.difference) < 0.0001).length;
  const surplusCount = finalItems.filter((i) => i.difference > 0.0001).length;
  const shortageCount = finalItems.filter((i) => i.difference < -0.0001).length;
  const netDifference = Number(
    finalItems.reduce((sum, i) => sum + Number(i.difference || 0), 0).toFixed(2)
  );

  const record: PhysicalCountRecord = {
    id: `tf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    code,
    date: input.date,
    warehouseId: input.warehouseId,
    warehouseName: input.warehouseName,
    scope: input.scope,
    categoryFilter: input.categoryFilter,
    mode: input.mode,
    approvalStatus: input.approvalStatus,
    countedBy: input.countedBy,
    approvedBy: input.approvedBy || null,
    appliedToStock: canApplyToStock && adjustedSkusCount > 0,
    adjustedSkusCount,
    totalItems: input.items.length,
    countedItems: finalItems.length,
    exactCount,
    surplusCount,
    shortageCount,
    netDifference,
    notes: input.notes?.trim() || '',
    createdAt: new Date().toISOString(),
    items: finalItems,
  };

  const nextHistory = [record, ...existingHistory].slice(0, 150);
  const { error: saveErr } = await supabase
    .from('system_config')
    .upsert({ key: PHYSICAL_COUNTS_HISTORY_KEY, value: nextHistory }, { onConflict: 'key' });
  if (saveErr) throw saveErr;

  await logAuditEvent({
    module: 'LOGISTICA',
    action: canApplyToStock ? 'TOMA_FISICA_CON_AJUSTE' : 'TOMA_FISICA_DIARIA',
    entity: code,
    summary: `Toma Física ${code} (${input.warehouseName} · ${input.date}): ${finalItems.length} ítems contados, ${surplusCount} sobrante(s), ${shortageCount} faltante(s)${
      adjustedSkusCount > 0 ? `. Stock actualizado en ${adjustedSkusCount} SKU(s).` : '.'
    }`,
    userEmail: input.approvedBy || input.countedBy,
    severity: shortageCount > 0 ? 'WARNING' : 'INFO',
  });

  return record;
}
