'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Calendar,
  Download,
  FileCheck2,
  Package,
  RefreshCw,
  ShoppingBag,
  Truck,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useRouter } from 'next/navigation';
import { supabase } from '@/supabase/client';
import { fetchAllSupabaseRows } from '@/lib/supabase-pagination';
import { loadUnifiedHrEmployees, type HrEmployeeRecord } from '@/lib/hr-sv-2026';

type PeriodKey = 'today' | 'week' | 'month';
type ChartGranularity = 'monthly' | 'weekly';

interface ExecutiveGlassDashboardProps {
  userName: string;
  userRoleLabel: string;
  inventoryList: any[];
  stockMap: Record<string, Record<string, number>>;
  expiringDteCount: number;
  bmsPendingCount: number;
  operatingDateLabel?: string | null;
}

interface RawSale {
  id: string;
  total: number;
  status?: string | null;
  customer_name?: string | null;
  payment_method?: string | null;
  created_at: string;
}

interface RawPurchase {
  id: string;
  total?: number | null;
  amount?: number | null;
  created_at?: string | null;
  date?: string | null;
}

interface RawTransfer {
  id: string;
  estado?: string | null;
  created_at?: string | null;
}

function useAnimatedNumber(target: number, durationMs = 700): number {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    const safeTarget = Number.isFinite(target) ? target : 0;
    const startVal = display;
    const diff = safeTarget - startVal;
    if (Math.abs(diff) < 0.001) {
      setDisplay(safeTarget);
      return;
    }

    let rafId = 0;
    const startTime = performance.now();
    const step = (now: number) => {
      const progress = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(startVal + diff * eased);
      if (progress < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        setDisplay(safeTarget);
      }
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, durationMs]);

  return display;
}

function AnimatedMetricValue({
  value,
  currency = false,
  decimals = 0,
}: {
  value: number;
  currency?: boolean;
  decimals?: number;
}) {
  const animated = useAnimatedNumber(value);
  const formatted = animated.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return (
    <span className="tabular-nums">
      {currency ? `$${formatted}` : formatted}
    </span>
  );
}

function pctChange(current: number, previous: number): number | null {
  if (previous <= 0 && current <= 0) return 0;
  if (previous <= 0) return 100;
  return Number((((current - previous) / previous) * 100).toFixed(1));
}

export function ExecutiveGlassDashboard({
  userName,
  userRoleLabel,
  inventoryList,
  stockMap,
  expiringDteCount,
  bmsPendingCount,
  operatingDateLabel,
}: ExecutiveGlassDashboardProps) {
  const router = useRouter();
  const [period, setPeriod] = useState<PeriodKey>('month');
  const [granularity, setGranularity] = useState<ChartGranularity>('monthly');
  const [loading, setLoading] = useState(true);

  const [sales, setSales] = useState<RawSale[]>([]);
  const [purchases, setPurchases] = useState<RawPurchase[]>([]);
  const [transfers, setTransfers] = useState<RawTransfer[]>([]);
  const [customersCount, setCustomersCount] = useState(0);
  const [employees, setEmployees] = useState<HrEmployeeRecord[]>([]);
  const [contingencyPending, setContingencyPending] = useState(0);
  const [activeDriversMap, setActiveDriversMap] = useState<Record<string, string>>({});

  const loadLiveTelemetry = useCallback(async () => {
    setLoading(true);
    try {
      const safe = async <T,>(fn: () => Promise<T>, fallback: T): Promise<T> => {
        try {
          return await fn();
        } catch {
          return fallback;
        }
      };

      const [
        salesRows,
        purchaseRows,
        transferRows,
        custCountRes,
        empRows,
        cfgRes,
      ] = await Promise.all([
        safe(
          () =>
            fetchAllSupabaseRows<RawSale>(
              'sales',
              'id, total, status, customer_name, payment_method, created_at',
              { orderBy: 'created_at', ascending: false, maxPages: 12 }
            ),
          []
        ),
        safe(
          () =>
            fetchAllSupabaseRows<RawPurchase>(
              'purchases',
              'id, total, created_at, date',
              { orderBy: 'created_at', ascending: false, maxPages: 8 }
            ),
          []
        ),
        safe(
          () =>
            fetchAllSupabaseRows<RawTransfer>(
              'traslados_circuito',
              'id, estado, created_at',
              { orderBy: 'created_at', ascending: false, maxPages: 5 }
            ),
          []
        ),
        safe(async () => {
          const { count } = await supabase
            .from('customers')
            .select('id', { count: 'exact', head: true });
          return count || 0;
        }, 0),
        safe(() => loadUnifiedHrEmployees(), []),
        safe(async () => {
          const { data } = await supabase
            .from('system_config')
            .select('key, value')
            .in('key', ['dte_contingency_sessions', 'erp_moto_routes_state']);
          return data || [];
        }, [] as Array<{ key: string; value: any }>),
      ]);

      setSales(salesRows);
      setPurchases(purchaseRows);
      setTransfers(transferRows);
      setCustomersCount(custCountRes);
      setEmployees(empRows.filter((e) => e.status === 'ACTIVO'));

      const cfgMap = new Map<string, any>();
      cfgRes.forEach((r) => cfgMap.set(r.key, r.value));

      const contList = cfgMap.get('dte_contingency_sessions');
      if (Array.isArray(contList)) {
        const pending = contList.filter(
          (c: any) => !c?.closedAt && String(c?.status || '').toUpperCase() !== 'TRANSMITIDO'
        ).length;
        setContingencyPending(pending);
      } else {
        setContingencyPending(0);
      }

      const motoState = cfgMap.get('erp_moto_routes_state');
      const driverStatus: Record<string, string> = {};
      if (Array.isArray(motoState?.units)) {
        motoState.units.forEach((u: any) => {
          const key = String(u?.driverEmail || u?.name || '').trim().toLowerCase();
          if (key && u?.liveStatus) {
            driverStatus[key] = String(u.liveStatus);
          }
        });
      }
      setActiveDriversMap(driverStatus);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLiveTelemetry();
  }, [loadLiveTelemetry]);

  // Suscripción en tiempo real ligera (actualiza el Monitor Operativo al entrar ventas o traslados)
  useEffect(() => {
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleReload = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        void loadLiveTelemetry();
      }, 1500);
    };

    const channel = supabase
      .channel('exec-glass-live-telemetry')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sales' }, scheduleReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'traslados_circuito' }, scheduleReload)
      .subscribe();

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      void supabase.removeChannel(channel);
    };
  }, [loadLiveTelemetry]);

  // Inventario crítico real (reutiliza los datos ya cargados en page.tsx)
  const stockAlerts = useMemo(() => {
    let lowCount = 0;
    let outCount = 0;
    for (const prod of inventoryList || []) {
      const sku = prod?.sku;
      if (!sku) continue;
      const whStocks = stockMap[sku] || {};
      const totalQty = Object.values(whStocks).reduce((a, b) => a + (Number(b) || 0), 0);
      const minStock = Number(prod?.min_stock) > 0 ? Number(prod.min_stock) : 5;
      if (totalQty <= 0) outCount += 1;
      else if (totalQty <= minStock) lowCount += 1;
    }
    return { lowCount, outCount, total: lowCount + outCount };
  }, [inventoryList, stockMap]);

  const validSales = useMemo(
    () => sales.filter((s) => !String(s.status || '').toUpperCase().includes('ANUL')),
    [sales]
  );

  // Cálculo de períodos actual vs anterior
  const metrics = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let currentStart: Date;
    let prevStart: Date;
    let prevEnd: Date;

    if (period === 'today') {
      currentStart = startOfToday;
      prevStart = new Date(startOfToday.getTime() - 86400000);
      prevEnd = startOfToday;
    } else if (period === 'week') {
      currentStart = new Date(startOfToday.getTime() - 6 * 86400000);
      prevStart = new Date(currentStart.getTime() - 7 * 86400000);
      prevEnd = currentStart;
    } else {
      currentStart = new Date(now.getFullYear(), now.getMonth(), 1);
      prevStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      prevEnd = currentStart;
    }

    const currSales = validSales.filter((s) => new Date(s.created_at) >= currentStart);
    const prevSales = validSales.filter((s) => {
      const d = new Date(s.created_at);
      return d >= prevStart && d < prevEnd;
    });

    const currSalesTotal = currSales.reduce((acc, s) => acc + (Number(s.total) || 0), 0);
    const prevSalesTotal = prevSales.reduce((acc, s) => acc + (Number(s.total) || 0), 0);

    const uniqueCustomersCurrent = new Set(
      currSales.map((s) => String(s.customer_name || '').trim().toLowerCase()).filter(Boolean)
    ).size;
    const uniqueCustomersPrev = new Set(
      prevSales.map((s) => String(s.customer_name || '').trim().toLowerCase()).filter(Boolean)
    ).size;

    const todaySales = validSales.filter((s) => new Date(s.created_at) >= startOfToday);
    const todayTotal = todaySales.reduce((acc, s) => acc + (Number(s.total) || 0), 0);

    const pendingTransfersCount = transfers.filter(
      (t) => String(t.estado || '').toUpperCase() === 'PENDIENTE'
    ).length;

    const criticalAlertsTotal =
      stockAlerts.outCount + expiringDteCount + contingencyPending + pendingTransfersCount;

    const periodLabel =
      period === 'today' ? 'vs. ayer' : period === 'week' ? 'vs. 7 días ant.' : 'vs. mes anterior';

    return {
      currSalesTotal: Number(currSalesTotal.toFixed(2)),
      currSalesCount: currSales.length,
      salesDeltaPct: pctChange(currSalesTotal, prevSalesTotal),
      activeCustomersMetric: uniqueCustomersCurrent > 0 ? uniqueCustomersCurrent : customersCount,
      customersDeltaPct: pctChange(uniqueCustomersCurrent, uniqueCustomersPrev),
      criticalAlertsTotal,
      pendingTransfersCount,
      todayTotal: Number(todayTotal.toFixed(2)),
      todayCount: todaySales.length,
      periodLabel,
    };
  }, [validSales, period, transfers, stockAlerts.outCount, expiringDteCount, contingencyPending, customersCount]);

  // Serie para el pulso de hoy (Monitor Operativo en Vivo - panel derecho oscuro)
  const livePulseSeries = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const buckets: Array<{ label: string; valor: number }> = [];
    const todayRows = validSales.filter((s) => new Date(s.created_at) >= startOfToday);

    if (todayRows.length > 0) {
      for (let h = 7; h <= 20; h += 2) {
        const total = todayRows
          .filter((s) => {
            const hr = new Date(s.created_at).getHours();
            return hr >= h && hr < h + 2;
          })
          .reduce((acc, s) => acc + (Number(s.total) || 0), 0);
        buckets.push({ label: `${h}h`, valor: Number(total.toFixed(2)) });
      }
    } else {
      // Si hoy aún no hay ventas, mostrar pulso de los últimos 7 días reales
      for (let i = 6; i >= 0; i--) {
        const d = new Date(startOfToday.getTime() - i * 86400000);
        const key = d.toISOString().slice(0, 10);
        const total = validSales
          .filter((s) => String(s.created_at || '').startsWith(key))
          .reduce((acc, s) => acc + (Number(s.total) || 0), 0);
        buckets.push({
          label: d.toLocaleDateString('es-SV', { weekday: 'short' }),
          valor: Number(total.toFixed(2)),
        });
      }
    }
    return buckets;
  }, [validSales]);

  // Gráfica inferior izquierda: Resumen Operativo (Mensual / Semanal)
  const insightsSeries = useMemo(() => {
    const now = new Date();
    if (granularity === 'weekly') {
      const days: Array<{ label: string; ventas: number; compras: number }> = [];
      for (let i = 6; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
        const key = d.toISOString().slice(0, 10);
        const vTotal = validSales
          .filter((s) => String(s.created_at || '').startsWith(key))
          .reduce((acc, s) => acc + (Number(s.total) || 0), 0);
        const cTotal = purchases
          .filter((p) => String(p.created_at || p.date || '').startsWith(key))
          .reduce((acc, p) => acc + (Number(p.total ?? p.amount) || 0), 0);
        days.push({
          label: d.toLocaleDateString('es-SV', { weekday: 'short' }),
          ventas: Number(vTotal.toFixed(2)),
          compras: Number(cTotal.toFixed(2)),
        });
      }
      return days;
    }

    const months: Array<{ label: string; ventas: number; compras: number }> = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const prefix = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const vTotal = validSales
        .filter((s) => String(s.created_at || '').startsWith(prefix))
        .reduce((acc, s) => acc + (Number(s.total) || 0), 0);
      const cTotal = purchases
        .filter((p) => String(p.created_at || p.date || '').startsWith(prefix))
        .reduce((acc, p) => acc + (Number(p.total ?? p.amount) || 0), 0);
      months.push({
        label: d.toLocaleDateString('es-SV', { month: 'short' }),
        ventas: Number(vTotal.toFixed(2)),
        compras: Number(cTotal.toFixed(2)),
      });
    }
    return months;
  }, [validSales, purchases, granularity]);

  // Exportar CSV del período actual
  const handleDownloadReport = () => {
    const lines = [
      'Indicador,Valor',
      `Periodo,${period === 'today' ? 'Hoy' : period === 'week' ? 'Ultimos 7 dias' : 'Este Mes'}`,
      `Ventas del Periodo (USD),${metrics.currSalesTotal.toFixed(2)}`,
      `Documentos Emitidos,${metrics.currSalesCount}`,
      `Clientes Activos,${metrics.activeCustomersMetric}`,
      `Alertas Criticas,${metrics.criticalAlertsTotal}`,
      `Traslados Pendientes,${metrics.pendingTransfersCount}`,
      `Productos Agotados,${stockAlerts.outCount}`,
      `Productos Stock Bajo,${stockAlerts.lowCount}`,
      '',
      'Serie,Ventas USD,Compras USD',
      ...insightsSeries.map((r) => `${r.label},${r.ventas.toFixed(2)},${r.compras.toFixed(2)}`),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `resumen_ejecutivo_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const displayFirstName = useMemo(() => {
    const cleaned = String(userName || 'Gerencia').trim();
    if (cleaned.includes('@')) {
      const part = cleaned.split('@')[0].replace(/[._-]+/g, ' ');
      return part.charAt(0).toUpperCase() + part.slice(1);
    }
    return cleaned.split(' ')[0] || 'Gerencia';
  }, [userName]);

  const featuredTeam = useMemo(() => employees.slice(0, 4), [employees]);

  return (
    <section className="exec-glass-shell rounded-3xl p-4 sm:p-6 mb-8 relative overflow-hidden">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* COLUMNA PRINCIPAL IZQUIERDA (8/12) */}
        <div className="xl:col-span-8 flex flex-col gap-5">
          {/* Fila de bienvenida editorial + filtro período + exportar */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-white/75 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-700/60 text-[11px] font-semibold text-slate-600 dark:text-slate-300 shadow-sm">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span>
                  {bmsPendingCount > 0
                    ? `${bmsPendingCount} tarea(s) operativa(s) en curso`
                    : 'Operación diaria al día'}
                </span>
                {operatingDateLabel && (
                  <span className="hidden sm:inline text-slate-400">· {operatingDateLabel}</span>
                )}
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight pt-1">
                Bienvenido de nuevo,{' '}
                <span className="exec-editorial-name font-semibold block sm:inline">
                  {displayFirstName}
                </span>
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center p-1 rounded-full bg-white/80 dark:bg-slate-900/75 border border-slate-200/80 dark:border-slate-700/60 shadow-sm">
                {(
                  [
                    { id: 'today', label: 'Hoy' },
                    { id: 'week', label: '7 Días' },
                    { id: 'month', label: 'Este Mes' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPeriod(opt.id)}
                    className={`px-3 py-1 rounded-full text-[11px] font-bold transition-all ${
                      period === opt.id
                        ? 'bg-slate-900 text-white dark:bg-indigo-500 shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={handleDownloadReport}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/90 dark:bg-slate-900/80 hover:bg-white dark:hover:bg-slate-800 border border-slate-200/90 dark:border-slate-700/70 text-[11px] font-bold text-slate-800 dark:text-slate-100 shadow-sm transition-all"
              >
                <Download size={13} />
                <span>Descargar Reporte</span>
              </button>

              <button
                type="button"
                onClick={() => void loadLiveTelemetry()}
                title="Actualizar indicadores"
                className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-white/85 dark:bg-slate-900/75 border border-slate-200/80 dark:border-slate-700/60 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-all"
              >
                <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>

          {/* 3 Tarjetas KPI Glass con framer-motion */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {/* KPI 1: Ventas del período */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              whileHover={{ y: -4 }}
              onClick={() => router.push('/billing')}
              className="exec-glass-card rounded-2xl p-5 cursor-pointer transition-shadow hover:shadow-lg"
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <span className="w-7 h-7 rounded-xl bg-indigo-500/12 text-indigo-600 dark:text-indigo-300 flex items-center justify-center">
                    <ShoppingBag size={14} />
                  </span>
                  <span>Ventas del Período</span>
                </div>
                <Calendar size={13} className="text-slate-400" />
              </div>
              <div className="text-2xl sm:text-[26px] font-extrabold tracking-tight text-slate-900 dark:text-white leading-none">
                <AnimatedMetricValue value={metrics.currSalesTotal} currency decimals={2} />
              </div>
              <div className="mt-2.5 flex items-center gap-1.5 text-[11px] font-semibold">
                {metrics.salesDeltaPct !== null && metrics.salesDeltaPct >= 0 ? (
                  <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400">
                    <ArrowUpRight size={13} /> +{metrics.salesDeltaPct}%
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-0.5 text-rose-600 dark:text-rose-400">
                    <ArrowDownRight size={13} /> {metrics.salesDeltaPct}%
                  </span>
                )}
                <span className="text-slate-500 dark:text-slate-400 truncate">
                  {metrics.periodLabel} · {metrics.currSalesCount} doc.
                </span>
              </div>
            </motion.div>

            {/* KPI 2: Clientes Activos */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: 0.06 }}
              whileHover={{ y: -4 }}
              onClick={() => router.push('/directorio')}
              className="exec-glass-card rounded-2xl p-5 cursor-pointer transition-shadow hover:shadow-lg"
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <span className="w-7 h-7 rounded-xl bg-sky-500/12 text-sky-600 dark:text-sky-300 flex items-center justify-center">
                    <Users size={14} />
                  </span>
                  <span>Clientes Activos</span>
                </div>
              </div>
              <div className="text-2xl sm:text-[26px] font-extrabold tracking-tight text-slate-900 dark:text-white leading-none">
                <AnimatedMetricValue value={metrics.activeCustomersMetric} />
              </div>
              <div className="mt-2.5 flex items-center gap-1.5 text-[11px] font-semibold">
                {metrics.customersDeltaPct !== null && metrics.customersDeltaPct >= 0 ? (
                  <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400">
                    <ArrowUpRight size={13} /> +{metrics.customersDeltaPct}%
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-0.5 text-amber-600 dark:text-amber-400">
                    <ArrowDownRight size={13} /> {metrics.customersDeltaPct}%
                  </span>
                )}
                <span className="text-slate-500 dark:text-slate-400 truncate">
                  {customersCount} en directorio
                </span>
              </div>
            </motion.div>

            {/* KPI 3: Alertas Críticas */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: 0.12 }}
              whileHover={{ y: -4 }}
              onClick={() => router.push('/logistica')}
              className="exec-glass-card rounded-2xl p-5 cursor-pointer transition-shadow hover:shadow-lg"
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <span className="w-7 h-7 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                    <AlertTriangle size={14} />
                  </span>
                  <span>Alertas Críticas</span>
                </div>
              </div>
              <div className="text-2xl sm:text-[26px] font-extrabold tracking-tight text-slate-900 dark:text-white leading-none">
                <AnimatedMetricValue value={metrics.criticalAlertsTotal} />
              </div>
              <div className="mt-2.5 flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                <span className={stockAlerts.outCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}>
                  {stockAlerts.outCount} agotados
                </span>
                <span>· {metrics.pendingTransfersCount} traslados</span>
              </div>
            </motion.div>
          </div>

          {/* Fila inferior izquierda: Resumen Operativo + Flujo de Operaciones */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1">
            {/* Gráfica Resumen Operativo (7/12) */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.14 }}
              className="exec-glass-card rounded-2xl p-5 lg:col-span-7 flex flex-col justify-between"
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Resumen Operativo
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Comparativa real de ventas vs. compras
                  </p>
                </div>
                <div className="inline-flex items-center p-0.5 rounded-full bg-slate-200/70 dark:bg-slate-800/80 text-[10px] font-bold">
                  <button
                    type="button"
                    onClick={() => setGranularity('monthly')}
                    className={`px-2.5 py-1 rounded-full transition-all ${
                      granularity === 'monthly'
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    Mensual
                  </button>
                  <button
                    type="button"
                    onClick={() => setGranularity('weekly')}
                    className={`px-2.5 py-1 rounded-full transition-all ${
                      granularity === 'weekly'
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    Semanal
                  </button>
                </div>
              </div>

              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={insightsSeries} margin={{ top: 6, right: 6, left: -18, bottom: 0 }}>
                    <XAxis
                      dataKey="label"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 10, fill: '#64748b' }}
                    />
                    <YAxis
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 10, fill: '#64748b' }}
                      tickFormatter={(v) => `$${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`}
                    />
                    <Tooltip
                      formatter={(val: any, name: any) => [
                        `$${Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
                        name === 'ventas' ? 'Ventas' : 'Compras',
                      ]}
                      contentStyle={{
                        borderRadius: '12px',
                        border: '1px solid rgba(148,163,184,0.25)',
                        fontSize: '11px',
                      }}
                    />
                    <Bar dataKey="ventas" fill="#4f46e5" radius={[6, 6, 0, 0]} maxBarSize={24} />
                    <Bar dataKey="compras" fill="#38bdf8" radius={[6, 6, 0, 0]} maxBarSize={24} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </motion.div>

            {/* Tarjeta Flujo Operativo (5/12) */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.18 }}
              whileHover={{ y: -3 }}
              onClick={() => router.push('/accounting')}
              className="exec-glass-card rounded-2xl p-5 lg:col-span-5 flex flex-col justify-between cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Flujo de Documentos
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Operaciones procesadas en el período
                  </p>
                </div>
                <span className="w-7 h-7 rounded-full bg-indigo-500/12 text-indigo-600 dark:text-indigo-300 flex items-center justify-center">
                  <FileCheck2 size={14} />
                </span>
              </div>

              <div className="my-4 text-center">
                <div className="text-4xl sm:text-5xl font-black tracking-tight text-slate-900 dark:text-white">
                  <AnimatedMetricValue value={metrics.currSalesCount + transfers.length} />
                </div>
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-1">
                  {metrics.currSalesCount} facturas · {transfers.length} traslados totales
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-700/60 text-[11px]">
                <div className="flex flex-col">
                  <span className="text-slate-500 dark:text-slate-400">SKUs Activos</span>
                  <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                    {inventoryList.length.toLocaleString()}
                  </span>
                </div>
                <div className="flex flex-col text-right">
                  <span className="text-slate-500 dark:text-slate-400">Stock Bajo</span>
                  <span className="font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                    {stockAlerts.lowCount}
                  </span>
                </div>
              </div>
            </motion.div>
          </div>
        </div>

        {/* COLUMNA DERECHA (4/12): MONITOR OPERATIVO EN VIVO (OSCURO) + EQUIPO ACTIVO */}
        <div className="xl:col-span-4 flex flex-col gap-5">
          {/* Panel Oscuro Monitor Operativo en Vivo */}
          <motion.div
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.4, delay: 0.08 }}
            className="exec-live-monitor rounded-3xl p-5 text-white flex flex-col justify-between gap-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span className="text-xs font-bold tracking-wide text-slate-100">
                  Monitor Operativo
                </span>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-[10px] font-bold text-emerald-300">
                En Vivo
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
              <div className="min-w-0">
                <p className="text-sm font-bold text-white truncate">
                  Pulso Comercial · {userRoleLabel}
                </p>
                <p className="text-[11px] text-slate-300/80">
                  Hoy: ${metrics.todayTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ({metrics.todayCount} doc.)
                </p>
              </div>
              <Activity size={18} className="text-emerald-400 shrink-0" />
            </div>

            {/* Sparkline tipo pulso */}
            <div className="h-24 w-full rounded-2xl bg-slate-950/45 border border-white/10 px-2 pt-2">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={livePulseSeries} margin={{ top: 4, right: 4, left: 4, bottom: 0 }}>
                  <defs>
                    <linearGradient id="execLivePulseGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#34d399" stopOpacity={0.45} />
                      <stop offset="95%" stopColor="#34d399" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <Tooltip
                    formatter={(v: any) => [
                      `$${Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
                      'Ventas',
                    ]}
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: '1px solid rgba(148,163,184,0.25)',
                      borderRadius: '10px',
                      fontSize: '11px',
                      color: '#f8fafc',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="valor"
                    stroke="#34d399"
                    strokeWidth={2.2}
                    fill="url(#execLivePulseGrad)"
                    dot={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            {/* 4 Bloques de telemetría real */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-3">
                <p className="text-[10px] font-semibold text-slate-300/80 uppercase tracking-wider">
                  Ventas Hoy
                </p>
                <p className="text-lg font-extrabold text-emerald-300 tabular-nums mt-0.5">
                  <AnimatedMetricValue value={metrics.todayTotal} currency decimals={0} />
                </p>
              </div>
              <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-3">
                <p className="text-[10px] font-semibold text-slate-300/80 uppercase tracking-wider">
                  Traslados Pend.
                </p>
                <p className="text-lg font-extrabold text-sky-300 tabular-nums mt-0.5">
                  <AnimatedMetricValue value={metrics.pendingTransfersCount} />
                </p>
              </div>
              <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-3">
                <p className="text-[10px] font-semibold text-slate-300/80 uppercase tracking-wider">
                  Stock Crítico
                </p>
                <p className="text-lg font-extrabold text-amber-300 tabular-nums mt-0.5">
                  <AnimatedMetricValue value={stockAlerts.total} />
                </p>
              </div>
              <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-3">
                <p className="text-[10px] font-semibold text-slate-300/80 uppercase tracking-wider">
                  Contingencia DTE
                </p>
                <p className="text-lg font-extrabold text-indigo-200 tabular-nums mt-0.5">
                  <AnimatedMetricValue value={contingencyPending + expiringDteCount} />
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => router.push('/billing')}
              className="w-full py-2.5 px-4 rounded-xl bg-white/12 hover:bg-white/20 border border-white/15 text-xs font-bold text-white transition-all flex items-center justify-center gap-2"
            >
              <Package size={14} />
              <span>Ir a Facturación y POS</span>
            </button>
          </motion.div>

          {/* Tarjeta inferior derecha: Equipo Activo */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.2 }}
            className="exec-glass-card rounded-2xl p-4 flex-1 flex flex-col justify-between"
          >
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Equipo Activo</h3>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                  {employees.length} activos
                </span>
              </div>
              <button
                type="button"
                onClick={() => router.push('/rrhh')}
                className="text-[11px] font-bold text-indigo-600 dark:text-indigo-300 hover:underline flex items-center gap-0.5"
              >
                Ver todos <ArrowUpRight size={12} />
              </button>
            </div>

            <div className="space-y-2">
              {featuredTeam.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                  Registra colaboradores en Recursos Humanos para ver el equipo aquí.
                </p>
              ) : (
                featuredTeam.map((emp) => {
                  const initials = (emp.fullName || 'CO')
                    .split(' ')
                    .slice(0, 2)
                    .map((w) => w[0])
                    .join('')
                    .toUpperCase();
                  const driverState =
                    activeDriversMap[String(emp.email || '').toLowerCase()] ||
                    activeDriversMap[String(emp.fullName || '').toLowerCase()];
                  const statusLabel =
                    driverState === 'EN_RUTA'
                      ? 'En ruta'
                      : driverState === 'EN_DILIGENCIA'
                      ? 'Diligencia'
                      : 'Activo';
                  return (
                    <div
                      key={emp.id}
                      onClick={() => router.push('/rrhh')}
                      className="flex items-center justify-between gap-2.5 p-2 rounded-xl bg-white/65 dark:bg-slate-900/55 border border-slate-200/70 dark:border-slate-700/50 hover:border-indigo-400/50 cursor-pointer transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-black text-[11px] flex items-center justify-center shrink-0">
                          {initials}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {emp.fullName}
                          </p>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                            {emp.position || 'Colaborador'} · {emp.branchName || 'Principal'}
                          </p>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold shrink-0">
                        {driverState === 'EN_RUTA' ? (
                          <Truck size={10} />
                        ) : (
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        )}
                        {statusLabel}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
