'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Award,
  BarChart3,
  BrainCircuit,
  ChevronDown,
  ChevronUp,
  DollarSign,
  FileSpreadsheet,
  Filter,
  Loader2,
  Package,
  Printer,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
  UserCheck,
  Users,
  Zap,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import * as XLSX from 'xlsx';
import { supabase } from '@/supabase/client';
import { fetchAllSupabaseRows } from '@/lib/supabase-pagination';
import { useToast } from '@/hooks/use-toast';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { FocoVentaKPI } from '@/components/FocoVentaKPI';
import { loadPendingCreditNoteAlerts, type PendingCreditNoteAlert } from '@/lib/credit-note-alerts';
import { loadPrintBranding, printHtmlDocument } from '@/lib/print-engine';
import {
  loadBankAccountsForTreasury,
  loadCollectionFollowUps,
  type CollectionFollowUp,
} from '@/lib/treasury-documents';
import {
  computeAbcClassification,
  computeCreditDefaultRiskScores,
  computeCustomerChurnScores,
  computeNeuralTreasuryForecast,
  computePeakHoursHeatmap,
  computeSalesForecast,
  computeStockReorderPredictions,
} from '@/lib/erp-neural-engine';
import { loadStandbyExcludedSkuSet } from '@/lib/standby-catalog';
import { MultiStoreDistributionCard } from './MultiStoreDistributionCard';

type AnalyticsPeriod = 'today' | 'week' | 'month' | 'quarter' | 'all';
type SubTabId = 'panorama' | 'crm' | 'bms' | 'neural' | 'team' | 'products';

const CRM_STAGE_ORDER = [
  { id: 'PROSPECTO', label: 'Prospecto', color: '#64748b' },
  { id: 'CONTACTO', label: 'Contacto', color: '#3b82f6' },
  { id: 'COTIZADO', label: 'Cotizado', color: '#f97316' },
  { id: 'NEGOCIACION', label: 'Negociación', color: '#8b5cf6' },
  { id: 'GANADA', label: 'Ganada', color: '#10b981' },
  { id: 'PERDIDA', label: 'Perdida', color: '#f43f5e' },
];

const PAYMENT_COLORS = ['#10b981', '#0ea5e9', '#6366f1', '#f59e0b', '#ec4899'];

export default function DeepAnalyticsCrmBmsTab() {
  const router = useRouter();
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState<AnalyticsPeriod>('month');
  const [subTab, setSubTab] = useState<SubTabId>('panorama');
  const [showAdvancedStats, setShowAdvancedStats] = useState(false);
  const [showAiBrief, setShowAiBrief] = useState(false);
  const [productCustomerFilter, setProductCustomerFilter] = useState<string>('all');

  // Datos vivos desde Supabase
  const [sales, setSales] = useState<any[]>([]);
  const [saleItems, setSaleItems] = useState<any[]>([]);
  const [inventory, setInventory] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<Array<{ id: string; name: string }>>([]);
  const [selectedWarehouseScope, setSelectedWarehouseScope] = useState<string>('ALL');
  const [rawStockRows, setRawStockRows] = useState<Array<{ sku: string; warehouse_id?: string; quantity: number }>>([]);
  const [crmOpportunities, setCrmOpportunities] = useState<any[]>([]);
  const [purchases, setPurchases] = useState<any[]>([]);
  const [ncAlerts, setNcAlerts] = useState<PendingCreditNoteAlert[]>([]);
  // Tesorería real conectada a la Red Neuronal (REC / EGR / Bancos / Promesas)
  const [bankBalanceTotal, setBankBalanceTotal] = useState<number>(0);
  const [cxcPaidBySale, setCxcPaidBySale] = useState<Record<string, number>>({});
  const [cxpPaidByPurchase, setCxpPaidByPurchase] = useState<Record<string, number>>({});
  const [cxpAuthMap, setCxpAuthMap] = useState<Record<string, any>>({});
  const [followUpsMap, setFollowUpsMap] = useState<Record<string, CollectionFollowUp>>({});
  const [standbyExcludedSkus, setStandbyExcludedSkus] = useState<Set<string>>(new Set());

  const rotationInventory = useMemo(
    () =>
      (inventory || []).filter(
        (p: any) => !standbyExcludedSkus.has(String(p?.sku || '').trim().toUpperCase())
      ),
    [inventory, standbyExcludedSkus]
  );

  const stockMap = useMemo(() => {
    const agg: Record<string, number> = {};
    for (const row of rawStockRows) {
      if (!row?.sku) continue;
      if (selectedWarehouseScope !== 'ALL' && String(row.warehouse_id || '') !== selectedWarehouseScope) {
        continue;
      }
      agg[row.sku] = (agg[row.sku] || 0) + (Number(row.quantity) || 0);
    }
    return agg;
  }, [rawStockRows, selectedWarehouseScope]);

  const activeScopeLabel = useMemo(() => {
    if (selectedWarehouseScope === 'ALL') {
      return warehouses.length > 0
        ? `Global (${warehouses.length} bodegas)`
        : 'Global (todas las bodegas)';
    }
    const found = warehouses.find((w) => w.id === selectedWarehouseScope);
    return found ? `Bodega: ${found.name}` : 'Bodega seleccionada';
  }, [selectedWarehouseScope, warehouses]);

  const loadAllData = async () => {
    setLoading(true);
    try {
      const [salesRows, itemsRows, invRows, custRes, stockRows, whRes, crmRes, purchRes, alerts, banksList, followUps, treasuryCfgRes, standbyExcl] = await Promise.all([
        fetchAllSupabaseRows<any>('sales', '*', { orderBy: 'created_at', ascending: false, pageSize: 1000, maxPages: 12 }),
        fetchAllSupabaseRows<any>('sales_items', '*', { pageSize: 1000, maxPages: 12 }),
        fetchAllSupabaseRows<any>('inventory', '*', { pageSize: 1000, maxPages: 12 }),
        supabase
          .from('customers')
          .select('*')
          .limit(1000),
        fetchAllSupabaseRows<any>('inventory_stock', 'sku, warehouse_id, quantity', { pageSize: 1000, maxPages: 12 }),
        supabase.from('warehouses').select('id, name').order('name'),
        supabase
          .from('crm_opportunities')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(300),
        supabase
          .from('purchases')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(500),
        loadPendingCreditNoteAlerts().catch(() => [] as PendingCreditNoteAlert[]),
        loadBankAccountsForTreasury().catch(() => []),
        loadCollectionFollowUps().catch(() => ({} as Record<string, CollectionFollowUp>)),
        supabase
          .from('system_config')
          .select('key, value')
          .in('key', ['cxc_payments_registry', 'cxp_payments_registry', 'cxp_payment_authorizations']),
        loadStandbyExcludedSkuSet().catch(() => new Set<string>()),
      ]);
      const salesRes = { data: salesRows };
      const itemsRes = { data: itemsRows };
      const invRes = { data: invRows };
      const stockRes = { data: stockRows };

      setSales(salesRes.data || []);
      setSaleItems(itemsRes.data || []);
      setInventory(invRes.data || []);
      setStandbyExcludedSkus(standbyExcl);
      setCustomers(custRes.data || []);
      setWarehouses((whRes.data || []).map((w: any) => ({ id: String(w.id), name: String(w.name || 'Bodega') })));
      setCrmOpportunities(crmRes.data || []);
      setPurchases(purchRes.data || []);
      setNcAlerts(alerts || []);
      setBankBalanceTotal((banksList || []).reduce((s, b) => s + (Number(b.current_balance) || 0), 0));
      setFollowUpsMap(followUps || {});

      const tCfgRows = treasuryCfgRes.data || [];
      const cxcPays: any[] = tCfgRows.find((r: any) => r.key === 'cxc_payments_registry')?.value || [];
      const cxpPays: any[] = tCfgRows.find((r: any) => r.key === 'cxp_payments_registry')?.value || [];
      const authObj: Record<string, any> = tCfgRows.find((r: any) => r.key === 'cxp_payment_authorizations')?.value || {};

      const cxcMap: Record<string, number> = {};
      cxcPays.forEach((p: any) => {
        if (p?.sale_id) cxcMap[p.sale_id] = (cxcMap[p.sale_id] || 0) + (Number(p.amount) || 0);
      });
      const cxpMap: Record<string, number> = {};
      cxpPays.forEach((p: any) => {
        if (p?.purchase_id) cxpMap[p.purchase_id] = (cxpMap[p.purchase_id] || 0) + (Number(p.amount) || 0);
      });
      setCxcPaidBySale(cxcMap);
      setCxpPaidByPurchase(cxpMap);
      setCxpAuthMap(authObj && typeof authObj === 'object' ? authObj : {});
      setRawStockRows(
        (stockRes.data || []).map((r: any) => ({
          sku: String(r.sku || ''),
          warehouse_id: r.warehouse_id ? String(r.warehouse_id) : undefined,
          quantity: Number(r.quantity) || 0,
        }))
      );
    } catch (err: any) {
      console.error('Error cargando Análisis Profundo CRM/BMS:', err);
      toast({
        variant: 'destructive',
        title: 'Error cargando analítica',
        description: err?.message || 'No se pudieron consultar los datos en vivo.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAllData();
    const onSync = () => loadAllData();
    window.addEventListener('nexway:bms-sync', onSync);
    window.addEventListener('nexway:bms-refresh', onSync);
    return () => {
      window.removeEventListener('nexway:bms-sync', onSync);
      window.removeEventListener('nexway:bms-refresh', onSync);
    };
  }, []);

  // Ventanas de tiempo (actual y anterior para comparativo real)
  const { validSales, filteredSales, previousSales } = useMemo(() => {
    const valid = (sales || []).filter((s) => {
      const st = String(s.status || '').toUpperCase();
      return !st.includes('ANUL') && !st.includes('CANCEL');
    });

    const now = new Date();
    let startMs = 0;
    let prevStartMs = 0;
    let prevEndMs = 0;

    if (period === 'today') {
      const s = new Date(now);
      s.setHours(0, 0, 0, 0);
      startMs = s.getTime();
      prevEndMs = startMs;
      prevStartMs = startMs - 86400000;
    } else if (period === 'week') {
      startMs = now.getTime() - 7 * 86400000;
      prevEndMs = startMs;
      prevStartMs = startMs - 7 * 86400000;
    } else if (period === 'month') {
      const s = new Date(now.getFullYear(), now.getMonth(), 1);
      startMs = s.getTime();
      const prevM = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      prevStartMs = prevM.getTime();
      prevEndMs = startMs;
    } else if (period === 'quarter') {
      startMs = now.getTime() - 90 * 86400000;
      prevEndMs = startMs;
      prevStartMs = startMs - 90 * 86400000;
    }

    const current =
      period === 'all'
        ? valid
        : valid.filter((s) => new Date(s.created_at || 0).getTime() >= startMs);

    const prev =
      period === 'all'
        ? []
        : valid.filter((s) => {
            const t = new Date(s.created_at || 0).getTime();
            return t >= prevStartMs && t < prevEndMs;
          });

    return { validSales: valid, filteredSales: current, previousSales: prev };
  }, [sales, period]);

  // Comparativo Interanual (Mes actual vs. mismo mes del año anterior + Acumulado anual)
  const yoyComparison = useMemo(() => {
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth();
    const prevYear = curYear - 1;

    const monthStartCur = new Date(curYear, curMonth, 1).getTime();
    const monthEndCur = new Date(curYear, curMonth + 1, 1).getTime();
    const monthStartPrev = new Date(prevYear, curMonth, 1).getTime();
    const monthEndPrev = new Date(prevYear, curMonth + 1, 1).getTime();

    const ytdStartCur = new Date(curYear, 0, 1).getTime();
    const ytdEndCur = now.getTime();
    const ytdStartPrev = new Date(prevYear, 0, 1).getTime();
    const ytdEndPrev = new Date(prevYear, curMonth, now.getDate(), 23, 59, 59, 999).getTime();

    let curMonthRev = 0;
    let curMonthCount = 0;
    let prevMonthRev = 0;
    let prevMonthCount = 0;
    let curYtdRev = 0;
    let prevYtdRev = 0;

    for (const s of validSales) {
      const t = new Date(s.created_at || 0).getTime();
      const amount = Number(s.total) || 0;
      if (t >= monthStartCur && t < monthEndCur) {
        curMonthRev += amount;
        curMonthCount += 1;
      } else if (t >= monthStartPrev && t < monthEndPrev) {
        prevMonthRev += amount;
        prevMonthCount += 1;
      }
      if (t >= ytdStartCur && t <= ytdEndCur) curYtdRev += amount;
      if (t >= ytdStartPrev && t <= ytdEndPrev) prevYtdRev += amount;
    }

    const monthGrowthPct =
      prevMonthRev > 0
        ? ((curMonthRev - prevMonthRev) / prevMonthRev) * 100
        : curMonthRev > 0
        ? 100
        : 0;
    const ytdGrowthPct =
      prevYtdRev > 0
        ? ((curYtdRev - prevYtdRev) / prevYtdRev) * 100
        : curYtdRev > 0
        ? 100
        : 0;
    const monthLabel = now.toLocaleDateString('es-SV', { month: 'long' });

    return {
      curYear,
      prevYear,
      monthLabel: monthLabel.charAt(0).toUpperCase() + monthLabel.slice(1),
      curMonthRev,
      curMonthCount,
      curMonthTicket: curMonthCount > 0 ? curMonthRev / curMonthCount : 0,
      prevMonthRev,
      prevMonthCount,
      prevMonthTicket: prevMonthCount > 0 ? prevMonthRev / prevMonthCount : 0,
      monthGrowthPct,
      curYtdRev,
      prevYtdRev,
      ytdGrowthPct,
    };
  }, [validSales]);

  const costBySku = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of inventory) {
      if (!p?.sku) continue;
      const c = Number(p.cost || 0) > 0 ? Number(p.cost) : Number(p.price || 0) * 0.65;
      map.set(p.sku, c);
    }
    return map;
  }, [inventory]);

  // Rentabilidad real por cliente y productos con margen crítico / pérdida (usando sales_items + costBySku)
  const { customerProfitability, lossOrLowMarginProducts } = useMemo(() => {
    const saleToCustomer = new Map<string, string>();
    const validSaleIds = new Set<string>();
    for (const s of filteredSales) {
      validSaleIds.add(String(s.id));
      saleToCustomer.set(String(s.id), String(s.customer_name || 'Consumidor Final').trim());
    }

    const custMap = new Map<string, { name: string; revenue: number; cost: number; qty: number; docs: Set<string> }>();
    const prodMap = new Map<string, { sku: string; name: string; revenue: number; cost: number; qty: number }>();

    for (const it of saleItems || []) {
      const sid = String(it.sale_id || '');
      if (!validSaleIds.has(sid)) continue;
      const sku = String(it.sku || '');
      const qty = Number(it.quantity) || 0;
      const unitPrice = Number(it.price) || 0;
      const lineRev = Number(it.subtotal) || qty * unitPrice;
      const unitCost = costBySku.get(sku) ?? unitPrice * 0.65;
      const lineCost = qty * unitCost;

      const cName = saleToCustomer.get(sid) || 'Consumidor Final';
      const cPrev = custMap.get(cName) || { name: cName, revenue: 0, cost: 0, qty: 0, docs: new Set<string>() };
      cPrev.revenue += lineRev;
      cPrev.cost += lineCost;
      cPrev.qty += qty;
      cPrev.docs.add(sid);
      custMap.set(cName, cPrev);

      if (sku) {
        const pPrev = prodMap.get(sku) || {
          sku,
          name: inventory.find((p) => p.sku === sku)?.name || sku,
          revenue: 0,
          cost: 0,
          qty: 0,
        };
        pPrev.revenue += lineRev;
        pPrev.cost += lineCost;
        pPrev.qty += qty;
        prodMap.set(sku, pPrev);
      }
    }

    const custRows = Array.from(custMap.values())
      .map((c) => {
        const profit = c.revenue - c.cost;
        const marginPct = c.revenue > 0 ? (profit / c.revenue) * 100 : 0;
        return {
          name: c.name,
          docs: c.docs.size,
          revenue: Number(c.revenue.toFixed(2)),
          cost: Number(c.cost.toFixed(2)),
          profit: Number(profit.toFixed(2)),
          marginPct: Number(marginPct.toFixed(1)),
        };
      })
      .sort((a, b) => b.profit - a.profit)
      .slice(0, 8);

    const lossRows = Array.from(prodMap.values())
      .map((p) => {
        const profit = p.revenue - p.cost;
        const marginPct = p.revenue > 0 ? (profit / p.revenue) * 100 : 0;
        return {
          sku: p.sku,
          name: p.name,
          qty: p.qty,
          revenue: Number(p.revenue.toFixed(2)),
          cost: Number(p.cost.toFixed(2)),
          profit: Number(profit.toFixed(2)),
          marginPct: Number(marginPct.toFixed(1)),
        };
      })
      .filter((p) => p.profit < 0 || p.marginPct < 10)
      .sort((a, b) => a.profit - b.profit)
      .slice(0, 8);

    return { customerProfitability: custRows, lossOrLowMarginProducts: lossRows };
  }, [filteredSales, saleItems, costBySku, inventory]);

  // Métricas financieras y margen estimado real
  const financialStats = useMemo(() => {
    const revenue = filteredSales.reduce((s, x) => s + (Number(x.total) || 0), 0);
    const prevRevenue = previousSales.reduce((s, x) => s + (Number(x.total) || 0), 0);
    const growthPct =
      prevRevenue > 0 ? ((revenue - prevRevenue) / prevRevenue) * 100 : revenue > 0 ? 100 : 0;

    const filteredIds = new Set(filteredSales.map((s) => s.id));
    let estCost = 0;
    let itemsMatched = 0;
    for (const it of saleItems) {
      if (!filteredIds.has(it.sale_id)) continue;
      itemsMatched++;
      const unitCost = costBySku.get(it.sku) ?? Number(it.price || 0) * 0.65;
      estCost += unitCost * (Number(it.quantity) || 0);
    }
    if (itemsMatched === 0 && revenue > 0) {
      estCost = revenue * 0.65;
    }
    const grossProfit = Math.max(0, revenue - estCost);
    const marginPct = revenue > 0 ? (grossProfit / revenue) * 100 : 0;

    // Estadística clásica (colapsable)
    const totals = filteredSales.map((s) => Number(s.total) || 0).sort((a, b) => a - b);
    const count = totals.length;
    const mean = count > 0 ? revenue / count : 0;
    const median =
      count === 0
        ? 0
        : count % 2 === 1
        ? totals[Math.floor(count / 2)]
        : (totals[count / 2 - 1] + totals[count / 2]) / 2;
    const mad =
      count > 0 ? totals.reduce((s, v) => s + Math.abs(v - mean), 0) / count : 0;
    const range = count > 1 ? totals[count - 1] - totals[0] : 0;

    return {
      revenue,
      prevRevenue,
      growthPct,
      grossProfit,
      marginPct,
      mean,
      median,
      mad,
      range,
    };
  }, [filteredSales, previousSales, saleItems, costBySku]);

  // Distribución por método de pago
  const paymentBreakdown = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of filteredSales) {
      const raw = String(s.payment_method || 'Efectivo').trim();
      const lower = raw.toLowerCase();
      const bucket = lower.includes('crédito') || lower.includes('credito')
        ? 'Crédito'
        : lower.includes('transfer')
        ? 'Transferencia'
        : lower.includes('tarjeta') || lower.includes('pos')
        ? 'Tarjeta POS'
        : lower.includes('cheque')
        ? 'Cheque'
        : 'Efectivo';
      map[bucket] = (map[bucket] || 0) + (Number(s.total) || 0);
    }
    return Object.entries(map)
      .map(([name, value]) => ({ name, value: Number(value.toFixed(2)) }))
      .sort((a, b) => b.value - a.value);
  }, [filteredSales]);

  // Rankings Vendedores, Clientes y Productos
  const employeeStats = useMemo(() => {
    const map = new Map<string, { email: string; total: number; count: number }>();
    for (const s of filteredSales) {
      const email = String(s.seller_email || s.user_email || 'Caja / General').trim();
      const cur = map.get(email) || { email, total: 0, count: 0 };
      cur.total += Number(s.total) || 0;
      cur.count += 1;
      map.set(email, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [filteredSales]);

  const customerStats = useMemo(() => {
    const map = new Map<string, { name: string; total: number; count: number; last: string }>();
    for (const s of filteredSales) {
      const name = String(s.customer_name || 'Consumidor Final').trim();
      const cur = map.get(name) || { name, total: 0, count: 0, last: s.created_at || '' };
      cur.total += Number(s.total) || 0;
      cur.count += 1;
      if (s.created_at && (!cur.last || s.created_at > cur.last)) cur.last = s.created_at;
      map.set(name, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [filteredSales]);

  const topProducts = useMemo(() => {
    const saleMap = new Map<string, any>();
    for (const s of filteredSales) saleMap.set(s.id, s);

    const map = new Map<string, { sku: string; name: string; qty: number; revenue: number }>();
    for (const it of saleItems) {
      const sale = saleMap.get(it.sale_id);
      if (!sale) continue;
      if (
        productCustomerFilter !== 'all' &&
        String(sale.customer_name || '').trim() !== productCustomerFilter
      ) {
        continue;
      }
      const sku = it.sku || 'S/N';
      const cur = map.get(sku) || { sku, name: it.name || sku, qty: 0, revenue: 0 };
      const q = Number(it.quantity) || 0;
      const rev = Number(it.subtotal) || q * (Number(it.price) || 0);
      cur.qty += q;
      cur.revenue += rev;
      map.set(sku, cur);
    }
    return Array.from(map.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 20);
  }, [filteredSales, saleItems, productCustomerFilter]);

  // Motores Predictivos / Red Neuronal (corren sobre historial completo `validSales` + Tesorería real CXC/CXP)
  const churnPredictions = useMemo(
    () => computeCustomerChurnScores(validSales, cxcPaidBySale, followUpsMap),
    [validSales, cxcPaidBySale, followUpsMap]
  );
  const forecast = useMemo(() => computeSalesForecast(validSales, 21), [validSales]);
  const stockPredictions = useMemo(
    () => computeStockReorderPredictions(rotationInventory, stockMap, validSales, saleItems),
    [rotationInventory, stockMap, validSales, saleItems]
  );
  const creditRiskScores = useMemo(
    () => computeCreditDefaultRiskScores(validSales, customers, cxcPaidBySale, followUpsMap),
    [validSales, customers, cxcPaidBySale, followUpsMap]
  );
  const neuralTreasury = useMemo(
    () =>
      computeNeuralTreasuryForecast({
        bankBalance: bankBalanceTotal,
        sales: validSales,
        purchases,
        cxcPaidBySale,
        cxpPaidByPurchase,
        cxpAuthMap,
        followUpsMap,
        forecastSales7d: forecast.next7DaysTotal,
        forecastSales30d: forecast.next30DaysTotal,
      }),
    [
      bankBalanceTotal,
      validSales,
      purchases,
      cxcPaidBySale,
      cxpPaidByPurchase,
      cxpAuthMap,
      followUpsMap,
      forecast.next7DaysTotal,
      forecast.next30DaysTotal,
    ]
  );
  const abcStats = useMemo(
    () => computeAbcClassification(validSales, saleItems, rotationInventory),
    [validSales, saleItems, rotationInventory]
  );
  const peakHeatmap = useMemo(() => computePeakHoursHeatmap(validSales), [validSales]);

  // Feed unificado de Actividades Recientes en Vivo
  const recentActivitiesFeed = useMemo(() => {
    const events: Array<{
      id: string;
      time: string;
      ts: number;
      badge: string;
      badgeCls: string;
      title: string;
      subtitle: string;
      amount?: number;
    }> = [];

    for (const s of (sales || []).slice(0, 10)) {
      const ts = new Date(s.created_at || 0).getTime();
      events.push({
        id: `sale-${s.id}`,
        time: s.created_at ? new Date(s.created_at).toLocaleString('es-SV') : '',
        ts,
        badge: 'VENTA',
        badgeCls: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
        title: `${s.customer_name || 'Consumidor Final'} · ${s.correlative || 'POS'}`,
        subtitle: `${s.payment_method || 'Efectivo'} · Estado: ${s.status || 'COMPLETADA'}`,
        amount: Number(s.total || 0),
      });
    }
    for (const p of (purchases || []).slice(0, 6)) {
      const ts = new Date(p.created_at || 0).getTime();
      events.push({
        id: `purch-${p.id}`,
        time: p.created_at ? new Date(p.created_at).toLocaleString('es-SV') : '',
        ts,
        badge: 'COMPRA',
        badgeCls: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border-indigo-500/30',
        title: `${p.supplier_name || p.supplier || 'Proveedor'} · ${p.invoice_number || 'Ingreso'}`,
        subtitle: `Estado: ${p.status || 'REGISTRADA'}`,
        amount: Number(p.total || 0),
      });
    }
    for (const o of (crmOpportunities || []).slice(0, 6)) {
      const ts = new Date(o.created_at || 0).getTime();
      events.push({
        id: `crm-${o.id}`,
        time: o.created_at ? new Date(o.created_at).toLocaleString('es-SV') : '',
        ts,
        badge: 'CRM',
        badgeCls: 'bg-violet-500/15 text-violet-600 dark:text-violet-300 border-violet-500/30',
        title: o.title || 'Oportunidad CRM',
        subtitle: `${o.contact_name || 'Lead'} · Etapa: ${o.stage || 'PROSPECTO'}`,
        amount: Number(o.estimated_value || 0),
      });
    }
    for (const a of (ncAlerts || []).slice(0, 4)) {
      const ts = new Date(a.createdAt || 0).getTime();
      events.push({
        id: `bms-${a.id}`,
        time: a.createdAt ? new Date(a.createdAt).toLocaleString('es-SV') : '',
        ts,
        badge: 'BMS',
        badgeCls: 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30',
        title: `NC Pendiente · ${a.entityName}`,
        subtitle: a.itemsSummary || a.invoiceRef || 'Aviso activo',
        amount: Number(a.estimatedAmount || 0),
      });
    }

    return events.sort((a, b) => b.ts - a.ts).slice(0, 14);
  }, [sales, purchases, crmOpportunities, ncAlerts]);

  // Analítica CRM real
  const crmStats = useMemo(() => {
    const byStage = CRM_STAGE_ORDER.map((st) => {
      const items = crmOpportunities.filter((o) => String(o.stage || 'PROSPECTO').toUpperCase() === st.id);
      const value = items.reduce((s, o) => s + (Number(o.estimated_value) || 0), 0);
      return { ...st, count: items.length, value: Number(value.toFixed(2)) };
    });
    const won = byStage.find((s) => s.id === 'GANADA')?.count || 0;
    const lost = byStage.find((s) => s.id === 'PERDIDA')?.count || 0;
    const winRate = won + lost > 0 ? (won / (won + lost)) * 100 : 0;
    const openOpps = crmOpportunities.filter(
      (o) => !['GANADA', 'PERDIDA'].includes(String(o.stage || '').toUpperCase())
    );
    const activePipeline = openOpps.reduce((s, o) => s + (Number(o.estimated_value) || 0), 0);
    return { byStage, won, lost, winRate, openOpps, activePipeline };
  }, [crmOpportunities]);

  // Monitor BMS en vivo (NC pendientes, CxC vencidas NETAS tras recibos REC, CxP pendientes NETAS tras EGR, quiebres de stock)
  const bmsStats = useMemo(() => {
    const now = Date.now();
    const pendingNc = ncAlerts.filter((a) => a.status === 'PENDIENTE');
    const overdueCxc = validSales
      .map((s) => {
        const netBal = Math.max(0, (Number(s.total) || 0) - Number(cxcPaidBySale[s.id] || 0));
        return { ...s, _netBalance: netBal };
      })
      .filter((s) => {
        const pm = String(s.payment_method || '').toLowerCase();
        const st = String(s.status || '').toUpperCase();
        if (!pm.includes('crédito') && !pm.includes('credito') && st !== 'PENDIENTE') return false;
        if (st === 'PAGADO' || st === 'COMPLETADA') return false;
        if (s._netBalance <= 0.01) return false;
        const ageDays = (now - new Date(s.created_at || 0).getTime()) / 86400000;
        return ageDays > 30;
      });
    const pendingCxp = (purchases || [])
      .map((p) => {
        const netBal =
          String(p.payment_status || '').toUpperCase() === 'PAGADO'
            ? 0
            : Math.max(0, (Number(p.total) || 0) - Number(cxpPaidByPurchase[p.id] || 0));
        return { ...p, _netBalance: netBal };
      })
      .filter((p) => {
        if (p._netBalance <= 0.01) return false;
        const st = String(p.status || '').toUpperCase();
        const pst = String(p.payment_status || '').toUpperCase();
        const pm = String(p.payment_method || '').toLowerCase();
        return st === 'PENDIENTE' || pst === 'PENDIENTE' || pm.includes('credito') || pm.includes('crédito') || st === 'PARCIAL';
      });
    const criticalStock = stockPredictions.filter((p) => p.urgency === 'CRITICO');
    const highChurn = churnPredictions.filter((c) => c.riskLevel === 'CRITICO');
    const totalAlerts =
      pendingNc.length + overdueCxc.length + criticalStock.length + highChurn.length;

    return {
      pendingNc,
      overdueCxc,
      overdueCxcAmount: overdueCxc.reduce((s, x) => s + (Number(x._netBalance) || 0), 0),
      pendingCxp,
      pendingCxpAmount: pendingCxp.reduce((s, x) => s + (Number(x._netBalance) || 0), 0),
      criticalStock,
      highChurn,
      totalAlerts,
    };
  }, [ncAlerts, validSales, purchases, stockPredictions, churnPredictions, cxcPaidBySale, cxpPaidByPurchase]);

  // Diagnóstico Ejecutivo IA determinístico en vivo (4 recomendaciones accionables)
  const aiExecutiveBrief = useMemo(() => {
    const recs: { title: string; detail: string; tone: 'emerald' | 'amber' | 'rose' | 'indigo' }[] = [];

    if (forecast.next7DaysTotal > 0) {
      const trendTxt =
        forecast.dailyTrendSlope >= 0
          ? `tendencia positiva (+$${forecast.dailyTrendSlope.toFixed(2)}/día)`
          : `desaceleración ($${forecast.dailyTrendSlope.toFixed(2)}/día)`;
      recs.push({
        title: `Pronóstico 7d: $${forecast.next7DaysTotal.toFixed(2)} · 30d: $${forecast.next30DaysTotal.toFixed(2)}`,
        detail: `El modelo detecta ${trendTxt}. Tu día más fuerte es ${forecast.bestWeekday} y el más flojo es ${forecast.weakestWeekday} (ideal para lanzar promociones flash).`,
        tone: forecast.dailyTrendSlope >= 0 ? 'emerald' : 'amber',
      });
    }

    if (bmsStats.criticalStock.length > 0) {
      const top3 = bmsStats.criticalStock
        .slice(0, 3)
        .map((p) => `${p.name} (${p.daysRemaining}d)`)
        .join(', ');
      const invest = bmsStats.criticalStock
        .slice(0, 5)
        .reduce((s, p) => s + p.estimatedOrderCost, 0);
      recs.push({
        title: `Reabastecimiento urgente en ${bmsStats.criticalStock.length} producto(s)`,
        detail: `Prioriza pedir: ${top3}. Inversión sugerida para cubrir 30 días en los top 5: $${invest.toFixed(2)}.`,
        tone: 'rose',
      });
    }

    if (bmsStats.highChurn.length > 0) {
      const topClient = bmsStats.highChurn[0];
      recs.push({
        title: `${bmsStats.highChurn.length} cliente(s) en riesgo crítico de abandono`,
        detail: `Prioridad #1: ${topClient.customerName} (${topClient.churnProbability}% riesgo, historial $${topClient.totalSpent.toFixed(2)}). Motivo: ${topClient.dominantReason}.`,
        tone: 'amber',
      });
    }

    if (bmsStats.pendingNc.length > 0 || bmsStats.overdueCxc.length > 0) {
      recs.push({
        title: `Liquidez y Control BMS`,
        detail: `Hay ${bmsStats.pendingNc.length} Nota(s) de Crédito pendiente(s) de aplicar y ${bmsStats.overdueCxc.length} cuenta(s) CxC vencidas por $${bmsStats.overdueCxcAmount.toFixed(2)}.`,
        tone: 'indigo',
      });
    }

    if (recs.length === 0) {
      recs.push({
        title: 'Operación Estable ✓',
        detail: 'No se detectan quiebres críticos ni fugas urgentes en el período seleccionado.',
        tone: 'emerald',
      });
    }

    return recs;
  }, [forecast, bmsStats]);

  // Exportar Excel Gerencial (5 hojas)
  const handleExportExcel = () => {
    try {
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet([
          { Métrica: 'Período Analizado', Valor: period.toUpperCase() },
          { Métrica: 'Ventas del Período ($)', Valor: Number(financialStats.revenue.toFixed(2)) },
          { Métrica: 'Crecimiento vs Anterior (%)', Valor: Number(financialStats.growthPct.toFixed(1)) },
          { Métrica: 'Utilidad Bruta Estimada ($)', Valor: Number(financialStats.grossProfit.toFixed(2)) },
          { Métrica: 'Margen Bruto (%)', Valor: Number(financialStats.marginPct.toFixed(1)) },
          { Métrica: 'Pronóstico Ventas 7 días ($)', Valor: forecast.next7DaysTotal },
          { Métrica: 'Pronóstico Ventas 30 días ($)', Valor: forecast.next30DaysTotal },
          { Métrica: 'Pipeline Activo CRM ($)', Valor: Number(crmStats.activePipeline.toFixed(2)) },
          { Métrica: 'Tasa Conversión CRM (%)', Valor: Number(crmStats.winRate.toFixed(1)) },
          { Métrica: 'Alertas Activas BMS', Valor: bmsStats.totalAlerts },
        ]),
        '1_Resumen_Ejecutivo'
      );

      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(
          churnPredictions.length > 0
            ? churnPredictions.map((c) => ({
                Cliente: c.customerName,
                'Score Riesgo (%)': c.churnProbability,
                Nivel: c.riskLevel,
                'Total Comprado ($)': c.totalSpent,
                Compras: c.purchaseCount,
                'Días Sin Comprar': c.daysSinceLast,
                'Motivo Principal': c.dominantReason,
              }))
            : [{ Nota: 'Sin datos suficientes' }]
        ),
        '2_Scoring_Neuronal_Churn'
      );

      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(
          stockPredictions.length > 0
            ? stockPredictions.map((p) => ({
                SKU: p.sku,
                Producto: p.name,
                'Stock Actual': p.stock,
                'Velocidad (uds/día)': p.weightedDailyVelocity,
                'Días Restantes': p.daysRemaining,
                'Pedido Sugerido': p.suggestedOrderQty,
                'Inversión Est. ($)': p.estimatedOrderCost,
                Urgencia: p.urgency,
              }))
            : [{ Nota: 'Sin quiebres previstos' }]
        ),
        '3_Reabastecimiento_IA'
      );

      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(
          crmStats.byStage.map((st) => ({
            Etapa: st.label,
            Oportunidades: st.count,
            'Valor Estimado ($)': st.value,
          }))
        ),
        '4_Embudo_CRM'
      );

      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(
          topProducts.length > 0
            ? topProducts.map((p, i) => ({
                '#': i + 1,
                SKU: p.sku,
                Producto: p.name,
                Unidades: p.qty,
                'Ingresos ($)': Number(p.revenue.toFixed(2)),
              }))
            : [{ Nota: 'Sin productos vendidos en el período' }]
        ),
        '5_Top_Productos'
      );

      const stamp = new Date().toISOString().slice(0, 10);
      XLSX.writeFile(wb, `Analisis_Profundo_CRM_BMS_${stamp}.xlsx`);
      toast({
        title: 'Excel Gerencial Exportado ✓',
        description: `Se descargó Analisis_Profundo_CRM_BMS_${stamp}.xlsx con 5 hojas.`,
      });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message || 'No se pudo exportar.' });
    }
  };

  // Imprimir Reporte Gerencial PDF moderno
  const handlePrintExecutivePdf = async () => {
    try {
      const branding = await loadPrintBranding('billing');
      const accent = branding.accentColor || '#4f46e5';
      const topChurnRows = churnPredictions
        .slice(0, 8)
        .map(
          (c) => `
          <tr>
            <td><strong>${c.customerName}</strong></td>
            <td style="text-align:right;font-family:monospace;">$${c.totalSpent.toFixed(2)}</td>
            <td style="text-align:center;font-family:monospace;">${c.daysSinceLast}d</td>
            <td style="text-align:right;font-family:monospace;font-weight:900;color:${c.riskLevel === 'CRITICO' ? '#dc2626' : c.riskLevel === 'ALERTA' ? '#d97706' : '#059669'};">${c.churnProbability}%</td>
            <td style="font-size:8px;color:#475569;">${c.dominantReason}</td>
          </tr>`
        )
        .join('');

      const reorderRows = stockPredictions
        .slice(0, 8)
        .map(
          (p) => `
          <tr>
            <td style="font-family:monospace;">${p.sku}</td>
            <td><strong>${p.name}</strong></td>
            <td style="text-align:right;font-family:monospace;">${p.stock}</td>
            <td style="text-align:right;font-family:monospace;color:${p.urgency === 'CRITICO' ? '#dc2626' : '#0f172a'};font-weight:800;">${p.daysRemaining}d</td>
            <td style="text-align:right;font-family:monospace;font-weight:800;color:#4338ca;">+${p.suggestedOrderQty} uds</td>
            <td style="text-align:right;font-family:monospace;">$${p.estimatedOrderCost.toFixed(2)}</td>
          </tr>`
        )
        .join('');

      const html = `<!DOCTYPE html>
      <html lang="es">
      <head>
        <meta charset="utf-8" />
        <title>Análisis Profundo CRM / BMS — ${branding.companyName}</title>
        <style>
          @page { size: letter portrait; margin: 9mm 10mm; }
          * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          body { font-family: 'Inter', -apple-system, 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; font-size: 9px; line-height: 1.3; }
          .hero { background: linear-gradient(135deg, #0f172a 0%, #312e81 65%, ${accent} 100%); color: #fff; border-radius: 13px; padding: 13px 16px; display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
          .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 10px; }
          .kpi { border: 1px solid #e2e8f0; border-radius: 10px; padding: 8px 10px; background: #f8fafc; border-top: 3px solid #6366f1; }
          .kpi-lbl { font-size: 7.5px; text-transform: uppercase; font-weight: 800; color: #64748b; }
          .kpi-val { font-family: ui-monospace, Consolas, monospace; font-size: 13px; font-weight: 900; margin-top: 2px; }
          .card { border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden; margin-bottom: 10px; }
          .card-h { background: #0f172a; color: #fff; padding: 5px 10px; font-size: 8.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.4px; }
          table { width: 100%; border-collapse: collapse; }
          th { background: #f1f5f9; padding: 4px 6px; font-size: 7.5px; text-transform: uppercase; color: #475569; text-align: left; border-bottom: 1px solid #cbd5e1; }
          td { padding: 4px 6px; border-bottom: 1px solid #f1f5f9; font-size: 8.4px; }
          .brief { background: #eef2ff; border: 1px solid #c7d2fe; border-radius: 10px; padding: 8px 10px; margin-bottom: 10px; }
        </style>
      </head>
      <body>
        <div class="hero">
          <div>
            <div style="font-size:8px;letter-spacing:1.1px;color:#c7d2fe;font-weight:800;">${branding.companyName} · ERP NEXWAY</div>
            <div style="font-size:15px;font-weight:900;">Reporte Ejecutivo · Análisis Profundo CRM / BMS & IA</div>
          </div>
          <div style="text-align:right;font-size:8.2px;color:#e2e8f0;">
            <div>Período: <strong>${period.toUpperCase()}</strong></div>
            <div>Emitido: ${new Date().toLocaleString('es-SV')}</div>
          </div>
        </div>

        <div class="kpis">
          <div class="kpi"><div class="kpi-lbl">Ventas del Período</div><div class="kpi-val">$${financialStats.revenue.toFixed(2)}</div></div>
          <div class="kpi" style="border-top-color:#10b981;"><div class="kpi-lbl">Margen Bruto Est.</div><div class="kpi-val">${financialStats.marginPct.toFixed(1)}%</div></div>
          <div class="kpi" style="border-top-color:#0ea5e9;"><div class="kpi-lbl">Pronóstico IA (30d)</div><div class="kpi-val">$${forecast.next30DaysTotal.toFixed(2)}</div></div>
          <div class="kpi" style="border-top-color:#f43f5e;"><div class="kpi-lbl">Alertas BMS Activas</div><div class="kpi-val">${bmsStats.totalAlerts}</div></div>
        </div>

        <div class="brief">
          <div style="font-weight:900;color:#3730a3;font-size:8.8px;margin-bottom:4px;">DIAGNÓSTICO EJECUTIVO IA</div>
          ${aiExecutiveBrief.map((r) => `<div style="margin-bottom:3px;"><strong>• ${r.title}:</strong> ${r.detail}</div>`).join('')}
        </div>

        <div class="card">
          <div class="card-h">Scoring Neuronal de Riesgo de Abandono (Top 8 Clientes)</div>
          <table>
            <thead><tr><th>Cliente</th><th style="text-align:right;">Histórico</th><th style="text-align:center;">Inactividad</th><th style="text-align:right;">Riesgo IA</th><th>Factor Dominante</th></tr></thead>
            <tbody>${topChurnRows || '<tr><td colspan="5" style="text-align:center;padding:10px;color:#64748b;">Sin clientes en riesgo.</td></tr>'}</tbody>
          </table>
        </div>

        <div class="card">
          <div class="card-h">Predicción de Reabastecimiento Inteligente (Top 8 SKUs)</div>
          <table>
            <thead><tr><th>SKU</th><th>Producto</th><th style="text-align:right;">Stock</th><th style="text-align:right;">Duración</th><th style="text-align:right;">Pedir</th><th style="text-align:right;">Inversión</th></tr></thead>
            <tbody>${reorderRows || '<tr><td colspan="6" style="text-align:center;padding:10px;color:#64748b;">Stock saludable.</td></tr>'}</tbody>
          </table>
        </div>
      </body>
      </html>`;

      printHtmlDocument(html, `Reporte_Ejecutivo_CRM_BMS_${new Date().toISOString().slice(0, 10)}`);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message || 'No se pudo generar el PDF.' });
    }
  };

  return (
    <div className="space-y-5">
      {/* BARRA EJECUTIVA SUPERIOR UNIFICADA */}
      <div className="p-4 rounded-2xl bg-card border border-border/70 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base md:text-lg font-black text-foreground tracking-tight">
              Análisis Profundo CRM / BMS & Motor Predictivo
            </h2>
            <Badge className="bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border border-indigo-500/30 text-[10px] font-bold">
              <BrainCircuit size={11} className="mr-1" /> Red Neuronal Activa
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            Inteligencia comercial unificada: gráficas de tendencia, embudo CRM, alertas vivas BMS y scoring predictivo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select value={selectedWarehouseScope} onValueChange={setSelectedWarehouseScope}>
            <SelectTrigger className="h-9 w-48 bg-muted/60 rounded-xl border border-border text-xs font-bold" title="Alcance de inventario y rotación">
              <SelectValue placeholder="Alcance inventario" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">🌐 Global ({warehouses.length || 'Todas'} bodegas)</SelectItem>
              {warehouses.map((w) => (
                <SelectItem key={w.id} value={w.id}>
                  🏪 {w.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Badge variant="outline" className="h-9 px-2.5 rounded-xl text-[10px] font-bold bg-primary/10 text-primary border-primary/30 hidden xl:inline-flex items-center">
            Rotación: {activeScopeLabel}
          </Badge>

          <Select value={period} onValueChange={(v: AnalyticsPeriod) => setPeriod(v)}>
            <SelectTrigger className="h-9 w-40 bg-muted/60 rounded-xl border border-border text-xs font-bold">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="today">Hoy</SelectItem>
              <SelectItem value="week">Últimos 7 días</SelectItem>
              <SelectItem value="month">Este mes</SelectItem>
              <SelectItem value="quarter">Últimos 90 días</SelectItem>
              <SelectItem value="all">Todo el tiempo</SelectItem>
            </SelectContent>
          </Select>

          <Button
            type="button"
            size="sm"
            onClick={() => setShowAiBrief((v) => !v)}
            className="h-9 rounded-xl text-xs font-bold gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white"
          >
            <Sparkles size={13} /> {showAiBrief ? 'Ocultar Diagnóstico IA' : 'Diagnóstico IA'}
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handlePrintExecutivePdf}
            className="h-9 rounded-xl text-xs font-bold gap-1.5"
          >
            <Printer size={13} /> PDF
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleExportExcel}
            className="h-9 rounded-xl text-xs font-bold gap-1.5 border-emerald-500/40 text-emerald-600 dark:text-emerald-400"
          >
            <FileSpreadsheet size={13} /> Excel
          </Button>

          <Button
            type="button"
            size="icon"
            variant="outline"
            onClick={loadAllData}
            disabled={loading}
            className="h-9 w-9 rounded-xl"
            title="Actualizar datos en vivo"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </Button>
        </div>
      </div>

      {/* DIAGNÓSTICO EJECUTIVO IA (COLAPSABLE CON 1 CLIC) */}
      {showAiBrief && (
        <Card className="border-indigo-500/35 bg-gradient-to-br from-indigo-500/10 via-card to-violet-500/5 rounded-2xl shadow-sm">
          <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-xs font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-300 flex items-center gap-1.5">
                <Sparkles size={14} /> Diagnóstico Ejecutivo en Tiempo Real
              </CardTitle>
              <CardDescription className="text-[11px]">
                Conclusiones generadas por el motor neuronal y reglas BMS sobre tus datos vivos (confianza del modelo: {forecast.modelConfidence}%).
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="p-4 pt-2 grid grid-cols-1 md:grid-cols-2 gap-3">
            {aiExecutiveBrief.map((rec, idx) => (
              <div
                key={idx}
                className={`p-3 rounded-xl border text-xs ${
                  rec.tone === 'rose'
                    ? 'bg-rose-500/10 border-rose-500/30'
                    : rec.tone === 'amber'
                    ? 'bg-amber-500/10 border-amber-500/30'
                    : rec.tone === 'emerald'
                    ? 'bg-emerald-500/10 border-emerald-500/30'
                    : 'bg-indigo-500/10 border-indigo-500/30'
                }`}
              >
                <p className="font-black text-foreground mb-1">{rec.title}</p>
                <p className="text-[11px] text-muted-foreground leading-relaxed">{rec.detail}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* 4 TARJETAS KPI EJECUTIVAS PRINCIPALES */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card className="border-emerald-500/25 bg-emerald-500/5 rounded-2xl shadow-sm">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                Ventas del Período
              </p>
              <p className="text-2xl font-black font-mono text-foreground mt-0.5">
                ${financialStats.revenue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
              <div className="flex items-center gap-1.5 mt-1 text-[10px] font-bold">
                <span className={financialStats.growthPct >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}>
                  {financialStats.growthPct >= 0 ? '▲' : '▼'} {Math.abs(financialStats.growthPct).toFixed(1)}%
                </span>
                <span className="text-muted-foreground">· {filteredSales.length} ventas</span>
              </div>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
              <DollarSign size={20} />
            </div>
          </CardContent>
        </Card>

        <Card className="border-indigo-500/25 bg-indigo-500/5 rounded-2xl shadow-sm">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                Margen / Utilidad Est.
              </p>
              <p className="text-2xl font-black font-mono text-foreground mt-0.5">
                ${financialStats.grossProfit.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
              <p className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 mt-1">
                Margen bruto: {financialStats.marginPct.toFixed(1)}% · Ticket: ${financialStats.mean.toFixed(2)}
              </p>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
              <TrendingUp size={20} />
            </div>
          </CardContent>
        </Card>

        <Card className="border-sky-500/25 bg-sky-500/5 rounded-2xl shadow-sm">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                Pronóstico IA (30 Días)
              </p>
              <p className="text-2xl font-black font-mono text-foreground mt-0.5">
                ${forecast.next30DaysTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
              <p className="text-[10px] font-bold text-sky-600 dark:text-sky-400 mt-1">
                Próx. 7d: ${forecast.next7DaysTotal.toFixed(2)} · Confianza {forecast.modelConfidence}%
              </p>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-600 dark:text-sky-400">
              <BrainCircuit size={20} />
            </div>
          </CardContent>
        </Card>

        <Card
          className={`rounded-2xl shadow-sm cursor-pointer transition-all ${
            bmsStats.totalAlerts > 0
              ? 'border-rose-500/35 bg-rose-500/5 hover:border-rose-500/60'
              : 'border-emerald-500/25 bg-emerald-500/5'
          }`}
          onClick={() => setSubTab('bms')}
        >
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                Radar Activo BMS
              </p>
              <p className="text-2xl font-black font-mono text-foreground mt-0.5">
                {bmsStats.totalAlerts} alertas
              </p>
              <p className="text-[10px] font-bold text-muted-foreground mt-1">
                {bmsStats.criticalStock.length} stock · {bmsStats.highChurn.length} churn · {bmsStats.pendingNc.length} NC
              </p>
            </div>
            <div
              className={`w-11 h-11 rounded-2xl border flex items-center justify-center ${
                bmsStats.totalAlerts > 0
                  ? 'bg-rose-500/15 border-rose-500/30 text-rose-500'
                  : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-500'
              }`}
            >
              <Zap size={20} />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* COMPARATIVO INTERANUAL */}
      <Card className="rounded-2xl border-border/70 bg-card shadow-sm">
        <CardContent className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <p className="text-xs font-black text-foreground">
                Comparativo Interanual · {yoyComparison.monthLabel} {yoyComparison.curYear} vs. {yoyComparison.monthLabel} {yoyComparison.prevYear}
              </p>
              <p className="text-[11px] text-muted-foreground">
                Evolución real de facturación mensual y acumulado anual frente al mismo período del año anterior.
              </p>
            </div>
            <Badge
              variant="outline"
              className={`text-[11px] font-black font-mono ${
                yoyComparison.monthGrowthPct >= 0
                  ? 'border-emerald-500/40 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10'
                  : 'border-rose-500/40 text-rose-600 dark:text-rose-400 bg-rose-500/10'
              }`}
            >
              {yoyComparison.prevMonthRev > 0
                ? `${yoyComparison.monthGrowthPct >= 0 ? '+' : ''}${yoyComparison.monthGrowthPct.toFixed(1)}% interanual`
                : 'Sin historial año anterior'}
            </Badge>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3 rounded-xl bg-muted/30 border border-border/60">
              <p className="text-[10px] uppercase font-bold text-muted-foreground">
                {yoyComparison.monthLabel} {yoyComparison.curYear}
              </p>
              <p className="text-base font-black font-mono text-foreground mt-0.5">
                ${yoyComparison.curMonthRev.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
              <p className="text-[10px] text-muted-foreground mt-0.5">
                {yoyComparison.curMonthCount} docs · Ticket ${yoyComparison.curMonthTicket.toFixed(2)}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-muted/30 border border-border/60">
              <p className="text-[10px] uppercase font-bold text-muted-foreground">
                {yoyComparison.monthLabel} {yoyComparison.prevYear}
              </p>
              <p className="text-base font-black font-mono text-foreground mt-0.5">
                ${yoyComparison.prevMonthRev.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
              <p className="text-[10px] text-muted-foreground mt-0.5">
                {yoyComparison.prevMonthCount} docs · Ticket ${yoyComparison.prevMonthTicket.toFixed(2)}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-muted/30 border border-border/60">
              <p className="text-[10px] uppercase font-bold text-muted-foreground">
                Acumulado {yoyComparison.curYear}
              </p>
              <p className="text-base font-black font-mono text-foreground mt-0.5">
                ${yoyComparison.curYtdRev.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
              <p className="text-[10px] text-muted-foreground mt-0.5">Enero a fecha actual</p>
            </div>
            <div className="p-3 rounded-xl bg-muted/30 border border-border/60">
              <p className="text-[10px] uppercase font-bold text-muted-foreground">
                Acumulado {yoyComparison.prevYear} (mismo corte)
              </p>
              <p className="text-base font-black font-mono text-foreground mt-0.5">
                ${yoyComparison.prevYtdRev.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
              <p
                className={`text-[10px] font-bold mt-0.5 ${
                  yoyComparison.ytdGrowthPct >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {yoyComparison.prevYtdRev > 0
                  ? `${yoyComparison.ytdGrowthPct >= 0 ? '+' : ''}${yoyComparison.ytdGrowthPct.toFixed(1)}% vs. ${yoyComparison.prevYear}`
                  : 'Primer año registrado'}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* RENTABILIDAD POR CLIENTE Y PRODUCTOS CON PÉRDIDA / MARGEN CRÍTICO */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="rounded-2xl border-border/70 bg-card shadow-sm">
          <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-xs font-black text-foreground">Rentabilidad por Cliente (Top Período)</CardTitle>
              <CardDescription className="text-[11px]">Ventas, costo real de ítems y utilidad bruta por cliente.</CardDescription>
            </div>
            <Button type="button" size="sm" variant="ghost" onClick={() => router.push('/directorio')} className="h-7 text-[11px] gap-1">
              Directorio <ArrowUpRight size={12} />
            </Button>
          </CardHeader>
          <CardContent className="p-4 pt-2 space-y-1.5">
            {customerProfitability.length === 0 ? (
              <p className="text-xs text-muted-foreground py-4 text-center">Sin ítems de venta registrados en el período.</p>
            ) : (
              customerProfitability.map((c) => (
                <div key={c.name} className="px-3 py-2 rounded-xl bg-muted/30 border border-border/50 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-bold text-foreground truncate">{c.name}</p>
                    <p className="text-[10px] text-muted-foreground">{c.docs} docs · Venta ${c.revenue.toFixed(2)}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className={`font-mono font-black ${c.profit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      ${c.profit.toFixed(2)}
                    </p>
                    <p className="text-[10px] font-mono text-muted-foreground">{c.marginPct.toFixed(1)}% margen</p>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-border/70 bg-card shadow-sm">
          <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-xs font-black text-foreground">Productos con Pérdida o Margen Crítico (&lt;10%)</CardTitle>
              <CardDescription className="text-[11px]">SKUs vendidos bajo costo o con rentabilidad baja para revisión de precios.</CardDescription>
            </div>
            <Button type="button" size="sm" variant="ghost" onClick={() => router.push('/logistica')} className="h-7 text-[11px] gap-1">
              Inventario <ArrowUpRight size={12} />
            </Button>
          </CardHeader>
          <CardContent className="p-4 pt-2 space-y-1.5">
            {lossOrLowMarginProducts.length === 0 ? (
              <p className="text-xs text-emerald-600 dark:text-emerald-400 font-bold py-4 text-center">
                ✓ Ningún producto vendido por debajo del 10% de margen en este período.
              </p>
            ) : (
              lossOrLowMarginProducts.map((p) => (
                <div key={p.sku} className="px-3 py-2 rounded-xl bg-rose-500/5 border border-rose-500/20 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-bold text-foreground truncate">{p.name}</p>
                    <p className="text-[10px] font-mono text-muted-foreground">{p.sku} · {p.qty} u. · Costo ${p.cost.toFixed(2)}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className={`font-mono font-black ${p.profit < 0 ? 'text-rose-600' : 'text-amber-600'}`}>
                      ${p.profit.toFixed(2)}
                    </p>
                    <p className="text-[10px] font-mono text-muted-foreground">{p.marginPct.toFixed(1)}%</p>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* ACORDEÓN OPCIONAL DE ESTADÍSTICA TRADICIONAL */}
      <div className="rounded-xl border border-border/60 bg-muted/20 px-4 py-2">
        <button
          type="button"
          onClick={() => setShowAdvancedStats((v) => !v)}
          className="w-full flex items-center justify-between text-[11px] font-bold text-muted-foreground hover:text-foreground"
        >
          <span>Estadística Descriptiva de Caja (Media, Mediana, Desviación Media y Rango)</span>
          {showAdvancedStats ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
        {showAdvancedStats && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 pb-1">
            <div className="p-2.5 rounded-lg bg-background border border-border/60">
              <span className="text-[10px] uppercase font-bold text-muted-foreground block">Media (Ticket Prom.)</span>
              <span className="text-sm font-black font-mono">${financialStats.mean.toFixed(2)}</span>
            </div>
            <div className="p-2.5 rounded-lg bg-background border border-border/60">
              <span className="text-[10px] uppercase font-bold text-muted-foreground block">Mediana Real</span>
              <span className="text-sm font-black font-mono">${financialStats.median.toFixed(2)}</span>
            </div>
            <div className="p-2.5 rounded-lg bg-background border border-border/60">
              <span className="text-[10px] uppercase font-bold text-muted-foreground block">Desviación Media</span>
              <span className="text-sm font-black font-mono">${financialStats.mad.toFixed(2)}</span>
            </div>
            <div className="p-2.5 rounded-lg bg-background border border-border/60">
              <span className="text-[10px] uppercase font-bold text-muted-foreground block">Rango (Máx − Mín)</span>
              <span className="text-sm font-black font-mono">${financialStats.range.toFixed(2)}</span>
            </div>
          </div>
        )}
      </div>

      {/* SUB-PESTAÑAS ESTILO PÍLDORA UNIFORME */}
      <div className="bg-muted/50 dark:bg-white/5 border border-border dark:border-white/10 p-1 rounded-[22px] flex flex-wrap w-fit max-w-full gap-1">
        {(
          [
            { id: 'panorama', label: 'Panorama y Gráficas', icon: <Activity size={13} /> },
            { id: 'crm', label: `Embudo CRM (${crmStats.openOpps.length})`, icon: <Target size={13} /> },
            { id: 'bms', label: `Monitor BMS (${bmsStats.totalAlerts})`, icon: <Zap size={13} /> },
            { id: 'neural', label: 'Motor Predictivo IA', icon: <BrainCircuit size={13} /> },
            { id: 'team', label: 'Vendedores y Clientes', icon: <Users size={13} /> },
            { id: 'products', label: 'Productos y Foco', icon: <Package size={13} /> },
          ] as { id: SubTabId; label: string; icon: React.ReactNode }[]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`rounded-full px-4 py-1.5 font-bold text-xs transition-all flex items-center gap-1.5 ${
              subTab === t.id
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="py-20 flex flex-col items-center justify-center gap-2 text-muted-foreground">
          <Loader2 className="animate-spin text-indigo-500" size={32} />
          <span className="text-xs font-bold">Entrenando modelos predictivos sobre datos vivos...</span>
        </div>
      ) : (
        <>
          {/* ══════════ 1. PANORAMA Y GRÁFICAS ══════════ */}
          {subTab === 'panorama' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Gráfico Principal: Ventas Reales + Pronóstico 7 días */}
              <Card className="lg:col-span-8 rounded-2xl border-border/70 shadow-sm">
                <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between">
                  <div>
                    <CardTitle className="text-sm font-black">Tendencia de Ventas Reales + Pronóstico IA (7 días)</CardTitle>
                    <CardDescription className="text-xs">
                      Línea sólida índigo = ventas reales (21 días) · Línea punteada verde = pronóstico con estacionalidad semanal.
                    </CardDescription>
                  </div>
                  <Badge variant="outline" className="text-[10px] font-mono">
                    Mejor día: {forecast.bestWeekday}
                  </Badge>
                </CardHeader>
                <CardContent className="p-4 pt-2 h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={forecast.series} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                      <defs>
                        <linearGradient id="actualGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#6366f1" stopOpacity={0.35} />
                          <stop offset="95%" stopColor="#6366f1" stopOpacity={0.02} />
                        </linearGradient>
                        <linearGradient id="forecastGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
                          <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                      <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 10 }} tickFormatter={(v) => `$${v}`} width={54} />
                      <Tooltip
                        formatter={(value: any, name: any) => [
                          `$${Number(value || 0).toFixed(2)}`,
                          name === 'actual' ? 'Venta Real' : 'Pronóstico IA',
                        ]}
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          border: '1px solid rgba(255,255,255,0.12)',
                          borderRadius: 12,
                          fontSize: 11,
                          color: '#f8fafc',
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="actual"
                        stroke="#6366f1"
                        strokeWidth={2.5}
                        fill="url(#actualGrad)"
                        connectNulls={false}
                      />
                      <Area
                        type="monotone"
                        dataKey="forecast"
                        stroke="#10b981"
                        strokeWidth={2.5}
                        strokeDasharray="5 5"
                        fill="url(#forecastGrad)"
                        connectNulls={false}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>

              {/* Distribución por Medio de Pago */}
              <Card className="lg:col-span-4 rounded-2xl border-border/70 shadow-sm">
                <CardHeader className="p-4 pb-2">
                  <CardTitle className="text-sm font-black">Ingresos por Medio de Pago</CardTitle>
                  <CardDescription className="text-xs">Participación del período seleccionado.</CardDescription>
                </CardHeader>
                <CardContent className="p-4 pt-1">
                  {paymentBreakdown.length === 0 ? (
                    <p className="py-16 text-center text-xs text-muted-foreground">Sin ventas en este período.</p>
                  ) : (
                    <>
                      <div className="h-44">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={paymentBreakdown}
                              dataKey="value"
                              nameKey="name"
                              cx="50%"
                              cy="50%"
                              innerRadius={42}
                              outerRadius={70}
                              paddingAngle={3}
                            >
                              {paymentBreakdown.map((_, idx) => (
                                <Cell key={idx} fill={PAYMENT_COLORS[idx % PAYMENT_COLORS.length]} />
                              ))}
                            </Pie>
                            <Tooltip
                              formatter={(v: any) => `$${Number(v || 0).toFixed(2)}`}
                              contentStyle={{
                                backgroundColor: '#0f172a',
                                border: '1px solid rgba(255,255,255,0.12)',
                                borderRadius: 10,
                                fontSize: 11,
                                color: '#f8fafc',
                              }}
                            />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                      <div className="space-y-1.5 mt-2">
                        {paymentBreakdown.map((p, idx) => {
                          const share = financialStats.revenue > 0 ? (p.value / financialStats.revenue) * 100 : 0;
                          return (
                            <div key={p.name} className="flex items-center justify-between text-xs">
                              <span className="flex items-center gap-2 font-semibold">
                                <span
                                  className="w-2.5 h-2.5 rounded-full"
                                  style={{ backgroundColor: PAYMENT_COLORS[idx % PAYMENT_COLORS.length] }}
                                />
                                {p.name}
                              </span>
                              <span className="font-mono font-bold">
                                ${p.value.toFixed(2)}{' '}
                                <span className="text-[10px] text-muted-foreground">({share.toFixed(0)}%)</span>
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>

              {/* Feed de Actividades Recientes en Vivo */}
              <Card className="lg:col-span-12 rounded-2xl border-border/70 shadow-sm">
                <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between">
                  <div>
                    <CardTitle className="text-sm font-black flex items-center gap-2">
                      <Activity size={15} className="text-indigo-500" /> Actividades Recientes en Vivo (Ventas, Compras, CRM y BMS)
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Últimos {recentActivitiesFeed.length} movimientos detectados en tiempo real en toda la operación.
                    </CardDescription>
                  </div>
                </CardHeader>
                <CardContent className="p-4 pt-2">
                  {recentActivitiesFeed.length === 0 ? (
                    <p className="py-6 text-center text-xs text-muted-foreground">Aún no hay movimientos registrados.</p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-64 overflow-y-auto pr-1">
                      {recentActivitiesFeed.map((ev) => (
                        <div key={ev.id} className="p-2.5 rounded-xl bg-muted/30 border border-border/60 flex items-center justify-between gap-2">
                          <div className="min-w-0 flex items-start gap-2">
                            <Badge variant="outline" className={`text-[9px] font-black shrink-0 mt-0.5 ${ev.badgeCls}`}>
                              {ev.badge}
                            </Badge>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-foreground truncate">{ev.title}</p>
                              <p className="text-[10px] text-muted-foreground truncate">{ev.subtitle} · {ev.time}</p>
                            </div>
                          </div>
                          {ev.amount !== undefined && ev.amount > 0 && (
                            <span className="font-mono text-xs font-black text-foreground shrink-0">
                              ${ev.amount.toFixed(2)}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          )}

          {/* ══════════ 2. EMBUDO CRM EN VIVO ══════════ */}
          {subTab === 'crm' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Card className="rounded-2xl border-border/70">
                  <CardContent className="p-4">
                    <p className="text-[10px] font-black uppercase text-muted-foreground">Pipeline Activo</p>
                    <p className="text-2xl font-black font-mono text-indigo-600 dark:text-indigo-400 mt-1">
                      ${crmStats.activePipeline.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      {crmStats.openOpps.length} oportunidades abiertas
                    </p>
                  </CardContent>
                </Card>
                <Card className="rounded-2xl border-border/70">
                  <CardContent className="p-4">
                    <p className="text-[10px] font-black uppercase text-muted-foreground">Tasa de Conversión</p>
                    <p className="text-2xl font-black font-mono text-emerald-600 dark:text-emerald-400 mt-1">
                      {crmStats.winRate.toFixed(1)}%
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      {crmStats.won} ganadas vs {crmStats.lost} perdidas
                    </p>
                  </CardContent>
                </Card>
                <Card className="rounded-2xl border-border/70">
                  <CardContent className="p-4 flex items-center justify-between">
                    <div>
                      <p className="text-[10px] font-black uppercase text-muted-foreground">Clientes Riesgo Churn</p>
                      <p className="text-2xl font-black font-mono text-amber-500 mt-1">
                        {bmsStats.highChurn.length}
                      </p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">Score neuronal ≥ 68%</p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => router.push('/crm')}
                      className="rounded-xl text-xs font-bold gap-1"
                    >
                      Ir a CRM <ArrowUpRight size={13} />
                    </Button>
                  </CardContent>
                </Card>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <Card className="lg:col-span-7 rounded-2xl border-border/70">
                  <CardHeader className="p-4 pb-2">
                    <CardTitle className="text-sm font-black">Valor del Embudo por Etapa</CardTitle>
                    <CardDescription className="text-xs">Distribución financiera en `crm_opportunities`.</CardDescription>
                  </CardHeader>
                  <CardContent className="p-4 h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={crmStats.byStage}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                        <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                        <YAxis tick={{ fontSize: 10 }} tickFormatter={(v) => `$${v}`} width={54} />
                        <Tooltip
                          formatter={(v: any) => [`$${Number(v || 0).toFixed(2)}`, 'Valor Estimado']}
                          contentStyle={{
                            backgroundColor: '#0f172a',
                            border: '1px solid rgba(255,255,255,0.12)',
                            borderRadius: 10,
                            fontSize: 11,
                            color: '#f8fafc',
                          }}
                        />
                        <Bar dataKey="value" radius={[8, 8, 0, 0]}>
                          {crmStats.byStage.map((entry, idx) => (
                            <Cell key={idx} fill={entry.color} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>

                <Card className="lg:col-span-5 rounded-2xl border-border/70">
                  <CardHeader className="p-4 pb-2">
                    <CardTitle className="text-sm font-black">Oportunidades Abiertas Destacadas</CardTitle>
                  </CardHeader>
                  <CardContent className="p-4 pt-1 space-y-2 max-h-64 overflow-y-auto">
                    {crmStats.openOpps.length === 0 ? (
                      <p className="py-12 text-center text-xs text-muted-foreground">
                        No hay oportunidades abiertas en el CRM.
                      </p>
                    ) : (
                      crmStats.openOpps.slice(0, 8).map((opp) => (
                        <div
                          key={opp.id}
                          className="p-2.5 rounded-xl bg-muted/30 border border-border/60 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold truncate">{opp.title}</p>
                            <p className="text-[10px] text-muted-foreground truncate">
                              {opp.contact_name || 'Cliente'} · Etapa: <strong>{opp.stage}</strong>
                            </p>
                          </div>
                          <span className="font-mono text-xs font-black text-emerald-600 dark:text-emerald-400 shrink-0">
                            ${Number(opp.estimated_value || 0).toFixed(2)}
                          </span>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>
              </div>
            </div>
          )}

          {/* ══════════ 3. MONITOR BMS EN VIVO ══════════ */}
          {subTab === 'bms' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* 1. Notas de Crédito Pendientes */}
              <Card className="rounded-2xl border-amber-500/30 bg-card shadow-sm">
                <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between">
                  <div>
                    <CardTitle className="text-sm font-black flex items-center gap-2">
                      <ShieldAlert size={16} className="text-amber-500" />
                      Notas de Crédito / Devoluciones Pendientes ({bmsStats.pendingNc.length})
                    </CardTitle>
                    <CardDescription className="text-xs">Avisos vigilados activamente por el BMS.</CardDescription>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => router.push('/compras')} className="h-8 text-xs rounded-xl">
                    Resolver <ArrowUpRight size={12} className="ml-1" />
                  </Button>
                </CardHeader>
                <CardContent className="p-4 pt-1 space-y-2 max-h-60 overflow-y-auto">
                  {bmsStats.pendingNc.length === 0 ? (
                    <p className="py-8 text-center text-xs text-emerald-600 dark:text-emerald-400 font-bold">
                      ✓ Sin Notas de Crédito pendientes.
                    </p>
                  ) : (
                    bmsStats.pendingNc.map((a) => (
                      <div key={a.id} className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 flex justify-between items-center gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-bold truncate">{a.entityName}</p>
                          <p className="text-[10px] text-muted-foreground truncate">
                            {a.type === 'COMPRA_PROVEEDOR' ? 'Proveedor' : 'Cliente'} · Doc: {a.invoiceRef || 'S/N'} · {a.itemsSummary}
                          </p>
                        </div>
                        <span className="font-mono font-black text-amber-600 dark:text-amber-300 shrink-0">
                          ${Number(a.estimatedAmount || 0).toFixed(2)}
                        </span>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              {/* 2. Quiebres de Stock Inminentes */}
              <Card className="rounded-2xl border-rose-500/30 bg-card shadow-sm">
                <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between">
                  <div>
                    <CardTitle className="text-sm font-black flex items-center gap-2">
                      <AlertTriangle size={16} className="text-rose-500" />
                      Stock Crítico Inminente ({bmsStats.criticalStock.length})
                    </CardTitle>
                    <CardDescription className="text-xs">Productos con menos de 10 días de cobertura real.</CardDescription>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => router.push('/compras?tab=ordenes')} className="h-8 text-xs rounded-xl">
                    Pedir <ArrowUpRight size={12} className="ml-1" />
                  </Button>
                </CardHeader>
                <CardContent className="p-4 pt-1 space-y-2 max-h-60 overflow-y-auto">
                  {bmsStats.criticalStock.length === 0 ? (
                    <p className="py-8 text-center text-xs text-emerald-600 dark:text-emerald-400 font-bold">
                      ✓ Todo el inventario tiene cobertura saludable.
                    </p>
                  ) : (
                    bmsStats.criticalStock.slice(0, 8).map((p) => (
                      <div key={p.sku} className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 flex justify-between items-center gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-bold truncate">{p.name}</p>
                          <p className="text-[10px] text-muted-foreground font-mono">
                            {p.sku} · Stock: {p.stock} · Ritmo: {p.weightedDailyVelocity}/día
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <Badge className="bg-rose-600 text-white text-[9px] font-black">{p.daysRemaining}d</Badge>
                          <p className="text-[10px] font-mono font-bold text-indigo-500 mt-0.5">Pedir +{p.suggestedOrderQty}</p>
                        </div>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              {/* 3. CxC Vencidas */}
              <Card className="rounded-2xl border-border/70 bg-card shadow-sm">
                <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between">
                  <div>
                    <CardTitle className="text-sm font-black">
                      CxC con Antigüedad &gt; 30 días ({bmsStats.overdueCxc.length})
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Total expuesto: <strong>${bmsStats.overdueCxcAmount.toFixed(2)}</strong>
                    </CardDescription>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => router.push('/finanzas')} className="h-8 text-xs rounded-xl">
                    Finanzas <ArrowUpRight size={12} className="ml-1" />
                  </Button>
                </CardHeader>
                <CardContent className="p-4 pt-1 space-y-2 max-h-52 overflow-y-auto">
                  {bmsStats.overdueCxc.length === 0 ? (
                    <p className="py-6 text-center text-xs text-emerald-600 dark:text-emerald-400 font-bold">
                      ✓ Sin facturas CxC vencidas &gt; 30 días.
                    </p>
                  ) : (
                    bmsStats.overdueCxc.slice(0, 6).map((s) => (
                      <div key={s.id} className="p-2 rounded-xl bg-muted/40 border border-border/60 flex justify-between text-xs">
                        <span className="font-bold truncate">{s.customer_name || 'Cliente'} ({s.correlative})</span>
                        <span className="font-mono font-black text-rose-500">${Number(s.total || 0).toFixed(2)}</span>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              {/* 4. CxP Pendientes */}
              <Card className="rounded-2xl border-border/70 bg-card shadow-sm">
                <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between">
                  <div>
                    <CardTitle className="text-sm font-black">
                      Compras / CxP Pendientes ({bmsStats.pendingCxp.length})
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Saldo por programar: <strong>${bmsStats.pendingCxpAmount.toFixed(2)}</strong>
                    </CardDescription>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => router.push('/finanzas')} className="h-8 text-xs rounded-xl">
                    Programar <ArrowUpRight size={12} className="ml-1" />
                  </Button>
                </CardHeader>
                <CardContent className="p-4 pt-1 space-y-2 max-h-52 overflow-y-auto">
                  {bmsStats.pendingCxp.length === 0 ? (
                    <p className="py-6 text-center text-xs text-emerald-600 dark:text-emerald-400 font-bold">
                      ✓ Sin obligaciones CxP pendientes.
                    </p>
                  ) : (
                    bmsStats.pendingCxp.slice(0, 6).map((p) => (
                      <div key={p.id} className="p-2 rounded-xl bg-muted/40 border border-border/60 flex justify-between text-xs">
                        <span className="font-bold truncate">{p.supplier_name || 'Proveedor'}</span>
                        <span className="font-mono font-black text-indigo-500">${Number(p.total || 0).toFixed(2)}</span>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          )}

          {/* ══════════ 4. MOTOR PREDICTIVO (RED NEURONAL LIGERA) ══════════ */}
          {subTab === 'neural' && (
            <div className="space-y-5">
              {/* Distribución Inteligente Multi-Tienda (Matriz + Tiendas) */}
              <MultiStoreDistributionCard
                warehouses={warehouses}
                inventory={rotationInventory}
                rawStockRows={rawStockRows}
                sales={sales}
                saleItems={saleItems}
              />

              {/* Explicación visual de la arquitectura neuronal */}
              <div className="p-4 rounded-2xl bg-gradient-to-r from-indigo-600/15 via-violet-500/10 to-emerald-500/10 border border-indigo-500/30 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="p-2.5 rounded-xl bg-indigo-600 text-white shrink-0">
                    <BrainCircuit size={20} />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-foreground">
                      Red Neuronal Feed-Forward (4 → 4 ReLU → 1 Sigmoide) + Detector Z-Score
                    </h3>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Evalúa 4 señales por cliente (inactividad relativa, caída de ticket, frecuencia 45d y exposición crediticia) para predecir probabilidad de abandono (0–100%), junto con estacionalidad semanal y reabastecimiento ponderado.
                    </p>
                  </div>
                </div>
                <Badge className="bg-indigo-600 text-white font-mono text-xs shrink-0 self-start md:self-center">
                  Confianza: {forecast.modelConfidence}%
                </Badge>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Scoring Neuronal de Clientes */}
                <Card className="lg:col-span-7 rounded-2xl border-border/70">
                  <CardHeader className="p-4 pb-2">
                    <CardTitle className="text-sm font-black">Scoring Neuronal de Abandono por Cliente (Churn)</CardTitle>
                    <CardDescription className="text-xs">
                      Ordenado por mayor probabilidad de pérdida. Incluye explicación automática del factor dominante.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="p-4 pt-1 space-y-2.5 max-h-[420px] overflow-y-auto">
                    {churnPredictions.length === 0 ? (
                      <p className="py-12 text-center text-xs text-muted-foreground">
                        Se necesitan más ventas con clientes identificados para calcular el scoring.
                      </p>
                    ) : (
                      churnPredictions.slice(0, 15).map((c) => (
                        <div key={c.customerName} className="p-3 rounded-xl bg-muted/30 border border-border/60 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-xs font-black truncate">{c.customerName}</span>
                              <Badge
                                className={`text-[9px] font-black ${
                                  c.riskLevel === 'CRITICO'
                                    ? 'bg-rose-600 text-white'
                                    : c.riskLevel === 'ALERTA'
                                    ? 'bg-amber-500 text-slate-950'
                                    : 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                                }`}
                              >
                                {c.churnProbability}% · {c.riskLevel}
                              </Badge>
                            </div>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => router.push('/crm')}
                              className="h-6 px-2 text-[10px] font-bold text-indigo-500"
                            >
                              Seguimiento →
                            </Button>
                          </div>
                          <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                c.riskLevel === 'CRITICO'
                                  ? 'bg-rose-500'
                                  : c.riskLevel === 'ALERTA'
                                  ? 'bg-amber-500'
                                  : 'bg-emerald-500'
                              }`}
                              style={{ width: `${c.churnProbability}%` }}
                            />
                          </div>
                          <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                            <span>{c.dominantReason}</span>
                            <span className="font-mono shrink-0 ml-2">Hist: ${c.totalSpent.toFixed(2)}</span>
                          </div>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>

                {/* Reabastecimiento Inteligente + Detector de Anomalías */}
                <div className="lg:col-span-5 space-y-5">
                  <Card className="rounded-2xl border-border/70">
                    <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between">
                      <div>
                        <CardTitle className="text-sm font-black">Reabastecimiento Sugerido (IA)</CardTitle>
                        <CardDescription className="text-xs">Velocidad ponderada (65% últimos 14d + 35% 30d).</CardDescription>
                      </div>
                      <Button size="sm" variant="outline" onClick={() => router.push('/compras?tab=ordenes')} className="h-7 text-[11px] rounded-xl">
                        Ordenar
                      </Button>
                    </CardHeader>
                    <CardContent className="p-4 pt-1 space-y-2 max-h-60 overflow-y-auto">
                      {stockPredictions.length === 0 ? (
                        <p className="py-8 text-center text-xs text-muted-foreground">Sin sugerencias urgentes.</p>
                      ) : (
                        stockPredictions.slice(0, 8).map((p) => (
                          <div key={p.sku} className="p-2.5 rounded-xl bg-muted/30 border border-border/60 flex items-center justify-between text-xs gap-2">
                            <div className="min-w-0">
                              <p className="font-bold truncate">{p.name}</p>
                              <p className="text-[10px] text-muted-foreground font-mono">
                                Stock {p.stock} · Quedan {p.daysRemaining}d
                              </p>
                            </div>
                            <div className="text-right shrink-0">
                              <p className="font-mono font-black text-indigo-600 dark:text-indigo-400">+{p.suggestedOrderQty} uds</p>
                              <p className="text-[10px] text-muted-foreground font-mono">${p.estimatedOrderCost.toFixed(2)}</p>
                            </div>
                          </div>
                        ))
                      )}
                    </CardContent>
                  </Card>

                  <Card className="rounded-2xl border-border/70">
                    <CardHeader className="p-4 pb-2">
                      <CardTitle className="text-sm font-black">Detector de Anomalías de Venta (Z-Score)</CardTitle>
                      <CardDescription className="text-xs">Días con variación inusual (&gt; 1.65σ) en los últimos 21 días.</CardDescription>
                    </CardHeader>
                    <CardContent className="p-4 pt-1 space-y-2">
                      {forecast.anomalies.length === 0 ? (
                        <p className="py-4 text-center text-xs text-muted-foreground">
                          Comportamiento diario estable sin anomalías extremas.
                        </p>
                      ) : (
                        forecast.anomalies.map((an) => (
                          <div
                            key={an.dateIso}
                            className={`p-2 rounded-xl border text-xs flex items-center justify-between ${
                              an.type === 'PICO'
                                ? 'bg-emerald-500/10 border-emerald-500/30'
                                : 'bg-rose-500/10 border-rose-500/30'
                            }`}
                          >
                            <span className="font-bold flex items-center gap-1.5">
                              {an.type === 'PICO' ? <TrendingUp size={13} className="text-emerald-500" /> : <TrendingDown size={13} className="text-rose-500" />}
                              {an.label} · {an.type} ({an.zScore}σ)
                            </span>
                            <span className="font-mono font-black">${an.amount.toFixed(2)}</span>
                          </div>
                        ))
                      )}
                    </CardContent>
                  </Card>
                </div>
              </div>

              {/* PRONÓSTICO NEURONAL DE LIQUIDEZ Y TESORERÍA (CONECTADO EN VIVO A CXC / CXP / REC / EGR) */}
              <Card className="rounded-2xl border-indigo-500/30 bg-card shadow-sm overflow-hidden">
                <CardHeader className="p-4 pb-3 border-b border-border bg-indigo-500/[0.04] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-sm font-black flex items-center gap-2">
                      <BrainCircuit size={16} className="text-indigo-500" />
                      Pronóstico Neuronal de Liquidez & Tesorería (Conectado a CXC / CXP)
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Combina saldo bancario real, pronóstico neuronal de ventas, cobranza CXC ponderada por Aging y pagos CXP autorizados.
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge
                      className={`text-[10px] font-black border-0 ${
                        neuralTreasury.liquidityStatus === 'SALUDABLE'
                          ? 'bg-emerald-600 text-white'
                          : neuralTreasury.liquidityStatus === 'AJUSTADA'
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-rose-600 text-white'
                      }`}
                    >
                      {neuralTreasury.liquidityStatus === 'SALUDABLE'
                        ? 'Liquidez Saludable'
                        : neuralTreasury.liquidityStatus === 'AJUSTADA'
                        ? 'Liquidez Ajustada'
                        : 'Alerta Riesgo de Caja'}
                    </Badge>
                    <Button size="sm" variant="outline" onClick={() => router.push('/finanzas')} className="h-7 text-[11px] font-bold rounded-xl">
                      Ir a Finanzas →
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="p-4 grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="p-3 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.04]">
                    <div className="text-[10px] font-black uppercase text-muted-foreground">Saldo Real Bancos</div>
                    <div className="text-lg font-mono font-black text-emerald-600 dark:text-emerald-400 mt-0.5">
                      ${neuralTreasury.bankBalance.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </div>
                    <div className="text-[10px] text-muted-foreground">
                      CXP autorizada: ${neuralTreasury.authorizedCxpTotal.toFixed(2)}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl border border-indigo-500/25 bg-indigo-500/[0.04]">
                    <div className="text-[10px] font-black uppercase text-muted-foreground">Caja Proyectada 7d (IA)</div>
                    <div className={`text-lg font-mono font-black mt-0.5 ${neuralTreasury.projectedCash7d >= 0 ? 'text-indigo-600 dark:text-indigo-400' : 'text-rose-600'}`}>
                      ${neuralTreasury.projectedCash7d.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </div>
                    <div className="text-[10px] text-muted-foreground">
                      +CXC est: ${neuralTreasury.expectedCxcIn7d.toFixed(2)} · -CXP: ${neuralTreasury.expectedCxpOut7d.toFixed(2)}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl border border-sky-500/25 bg-sky-500/[0.04]">
                    <div className="text-[10px] font-black uppercase text-muted-foreground">Caja Proyectada 30d (IA)</div>
                    <div className={`text-lg font-mono font-black mt-0.5 ${neuralTreasury.projectedCash30d >= 0 ? 'text-sky-600 dark:text-sky-400' : 'text-rose-600'}`}>
                      ${neuralTreasury.projectedCash30d.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </div>
                    <div className="text-[10px] text-muted-foreground">
                      +CXC est: ${neuralTreasury.expectedCxcIn30d.toFixed(2)} · -CXP: ${neuralTreasury.expectedCxpOut30d.toFixed(2)}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl border border-amber-500/25 bg-amber-500/[0.04]">
                    <div className="text-[10px] font-black uppercase text-muted-foreground">Cartera Neta CXC / CXP</div>
                    <div className="text-sm font-mono font-black text-foreground mt-1">
                      CXC: ${neuralTreasury.netCxcTotal.toFixed(2)}
                    </div>
                    <div className="text-[10px] text-muted-foreground">
                      CXP: ${neuralTreasury.netCxpTotal.toFixed(2)}
                      {neuralTreasury.brokenPromisesCount > 0 && (
                        <span className="ml-1.5 text-rose-600 font-bold">· {neuralTreasury.brokenPromisesCount} promesa(s) vencida(s)</span>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* NUEVOS MÓDULOS NEURONALES: RIESGO DE MORA, MATRIZ ABC PARETO Y MAPA DE CALOR HORAS PICO */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* 1. Red Neuronal de Riesgo de Mora Crediticia */}
                <Card className="lg:col-span-4 rounded-2xl border-border/70">
                  <CardHeader className="p-4 pb-2">
                    <CardTitle className="text-sm font-black">Riesgo de Mora Crediticia (IA)</CardTitle>
                    <CardDescription className="text-xs">Probabilidad de atraso por cliente con crédito abierto.</CardDescription>
                  </CardHeader>
                  <CardContent className="p-4 pt-1 space-y-2 max-h-64 overflow-y-auto">
                    {creditRiskScores.length === 0 ? (
                      <p className="py-8 text-center text-xs text-emerald-600 dark:text-emerald-400 font-bold">
                        ✓ Sin créditos abiertos en riesgo.
                      </p>
                    ) : (
                      creditRiskScores.slice(0, 8).map((cr) => (
                        <div key={cr.customerName} className="p-2.5 rounded-xl bg-muted/30 border border-border/60 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold truncate">{cr.customerName}</span>
                            <Badge
                              className={`text-[9px] font-black ${
                                cr.riskLevel === 'ALTO'
                                  ? 'bg-rose-600 text-white'
                                  : cr.riskLevel === 'MEDIO'
                                  ? 'bg-amber-500 text-slate-950'
                                  : 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              {cr.defaultRiskPct}% · {cr.riskLevel}
                            </Badge>
                          </div>
                          <div className="flex justify-between text-[10px] text-muted-foreground">
                            <span className="truncate">{cr.reason}</span>
                            <span className="font-mono font-bold shrink-0 ml-2">${cr.totalPending.toFixed(2)}</span>
                          </div>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>

                {/* 2. Clasificación Automática ABC Pareto */}
                <Card className="lg:col-span-4 rounded-2xl border-border/70">
                  <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between">
                    <div>
                      <CardTitle className="text-sm font-black">Matriz ABC Pareto (80/15/5)</CardTitle>
                      <CardDescription className="text-xs">
                        Clase A: {abcStats.countA} · B: {abcStats.countB} · C: {abcStats.countC}
                      </CardDescription>
                    </div>
                  </CardHeader>
                  <CardContent className="p-4 pt-1 space-y-1.5 max-h-64 overflow-y-auto">
                    {abcStats.items.length === 0 ? (
                      <p className="py-8 text-center text-xs text-muted-foreground">Sin ventas de ítems registradas.</p>
                    ) : (
                      abcStats.items.slice(0, 10).map((it) => (
                        <div key={it.sku} className="p-2 rounded-xl bg-muted/30 border border-border/60 flex items-center justify-between text-xs gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-5 h-5 rounded-md flex items-center justify-center text-[10px] font-black shrink-0 ${
                                it.categoryAbc === 'A'
                                  ? 'bg-emerald-600 text-white'
                                  : it.categoryAbc === 'B'
                                  ? 'bg-indigo-600 text-white'
                                  : 'bg-slate-500 text-white'
                              }`}
                            >
                              {it.categoryAbc}
                            </span>
                            <div className="min-w-0">
                              <p className="font-bold truncate">{it.name}</p>
                              <p className="text-[9.5px] text-muted-foreground font-mono">
                                Utilidad est. ${it.estProfit.toFixed(2)} · Acum {it.cumulativeSharePct}%
                              </p>
                            </div>
                          </div>
                          <span className="font-mono font-black shrink-0">${it.revenue.toFixed(2)}</span>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>

                {/* 3. Mapa de Calor Días y Horas Pico */}
                <Card className="lg:col-span-4 rounded-2xl border-border/70">
                  <CardHeader className="p-4 pb-2">
                    <CardTitle className="text-sm font-black">Mapa de Calor · Días y Horas Pico</CardTitle>
                    <CardDescription className="text-xs">Cuándo entra más flujo de ventas en mostrador.</CardDescription>
                  </CardHeader>
                  <CardContent className="p-4 pt-1">
                    {(() => {
                      const maxSlot = Math.max(
                        1,
                        ...peakHeatmap.flatMap((r) => [r.morning, r.midday, r.afternoon, r.evening])
                      );
                      const cellStyle = (val: number) => {
                        const ratio = val / maxSlot;
                        if (val <= 0) return 'bg-muted/30 text-muted-foreground';
                        if (ratio >= 0.7) return 'bg-indigo-600 text-white font-black';
                        if (ratio >= 0.35) return 'bg-indigo-500/40 text-foreground font-bold';
                        return 'bg-indigo-500/15 text-foreground';
                      };
                      return (
                        <div className="space-y-1">
                          <div className="grid grid-cols-5 gap-1 text-[9.5px] font-black uppercase text-muted-foreground text-center pb-1">
                            <span className="text-left">Día</span>
                            <span>6–11h</span>
                            <span>11–14h</span>
                            <span>14–18h</span>
                            <span>18h+</span>
                          </div>
                          {peakHeatmap.map((r) => (
                            <div key={r.day} className="grid grid-cols-5 gap-1 items-center text-[10px] font-mono">
                              <span className="font-sans font-bold text-foreground truncate">{r.day.slice(0, 3)}</span>
                              <span className={`py-1 rounded-md text-center ${cellStyle(r.morning)}`} title={`$${r.morning}`}>
                                {r.morning > 0 ? `$${Math.round(r.morning)}` : '—'}
                              </span>
                              <span className={`py-1 rounded-md text-center ${cellStyle(r.midday)}`} title={`$${r.midday}`}>
                                {r.midday > 0 ? `$${Math.round(r.midday)}` : '—'}
                              </span>
                              <span className={`py-1 rounded-md text-center ${cellStyle(r.afternoon)}`} title={`$${r.afternoon}`}>
                                {r.afternoon > 0 ? `$${Math.round(r.afternoon)}` : '—'}
                              </span>
                              <span className={`py-1 rounded-md text-center ${cellStyle(r.evening)}`} title={`$${r.evening}`}>
                                {r.evening > 0 ? `$${Math.round(r.evening)}` : '—'}
                              </span>
                            </div>
                          ))}
                        </div>
                      );
                    })()}
                  </CardContent>
                </Card>
              </div>
            </div>
          )}

          {/* ══════════ 5. VENDEDORES Y CLIENTES ══════════ */}
          {subTab === 'team' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <Card className="rounded-2xl border-border/70">
                <CardHeader className="p-4 pb-2">
                  <CardTitle className="text-sm font-black flex items-center gap-2">
                    <UserCheck size={16} className="text-emerald-500" /> Ranking por Vendedor / Cajero
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-4 pt-2 space-y-3">
                  {employeeStats.length === 0 ? (
                    <p className="py-10 text-center text-xs text-muted-foreground">Sin ventas en este período.</p>
                  ) : (
                    employeeStats.map((e, idx) => {
                      const pct = financialStats.revenue > 0 ? (e.total / financialStats.revenue) * 100 : 0;
                      return (
                        <div key={e.email} className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="font-bold truncate">
                              #{idx + 1} {e.email}{' '}
                              <span className="text-[10px] text-muted-foreground font-normal">({e.count} vtas)</span>
                            </span>
                            <span className="font-mono font-black text-emerald-600 dark:text-emerald-400">
                              ${e.total.toFixed(2)}
                            </span>
                          </div>
                          <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                            <div className="h-full bg-gradient-to-r from-indigo-500 to-emerald-500 rounded-full" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })
                  )}
                </CardContent>
              </Card>

              <Card className="rounded-2xl border-border/70">
                <CardHeader className="p-4 pb-2">
                  <CardTitle className="text-sm font-black flex items-center gap-2">
                    <Users size={16} className="text-violet-500" /> Top Clientes del Período
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-4 pt-2 space-y-3 max-h-96 overflow-y-auto">
                  {customerStats.length === 0 ? (
                    <p className="py-10 text-center text-xs text-muted-foreground">Sin clientes en este período.</p>
                  ) : (
                    customerStats.slice(0, 12).map((c, idx) => {
                      const pct = financialStats.revenue > 0 ? (c.total / financialStats.revenue) * 100 : 0;
                      return (
                        <div key={c.name} className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="font-bold truncate">
                              #{idx + 1} {c.name}{' '}
                              <span className="text-[10px] text-muted-foreground font-normal">({c.count} compras)</span>
                            </span>
                            <span className="font-mono font-black text-violet-600 dark:text-violet-400">
                              ${c.total.toFixed(2)}
                            </span>
                          </div>
                          <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                            <div className="h-full bg-gradient-to-r from-violet-500 to-pink-500 rounded-full" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })
                  )}
                </CardContent>
              </Card>
            </div>
          )}

          {/* ══════════ 6. TOP PRODUCTOS Y FOCO DE VENTA URGENTE ══════════ */}
          {subTab === 'products' && (
            <div className="space-y-5">
              <Card className="rounded-2xl border-border/70">
                <CardHeader className="p-4 pb-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-sm font-black flex items-center gap-2">
                      <Award size={16} className="text-amber-500" /> Top Productos Más Vendidos
                    </CardTitle>
                    <CardDescription className="text-xs">Ordenados por ingresos generados en el período.</CardDescription>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Filter size={13} className="text-muted-foreground" />
                    <Select value={productCustomerFilter} onValueChange={setProductCustomerFilter}>
                      <SelectTrigger className="h-8 w-52 text-xs font-bold rounded-xl">
                        <SelectValue placeholder="Todos los clientes" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Todos los clientes</SelectItem>
                        {customerStats.slice(0, 30).map((c) => (
                          <SelectItem key={c.name} value={c.name}>{c.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </CardHeader>
                <CardContent className="p-4 pt-2 space-y-2.5">
                  {topProducts.length === 0 ? (
                    <p className="py-10 text-center text-xs text-muted-foreground">Sin productos vendidos en este período.</p>
                  ) : (
                    topProducts.slice(0, 12).map((p, idx) => {
                      const maxRev = topProducts[0]?.revenue || 1;
                      const pct = (p.revenue / maxRev) * 100;
                      return (
                        <div key={p.sku} className="space-y-1">
                          <div className="flex justify-between text-xs gap-2">
                            <span className="font-bold truncate">
                              #{idx + 1} {p.name}{' '}
                              <span className="font-mono text-[10px] text-muted-foreground">({p.sku})</span>
                            </span>
                            <span className="font-mono font-black text-amber-600 dark:text-amber-400 shrink-0">
                              ${p.revenue.toFixed(2)} · {p.qty} uds
                            </span>
                          </div>
                          <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                            <div className="h-full bg-gradient-to-r from-amber-500 to-orange-500 rounded-full" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })
                  )}
                </CardContent>
              </Card>

              <Card className="rounded-2xl border-border/70 overflow-hidden">
                <CardHeader className="p-4 pb-2">
                  <CardTitle className="text-sm font-black flex items-center gap-2">
                    <Sparkles size={16} className="text-indigo-500" /> Foco de Venta Urgente (Stock Estancado)
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-4 pt-2">
                  <FocoVentaKPI embeddedView />
                </CardContent>
              </Card>
            </div>
          )}
        </>
      )}
    </div>
  );
}
