import { supabase } from '@/supabase/client';
import { postDoubleEntryJournal } from './accounting-journal';
import { logAuditEvent } from './audit-trail';

export interface OfflineSaleItem {
  id: string;
  sku: string;
  name: string;
  price: number;
  originalPrice?: number;
  quantity: number;
}

export interface OfflineSaleRecord {
  localId: string;
  correlative: string;
  docType: string;
  customerName: string;
  customerId: string | null;
  customerEmail: string;
  total: number;
  paymentMethod: string;
  paymentDetails: any;
  splitAmounts?: any;
  items: OfflineSaleItem[];
  sellerEmail: string | null;
  stationName: string | null;
  branchId: string | null;
  warehouseId: string | null;
  warehouseName: string | null;
  createdAt: string;
  status: 'PENDING_SYNC' | 'SYNCED' | 'FAILED_SYNC';
  syncError?: string;
  /** Datos DTE diferido en Modo Contingencia MH (tipoModelo=2, tipoOperacion=2) */
  codigoGeneracion?: string;
  numeroControl?: string;
  tipoContingencia?: 1 | 2 | 3 | 4 | 5;
  motivoContingencia?: string;
  dteJson?: any;
}

const OFFLINE_QUEUE_KEY = 'nexway_offline_sales_queue';
const OFFLINE_CATALOG_KEY = 'nexway_offline_catalog_cache';
const OFFLINE_SEQ_PREFIX = 'nexway_offline_station_seq_';

function generateOfflineUuidV4(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().toUpperCase();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'
    .replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    })
    .toUpperCase();
}

/**
 * Reserva un correlativo único e independiente por estación/caja para modo offline,
 * evitando colisiones cuando dos cajas desconectadas sincronizan posteriormente.
 */
export function allocateOfflineStationCorrelative(params: {
  stationName?: string | null;
  docType?: string | null;
  codEstableMH?: string | null;
  codPuntoVentaMH?: string | null;
}): string {
  const est = String(params.codEstableMH || 'M001').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6) || 'M001';
  const rawPv = String(params.codPuntoVentaMH || params.stationName || 'P001')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()
    .slice(0, 8) || 'P001';
  const doc = String(params.docType || 'FCF').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6) || 'FCF';

  let nextSeq = Date.now() % 1000000;
  if (typeof window !== 'undefined') {
    const seqKey = `${OFFLINE_SEQ_PREFIX}${est}_${rawPv}`;
    try {
      const prev = Number(localStorage.getItem(seqKey) || '0');
      nextSeq = Number.isFinite(prev) && prev > 0 ? prev + 1 : 1;
      localStorage.setItem(seqKey, String(nextSeq));
    } catch {
      // fallback timestamp seq
    }
  }
  return `OFF-${doc}-${est}-${rawPv}-${String(nextSeq).padStart(6, '0')}`;
}

/**
 * Guarda el catálogo de productos, existencias por bodega y ubicaciones/pasillos
 * en localStorage para que POS (/billing) y Logística (/logistica) puedan seguir
 * operando y consultando existencias aun si se corta la conexión a internet.
 */
export function cacheOfflineCatalog(
  products: any[],
  stockMap: Record<string, number>,
  warehouses?: any[]
): void {
  if (typeof window === 'undefined') return;
  try {
    let existingWarehouses: any[] = [];
    if (!warehouses) {
      try {
        const prevRaw = localStorage.getItem(OFFLINE_CATALOG_KEY);
        if (prevRaw) {
          const prevParsed = JSON.parse(prevRaw);
          if (Array.isArray(prevParsed?.warehouses)) {
            existingWarehouses = prevParsed.warehouses;
          }
        }
      } catch {}
    }

    const payload = {
      timestamp: Date.now(),
      products: (products || []).map(p => {
        const qty =
          p.quantity !== undefined && p.quantity !== null
            ? Number(p.quantity)
            : Number(stockMap?.[p.sku] ?? 0);
        return {
          id: p.id || p.sku,
          sku: p.sku,
          name: p.name,
          price: Number(p.price || 0),
          cost: Number(p.cost || 0),
          category: p.category || 'General',
          brand: p.brand || '',
          location: p.location || '',
          unit: p.unit || 'Unidad',
          min_stock: Number(p.min_stock || 0),
          quantity: qty,
          bodegas: p.bodegas && typeof p.bodegas === 'object' ? { ...p.bodegas } : {}
        };
      }),
      stockMap: stockMap || {},
      warehouses: Array.isArray(warehouses) ? warehouses : existingWarehouses
    };
    localStorage.setItem(OFFLINE_CATALOG_KEY, JSON.stringify(payload));
  } catch (err) {
    console.warn('No se pudo guardar la caché de productos para modo offline:', err);
  }
}

/**
 * Recupera el catálogo offline guardado localmente (con existencias y bodegas)
 */
export function getOfflineCatalog(): {
  products: any[];
  stockMap: Record<string, number>;
  warehouses: any[];
  timestamp: number | null;
} {
  if (typeof window === 'undefined') {
    return { products: [], stockMap: {}, warehouses: [], timestamp: null };
  }
  try {
    const raw = localStorage.getItem(OFFLINE_CATALOG_KEY);
    if (!raw) return { products: [], stockMap: {}, warehouses: [], timestamp: null };
    const parsed = JSON.parse(raw);
    const stockMap: Record<string, number> = parsed.stockMap || {};
    const products = (parsed.products || []).map((p: any) => ({
      ...p,
      quantity:
        p.quantity !== undefined && p.quantity !== null
          ? Number(p.quantity)
          : Number(stockMap[p.sku] ?? 0),
      bodegas: p.bodegas && typeof p.bodegas === 'object' ? p.bodegas : {}
    }));
    return {
      products,
      stockMap,
      warehouses: Array.isArray(parsed.warehouses) ? parsed.warehouses : [],
      timestamp: typeof parsed.timestamp === 'number' ? parsed.timestamp : null
    };
  } catch {
    return { products: [], stockMap: {}, warehouses: [], timestamp: null };
  }
}

/**
 * Descuenta existencias localmente en la caché offline tras una venta en contingencia
 * (protección anti-sobreventa mientras no hay conexión a Supabase).
 */
export function deductOfflineCatalogStock(
  items: Array<{ sku: string; quantity: number }>,
  warehouseName?: string | null
): void {
  if (typeof window === 'undefined' || !items || items.length === 0) return;
  try {
    const raw = localStorage.getItem(OFFLINE_CATALOG_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    const stockMap: Record<string, number> = { ...(parsed.stockMap || {}) };
    const deductBySku: Record<string, number> = {};

    items.forEach((it) => {
      const key = String(it.sku || '').trim();
      if (!key) return;
      deductBySku[key] = (deductBySku[key] || 0) + (Number(it.quantity) || 0);
    });

    const products = (parsed.products || []).map((p: any) => {
      const soldQty = deductBySku[String(p.sku || '').trim()] || 0;
      if (soldQty <= 0) return p;

      const currentQty =
        p.quantity !== undefined && p.quantity !== null
          ? Number(p.quantity)
          : Number(stockMap[p.sku] ?? 0);
      const nextQty = Math.max(0, Number((currentQty - soldQty).toFixed(4)));
      stockMap[p.sku] = nextQty;

      const nextBodegas = p.bodegas && typeof p.bodegas === 'object' ? { ...p.bodegas } : {};
      if (warehouseName && typeof nextBodegas[warehouseName] === 'number') {
        nextBodegas[warehouseName] = Math.max(
          0,
          Number((nextBodegas[warehouseName] - soldQty).toFixed(4))
        );
      }

      return {
        ...p,
        quantity: nextQty,
        bodegas: nextBodegas
      };
    });

    localStorage.setItem(
      OFFLINE_CATALOG_KEY,
      JSON.stringify({
        ...parsed,
        products,
        stockMap
      })
    );
    window.dispatchEvent(new Event('nexway:offline-stock-updated'));
  } catch (err) {
    console.warn('No se pudo descontar stock local en caché offline:', err);
  }
}

/**
 * Obtiene la cola de ventas pendientes de sincronización
 */
export function getOfflineSalesQueue(): OfflineSaleRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as OfflineSaleRecord[];
  } catch {
    return [];
  }
}

/**
 * Guarda una venta generada en contingencia / offline en la cola local
 */
export function enqueueOfflineSale(sale: Omit<OfflineSaleRecord, 'localId' | 'status' | 'createdAt'>): OfflineSaleRecord {
  const queue = getOfflineSalesQueue();
  const safeCorrelative =
    sale.correlative && !/^OFFLINE-?\d*$/i.test(sale.correlative.trim())
      ? sale.correlative.trim()
      : allocateOfflineStationCorrelative({
          stationName: sale.stationName,
          docType: sale.docType,
        });
  const localRecord: OfflineSaleRecord = {
    ...sale,
    correlative: safeCorrelative,
    codigoGeneracion: sale.codigoGeneracion || generateOfflineUuidV4(),
    localId: `offline-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
    status: 'PENDING_SYNC',
    createdAt: new Date().toISOString()
  };

  queue.push(localRecord);
  try {
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
  } catch (e) {
    console.error('Error al persistir venta offline en localStorage:', e);
  }

  return localRecord;
}

/**
 * Procesa la cola offline e intenta subir cada venta a Supabase.
 * Devuelve el número de ventas sincronizadas y fallidas.
 */
export async function syncOfflineSalesQueue(): Promise<{ synced: number; remaining: number; errors: string[] }> {
  const queue = getOfflineSalesQueue();
  const pending = queue.filter(s => s.status === 'PENDING_SYNC' || s.status === 'FAILED_SYNC');
  if (pending.length === 0) {
    return { synced: 0, remaining: 0, errors: [] };
  }

  let syncedCount = 0;
  const errors: string[] = [];
  const updatedQueue = [...queue];

  for (const sale of pending) {
    try {
      // 0. Deduplicación previa: evitar duplicar ventas si un corte de red ocurrió tras el INSERT
      const { data: existingSale } = await supabase
        .from('sales')
        .select('id')
        .eq('correlative', sale.correlative)
        .eq('station_name', sale.stationName || '')
        .maybeSingle();

      if (existingSale?.id) {
        const idxDup = updatedQueue.findIndex((q) => q.localId === sale.localId);
        if (idxDup !== -1) {
          updatedQueue[idxDup].status = 'SYNCED';
        }
        syncedCount++;
        continue;
      }

      // 1. Insertar en public.sales
      const insertPayload: any = {
        correlative: sale.correlative,
        doc_type: sale.docType,
        customer_id: sale.customerId,
        total: sale.total,
        status: sale.paymentMethod === 'Credito' ? 'PENDIENTE' : 'ACTIVA',
        payment_method: sale.paymentMethod,
        payment_details: sale.paymentDetails,
        customer_name: sale.customerName,
        seller_email: sale.sellerEmail,
        station_name: sale.stationName,
        branch_id: sale.branchId,
        created_at: sale.createdAt
      };

      let { data: newSale, error: saleErr } = await supabase
        .from('sales')
        .insert(insertPayload)
        .select()
        .single();

      if (saleErr && (saleErr.message?.includes('payment_details') || saleErr.code === 'PGRST204')) {
        delete insertPayload.payment_details;
        const retry = await supabase.from('sales').insert(insertPayload).select().single();
        newSale = retry.data;
        saleErr = retry.error;
      }

      if (saleErr) throw saleErr;

      // 2. Insertar items en public.sales_items
      if (newSale && sale.items && sale.items.length > 0) {
        const itemsToInsert = sale.items.map(item => ({
          sale_id: newSale.id,
          sku: item.sku,
          quantity: Number(item.quantity) || 0,
          price: item.price,
          subtotal: (Number(item.quantity) || 0) * item.price
        }));

        const { error: itemsErr } = await supabase
          .from('sales_items')
          .insert(itemsToInsert);

        if (itemsErr) console.warn('Advertencia al sincronizar items offline:', itemsErr);
      }

      // 3. Descontar Inventario y Kardex si hay bodega
      if (sale.warehouseId) {
        for (const item of sale.items) {
          try {
            const qty = Number(item.quantity) || 0;
            // Consultar stock actual
            const { data: stockRow } = await supabase
              .from('inventory_stock')
              .select('quantity')
              .eq('sku', item.sku)
              .eq('warehouse_id', sale.warehouseId)
              .maybeSingle();

            const currentStock = stockRow ? Number(stockRow.quantity || 0) : 0;
            const hasConflict = currentStock < qty;
            const newStock = Math.max(0, Number((currentStock - qty).toFixed(4)));

            await supabase
              .from('inventory_stock')
              .upsert({
                sku: item.sku,
                warehouse_id: sale.warehouseId,
                quantity: newStock
              }, { onConflict: 'sku,warehouse_id' });

            await supabase.from('kardex').insert({
              sku: item.sku,
              movement_type: hasConflict ? 'CONFLICTO_OFFLINE_STOCK' : 'FACTURA_OFFLINE',
              location: sale.warehouseName || 'Bodega',
              document_ref: hasConflict
                ? `${sale.docType}-${sale.correlative} (FALTANTE ${(qty - currentStock).toFixed(2)})`
                : `${sale.docType}-${sale.correlative}`,
              qty_in: 0,
              qty_out: Math.min(currentStock, qty),
              balance: newStock,
              unit_cost: item.price
            });

            if (hasConflict) {
              const shortage = Number((qty - currentStock).toFixed(4));
              try {
                const { data: cfgRow } = await supabase
                  .from('system_config')
                  .select('value')
                  .eq('key', 'offline_stock_conflicts')
                  .maybeSingle();
                const prevList = Array.isArray(cfgRow?.value) ? cfgRow.value : [];
                const conflictRecord = {
                  id: `offc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  correlative: sale.correlative,
                  stationName: sale.stationName || 'Caja Offline',
                  warehouseId: sale.warehouseId,
                  warehouseName: sale.warehouseName || 'Bodega',
                  sku: item.sku,
                  itemName: item.name,
                  soldQty: qty,
                  availableBeforeSync: currentStock,
                  shortageQty: shortage,
                  status: 'PENDIENTE_REVISION',
                  detectedAt: new Date().toISOString(),
                };
                await supabase
                  .from('system_config')
                  .upsert({ key: 'offline_stock_conflicts', value: [conflictRecord, ...prevList].slice(0, 300) }, { onConflict: 'key' });
                void logAuditEvent({
                  module: 'INVENTARIO',
                  action: 'CONFLICTO_OFFLINE_STOCK',
                  entity: `${sale.correlative} / ${item.sku}`,
                  summary: `Venta offline en ${sale.stationName || 'Caja'} vendió ${qty} u. de ${item.sku} con solo ${currentStock} u. disponibles (faltante: ${shortage} u.).`,
                  userEmail: sale.sellerEmail || 'POS Offline',
                  severity: 'WARNING',
                  warehouseId: sale.warehouseId,
                  warehouseName: sale.warehouseName,
                  metadata: conflictRecord,
                });
              } catch {
                // non-blocking
              }
            }
          } catch (kErr) {
            console.warn('Error en kardex de venta sincronizada:', kErr);
          }
        }
      }

      // 4. Registrar partida contable de partida doble
      try {
        const gravada = sale.total / 1.13;
        const ivaDebito = sale.total - gravada;
        const journalLines: any[] = [];

        if (sale.paymentMethod === 'Efectivo') {
          journalLines.push({ account_code: '1101', account_name: 'Efectivo y Equivalentes de Efectivo', debit: sale.total, credit: 0 });
        } else if (sale.paymentMethod === 'Tarjeta' || sale.paymentMethod === 'Transferencia') {
          journalLines.push({ account_code: '1102', account_name: 'Bancos e Instituciones Financieras', debit: sale.total, credit: 0 });
        } else if (sale.paymentMethod === 'Credito') {
          journalLines.push({ account_code: '1103', account_name: 'Cuentas por Cobrar Clientes', debit: sale.total, credit: 0 });
        } else {
          journalLines.push({ account_code: '1101', account_name: 'Efectivo y Equivalentes de Efectivo', debit: sale.total, credit: 0 });
        }

        journalLines.push({ account_code: '2102', account_name: 'IVA Débito Fiscal (13%)', debit: 0, credit: ivaDebito });
        journalLines.push({ account_code: '4101', account_name: 'Ventas de Mercadería Gravadas', debit: 0, credit: gravada });

        await postDoubleEntryJournal({
          description: `Venta POS Offline [${sale.correlative}] - ${sale.customerName} (${sale.paymentMethod})`,
          amount: sale.total,
          type: 'Avanzado',
          branchId: sale.branchId,
          lines: journalLines,
          createdAt: sale.createdAt
        });
      } catch (jErr) {
        console.warn('Error al registrar journal de venta offline sincronizada:', jErr);
      }

      // Marcar como SYNCED
      const idx = updatedQueue.findIndex(q => q.localId === sale.localId);
      if (idx !== -1) {
        updatedQueue[idx].status = 'SYNCED';
      }
      syncedCount++;

    } catch (err: any) {
      console.error(`Error sincronizando venta ${sale.correlative}:`, err);
      errors.push(`${sale.correlative}: ${err?.message || 'Error de red o servidor'}`);
      const idx = updatedQueue.findIndex(q => q.localId === sale.localId);
      if (idx !== -1) {
        updatedQueue[idx].status = 'FAILED_SYNC';
        updatedQueue[idx].syncError = err?.message || 'Error desconocido';
      }
    }
  }

  // Filtrar las sincronizadas para no acumular basura (o mantener las últimas 50 si se requiere)
  const finalQueue = updatedQueue.filter(s => s.status !== 'SYNCED');
  try {
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(finalQueue));
  } catch (e) {
    console.error('Error al actualizar cola offline en localStorage:', e);
  }

  if (syncedCount > 0 && typeof window !== 'undefined') {
    window.dispatchEvent(new Event('nexway:inventory-updated'));
  }

  return {
    synced: syncedCount,
    remaining: finalQueue.length,
    errors
  };
}
