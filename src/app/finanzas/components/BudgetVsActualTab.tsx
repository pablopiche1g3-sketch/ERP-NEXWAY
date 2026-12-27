'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { supabase } from '@/supabase/client';
import { loadAccountingCatalog, type AccountingAccount } from '@/lib/accounting-catalog';
import { loadCostCenters, type CostCenterRecord } from '@/lib/cost-centers';
import { useToast } from '@/hooks/use-toast';
import { Target, Save, Loader2, AlertTriangle, CheckCircle2, TrendingUp } from 'lucide-react';

const BUDGETS_CONFIG_KEY = 'finance_monthly_budgets';

export default function BudgetVsActualTab() {
  const { toast } = useToast();
  const [period, setPeriod] = useState(() => new Date().toISOString().slice(0, 7));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [expenseAccounts, setExpenseAccounts] = useState<AccountingAccount[]>([]);
  const [costCenters, setCostCenters] = useState<CostCenterRecord[]>([]);
  const [selectedCostCenterId, setSelectedCostCenterId] = useState<string>('ALL');
  const [budgetsByPeriod, setBudgetsByPeriod] = useState<Record<string, Record<string, number>>>({});
  const [actualByAccount, setActualByAccount] = useState<Record<string, number>>({});

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const [catalog, centers, cfgRes, journalRes] = await Promise.all([
          loadAccountingCatalog(),
          loadCostCenters(),
          supabase.from('system_config').select('value').eq('key', BUDGETS_CONFIG_KEY).maybeSingle(),
          supabase
            .from('journal')
            .select('id, created_at, cost_center_id, journal_lines(account_code, debit, credit)')
            .order('created_at', { ascending: false })
            .limit(1500),
        ]);

        const expAccs = catalog.filter((a) => (a.group === 'Gastos' || a.group === 'Costos') && a.active !== false);
        setExpenseAccounts(expAccs);
        setCostCenters(centers.filter((c) => c.active));

        const savedBudgets =
          cfgRes.data?.value && typeof cfgRes.data.value === 'object'
            ? (cfgRes.data.value as Record<string, Record<string, number>>)
            : {};
        setBudgetsByPeriod(savedBudgets);

        const actuals: Record<string, number> = {};
        (journalRes.data || []).forEach((j: any) => {
          if (!String(j.created_at || '').startsWith(period)) return;
          if (selectedCostCenterId !== 'ALL' && String(j.cost_center_id || '') !== selectedCostCenterId) return;
          (j.journal_lines || []).forEach((l: any) => {
            const code = String(l.account_code || '').trim();
            if (!code.startsWith('5') && !code.startsWith('6')) return;
            const net = (Number(l.debit) || 0) - (Number(l.credit) || 0);
            actuals[code] = Number(((actuals[code] || 0) + net).toFixed(2));
          });
        });
        setActualByAccount(actuals);
      } catch (err) {
        console.error('Error cargando presupuesto vs real:', err);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [period, selectedCostCenterId]);

  const currentBudgets = budgetsByPeriod[period] || {};

  const handleBudgetChange = (code: string, val: string) => {
    const num = Math.max(0, parseFloat(val) || 0);
    setBudgetsByPeriod((prev) => ({
      ...prev,
      [period]: {
        ...(prev[period] || {}),
        [code]: num,
      },
    }));
  };

  const handleSaveBudgets = async () => {
    setSaving(true);
    try {
      const { error } = await supabase
        .from('system_config')
        .upsert({ key: BUDGETS_CONFIG_KEY, value: budgetsByPeriod }, { onConflict: 'key' });
      if (error) throw error;
      toast({ title: 'Presupuesto guardado ✓', description: `Metas de gasto para ${period} actualizadas.` });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message || 'No se pudo guardar el presupuesto.' });
    } finally {
      setSaving(false);
    }
  };

  const rows = useMemo(() => {
    return expenseAccounts.map((acc) => {
      const budgeted = Number(currentBudgets[acc.code] || 0);
      const actual = Math.max(0, Number(actualByAccount[acc.code] || 0));
      const variance = Number((budgeted - actual).toFixed(2));
      const pct = budgeted > 0 ? Number(((actual / budgeted) * 100).toFixed(1)) : actual > 0 ? 100 : 0;
      const status: 'OK' | 'WARN' | 'OVER' | 'NONE' =
        budgeted <= 0 && actual <= 0
          ? 'NONE'
          : budgeted > 0 && actual > budgeted
          ? 'OVER'
          : budgeted > 0 && pct >= 85
          ? 'WARN'
          : 'OK';
      return { acc, budgeted, actual, variance, pct, status };
    });
  }, [expenseAccounts, currentBudgets, actualByAccount]);

  const totals = useMemo(() => {
    const budgeted = rows.reduce((s, r) => s + r.budgeted, 0);
    const actual = rows.reduce((s, r) => s + r.actual, 0);
    const pct = budgeted > 0 ? (actual / budgeted) * 100 : 0;
    return {
      budgeted: Number(budgeted.toFixed(2)),
      actual: Number(actual.toFixed(2)),
      variance: Number((budgeted - actual).toFixed(2)),
      pct: Number(pct.toFixed(1)),
    };
  }, [rows]);

  return (
    <Card className="bg-card border-border shadow-sm rounded-2xl overflow-hidden">
      <CardHeader className="p-5 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <CardTitle className="text-base font-black flex items-center gap-2">
            <Target size={18} className="text-indigo-500" /> Presupuesto Mensual vs. Gasto Real
          </CardTitle>
          <CardDescription className="text-xs">
            Asigna un tope mensual por cuenta de gasto/costo y monitorea en tiempo real las desviaciones contra el Libro Diario.
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedCostCenterId}
            onChange={(e) => setSelectedCostCenterId(e.target.value)}
            className="h-9 rounded-xl border border-border bg-background px-2.5 text-xs font-bold"
            title="Filtrar ejecución real por Centro de Costo"
          >
            <option value="ALL">Todos los Centros de Costo</option>
            {costCenters.map((cc) => (
              <option key={cc.id} value={cc.id}>
                {cc.code} · {cc.name}
              </option>
            ))}
          </select>
          <Input
            type="month"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className="w-40 h-9 text-xs font-bold rounded-xl"
          />
          <Button
            type="button"
            size="sm"
            disabled={saving}
            onClick={handleSaveBudgets}
            className="h-9 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold gap-1.5"
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            Guardar Presupuesto
          </Button>
        </div>
      </CardHeader>

      <CardContent className="p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-border bg-muted/30 p-3">
            <span className="text-[10px] font-black uppercase text-muted-foreground">Presupuestado ({period})</span>
            <div className="text-lg font-black font-mono text-foreground mt-0.5">${totals.budgeted.toFixed(2)}</div>
          </div>
          <div className="rounded-xl border border-border bg-muted/30 p-3">
            <span className="text-[10px] font-black uppercase text-muted-foreground">Ejecutado Real</span>
            <div className="text-lg font-black font-mono text-indigo-600 dark:text-indigo-400 mt-0.5">${totals.actual.toFixed(2)}</div>
          </div>
          <div className="rounded-xl border border-border bg-muted/30 p-3">
            <span className="text-[10px] font-black uppercase text-muted-foreground">Disponible / Desviación</span>
            <div className={`text-lg font-black font-mono mt-0.5 ${totals.variance >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600'}`}>
              {totals.variance >= 0 ? `+$${totals.variance.toFixed(2)}` : `-$${Math.abs(totals.variance).toFixed(2)}`} ({totals.pct}%)
            </div>
          </div>
        </div>

        {loading ? (
          <div className="py-10 flex justify-center">
            <Loader2 size={24} className="animate-spin text-indigo-500" />
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-xs">
              <thead className="bg-muted/40 border-b border-border text-muted-foreground">
                <tr className="text-left">
                  <th className="p-3 text-[10px] font-black uppercase">Cuenta</th>
                  <th className="p-3 text-[10px] font-black uppercase w-36">Presupuesto ($)</th>
                  <th className="p-3 text-[10px] font-black uppercase text-right">Ejecutado ($)</th>
                  <th className="p-3 text-[10px] font-black uppercase text-right">Desviación ($)</th>
                  <th className="p-3 text-[10px] font-black uppercase text-center">Ejecución</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {rows.map((r) => (
                  <tr key={r.acc.code} className="hover:bg-muted/20">
                    <td className="p-3">
                      <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400 mr-2">{r.acc.code}</span>
                      <span className="font-semibold text-foreground">{r.acc.name}</span>
                    </td>
                    <td className="p-3">
                      <Input
                        type="number"
                        step="0.01"
                        min={0}
                        placeholder="0.00"
                        value={currentBudgets[r.acc.code] ?? ''}
                        onChange={(e) => handleBudgetChange(r.acc.code, e.target.value)}
                        className="h-8 w-28 text-xs font-mono font-bold"
                      />
                    </td>
                    <td className="p-3 text-right font-mono font-bold text-foreground">${r.actual.toFixed(2)}</td>
                    <td className={`p-3 text-right font-mono font-bold ${r.variance >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600'}`}>
                      {r.variance >= 0 ? `+$${r.variance.toFixed(2)}` : `-$${Math.abs(r.variance).toFixed(2)}`}
                    </td>
                    <td className="p-3 text-center">
                      {r.status === 'OVER' ? (
                        <Badge className="bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/35 text-[10px] font-black gap-1">
                          <AlertTriangle size={11} /> {r.pct}% Excedido
                        </Badge>
                      ) : r.status === 'WARN' ? (
                        <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35 text-[10px] font-black gap-1">
                          <TrendingUp size={11} /> {r.pct}% Alerta
                        </Badge>
                      ) : r.status === 'OK' ? (
                        <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/35 text-[10px] font-black gap-1">
                          <CheckCircle2 size={11} /> {r.pct}% En meta
                        </Badge>
                      ) : (
                        <span className="text-[10px] text-muted-foreground">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
