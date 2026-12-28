import { supabase } from '@/supabase/client';
import { logAuditEvent } from '@/lib/audit-trail';

export interface ReceiveTransferResult {
  ok: boolean;
  alreadyReceived?: boolean;
  correlative?: string;
  originName?: string;
  destinationName?: string;
  itemsReceivedCount?: number;
  totalUnits?: number;
  error?: string;
}

/**
 * Confirma la recepción física de un traslado de `traslados_circuito` en la bodega/sala destino.
 * - Idempotente: si ya está RECIBIDO, no vuelve a sumar existencias.
 * - Si el traslado estaba en DESPACHADO, solo acredita destino (el origen ya fue descontado en Despacho).
 * - Si el traslado estaba en PENDIENTE / SOLICITADO / EN_PICKING (recepción directa rápida desde chat o POS),
 *   descuenta primero de origen (TRASLADO_SALIDA) y luego acredita destino (TRASLADO_ENTRADA) en stock y Kárdex.
 */
export async function receiveTransferInStore(params: {
  transferId: string;
  receivedByEmail?: string | null;
  receivedByLabel?: string | null;
  restrictedWarehouseId?: string | null;
}): Promise<ReceiveTransferResult> {
  const { transferId, receivedByEmail, receivedByLabel, restrictedWarehouseId } = params;
  const cleanId = String(transferId || '').trim();
  if (!cleanId) {
    return { ok: false, error: 'Identificador de traslado inválido.' };
  }

  const { data: transfer, error: fetchErr } = await supabase
    .from('traslados_circuito')
    .select('*')
    .eq('id', cleanId)
    .maybeSingle();

  if (fetchErr || !transfer) {
    return { ok: false, error: fetchErr?.message || 'No se encontró la solicitud de traslado en base de datos.' };
  }

  const currentEstado = String(transfer.estado || '').toUpperCase().trim();
  if (currentEstado === 'RECIBIDO') {
    return {
      ok: false,
      alreadyReceived: true,
      correlative: transfer.correlativo,
      destinationName: transfer.destino_nombre,
      error: `El traslado ${transfer.correlativo || cleanId} ya fue recepcionado anteriormente.`,
    };
  }
  if (currentEstado === 'CANCELADO') {
    return {
      ok: false,
      correlative: transfer.correlativo,
      error: `El traslado ${transfer.correlativo || cleanId} está cancelado y no puede recepcionarse.`,
    };
  }

  if (restrictedWarehouseId && transfer.destino_id && transfer.destino_id !== restrictedWarehouseId) {
    return {
      ok: false,
      correlative: transfer.correlativo,
      error: `Este traslado va dirigido a "${transfer.destino_nombre || 'otra bodega'}" y solo puede recibirse en ese destino.`,
    };
  }

  const items: Array<{
    id?: string;
    sku: string;
    name?: string;
    quantity: number;
    requestedQty?: number;
    cost?: number;
  }> = Array.isArray(transfer.items) ? transfer.items : [];

  if (items.length === 0) {
    return { ok: false, error: 'El traslado no tiene productos detallados para recepcionar.' };
  }

  const needsOriginDeduction = currentEstado !== 'DESPACHADO';
  const nowIso = new Date().toISOString();
  const receiverLabel = receivedByLabel || receivedByEmail || 'Caja POS';
  const correlative = transfer.correlativo || cleanId;

  // Bloqueo optimista: pasar a RECIBIDO únicamente si todavía no fue recibido por otro usuario en paralelo
  const updatePayload: Record<string, any> = {
    estado: 'RECIBIDO',
    recibido_por: receiverLabel,
    recibido_at: nowIso,
    items: items.map((it) => ({ ...it, receivedQty: Number(it.quantity || 0) })),
  };
  if (needsOriginDeduction && !transfer.despachado_at) {
    updatePayload.despachado_por = receiverLabel;
    updatePayload.despachado_at = nowIso;
  }

  let { data: lockedRows, error: lockErr } = await supabase
    .from('traslados_circuito')
    .update(updatePayload)
    .eq('id', cleanId)
    .neq('estado', 'RECIBIDO')
    .select('id');

  if (lockErr) {
    // Fallback por si el esquema remoto no tiene alguna columna opcional
    const fallbackRes = await supabase
      .from('traslados_circuito')
      .update({
        estado: 'RECIBIDO',
        recibido_por: receiverLabel,
        recibido_at: nowIso,
      })
      .eq('id', cleanId)
      .neq('estado', 'RECIBIDO')
      .select('id');
    lockedRows = fallbackRes.data;
    lockErr = fallbackRes.error;
  }

  if (lockErr) {
    return { ok: false, error: lockErr.message || 'No se pudo actualizar el estado del traslado.' };
  }
  if (!lockedRows || lockedRows.length === 0) {
    return {
      ok: false,
      alreadyReceived: true,
      correlative,
      destinationName: transfer.destino_nombre,
      error: `El traslado ${correlative} ya fue recepcionado por otro usuario.`,
    };
  }

  let totalUnits = 0;

  for (const it of items) {
    const sku = String(it.sku || '').trim();
    const qty = Number(it.quantity || 0);
    if (!sku || qty <= 0) continue;
    totalUnits += qty;

    // 1. Si no había pasado por Despacho, descontar de bodega origen primero
    if (needsOriginDeduction && transfer.origen_id) {
      const { data: origRow } = await supabase
        .from('inventory_stock')
        .select('quantity')
        .eq('sku', sku)
        .eq('warehouse_id', transfer.origen_id)
        .maybeSingle();
      const origCurrent = Number(origRow?.quantity || 0);
      const origNext = Math.max(0, Number((origCurrent - qty).toFixed(4)));

      await supabase
        .from('inventory_stock')
        .upsert({ sku, warehouse_id: transfer.origen_id, quantity: origNext }, { onConflict: 'sku,warehouse_id' });

      await supabase.from('kardex').insert({
        sku,
        movement_type: 'TRASLADO_SALIDA',
        location: transfer.origen_nombre || 'Bodega Origen',
        document_ref: correlative,
        qty_in: 0,
        qty_out: qty,
        balance: origNext,
        unit_cost: Number(it.cost || 0),
      });
    }

    // 2. Acreditar en bodega / sala de venta destino
    if (transfer.destino_id) {
      const { data: destRow } = await supabase
        .from('inventory_stock')
        .select('quantity')
        .eq('sku', sku)
        .eq('warehouse_id', transfer.destino_id)
        .maybeSingle();
      const destCurrent = Number(destRow?.quantity || 0);
      const destNext = Number((destCurrent + qty).toFixed(4));

      await supabase
        .from('inventory_stock')
        .upsert({ sku, warehouse_id: transfer.destino_id, quantity: destNext }, { onConflict: 'sku,warehouse_id' });

      await supabase.from('kardex').insert({
        sku,
        movement_type: 'TRASLADO_ENTRADA',
        location: transfer.destino_nombre || 'Sala de Venta',
        document_ref: correlative,
        qty_in: qty,
        qty_out: 0,
        balance: destNext,
        unit_cost: Number(it.cost || 0),
      });
    }
  }

  await logAuditEvent({
    module: 'LOGISTICA',
    action: 'TRASLADO_RECEPCION_RAPIDA',
    entity: correlative,
    summary: `Recepción rápida de traslado ${correlative} (${transfer.origen_nombre || 'Origen'} → ${transfer.destino_nombre || 'Destino'}): ${totalUnits} uds ingresadas por ${receiverLabel}.`,
    userEmail: receivedByEmail || receiverLabel,
    severity: 'INFO',
    metadata: {
      transferId: cleanId,
      previousEstado: currentEstado,
      originDeducted: needsOriginDeduction,
      itemsCount: items.length,
      totalUnits,
    },
  }).catch(() => {});

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('nexway:transfers-updated'));
    window.dispatchEvent(new Event('nexway:bms-sync'));
  }

  return {
    ok: true,
    correlative,
    originName: transfer.origen_nombre || 'Bodega',
    destinationName: transfer.destino_nombre || 'Sala de Venta',
    itemsReceivedCount: items.length,
    totalUnits,
  };
}
