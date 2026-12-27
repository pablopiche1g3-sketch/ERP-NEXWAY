'use client';

import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { supabase } from '@/supabase/client';
import { fetchAllSupabaseRows } from '@/lib/supabase-pagination';
import { loadUnifiedHrEmployees } from '@/lib/hr-sv-2026';
import { TrendingUp, ArrowUpRight, ArrowDownRight, Wallet, Calendar, Sparkles, RefreshCw, AlertTriangle, Download } from 'lucide-react';

interface WeeklyForecastRow {
  weekNum: number;
  label: string;
  startBalance: number;
  inflows: number;
  outflows: number;
  netFlow: number;
  endBalance: number;
}

export default function CashFlowTab() {
  const [loading, setLoading] = useState(true);
  const [bankBalance, setBankBalance] = useState(0);
  const [cxcPending, setCxcPending] = useState(0);
  const [quedanPending, setQuedanPending] = useState(0);
  const [cxpPending, setCxpPending] = useState(0);
  const [payrollEstimate, setPayrollEstimate] = useState(0);
  const [weeklyForecast, setWeeklyForecast] = useState<WeeklyForecastRow[]>([]);

  const loadMetrics = async () => {
    setLoading(true);
    try {
      const [salesRows, purchasesRows, quedanRes, cfgRes, unifiedHr] = await Promise.all([
        fetchAllSupabaseRows<any>('sales', 'id, total, status, payment_method, created_at, credit_days'),
        fetchAllSupabaseRows<any>('purchases', 'id, total, status, payment_status, payment_method, created_at, credit_days'),
        supabase.from('quedan').select('total_amount, status, payment_date, created_at'),
        supabase
          .from('system_config')
          .select('key, value')
          .in('key', ['bank_accounts_registry', 'cxc_manual_records', 'cxp_manual_records', 'cxc_payments_registry', 'cxp_payments_registry', 'payroll_hr_registry']),
        loadUnifiedHrEmployees().catch(() => []),
      ]);

      const cfgRows = cfgRes.data || [];
      const bankList: any[] = (cfgRows.find((r: any) => r.key === 'bank_accounts_registry')?.value || []).filter((b: any) => b?.id !== 'acc_default_1');
      const cxcMan: any[] = cfgRows.find((r: any) => r.key === 'cxc_manual_records')?.value || [];
      const cxpMan: any[] = cfgRows.find((r: any) => r.key === 'cxp_manual_records')?.value || [];
      const cxcPay: any[] = cfgRows.find((r: any) => r.key === 'cxc_payments_registry')?.value || [];
      const cxpPay: any[] = cfgRows.find((r: any) => r.key === 'cxp_payments_registry')?.value || [];
      const payrollReg: any = cfgRows.find((r: any) => r.key === 'payroll_hr_registry')?.value || {};

      // 1. Calcular CXC pendiente real
      const creditSales = (salesRows || []).filter((s: any) => {
        if (s.status === 'CANCELADA') return false;
        const pm = (s.payment_method || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        return pm.includes('credito') || s.status === 'PENDIENTE';
      });
      const totalCxcBruto = [...creditSales, ...cxcMan].reduce((acc, s: any) => acc + (parseFloat(s.total) || 0), 0);
      const totalCxcAbonos = cxcPay.reduce((acc, p: any) => acc + (parseFloat(p.amount) || 0), 0);
      const pendingCxc = Math.max(0, totalCxcBruto - totalCxcAbonos);
      setCxcPending(pendingCxc);

      // 2. Calcular CXP pendiente real
      const creditPurchases = (purchasesRows || []).filter((p: any) => {
        if (p.payment_status === 'PAGADO') return false;
        const pm = (p.payment_method || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        return pm.includes('credito') || p.status === 'PENDIENTE' || p.payment_status === 'PENDIENTE';
      });
      const totalCxpBruto = [...creditPurchases, ...cxpMan].reduce((acc, p: any) => acc + (parseFloat(p.total) || 0), 0);
      const totalCxpPagos = cxpPay.reduce((acc, p: any) => acc + (parseFloat(p.amount) || 0), 0);
      const pendingCxp = Math.max(0, totalCxpBruto - totalCxpPagos);
      setCxpPending(pendingCxp);

      // 3. Quedan pendientes
      const totalQuedan = (quedanRes.data || [])
        .filter((q: any) => q.status !== 'Pagado' && q.status !== 'PAGADO')
        .reduce((acc, q: any) => acc + (parseFloat(q.total_amount) || 0), 0);
      setQuedanPending(totalQuedan);

      // 4. Saldo en bancos real
      let totalBank = bankList.reduce((acc, b: any) => acc + (parseFloat(b.current_balance ?? b.balance) || 0), 0);
      if (bankList.length === 0 && typeof window !== 'undefined') {
        const localBanks = localStorage.getItem('nexway_bank_accounts');
        if (localBanks) {
          const parsed = (JSON.parse(localBanks) || []).filter((b: any) => b?.id !== 'acc_default_1');
          totalBank = parsed.reduce((acc: number, b: any) => acc + (parseFloat(b.current_balance ?? b.balance) || 0), 0);
        }
      }
      setBankBalance(totalBank);

      // 5. Estimación de planilla mensual real (unificando RRHH + baseSalaries de Planilla)
      let realPayrollEst = (unifiedHr || [])
        .filter((e) => e.status === 'ACTIVO')
        .reduce((acc, e) => acc + (Number(e.baseSalary) || 0), 0);
      if (realPayrollEst <= 0 && payrollReg && typeof payrollReg === 'object' && payrollReg.baseSalaries) {
        realPayrollEst = Object.values(payrollReg.baseSalaries as Record<string, any>).reduce(
          (acc: number, val: any) => acc + (Number(val) || 0),
          0
        );
      }
      setPayrollEstimate(Number(realPayrollEst.toFixed(2)));

      // 6. Proyección semanal real a 13 semanas (91 días) basada en vencimientos reales
      const now = new Date();
      const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      const weekMs = 7 * 24 * 60 * 60 * 1000;
      const inByWeek = new Array<number>(13).fill(0);
      const outByWeek = new Array<number>(13).fill(0);

      const cxcPaidBySale: Record<string, number> = {};
      cxcPay.forEach((p: any) => {
        if (p?.sale_id) cxcPaidBySale[p.sale_id] = (cxcPaidBySale[p.sale_id] || 0) + (Number(p.amount) || 0);
      });
      const cxpPaidByPurch: Record<string, number> = {};
      cxpPay.forEach((p: any) => {
        if (p?.purchase_id) cxpPaidByPurch[p.purchase_id] = (cxpPaidByPurch[p.purchase_id] || 0) + (Number(p.amount) || 0);
      });

      creditSales.forEach((s: any) => {
        const bal = Math.max(0, (parseFloat(s.total) || 0) - (cxcPaidBySale[s.id] || 0));
        if (bal <= 0.01) return;
        const createdMs = new Date(s.created_at || startOfToday).getTime();
        const dueMs = createdMs + (Number(s.credit_days) || 30) * 86400000;
        const wk = Math.min(12, Math.max(0, Math.floor((dueMs - startOfToday) / weekMs)));
        inByWeek[wk] += bal;
      });

      creditPurchases.forEach((p: any) => {
        const bal = Math.max(0, (parseFloat(p.total) || 0) - (cxpPaidByPurch[p.id] || 0));
        if (bal <= 0.01) return;
        const createdMs = new Date(p.created_at || startOfToday).getTime();
        const dueMs = createdMs + (Number(p.credit_days) || 30) * 86400000;
        const wk = Math.min(12, Math.max(0, Math.floor((dueMs - startOfToday) / weekMs)));
        outByWeek[wk] += bal;
      });

      (quedanRes.data || [])
        .filter((q: any) => q.status !== 'Pagado' && q.status !== 'PAGADO')
        .forEach((q: any) => {
          const amt = parseFloat(q.total_amount) || 0;
          if (amt <= 0) return;
          const dueMs = new Date(q.payment_date || q.created_at || startOfToday).getTime();
          const wk = Math.min(12, Math.max(0, Math.floor((dueMs - startOfToday) / weekMs)));
          // Quedan representa obligación de pago a proveedor (egreso futuro)
          outByWeek[wk] += amt;
        });

      // Planilla quincenal proyectada cada 2 semanas
      if (realPayrollEst > 0) {
        const biweeklyPay = realPayrollEst / 2;
        for (let w = 1; w < 13; w += 2) {
          outByWeek[w] += biweeklyPay;
        }
      }

      const forecastRows: WeeklyForecastRow[] = [];
      let running = totalBank;
      for (let w = 0; w < 13; w++) {
        const ws = new Date(startOfToday + w * weekMs);
        const we = new Date(startOfToday + (w + 1) * weekMs - 86400000);
        const fmt = (d: Date) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
        const inf = Number(inByWeek[w].toFixed(2));
        const outf = Number(outByWeek[w].toFixed(2));
        const net = Number((inf - outf).toFixed(2));
        const end = Number((running + net).toFixed(2));
        forecastRows.push({
          weekNum: w + 1,
          label: `${fmt(ws)} – ${fmt(we)}`,
          startBalance: Number(running.toFixed(2)),
          inflows: inf,
          outflows: outf,
          netFlow: net,
          endBalance: end,
        });
        running = end;
      }
      setWeeklyForecast(forecastRows);

    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMetrics();
  }, []);

  const totalExpectedInflow = bankBalance + cxcPending + quedanPending;
  const totalExpectedOutflow = cxpPending + payrollEstimate;
  const netProjection30d = totalExpectedInflow - totalExpectedOutflow;
  const netProjection60d = netProjection30d + (cxcPending * 0.8) - (cxpPending * 0.5);
  const netProjection90d = netProjection60d + (cxcPending * 0.5) - (payrollEstimate);

  const handleExportForecastExcel = async () => {
    const XLSX = await import('xlsx');
    const ws = XLSX.utils.json_to_sheet(
      weeklyForecast.map((w) => ({
        Semana: `S${w.weekNum} (${w.label})`,
        'Saldo Inicial ($)': w.startBalance,
        'Entradas CXC/Quedan ($)': w.inflows,
        'Salidas CXP/Planilla ($)': w.outflows,
        'Flujo Neto ($)': w.netFlow,
        'Saldo Final Proyectado ($)': w.endBalance,
      }))
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Flujo_13_Semanas');
    XLSX.writeFile(wb, `Flujo_Caja_13_Semanas_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const deficitWeek = weeklyForecast.find((w) => w.endBalance < 0);

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card className="bg-card border shadow-sm p-4 rounded-2xl">
          <div className="flex justify-between items-center text-xs font-bold text-slate-400">
            <span>Saldos Líquidos Actuales</span>
            <Wallet size={16} className="text-emerald-500" />
          </div>
          <p className="text-2xl font-black text-slate-800 dark:text-white mt-2">${bankBalance.toLocaleString('en-US', { minimumFractionDigits: 2 })}</p>
          <p className="text-[10px] text-emerald-500 font-semibold mt-1">Bancos y Caja Chica</p>
        </Card>

        <Card className="bg-card border shadow-sm p-4 rounded-2xl">
          <div className="flex justify-between items-center text-xs font-bold text-slate-400">
            <span>Ingresos Esperados (CXC + Quedan)</span>
            <ArrowUpRight size={16} className="text-blue-500" />
          </div>
          <p className="text-2xl font-black text-blue-600 dark:text-blue-400 mt-2">${(cxcPending + quedanPending).toLocaleString('en-US', { minimumFractionDigits: 2 })}</p>
          <p className="text-[10px] text-slate-400 mt-1">CXC: ${cxcPending.toFixed(2)} | Quedan: ${quedanPending.toFixed(2)}</p>
        </Card>

        <Card className="bg-card border shadow-sm p-4 rounded-2xl">
          <div className="flex justify-between items-center text-xs font-bold text-slate-400">
            <span>Egresos Agendados (CXP + Nómina)</span>
            <ArrowDownRight size={16} className="text-rose-500" />
          </div>
          <p className="text-2xl font-black text-rose-600 dark:text-rose-400 mt-2">${totalExpectedOutflow.toLocaleString('en-US', { minimumFractionDigits: 2 })}</p>
          <p className="text-[10px] text-slate-400 mt-1">CXP: ${cxpPending.toFixed(2)} | Planilla: ${payrollEstimate.toFixed(2)}</p>
        </Card>

        <Card className="bg-emerald-500/10 border border-emerald-500/20 shadow-sm p-4 rounded-2xl">
          <div className="flex justify-between items-center text-xs font-bold text-emerald-500">
            <span>Liquidez Neta a 30 Días</span>
            <TrendingUp size={16} />
          </div>
          <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-2">${netProjection30d.toLocaleString('en-US', { minimumFractionDigits: 2 })}</p>
          <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold mt-1">Proyección Positiva Óptima</p>
        </Card>
      </div>

      {/* Proyección Temporal 30 / 60 / 90 Días + 13 Semanas */}
      <Card className="border shadow-sm rounded-2xl bg-card overflow-hidden">
        <CardHeader className="bg-muted/40 border-b border-border p-5 flex flex-wrap flex-row justify-between items-center gap-3">
          <div>
            <CardTitle className="text-base font-black uppercase tracking-tight flex items-center gap-2 text-foreground">
              <Sparkles className="text-indigo-500" size={18} />
              Proyección de Liquidez a 13 Semanas (Cash Flow Forecast)
            </CardTitle>
            <CardDescription className="text-muted-foreground text-xs mt-1">
              Flujo semanal real basado en vencimientos de CXC, CXP, Quedan y Planilla proyectada.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Button onClick={handleExportForecastExcel} variant="outline" size="sm" className="h-8 text-xs font-bold gap-1.5">
              <Download size={12} /> Exportar Excel
            </Button>
            <Button onClick={loadMetrics} variant="outline" size="sm" className="h-8 text-xs font-bold gap-1.5">
              <RefreshCw size={12} /> Recalcular
            </Button>
          </div>
        </CardHeader>

        <CardContent className="p-5 space-y-5">
          {deficitWeek && (
            <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2 font-bold">
              <AlertTriangle size={15} className="shrink-0" />
              Alerta de liquidez: se proyecta déficit en Semana {deficitWeek.weekNum} ({deficitWeek.label}) con saldo final de ${deficitWeek.endBalance.toFixed(2)}.
            </div>
          )}

          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-xs">
              <thead className="bg-muted/40 border-b border-border text-muted-foreground">
                <tr className="text-left">
                  <th className="p-2.5 text-[10px] font-black uppercase">Semana</th>
                  <th className="p-2.5 text-[10px] font-black uppercase text-right">Saldo Inicial</th>
                  <th className="p-2.5 text-[10px] font-black uppercase text-right">Entradas (+)</th>
                  <th className="p-2.5 text-[10px] font-black uppercase text-right">Salidas (-)</th>
                  <th className="p-2.5 text-[10px] font-black uppercase text-right">Flujo Neto</th>
                  <th className="p-2.5 text-[10px] font-black uppercase text-right">Saldo Final</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {weeklyForecast.map((w) => (
                  <tr key={w.weekNum} className={w.endBalance < 0 ? 'bg-rose-500/[0.06]' : 'hover:bg-muted/20'}>
                    <td className="p-2.5 font-bold text-foreground whitespace-nowrap">
                      S{w.weekNum} <span className="text-muted-foreground font-normal font-mono text-[11px]">({w.label})</span>
                    </td>
                    <td className="p-2.5 text-right font-mono">${w.startBalance.toFixed(2)}</td>
                    <td className="p-2.5 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                      {w.inflows > 0 ? `+$${w.inflows.toFixed(2)}` : '—'}
                    </td>
                    <td className="p-2.5 text-right font-mono font-bold text-rose-500">
                      {w.outflows > 0 ? `-$${w.outflows.toFixed(2)}` : '—'}
                    </td>
                    <td className={`p-2.5 text-right font-mono font-bold ${w.netFlow >= 0 ? 'text-blue-600 dark:text-blue-400' : 'text-rose-600'}`}>
                      {w.netFlow >= 0 ? `+$${w.netFlow.toFixed(2)}` : `-$${Math.abs(w.netFlow).toFixed(2)}`}
                    </td>
                    <td className={`p-2.5 text-right font-mono font-black ${w.endBalance >= 0 ? 'text-foreground' : 'text-rose-600'}`}>
                      ${w.endBalance.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-5 rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 space-y-3">
              <div className="flex justify-between items-center">
                <Badge className="bg-indigo-600 text-white font-bold text-[10px]">30 Días</Badge>
                <Calendar size={16} className="text-slate-400" />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Saldo Estimado al Cierre:</p>
              <p className="text-2xl font-black text-slate-800 dark:text-white">${netProjection30d.toLocaleString('en-US', { minimumFractionDigits: 2 })}</p>
              <div className="pt-2 border-t text-[11px] space-y-1 text-slate-600 dark:text-slate-400">
                <div className="flex justify-between"><span>+ Ingresos pactados:</span><span className="text-emerald-500 font-bold">+${(cxcPending + quedanPending).toFixed(2)}</span></div>
                <div className="flex justify-between"><span>- Compromisos de pago:</span><span className="text-rose-500 font-bold">-${totalExpectedOutflow.toFixed(2)}</span></div>
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 space-y-3">
              <div className="flex justify-between items-center">
                <Badge className="bg-blue-600 text-white font-bold text-[10px]">60 Días</Badge>
                <Calendar size={16} className="text-slate-400" />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Saldo Estimado al Cierre:</p>
              <p className="text-2xl font-black text-slate-800 dark:text-white">${netProjection60d.toLocaleString('en-US', { minimumFractionDigits: 2 })}</p>
              <div className="pt-2 border-t text-[11px] space-y-1 text-slate-600 dark:text-slate-400">
                <div className="flex justify-between"><span>+ Recuperación recurrente:</span><span className="text-emerald-500 font-bold">+${(cxcPending * 0.8).toFixed(2)}</span></div>
                <div className="flex justify-between"><span>- Operaciones estimadas:</span><span className="text-rose-500 font-bold">-${(cxpPending * 0.5).toFixed(2)}</span></div>
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 space-y-3">
              <div className="flex justify-between items-center">
                <Badge className="bg-emerald-600 text-white font-bold text-[10px]">90 Días</Badge>
                <Calendar size={16} className="text-slate-400" />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Saldo Estimado al Cierre:</p>
              <p className="text-2xl font-black text-slate-800 dark:text-white">${netProjection90d.toLocaleString('en-US', { minimumFractionDigits: 2 })}</p>
              <div className="pt-2 border-t text-[11px] space-y-1 text-slate-600 dark:text-slate-400">
                <div className="flex justify-between"><span>+ Cobros proyectados:</span><span className="text-emerald-500 font-bold">+${(cxcPending * 0.5).toFixed(2)}</span></div>
                <div className="flex justify-between"><span>- Planilla proyectada:</span><span className="text-rose-500 font-bold">-${payrollEstimate.toFixed(2)}</span></div>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
