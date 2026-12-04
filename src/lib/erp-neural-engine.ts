/**
 * ERP NEXWAY — Motor Predictivo y Scoring Neuronal Ligero (Edge ML / TypeScript)
 *
 * Implementa una red neuronal feed-forward compacta (4 entradas -> 4 neuronas ocultas ReLU -> 1 salida Sigmoide)
 * para scoring explicable de riesgo de abandono (churn), más modelos de pronóstico con estacionalidad semanal,
 * detección de anomalías (Z-Score) y reabastecimiento inteligente.
 *
 * Todo corre en tiempo real sobre los datos vivos de Supabase (sin dependencias externas pesadas).
 */

export interface NeuralChurnPrediction {
  customerName: string;
  churnProbability: number; // 0 - 100%
  riskLevel: 'CRITICO' | 'ALERTA' | 'ESTABLE';
  totalSpent: number;
  purchaseCount: number;
  daysSinceLast: number;
  avgFrequencyDays: number;
  dominantReason: string;
  features: {
    inactivityRatio: number;
    ticketDropRatio: number;
    recencyPenalty: number;
    creditExposure: number;
  };
}

export interface ForecastDayPoint {
  dateIso: string;
  label: string;
  actual?: number;
  forecast?: number;
  isForecast: boolean;
  isAnomaly?: boolean;
  anomalyType?: 'PICO' | 'CAIDA';
}

export interface SalesForecastResult {
  series: ForecastDayPoint[];
  next7DaysTotal: number;
  next30DaysTotal: number;
  dailyTrendSlope: number; // $/día de pendiente
  bestWeekday: string;
  weakestWeekday: string;
  anomalies: Array<{ dateIso: string; label: string; amount: number; zScore: number; type: 'PICO' | 'CAIDA' }>;
  modelConfidence: number; // 0 - 95%
}

export interface StockReorderPrediction {
  sku: string;
  name: string;
  stock: number;
  weightedDailyVelocity: number;
  daysRemaining: number;
  suggestedOrderQty: number;
  estimatedOrderCost: number;
  urgency: 'CRITICO' | 'PRONTO' | 'SALUDABLE';
}

const sigmoid = (z: number): number => 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, z))));
const relu = (x: number): number => (x > 0 ? x : 0);
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

/**
 * Red Neuronal Feed-Forward (4 -> 4 ReLU -> 1 Sigmoid) calibrada para riesgo de abandono comercial.
 * Cada neurona oculta captura un patrón de comportamiento distinto:
 *   h0: Silencio prolongado frente a la frecuencia histórica del cliente
 *   h1: Contracción del ticket promedio combinada con inactividad
 *   h2: Fricción crediticia (mora/saldo pendiente + baja recompra)
 *   h3: Baja recurrencia estructural
 */
function runChurnNeuralNetwork(x: [number, number, number, number]): number {
  // Pesos capa oculta W1 (4 neuronas x 4 entradas) y sesgos b1
  const W1: [number, number, number, number][] = [
    [1.85, 0.25, 0.35, 0.15], // h0: inactividad dominante
    [0.75, 1.35, 0.40, 0.10], // h1: caída de ticket + enfriamiento
    [0.50, 0.20, 0.55, 1.30], // h2: fricción crediticia
    [0.45, 0.35, 1.25, 0.20], // h3: pérdida de hábito de compra
  ];
  const b1 = [-0.45, -0.35, -0.30, -0.35];

  const hidden = W1.map((weights, idx) => {
    const sum = weights[0] * x[0] + weights[1] * x[1] + weights[2] * x[2] + weights[3] * x[3] + b1[idx];
    return relu(sum);
  });

  // Pesos capa de salida W2 y sesgo b2
  const W2 = [1.75, 1.05, 0.90, 0.85];
  const b2 = -2.15;

  const zOut = hidden[0] * W2[0] + hidden[1] * W2[1] + hidden[2] * W2[2] + hidden[3] * W2[3] + b2;
  return Number((sigmoid(zOut) * 100).toFixed(1));
}

export function computeCustomerChurnScores(sales: any[]): NeuralChurnPrediction[] {
  const now = Date.now();
  const byCustomer = new Map<
    string,
    { dates: number[]; amounts: number[]; pendingCredit: number }
  >();

  for (const s of sales || []) {
    const name = String(s.customer_name || s.customer || '').trim();
    if (!name || name.toLowerCase() === 'consumidor final' || name.toLowerCase() === 'cliente particular') {
      continue;
    }
    const status = String(s.status || '').toUpperCase();
    if (status.includes('ANUL') || status.includes('CANCEL')) continue;
    const ts = new Date(s.created_at || s.timestamp || 0).getTime();
    if (!ts || isNaN(ts)) continue;
    const total = Number(s.total || 0);
    const entry = byCustomer.get(name) || { dates: [], amounts: [], pendingCredit: 0 };
    entry.dates.push(ts);
    entry.amounts.push(total);
    if (status === 'PENDIENTE') {
      entry.pendingCredit += total;
    }
    byCustomer.set(name, entry);
  }

  const results: NeuralChurnPrediction[] = [];

  for (const [customerName, data] of byCustomer.entries()) {
    const paired = data.dates
      .map((t, i) => ({ t, a: data.amounts[i] }))
      .sort((a, b) => a.t - b.t);

    const purchaseCount = paired.length;
    const totalSpent = paired.reduce((s, p) => s + p.a, 0);
    const lastTs = paired[paired.length - 1].t;
    const daysSinceLast = Math.max(0, (now - lastTs) / 86400000);

    let avgFrequencyDays = 30;
    if (purchaseCount >= 2) {
      const spanDays = Math.max(1, (lastTs - paired[0].t) / 86400000);
      avgFrequencyDays = Math.max(3, spanDays / (purchaseCount - 1));
    }

    // Feature 1: Inactividad normalizada (0..1, satura en 3x la frecuencia)
    const inactivityRatio = clamp01(daysSinceLast / (avgFrequencyDays * 3));

    // Feature 2: Caída del último ticket vs promedio histórico
    const avgTicket = totalSpent / Math.max(1, purchaseCount);
    const lastTicket = paired[paired.length - 1].a;
    const ticketDropRatio =
      purchaseCount >= 2 && avgTicket > 0
        ? clamp01((avgTicket - lastTicket) / avgTicket)
        : 0.15;

    // Feature 3: Penalización de baja recurrencia reciente (compras en últimos 45d)
    const recentCount = paired.filter((p) => (now - p.t) / 86400000 <= 45).length;
    const recencyPenalty = clamp01(1 - recentCount / 3);

    // Feature 4: Exposición crediticia pendiente
    const creditExposure = clamp01(data.pendingCredit / Math.max(100, totalSpent));

    const churnProbability = runChurnNeuralNetwork([
      inactivityRatio,
      ticketDropRatio,
      recencyPenalty,
      creditExposure,
    ]);

    const riskLevel: NeuralChurnPrediction['riskLevel'] =
      churnProbability >= 68 ? 'CRITICO' : churnProbability >= 45 ? 'ALERTA' : 'ESTABLE';

    let dominantReason = 'Comportamiento de compra saludable';
    if (inactivityRatio >= 0.55) {
      dominantReason = `${Math.round(daysSinceLast)} días sin comprar (su ritmo normal es cada ${Math.round(avgFrequencyDays)}d)`;
    } else if (creditExposure >= 0.45) {
      dominantReason = 'Saldo pendiente en crédito podría estar frenando recompras';
    } else if (ticketDropRatio >= 0.45) {
      dominantReason = 'Reducción notable en el monto promedio de compra reciente';
    } else if (recencyPenalty >= 0.65) {
      dominantReason = 'Poca frecuencia de visitas en los últimos 45 días';
    }

    results.push({
      customerName,
      churnProbability,
      riskLevel,
      totalSpent: Number(totalSpent.toFixed(2)),
      purchaseCount,
      daysSinceLast: Number(daysSinceLast.toFixed(1)),
      avgFrequencyDays: Number(avgFrequencyDays.toFixed(1)),
      dominantReason,
      features: {
        inactivityRatio: Number(inactivityRatio.toFixed(2)),
        ticketDropRatio: Number(ticketDropRatio.toFixed(2)),
        recencyPenalty: Number(recencyPenalty.toFixed(2)),
        creditExposure: Number(creditExposure.toFixed(2)),
      },
    });
  }

  return results.sort((a, b) => b.churnProbability - a.churnProbability);
}

const WEEKDAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

export function computeSalesForecast(sales: any[], historyDays = 21): SalesForecastResult {
  const now = new Date();
  now.setHours(12, 0, 0, 0);

  // Agrupar ventas diarias de los últimos 90 días
  const dailyTotals = new Map<string, number>();
  for (const s of sales || []) {
    const status = String(s.status || '').toUpperCase();
    if (status.includes('ANUL') || status.includes('CANCEL')) continue;
    const raw = s.created_at || s.timestamp;
    if (!raw) continue;
    const d = new Date(raw);
    if (isNaN(d.getTime())) continue;
    const iso = d.toISOString().slice(0, 10);
    dailyTotals.set(iso, (dailyTotals.get(iso) || 0) + (Number(s.total) || 0));
  }

  // Construir ventana de 60 días para aprender estacionalidad semanal y tendencia OLS
  const learnDays = 60;
  const weekdaySums = [0, 0, 0, 0, 0, 0, 0];
  const weekdayCounts = [0, 0, 0, 0, 0, 0, 0];
  const trainingPoints: { idx: number; iso: string; amount: number; dow: number }[] = [];

  for (let i = learnDays - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const iso = d.toISOString().slice(0, 10);
    const amt = Number((dailyTotals.get(iso) || 0).toFixed(2));
    const dow = d.getDay();
    weekdaySums[dow] += amt;
    weekdayCounts[dow] += 1;
    trainingPoints.push({ idx: learnDays - 1 - i, iso, amount: amt, dow });
  }

  const activeDays = trainingPoints.filter((p) => p.amount > 0);
  const overallMean =
    trainingPoints.reduce((s, p) => s + p.amount, 0) / Math.max(1, trainingPoints.length);

  // Índices de estacionalidad por día de la semana (suavizados para evitar ceros extremos)
  const weekdayAvg = weekdaySums.map((sum, dow) => sum / Math.max(1, weekdayCounts[dow]));
  const seasonalFactor = weekdayAvg.map((avg) =>
    overallMean > 0 ? Math.max(0.25, Math.min(2.2, avg / overallMean)) : 1
  );

  // Mejor y peor día hábil (Lunes a Sábado)
  let bestDow = 1;
  let weakDow = 1;
  for (let dow = 1; dow <= 6; dow++) {
    if (weekdayAvg[dow] > weekdayAvg[bestDow]) bestDow = dow;
    if (weekdayAvg[dow] < weekdayAvg[weakDow]) weakDow = dow;
  }

  // Regresión lineal simple (OLS) para pendiente diaria
  const n = trainingPoints.length;
  const meanX = (n - 1) / 2;
  let num = 0;
  let den = 0;
  for (const p of trainingPoints) {
    num += (p.idx - meanX) * (p.amount - overallMean);
    den += (p.idx - meanX) * (p.idx - meanX);
  }
  const slope = den > 0 ? num / den : 0;
  const intercept = overallMean - slope * meanX;

  // Desviación estándar de días con venta para detector de anomalías Z-Score
  const activeMean = activeDays.reduce((s, p) => s + p.amount, 0) / Math.max(1, activeDays.length);
  const variance =
    activeDays.reduce((s, p) => s + Math.pow(p.amount - activeMean, 2), 0) /
    Math.max(1, activeDays.length);
  const stdDev = Math.sqrt(variance);

  const anomalies: SalesForecastResult['anomalies'] = [];
  const series: ForecastDayPoint[] = [];

  // Últimos `historyDays` reales
  const sliceHist = trainingPoints.slice(-historyDays);
  for (const p of sliceHist) {
    const z = stdDev > 1 && p.amount > 0 ? (p.amount - activeMean) / stdDev : 0;
    const isAnomaly = Math.abs(z) >= 1.65 && activeDays.length >= 5;
    const anomalyType: 'PICO' | 'CAIDA' | undefined = isAnomaly
      ? z > 0
        ? 'PICO'
        : 'CAIDA'
      : undefined;
    const label = `${p.iso.slice(8, 10)}/${p.iso.slice(5, 7)}`;
    if (isAnomaly && anomalyType) {
      anomalies.push({
        dateIso: p.iso,
        label,
        amount: p.amount,
        zScore: Number(z.toFixed(2)),
        type: anomalyType,
      });
    }
    series.push({
      dateIso: p.iso,
      label,
      actual: p.amount,
      isForecast: false,
      isAnomaly,
      anomalyType,
    });
  }

  // Pronóstico próximos 30 días (mostramos 7 días en la serie gráfica)
  let next7DaysTotal = 0;
  let next30DaysTotal = 0;
  for (let step = 1; step <= 30; step++) {
    const d = new Date(now);
    d.setDate(d.getDate() + step);
    const iso = d.toISOString().slice(0, 10);
    const dow = d.getDay();
    const baseTrend = Math.max(overallMean * 0.5, intercept + slope * (n - 1 + step));
    const pred = Number(Math.max(0, baseTrend * seasonalFactor[dow]).toFixed(2));
    next30DaysTotal += pred;
    if (step <= 7) {
      next7DaysTotal += pred;
      series.push({
        dateIso: iso,
        label: `${iso.slice(8, 10)}/${iso.slice(5, 7)}`,
        forecast: pred,
        isForecast: true,
      });
    }
  }

  const modelConfidence = Math.min(92, Math.round(35 + Math.min(activeDays.length, 45) * 1.25));

  return {
    series,
    next7DaysTotal: Number(next7DaysTotal.toFixed(2)),
    next30DaysTotal: Number(next30DaysTotal.toFixed(2)),
    dailyTrendSlope: Number(slope.toFixed(2)),
    bestWeekday: WEEKDAY_NAMES[bestDow],
    weakestWeekday: WEEKDAY_NAMES[weakDow],
    anomalies: anomalies.slice(-6).reverse(),
    modelConfidence,
  };
}

export function computeStockReorderPredictions(
  inventory: any[],
  stockMap: Record<string, number>,
  sales: any[],
  saleItems: any[]
): StockReorderPrediction[] {
  const now = Date.now();
  const saleDateById = new Map<string, number>();
  for (const s of sales || []) {
    const status = String(s.status || '').toUpperCase();
    if (status.includes('ANUL') || status.includes('CANCEL')) continue;
    const t = new Date(s.created_at || s.timestamp || 0).getTime();
    if (t) saleDateById.set(s.id, t);
  }

  const sold14 = new Map<string, number>();
  const sold30 = new Map<string, number>();

  for (const item of saleItems || []) {
    const t = saleDateById.get(item.sale_id);
    if (!t) continue;
    const ageDays = (now - t) / 86400000;
    const sku = item.sku || item.product_sku;
    const qty = Number(item.quantity || 0);
    if (!sku || qty <= 0) continue;
    if (ageDays <= 30) sold30.set(sku, (sold30.get(sku) || 0) + qty);
    if (ageDays <= 14) sold14.set(sku, (sold14.get(sku) || 0) + qty);
  }

  const list: StockReorderPrediction[] = [];
  for (const prod of inventory || []) {
    if (prod.is_service) continue;
    const sku = prod.sku;
    if (!sku) continue;
    const stock = Number(stockMap[sku] ?? prod.stock ?? 0);
    const v14 = (sold14.get(sku) || 0) / 14;
    const v30 = (sold30.get(sku) || 0) / 30;
    // Velocidad exponencialmente ponderada (65% tendencia reciente 14d + 35% 30d)
    const weightedDailyVelocity = Number((v14 * 0.65 + v30 * 0.35).toFixed(3));
    if (weightedDailyVelocity <= 0 && stock > 5) continue;

    const daysRemaining = weightedDailyVelocity > 0 ? stock / weightedDailyVelocity : Infinity;
    // Cobertura objetivo: 30 días de venta + margen de seguridad 20%
    const targetStock = Math.ceil(weightedDailyVelocity * 36);
    const suggestedOrderQty = Math.max(0, Math.ceil(targetStock - stock));
    const unitCost = Number(prod.cost || 0) > 0 ? Number(prod.cost) : Number(prod.price || 0) * 0.65;
    const estimatedOrderCost = Number((suggestedOrderQty * unitCost).toFixed(2));
    const urgency: StockReorderPrediction['urgency'] =
      daysRemaining < 10 || (stock <= 0 && weightedDailyVelocity > 0)
        ? 'CRITICO'
        : daysRemaining < 20
        ? 'PRONTO'
        : 'SALUDABLE';

    list.push({
      sku,
      name: prod.name || sku,
      stock: Number(stock.toFixed(2)),
      weightedDailyVelocity,
      daysRemaining: isFinite(daysRemaining) ? Number(daysRemaining.toFixed(1)) : 999,
      suggestedOrderQty,
      estimatedOrderCost,
      urgency,
    });
  }

  return list
    .sort((a, b) => a.daysRemaining - b.daysRemaining)
    .slice(0, 30);
}

/* ============================================================================
 * NUEVOS MÓDULOS NEURONALES / ANALÍTICOS (NIVEL 1 AMPLIADO)
 * ============================================================================ */

export interface CreditDefaultRiskPrediction {
  customerName: string;
  defaultRiskPct: number; // 0 - 100%
  riskLevel: 'ALTO' | 'MEDIO' | 'BAJO';
  openInvoices: number;
  overdueInvoices: number;
  totalPending: number;
  creditLimit: number;
  utilizationPct: number;
  reason: string;
}

export function computeCreditDefaultRiskScores(
  sales: any[],
  customers: any[] = []
): CreditDefaultRiskPrediction[] {
  const now = Date.now();
  const custMap = new Map<string, any>();
  for (const c of customers || []) {
    if (c?.name) custMap.set(String(c.name).trim().toLowerCase(), c);
  }

  const byCust = new Map<string, { open: number; overdue: number; pendingAmt: number; maxAge: number }>();

  for (const s of sales || []) {
    const st = String(s.status || '').toUpperCase();
    if (st.includes('ANUL') || st.includes('CANCEL') || st === 'PAGADO') continue;
    const pm = String(s.payment_method || '').toLowerCase();
    if (!pm.includes('crédito') && !pm.includes('credito') && st !== 'PENDIENTE') continue;
    const name = String(s.customer_name || s.customer || '').trim();
    if (!name || name.toLowerCase() === 'consumidor final') continue;

    const cust = custMap.get(name.toLowerCase());
    const termDays = Number(cust?.credit_days || 30);
    const ageDays = Math.max(0, (now - new Date(s.created_at || s.timestamp || 0).getTime()) / 86400000);
    const cur = byCust.get(name) || { open: 0, overdue: 0, pendingAmt: 0, maxAge: 0 };
    cur.open += 1;
    cur.pendingAmt += Number(s.total || 0);
    if (ageDays > termDays) cur.overdue += 1;
    if (ageDays > cur.maxAge) cur.maxAge = ageDays;
    byCust.set(name, cur);
  }

  const list: CreditDefaultRiskPrediction[] = [];
  for (const [customerName, d] of byCust.entries()) {
    const cust = custMap.get(customerName.toLowerCase());
    const limit = Number(cust?.credit_limit || 0);
    const termDays = Number(cust?.credit_days || 30);
    const utilizationPct = limit > 0 ? Math.min(200, (d.pendingAmt / limit) * 100) : d.pendingAmt > 0 ? 100 : 0;

    // Red neuronal compacta (3 entradas -> sigmoide) para probabilidad de mora
    const fOverdue = clamp01(d.overdue / Math.max(1, d.open));
    const fAge = clamp01(d.maxAge / (termDays * 2));
    const fUtil = clamp01(utilizationPct / 120);
    const z = 2.4 * fOverdue + 1.9 * fAge + 1.2 * fUtil - 2.2;
    const defaultRiskPct = Number((sigmoid(z) * 100).toFixed(1));
    const riskLevel: CreditDefaultRiskPrediction['riskLevel'] =
      defaultRiskPct >= 65 ? 'ALTO' : defaultRiskPct >= 38 ? 'MEDIO' : 'BAJO';

    let reason = 'Cartera dentro del plazo acordado';
    if (d.overdue > 0) {
      reason = `${d.overdue} factura(s) vencida(s), antigüedad máx. ${Math.round(d.maxAge)} días`;
    } else if (utilizationPct >= 85 && limit > 0) {
      reason = `Uso de cupo en ${utilizationPct.toFixed(0)}% (cerca del límite)`;
    }

    list.push({
      customerName,
      defaultRiskPct,
      riskLevel,
      openInvoices: d.open,
      overdueInvoices: d.overdue,
      totalPending: Number(d.pendingAmt.toFixed(2)),
      creditLimit: limit,
      utilizationPct: Number(utilizationPct.toFixed(1)),
      reason,
    });
  }

  return list.sort((a, b) => b.defaultRiskPct - a.defaultRiskPct);
}

export interface AbcProductItem {
  sku: string;
  name: string;
  revenue: number;
  estProfit: number;
  qty: number;
  cumulativeSharePct: number;
  categoryAbc: 'A' | 'B' | 'C';
}

export function computeAbcClassification(
  sales: any[],
  saleItems: any[],
  inventory: any[]
): { items: AbcProductItem[]; countA: number; countB: number; countC: number } {
  const validIds = new Set(
    (sales || [])
      .filter((s) => {
        const st = String(s.status || '').toUpperCase();
        return !st.includes('ANUL') && !st.includes('CANCEL');
      })
      .map((s) => s.id)
  );
  const costMap = new Map<string, number>();
  for (const p of inventory || []) {
    if (p?.sku) costMap.set(p.sku, Number(p.cost || 0) > 0 ? Number(p.cost) : Number(p.price || 0) * 0.65);
  }

  const agg = new Map<string, { sku: string; name: string; revenue: number; estProfit: number; qty: number }>();
  for (const it of saleItems || []) {
    if (!validIds.has(it.sale_id)) continue;
    const sku = it.sku || it.product_sku || 'S/N';
    const qty = Number(it.quantity || 0);
    const price = Number(it.price || it.unit_price || 0);
    const rev = Number(it.subtotal || 0) > 0 ? Number(it.subtotal) : qty * price;
    const cost = (costMap.get(sku) ?? price * 0.65) * qty;
    const cur = agg.get(sku) || { sku, name: it.name || it.product_name || sku, revenue: 0, estProfit: 0, qty: 0 };
    cur.revenue += rev;
    cur.estProfit += Math.max(0, rev - cost);
    cur.qty += qty;
    agg.set(sku, cur);
  }

  const sorted = Array.from(agg.values()).sort((a, b) => b.revenue - a.revenue);
  const totalRev = sorted.reduce((s, x) => s + x.revenue, 0);
  let running = 0;
  let countA = 0;
  let countB = 0;
  let countC = 0;

  const items: AbcProductItem[] = sorted.map((x) => {
    running += x.revenue;
    const cumPct = totalRev > 0 ? (running / totalRev) * 100 : 100;
    const cat: 'A' | 'B' | 'C' = cumPct <= 80 ? 'A' : cumPct <= 95 ? 'B' : 'C';
    if (cat === 'A') countA++;
    else if (cat === 'B') countB++;
    else countC++;
    return {
      sku: x.sku,
      name: x.name,
      revenue: Number(x.revenue.toFixed(2)),
      estProfit: Number(x.estProfit.toFixed(2)),
      qty: Number(x.qty.toFixed(2)),
      cumulativeSharePct: Number(cumPct.toFixed(1)),
      categoryAbc: cat,
    };
  });

  return { items: items.slice(0, 25), countA, countB, countC };
}

export interface PeakSlotRow {
  day: string;
  morning: number; // 06-11
  midday: number;  // 11-14
  afternoon: number; // 14-18
  evening: number; // 18-23
  total: number;
}

export function computePeakHoursHeatmap(sales: any[]): PeakSlotRow[] {
  const days = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
  const rows: PeakSlotRow[] = days.map((day) => ({
    day,
    morning: 0,
    midday: 0,
    afternoon: 0,
    evening: 0,
    total: 0,
  }));

  for (const s of sales || []) {
    const st = String(s.status || '').toUpperCase();
    if (st.includes('ANUL') || st.includes('CANCEL')) continue;
    const raw = s.created_at || s.timestamp;
    if (!raw) continue;
    const d = new Date(raw);
    if (isNaN(d.getTime())) continue;
    const dowIdx = (d.getDay() + 6) % 7; // Lunes = 0 ... Domingo = 6
    const hr = d.getHours();
    const amt = Number(s.total || 0);
    const row = rows[dowIdx];
    if (hr < 11) row.morning += amt;
    else if (hr < 14) row.midday += amt;
    else if (hr < 18) row.afternoon += amt;
    else row.evening += amt;
    row.total += amt;
  }

  return rows.map((r) => ({
    ...r,
    morning: Number(r.morning.toFixed(2)),
    midday: Number(r.midday.toFixed(2)),
    afternoon: Number(r.afternoon.toFixed(2)),
    evening: Number(r.evening.toFixed(2)),
    total: Number(r.total.toFixed(2)),
  }));
}
