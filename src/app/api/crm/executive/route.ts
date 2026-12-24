import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServiceClient } from '@/supabase/server';
import { requireServerRole } from '@/lib/security/server-rbac';

export async function GET(req: NextRequest) {
  const auth = await requireServerRole(req, ['ADMIN', 'ENCARGADO']);
  if (!auth.ok) return auth.response;

  const admin = createSupabaseServiceClient();
  if (!admin) {
    return NextResponse.json({ error: 'Supabase no configurado.' }, { status: 500 });
  }

  let tenantId = 'tenant-principal';
  try {
    const { data: prof } = await admin
      .from('profiles')
      .select('tenant_id, permissions')
      .eq('id', auth.ctx.userId)
      .maybeSingle();
    tenantId = String(prof?.tenant_id || prof?.permissions?.tenant_id || 'tenant-principal').trim();
  } catch {}

  const [
    settingsRes,
    promosRes,
    quotesRes,
    followupsRes,
    salesRes,
    customersRes,
    cxcCfgRes,
    creditNotesRes,
    stockRes,
    invRes,
  ] = await Promise.all([
    admin.from('commercial_settings').select('*').eq('tenant_id', tenantId).maybeSingle().then((r) => r.data, () => null),
    admin.from('promociones_comerciales').select('*').eq('tenant_id', tenantId).order('created_at', { ascending: false }).then((r) => r.data || [], () => []),
    admin.from('quotations').select('*').order('created_at', { ascending: false }).limit(500).then((r) => r.data || [], () => []),
    admin.from('cotizacion_seguimientos').select('*').eq('tenant_id', tenantId).order('created_at', { ascending: false }).limit(500).then((r) => r.data || [], () => []),
    admin.from('sales').select('id, correlative, customer_id, customer_name, total, status, payment_method, seller_email, created_at').order('created_at', { ascending: false }).limit(1000).then((r) => r.data || [], () => []),
    admin.from('customers').select('*').order('name').limit(500).then((r) => r.data || [], () => []),
    admin.from('system_config').select('value').eq('key', 'cxc_collection_followups').maybeSingle().then((r) => r.data?.value, () => null),
    admin.from('credit_notes').select('id, ref_doc, customer_name, total, reason, created_at').order('created_at', { ascending: false }).limit(200).then((r) => r.data || [], () => []),
    admin.from('inventory_stock').select('sku, quantity').limit(2000).then((r) => r.data || [], () => []),
    admin.from('inventory').select('sku, name').limit(1000).then((r) => r.data || [], () => []),
  ]);

  const settings = {
    tenant_id: tenantId,
    default_quote_validity_days: Number(settingsRes?.default_quote_validity_days || 5),
    default_followup_hours: Number(settingsRes?.default_followup_hours || 48),
    min_margin_pct: Number(settingsRes?.min_margin_pct || 15),
    stagnant_quote_hours: Number(settingsRes?.stagnant_quote_hours || 72),
    factory_discount_pct: Number(settingsRes?.factory_discount_pct || 12),
  };

  // Filtrar cotizaciones del tenant
  const quotes = (quotesRes || []).filter((q: any) => !q.tenant_id || q.tenant_id === tenantId);
  const nowMs = Date.now();
  const stagnantMs = settings.stagnant_quote_hours * 3600000;
  const followupMs = settings.default_followup_hours * 3600000;

  const normalizeEstado = (q: any): string => {
    if (q.estado_comercial) return String(q.estado_comercial).toUpperCase();
    const st = String(q.status || '').toUpperCase();
    if (st === 'FACTURADA') return 'FACTURADA';
    if (st === 'PERDIDA') return 'PERDIDA';
    if (st === 'VENCIDA') return 'VENCIDA';
    if (st === 'PENDIENTE') return 'LISTA_PARA_CAJA';
    return 'BORRADOR';
  };

  // =========================================================================
  // BLOQUE 1: Cotizaciones abiertas y estancadas ($ en juego)
  // =========================================================================
  const openStates = new Set(['BORRADOR', 'ENVIADA', 'NEGOCIACION', 'LISTA_PARA_CAJA']);
  const openQuotes = quotes
    .map((q: any) => {
      const estado = normalizeEstado(q);
      const lastTouchMs = new Date(q.updated_at || q.sent_at || q.created_at).getTime();
      const hoursIdle = Math.max(0, Math.round((nowMs - lastTouchMs) / 3600000));
      const daysOpen = Math.max(0, Math.round((nowMs - new Date(q.created_at).getTime()) / 86400000));
      const isExpired = Boolean(q.fecha_vigencia && new Date(q.fecha_vigencia).getTime() < nowMs);
      const isStagnant = openStates.has(estado) && nowMs - lastTouchMs > stagnantMs;
      const needsFollowup =
        openStates.has(estado) &&
        ((q.proxima_accion_fecha && new Date(q.proxima_accion_fecha).getTime() <= nowMs) ||
          nowMs - lastTouchMs > followupMs);
      return {
        id: q.id,
        quote_number: q.quote_number || `COT-${String(q.id).slice(0, 6).toUpperCase()}`,
        customer_id: q.customer_id || null,
        customer_name: q.customer_name || 'Consumidor Final',
        vendedor_id: q.vendedor_id || 'sin_asignar',
        vendedor_nombre: q.vendedor_nombre || q.vendedor_id || 'Sin asignar',
        estado_comercial: estado,
        version_num: Number(q.version_num || 1),
        total: Number(q.total || 0),
        descuento_total_pct: Number(q.descuento_total_pct || 0),
        margen_estimado_pct: q.margen_estimado_pct !== null && q.margen_estimado_pct !== undefined ? Number(q.margen_estimado_pct) : null,
        promo_id: q.promo_id || null,
        is_factory_quote: Boolean(q.is_factory_quote),
        override_approved_by: q.override_approved_by || null,
        fecha_vigencia: q.fecha_vigencia || null,
        proxima_accion_fecha: q.proxima_accion_fecha || null,
        sent_channel: q.sent_channel || null,
        days_open: daysOpen,
        hours_idle: hoursIdle,
        is_stagnant: isStagnant,
        is_expired: isExpired,
        needs_followup: needsFollowup,
        created_at: q.created_at,
      };
    })
    .filter((q) => openStates.has(q.estado_comercial));

  const totalOpenUsd = Number(openQuotes.reduce((s, q) => s + q.total, 0).toFixed(2));
  const stagnantCount = openQuotes.filter((q) => q.is_stagnant).length;
  const stagnantUsd = Number(
    openQuotes.filter((q) => q.is_stagnant).reduce((s, q) => s + q.total, 0).toFixed(2)
  );

  // =========================================================================
  // BLOQUE 2: Rendimiento de vendedores y promociones
  // =========================================================================
  const sellerMap = new Map<
    string,
    {
      vendedor_id: string;
      vendedor_nombre: string;
      creadas: number;
      facturadas: number;
      perdidas: number;
      abiertas: number;
      monto_cotizado: number;
      monto_facturado: number;
      overrides_pin: number;
    }
  >();

  quotes.forEach((q: any) => {
    const estado = normalizeEstado(q);
    const key = String(q.vendedor_id || q.vendedor_nombre || 'sin_asignar');
    const entry = sellerMap.get(key) || {
      vendedor_id: key,
      vendedor_nombre: String(q.vendedor_nombre || q.vendedor_id || 'Sin asignar'),
      creadas: 0,
      facturadas: 0,
      perdidas: 0,
      abiertas: 0,
      monto_cotizado: 0,
      monto_facturado: 0,
      overrides_pin: 0,
    };
    const amt = Number(q.total || 0);
    entry.creadas += 1;
    entry.monto_cotizado += amt;
    if (estado === 'FACTURADA') {
      entry.facturadas += 1;
      entry.monto_facturado += amt;
    } else if (estado === 'PERDIDA') {
      entry.perdidas += 1;
    } else if (openStates.has(estado)) {
      entry.abiertas += 1;
    }
    if (q.override_approved_by) entry.overrides_pin += 1;
    sellerMap.set(key, entry);
  });

  const sellerPerformance = Array.from(sellerMap.values())
    .map((s) => ({
      ...s,
      monto_cotizado: Number(s.monto_cotizado.toFixed(2)),
      monto_facturado: Number(s.monto_facturado.toFixed(2)),
      tasa_cierre_pct: s.creadas > 0 ? Number(((s.facturadas / s.creadas) * 100).toFixed(1)) : 0,
      ticket_promedio: s.facturadas > 0 ? Number((s.monto_facturado / s.facturadas).toFixed(2)) : 0,
    }))
    .sort((a, b) => b.monto_facturado - a.monto_facturado);

  const promoById = new Map<string, any>();
  (promosRes || []).forEach((p: any) => promoById.set(p.id, p));

  const promoPerfMap = new Map<
    string,
    {
      promo_id: string;
      nombre: string;
      tipo: string;
      usos: number;
      cerradas: number;
      ventas_cerradas_usd: number;
      descuento_promedio_pct: number;
      margen_cedido_est_usd: number;
    }
  >();

  quotes.forEach((q: any) => {
    if (!q.promo_id && !q.is_factory_quote) return;
    const key = q.promo_id || 'FABRICA_ESPECIAL';
    const promoMeta = q.promo_id ? promoById.get(q.promo_id) : null;
    const entry = promoPerfMap.get(key) || {
      promo_id: key,
      nombre: promoMeta?.nombre || 'Cotización Especial Fábrica (-12%)',
      tipo: promoMeta?.tipo || 'FABRICA',
      usos: 0,
      cerradas: 0,
      ventas_cerradas_usd: 0,
      descuento_promedio_pct: 0,
      margen_cedido_est_usd: 0,
    };
    const estado = normalizeEstado(q);
    const amt = Number(q.total || 0);
    const disc = Number(q.descuento_total_pct || (q.is_factory_quote ? settings.factory_discount_pct : 0));
    entry.usos += 1;
    entry.descuento_promedio_pct += disc;
    if (estado === 'FACTURADA') {
      entry.cerradas += 1;
      entry.ventas_cerradas_usd += amt;
      if (disc > 0 && disc < 100) {
        const listPrice = amt / (1 - disc / 100);
        entry.margen_cedido_est_usd += listPrice - amt;
      }
    }
    promoPerfMap.set(key, entry);
  });

  const promoPerformance = Array.from(promoPerfMap.values()).map((p) => ({
    ...p,
    ventas_cerradas_usd: Number(p.ventas_cerradas_usd.toFixed(2)),
    descuento_promedio_pct: p.usos > 0 ? Number((p.descuento_promedio_pct / p.usos).toFixed(1)) : 0,
    margen_cedido_est_usd: Number(p.margen_cedido_est_usd.toFixed(2)),
  }));

  // =========================================================================
  // BLOQUE 3: Retención y riesgo (ciclo propio de recompra + CXC + 360°)
  // =========================================================================
  const stockBySku = new Map<string, number>();
  (stockRes || []).forEach((s: any) => {
    const k = String(s.sku || '').toUpperCase();
    stockBySku.set(k, (stockBySku.get(k) || 0) + (Number(s.quantity) || 0));
  });
  const totalAvailableSkus = Array.from(stockBySku.values()).filter((q) => q > 0).length;

  const cxcFollowupsList: any[] = Array.isArray(cxcCfgRes)
    ? cxcCfgRes
    : cxcCfgRes && typeof cxcCfgRes === 'object'
    ? Object.values(cxcCfgRes)
    : [];

  const salesByCustomer = new Map<string, any[]>();
  (salesRes || []).forEach((s: any) => {
    if (String(s.status || '').toUpperCase() === 'ANULADA') return;
    const key = s.customer_id || String(s.customer_name || '').trim().toLowerCase();
    if (!key || key === 'consumidor final') return;
    const arr = salesByCustomer.get(key) || [];
    arr.push(s);
    salesByCustomer.set(key, arr);
  });

  const retentionRisk = (customersRes || [])
    .map((c: any) => {
      const byId = salesByCustomer.get(c.id) || [];
      const byName = salesByCustomer.get(String(c.name || '').trim().toLowerCase()) || [];
      const custSales = (byId.length >= byName.length ? byId : byName).sort(
        (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      );
      if (custSales.length === 0) return null;

      // Ciclo propio de recompra calculado desde su frecuencia histórica real
      let avgCycleDays = 30;
      if (custSales.length >= 2) {
        let sumDiff = 0;
        for (let i = 1; i < custSales.length; i++) {
          const diff =
            (new Date(custSales[i].created_at).getTime() - new Date(custSales[i - 1].created_at).getTime()) /
            86400000;
          sumDiff += Math.max(1, diff);
        }
        avgCycleDays = Math.max(7, Math.round(sumDiff / (custSales.length - 1)));
      }

      const lastSale = custSales[custSales.length - 1];
      const daysSinceLast = Math.max(
        0,
        Math.round((nowMs - new Date(lastSale.created_at).getTime()) / 86400000)
      );
      const cycleOverdue = custSales.length >= 2 && daysSinceLast > avgCycleDays;

      // CXC pendiente y promesas vencidas
      const pendingCreditSales = custSales.filter(
        (s) =>
          String(s.payment_method || '').toLowerCase().includes('cred') &&
          String(s.status || '').toUpperCase() === 'PENDIENTE'
      );
      const pendingCxcUsd = Number(
        pendingCreditSales.reduce((acc, s) => acc + Number(s.total || 0), 0).toFixed(2)
      );
      const creditDays = Number(c.credit_days || 30);
      const overdueCxcUsd = Number(
        pendingCreditSales
          .filter((s) => (nowMs - new Date(s.created_at).getTime()) / 86400000 > creditDays)
          .reduce((acc, s) => acc + Number(s.total || 0), 0)
          .toFixed(2)
      );

      const brokenPromises = cxcFollowupsList.filter((f: any) => {
        const matchCust =
          String(f?.customerId || '') === c.id ||
          String(f?.customerName || '').toLowerCase() === String(c.name || '').toLowerCase();
        if (!matchCust || !f?.promiseDate) return false;
        return new Date(f.promiseDate).getTime() < nowMs && pendingCxcUsd > 0;
      });

      if (!cycleOverdue && overdueCxcUsd <= 0 && brokenPromises.length === 0 && pendingCxcUsd <= 0) {
        return null;
      }

      return {
        customer_id: c.id,
        customer_name: c.name,
        phone: c.phone || c.contact_phone || '',
        email: c.email || '',
        total_orders: custSales.length,
        avg_cycle_days: avgCycleDays,
        days_since_last: daysSinceLast,
        cycle_overdue: cycleOverdue,
        pending_cxc_usd: pendingCxcUsd,
        overdue_cxc_usd: overdueCxcUsd,
        broken_promises: brokenPromises.length,
        has_mora: overdueCxcUsd > 0 || brokenPromises.length > 0,
        last_purchase_date: lastSale.created_at,
        lifetime_value_usd: Number(
          custSales.reduce((acc, s) => acc + Number(s.total || 0), 0).toFixed(2)
        ),
        // Gancho Nivel 3 (nullable hasta conectar modelo ML Python)
        churn_probability: c.churn_probability ?? null,
        close_probability: c.close_probability ?? null,
      };
    })
    .filter(Boolean)
    .sort((a: any, b: any) => {
      if (a.has_mora !== b.has_mora) return a.has_mora ? -1 : 1;
      return b.days_since_last - a.days_since_last;
    })
    .slice(0, 80);

  // =========================================================================
  // BLOQUE 4: Motivos de pérdida ($ perdido por causa)
  // =========================================================================
  const lossMap = new Map<string, { motivo: string; cantidad: number; monto_perdido_usd: number }>();
  quotes.forEach((q: any) => {
    if (normalizeEstado(q) !== 'PERDIDA') return;
    const motivo = String(q.motivo_perdida || 'OTRO').toUpperCase();
    const entry = lossMap.get(motivo) || { motivo, cantidad: 0, monto_perdido_usd: 0 };
    entry.cantidad += 1;
    entry.monto_perdido_usd += Number(q.total || 0);
    lossMap.set(motivo, entry);
  });

  const lossReasons = Array.from(lossMap.values())
    .map((r) => ({ ...r, monto_perdido_usd: Number(r.monto_perdido_usd.toFixed(2)) }))
    .sort((a, b) => b.monto_perdido_usd - a.monto_perdido_usd);

  return NextResponse.json({
    settings,
    promotions: promosRes || [],
    stock_summary: {
      total_catalog_skus: (invRes || []).length,
      skus_with_stock: totalAvailableSkus,
    },
    block1_open: {
      total_open_usd: totalOpenUsd,
      open_count: openQuotes.length,
      stagnant_count: stagnantCount,
      stagnant_usd: stagnantUsd,
      quotes: openQuotes,
    },
    block2_performance: {
      sellers: sellerPerformance,
      promotions: promoPerformance,
    },
    block3_retention: {
      customers: retentionRisk,
    },
    block4_losses: {
      total_lost_usd: Number(
        lossReasons.reduce((s, r) => s + r.monto_perdido_usd, 0).toFixed(2)
      ),
      reasons: lossReasons,
    },
    timeline_sources: {
      followups: followupsRes || [],
      credit_notes: creditNotesRes || [],
      sales: (salesRes || []).slice(0, 300),
      quotations: quotes.slice(0, 200),
    },
  });
}
