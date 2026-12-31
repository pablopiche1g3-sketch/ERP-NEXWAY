'use client';

import React, { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { supabase } from '@/supabase/client';
import { fetchAllSupabaseRows } from '@/lib/supabase-pagination';
import { useToast } from '@/hooks/use-toast';
import { Loader2, RefreshCw, ShieldCheck } from 'lucide-react';

interface RealClientScore {
  id: string;
  client_name: string;
  score: number;
  risk_level: 'BAJO' | 'MEDIO' | 'ALTO';
  avg_pay_days: number;
  open_balance: number;
  overdue_invoices: number;
  total_invoices: number;
  recommended_limit: number;
}

export default function CreditScoringTab() {
  const { toast } = useToast();
  const [scorings, setScorings] = useState<RealClientScore[]>([]);
  const [loading, setLoading] = useState(true);

  const evaluateRealScoring = async (notify = false) => {
    setLoading(true);
    try {
      const [salesRows, cfgRes, custRows] = await Promise.all([
        fetchAllSupabaseRows<any>('sales', 'id, customer_id, customer_name, total, status, payment_method, created_at'),
        supabase.from('system_config').select('value').eq('key', 'cxc_payments_registry').maybeSingle(),
        fetchAllSupabaseRows<any>('customers', 'id, name, credit_limit, credit_days'),
      ]);

      const cxcMap: Record<string, any[]> =
        cfgRes.data?.value && typeof cfgRes.data.value === 'object' ? (cfgRes.data.value as any) : {};
      const custLimitMap = new Map<string, number>();
      const custCreditDaysMap = new Map<string, number>();
      custRows.forEach((c: any) => {
        custLimitMap.set(c.id, Number(c.credit_limit || 0));
        custCreditDaysMap.set(c.id, Number(c.credit_days || 30));
      });

      const creditSales = salesRows.filter((s: any) => {
        const pm = String(s.payment_method || '').toLowerCase();
        const st = String(s.status || '').toUpperCase();
        return (pm.includes('cred') || st === 'PENDIENTE') && !st.includes('ANUL') && !st.includes('CANCEL');
      });

      const byClient = new Map<
        string,
        {
          id: string;
          name: string;
          totalBilled: number;
          openBalance: number;
          overdueCount: number;
          invoiceCount: number;
          daysAccum: number;
        }
      >();

      const nowMs = Date.now();
      for (const s of creditSales) {
        const key = String(s.customer_id || s.customer_name || 'cliente');
        const name = String(s.customer_name || 'Cliente Crédito');
        const total = Number(s.total || 0);
        const abonos = Array.isArray(cxcMap[s.id])
          ? cxcMap[s.id].reduce((sum: number, p: any) => sum + (Number(p?.amount) || 0), 0)
          : 0;
        const balance = Math.max(0, total - abonos);
        const createdMs = new Date(s.created_at || nowMs).getTime();
        const creditDays = Number(custCreditDaysMap.get(s.customer_id) || 30);
        const ageDays = Math.max(0, Math.floor((nowMs - createdMs) / 86400000));
        const isOverdue = balance > 0.01 && ageDays > creditDays;

        const prev = byClient.get(key) || {
          id: key,
          name,
          totalBilled: 0,
          openBalance: 0,
          overdueCount: 0,
          invoiceCount: 0,
          daysAccum: 0,
        };
        prev.totalBilled += total;
        prev.openBalance += balance;
        prev.overdueCount += isOverdue ? 1 : 0;
        prev.invoiceCount += 1;
        prev.daysAccum += ageDays;
        byClient.set(key, prev);
      }

      const evaluated: RealClientScore[] = Array.from(byClient.values())
        .map((c) => {
          const avgDays = c.invoiceCount > 0 ? Math.round(c.daysAccum / c.invoiceCount) : 0;
          const overdueRatio = c.invoiceCount > 0 ? c.overdueCount / c.invoiceCount : 0;
          let score = 95 - Math.round(overdueRatio * 55) - Math.max(0, avgDays - 30);
          score = Math.min(100, Math.max(15, score));
          const risk_level: 'BAJO' | 'MEDIO' | 'ALTO' =
            score >= 80 ? 'BAJO' : score >= 55 ? 'MEDIO' : 'ALTO';
          const currentLimit = custLimitMap.get(c.id) || 0;
          const baseSuggested = Math.max(currentLimit, c.totalBilled * 0.4);
          const recommended_limit =
            risk_level === 'BAJO'
              ? Number(baseSuggested.toFixed(2))
              : risk_level === 'MEDIO'
              ? Number((baseSuggested * 0.65).toFixed(2))
              : Number((baseSuggested * 0.25).toFixed(2));

          return {
            id: c.id,
            client_name: c.name,
            score,
            risk_level,
            avg_pay_days: avgDays,
            open_balance: Number(c.openBalance.toFixed(2)),
            overdue_invoices: c.overdueCount,
            total_invoices: c.invoiceCount,
            recommended_limit,
          };
        })
        .sort((a, b) => a.score - b.score);

      setScorings(evaluated);
      if (notify) {
        toast({
          title: 'Evaluación de Riesgo Actualizada',
          description: `Se analizaron ${evaluated.length} clientes con historial real de crédito.`,
        });
      }
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error evaluando cartera', description: err?.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void evaluateRealScoring(false);
  }, []);

  return (
    <div className="space-y-4 animate-in fade-in duration-300">
      <Card className="border shadow-sm rounded-2xl bg-card overflow-hidden">
        <CardHeader className="bg-card text-card-foreground p-5 border-b border-border flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <CardTitle className="text-base font-black uppercase tracking-tight flex items-center gap-2 text-foreground">
              <ShieldCheck className="text-emerald-500" size={18} />
              Evaluación de Riesgo Crediticio
            </CardTitle>
            <CardDescription className="text-muted-foreground text-xs mt-1">
              Calificación calculada en vivo según historial real de créditos, facturas vencidas y días promedio de cobranza.
            </CardDescription>
          </div>

          <Button
            onClick={() => evaluateRealScoring(true)}
            disabled={loading}
            className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs h-9 rounded-xl gap-1.5"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            {loading ? 'Calculando...' : 'Recalcular Cartera'}
          </Button>
        </CardHeader>

        <CardContent className="p-5">
          {loading ? (
            <div className="py-12 flex justify-center">
              <Loader2 className="animate-spin text-emerald-500" size={26} />
            </div>
          ) : scorings.length === 0 ? (
            <div className="border border-dashed p-8 rounded-2xl bg-card text-center space-y-2">
              <ShieldCheck size={24} className="mx-auto text-emerald-500" />
              <h4 className="text-sm font-bold text-foreground">Sin historial de ventas al crédito</h4>
              <p className="text-xs text-muted-foreground max-w-md mx-auto">
                Cuando existan facturas emitidas a crédito, aquí aparecerá el nivel de riesgo y el límite sugerido por cliente.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {scorings.map((sc) => (
                <div key={sc.id} className="p-4 rounded-2xl border border-border bg-card space-y-3">
                  <div className="flex justify-between items-start gap-2">
                    <div className="min-w-0">
                      <h4 className="text-xs font-black text-foreground truncate">{sc.client_name}</h4>
                      <p className="text-[10.5px] text-muted-foreground mt-0.5">
                        {sc.total_invoices} docs · {sc.overdue_invoices} vencida(s) · {sc.avg_pay_days} días prom.
                      </p>
                    </div>
                    <Badge
                      className={`text-[9px] font-black uppercase px-2 py-0.5 border-0 shrink-0 ${
                        sc.risk_level === 'BAJO'
                          ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                          : sc.risk_level === 'MEDIO'
                          ? 'bg-amber-500/20 text-amber-600 dark:text-amber-400'
                          : 'bg-rose-500/20 text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      Riesgo {sc.risk_level}
                    </Badge>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-bold">
                      <span className="text-muted-foreground">Puntaje Crediticio:</span>
                      <span
                        className={
                          sc.score >= 80
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : sc.score >= 55
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }
                      >
                        {sc.score} / 100
                      </span>
                    </div>
                    <div className="w-full bg-muted h-2 rounded-full overflow-hidden">
                      <div
                        className={`h-full ${
                          sc.score >= 80 ? 'bg-emerald-500' : sc.score >= 55 ? 'bg-amber-500' : 'bg-rose-500'
                        }`}
                        style={{ width: `${sc.score}%` }}
                      />
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-border flex justify-between items-center text-[11px]">
                    <span className="text-muted-foreground">
                      Saldo abierto: <strong className="font-mono text-foreground">${sc.open_balance.toFixed(2)}</strong>
                    </span>
                    <span className="font-mono font-black text-foreground">
                      Sug. ${sc.recommended_limit.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
