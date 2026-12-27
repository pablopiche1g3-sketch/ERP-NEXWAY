'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { supabase } from '@/supabase/client';
import { fetchAllSupabaseRows } from '@/lib/supabase-pagination';
import { useToast } from '@/hooks/use-toast';
import { AlertTriangle, CheckCircle2, FileText, Loader2, RefreshCw, Save, Scale } from 'lucide-react';

const NIIF_NOTES_CONFIG_KEY = 'accounting_niif_notes';

interface Props {
  filterYear: string;
  filterMonth: string;
  journal: any[];
}

export default function InventoryReconciliationAndNiifTab({ filterYear, filterMonth, journal }: Props) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [physicalInvValue, setPhysicalInvValue] = useState(0);
  const [kardexInvValue, setKardexInvValue] = useState(0);
  const [ledger1105Balance, setLedger1105Balance] = useState(0);

  const [notesByPeriod, setNotesByPeriod] = useState<Record<string, string>>({});
  const [savingNotes, setSavingNotes] = useState(false);

  const periodKey = `${filterYear}-${filterMonth}`;

  const loadReconciliation = async () => {
    setLoading(true);
    try {
      const [invRows, stockRows, kardexRows, linesRows, notesCfg] = await Promise.all([
        fetchAllSupabaseRows<any>('inventory', 'sku, cost'),
        fetchAllSupabaseRows<any>('inventory_stock', 'sku, quantity'),
        fetchAllSupabaseRows<any>('kardex', 'sku, balance, unit_cost, created_at', { orderBy: 'created_at', ascending: false, pageSize: 1000, maxPages: 6 }),
        fetchAllSupabaseRows<any>('journal_lines', 'account_code, debit, credit', { pageSize: 1000, maxPages: 10 }),
        supabase.from('system_config').select('value').eq('key', NIIF_NOTES_CONFIG_KEY).maybeSingle(),
      ]);

      const costBySku = new Map<string, number>();
      invRows.forEach((r: any) => costBySku.set(String(r.sku || ''), Number(r.cost || 0)));

      let physVal = 0;
      stockRows.forEach((st: any) => {
        const qty = Number(st.quantity || 0);
        const cost = costBySku.get(String(st.sku || '')) || 0;
        if (qty > 0 && cost > 0) physVal += qty * cost;
      });
      setPhysicalInvValue(Number(physVal.toFixed(2)));

      const latestKardexBySku = new Map<string, { balance: number; unitCost: number }>();
      kardexRows.forEach((k: any) => {
        const sku = String(k.sku || '');
        if (!sku || latestKardexBySku.has(sku)) return;
        latestKardexBySku.set(sku, {
          balance: Number(k.balance || 0),
          unitCost: Number(k.unit_cost || 0) || (costBySku.get(sku) || 0),
        });
      });
      let kVal = 0;
      latestKardexBySku.forEach((v) => {
        if (v.balance > 0 && v.unitCost > 0) kVal += v.balance * v.unitCost;
      });
      setKardexInvValue(Number(kVal.toFixed(2)));

      let bal1105 = 0;
      linesRows.forEach((l: any) => {
        if (String(l.account_code || '').startsWith('1105')) {
          bal1105 += (Number(l.debit) || 0) - (Number(l.credit) || 0);
        }
      });
      setLedger1105Balance(Number(bal1105.toFixed(2)));

      if (notesCfg.data?.value && typeof notesCfg.data.value === 'object') {
        setNotesByPeriod(notesCfg.data.value as Record<string, string>);
      }
    } catch (err) {
      console.error('Error cargando conciliación 1105 y NIIF:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadReconciliation();
  }, [periodKey]);

  // Estado de Flujo de Efectivo Histórico (Método Directo NIIF PYMES) sobre movimientos 1101/1102 del período
  const cashFlowStatement = useMemo(() => {
    let opIn = 0;
    let opOut = 0;
    let invOut = 0;
    let finNet = 0;

    for (const j of journal || []) {
      const ts = String(j.timestamp || j.created_at || '');
      if (!ts.startsWith(periodKey)) continue;
      const lines = Array.isArray(j.lines) ? j.lines : [];
      const codes = lines.map((l: any) => String(l.account_code || ''));
      const cashDelta = lines
        .filter((l: any) => String(l.account_code || '').startsWith('1101') || String(l.account_code || '').startsWith('1102'))
        .reduce((s: number, l: any) => s + (Number(l.debit) || 0) - (Number(l.credit) || 0), 0);
      if (Math.abs(cashDelta) < 0.01) continue;

      const isInvesting = codes.some((c: string) => c.startsWith('1201') || c.startsWith('1202'));
      const isFinancing = codes.some((c: string) => c.startsWith('31') || c.startsWith('22'));

      if (isInvesting) {
        invOut += cashDelta;
      } else if (isFinancing) {
        finNet += cashDelta;
      } else if (cashDelta > 0) {
        opIn += cashDelta;
      } else {
        opOut += Math.abs(cashDelta);
      }
    }

    const opNet = Number((opIn - opOut).toFixed(2));
    const invNet = Number(invOut.toFixed(2));
    const finTotal = Number(finNet.toFixed(2));
    const netChange = Number((opNet + invNet + finTotal).toFixed(2));
    return {
      opIn: Number(opIn.toFixed(2)),
      opOut: Number(opOut.toFixed(2)),
      opNet,
      invNet,
      finTotal,
      netChange,
    };
  }, [journal, periodKey]);

  // Estado de Cambios en el Patrimonio sobre cuentas 3101, 3102, 3103 y resultado neto del período
  const equityStatement = useMemo(() => {
    let capital = 0;
    let legalReserve = 0;
    let retained = 0;
    let periodIncome = 0;
    let periodExpenses = 0;

    for (const j of journal || []) {
      const lines = Array.isArray(j.lines) ? j.lines : [];
      const inYear = String(j.timestamp || j.created_at || '').startsWith(filterYear);
      for (const l of lines) {
        const code = String(l.account_code || '');
        const d = Number(l.debit) || 0;
        const c = Number(l.credit) || 0;
        if (code.startsWith('3101')) capital += c - d;
        else if (code.startsWith('3102')) legalReserve += c - d;
        else if (code.startsWith('3103')) retained += c - d;
        else if (inYear && code.startsWith('4')) periodIncome += c - d;
        else if (inYear && (code.startsWith('5') || code.startsWith('6'))) periodExpenses += d - c;
      }
    }
    const netResult = Number((periodIncome - periodExpenses).toFixed(2));
    const totalEquity = Number((capital + legalReserve + retained + netResult).toFixed(2));
    return {
      capital: Number(capital.toFixed(2)),
      legalReserve: Number(legalReserve.toFixed(2)),
      retained: Number(retained.toFixed(2)),
      netResult,
      totalEquity,
    };
  }, [journal, filterYear]);

  const diffPhysVsLedger = Number((physicalInvValue - ledger1105Balance).toFixed(2));
  const isReconciled = Math.abs(diffPhysVsLedger) < 1;

  const handleSaveNotes = async () => {
    setSavingNotes(true);
    try {
      const { error } = await supabase
        .from('system_config')
        .upsert({ key: NIIF_NOTES_CONFIG_KEY, value: notesByPeriod }, { onConflict: 'key' });
      if (error) throw error;
      toast({ title: 'Notas explicativas guardadas', description: `Notas del período ${periodKey} actualizadas.` });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message });
    } finally {
      setSavingNotes(false);
    }
  };

  if (loading) {
    return (
      <div className="py-12 flex justify-center">
        <Loader2 className="animate-spin text-indigo-500" size={24} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* 1. CONCILIACIÓN INVENTARIO FÍSICO <-> KÁRDEX <-> MAYOR 1105 */}
      <Card className="rounded-2xl border-border/70 bg-card shadow-sm">
        <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle className="text-sm font-black flex items-center gap-2">
              <Scale size={16} className="text-indigo-500" />
              Conciliación Inventario Físico ↔ Kárdex ↔ Mayor (1105)
            </CardTitle>
            <CardDescription className="text-xs">
              Verifica si la mercadería valorizada en bodegas coincide con el saldo contable de la cuenta 1105.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Badge
              variant="outline"
              className={`text-[11px] font-black gap-1 ${
                isReconciled
                  ? 'border-emerald-500/40 text-emerald-600 bg-emerald-500/10'
                  : 'border-amber-500/40 text-amber-600 bg-amber-500/10'
              }`}
            >
              {isReconciled ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}
              {isReconciled ? 'Cuadrado' : `Diferencia $${diffPhysVsLedger.toFixed(2)}`}
            </Badge>
            <Button type="button" size="icon" variant="outline" onClick={loadReconciliation} className="h-8 w-8 rounded-lg">
              <RefreshCw size={13} />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-4 pt-2 grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="p-3 rounded-xl bg-muted/30 border border-border/60">
            <p className="text-[10px] uppercase font-bold text-muted-foreground">Inventario Físico Valorizado</p>
            <p className="text-lg font-black font-mono text-foreground mt-0.5">
              ${physicalInvValue.toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-muted/30 border border-border/60">
            <p className="text-[10px] uppercase font-bold text-muted-foreground">Últimos Saldos Kárdex</p>
            <p className="text-lg font-black font-mono text-foreground mt-0.5">
              ${kardexInvValue.toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-muted/30 border border-border/60">
            <p className="text-[10px] uppercase font-bold text-muted-foreground">Saldo Contable Cuenta 1105</p>
            <p className="text-lg font-black font-mono text-foreground mt-0.5">
              ${ledger1105Balance.toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* 2. ESTADO DE FLUJO DE EFECTIVO HISTÓRICO + CAMBIOS EN EL PATRIMONIO */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="rounded-2xl border-border/70 bg-card shadow-sm">
          <CardHeader className="p-4 pb-2">
            <CardTitle className="text-sm font-black">Estado de Flujo de Efectivo Histórico ({periodKey})</CardTitle>
            <CardDescription className="text-xs">Método directo sobre cuentas 1101 y 1102 registradas en Libro Diario.</CardDescription>
          </CardHeader>
          <CardContent className="p-4 pt-2 space-y-2 text-xs">
            <div className="flex justify-between py-1.5 border-b border-border/50">
              <span className="text-muted-foreground">Cobros de Operación (Entradas)</span>
              <span className="font-mono font-bold text-emerald-600">+${cashFlowStatement.opIn.toFixed(2)}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-border/50">
              <span className="text-muted-foreground">Pagos de Operación (Salidas)</span>
              <span className="font-mono font-bold text-rose-600">-${cashFlowStatement.opOut.toFixed(2)}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-border/50">
              <span className="font-bold">Flujo Neto de Operación</span>
              <span className="font-mono font-black">${cashFlowStatement.opNet.toFixed(2)}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-border/50">
              <span className="text-muted-foreground">Actividades de Inversión (PPE)</span>
              <span className="font-mono font-bold">${cashFlowStatement.invNet.toFixed(2)}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-border/50">
              <span className="text-muted-foreground">Actividades de Financiamiento</span>
              <span className="font-mono font-bold">${cashFlowStatement.finTotal.toFixed(2)}</span>
            </div>
            <div className="flex justify-between pt-2 text-sm font-black">
              <span>Variación Neta de Efectivo</span>
              <span className="font-mono">${cashFlowStatement.netChange.toFixed(2)}</span>
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-border/70 bg-card shadow-sm">
          <CardHeader className="p-4 pb-2">
            <CardTitle className="text-sm font-black">Estado de Cambios en el Patrimonio ({filterYear})</CardTitle>
            <CardDescription className="text-xs">Saldos reales de Capital, Reserva Legal, Utilidades Acumuladas y Resultado del Ejercicio.</CardDescription>
          </CardHeader>
          <CardContent className="p-4 pt-2 space-y-2 text-xs">
            <div className="flex justify-between py-1.5 border-b border-border/50">
              <span className="text-muted-foreground">3101 · Capital Social</span>
              <span className="font-mono font-bold">${equityStatement.capital.toFixed(2)}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-border/50">
              <span className="text-muted-foreground">3102 · Reserva Legal Obligatoria</span>
              <span className="font-mono font-bold">${equityStatement.legalReserve.toFixed(2)}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-border/50">
              <span className="text-muted-foreground">3103 · Utilidades Acumuladas</span>
              <span className="font-mono font-bold">${equityStatement.retained.toFixed(2)}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-border/50">
              <span className="text-muted-foreground">Resultado Neto del Ejercicio ({filterYear})</span>
              <span className={`font-mono font-bold ${equityStatement.netResult >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                ${equityStatement.netResult.toFixed(2)}
              </span>
            </div>
            <div className="flex justify-between pt-2 text-sm font-black">
              <span>Patrimonio Total</span>
              <span className="font-mono">${equityStatement.totalEquity.toFixed(2)}</span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 3. NOTAS EXPLICATIVAS A LOS ESTADOS FINANCIEROS */}
      <Card className="rounded-2xl border-border/70 bg-card shadow-sm">
        <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle className="text-sm font-black flex items-center gap-2">
              <FileText size={15} className="text-indigo-500" />
              Notas Explicativas a los Estados Financieros ({periodKey})
            </CardTitle>
            <CardDescription className="text-xs">
              Documenta políticas contables, bases de medición, contingencias o revelaciones del cierre mensual.
            </CardDescription>
          </div>
          <Button type="button" size="sm" onClick={handleSaveNotes} disabled={savingNotes} className="h-8 text-xs bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5">
            {savingNotes ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />}
            Guardar Notas
          </Button>
        </CardHeader>
        <CardContent className="p-4 pt-2">
          <Textarea
            rows={4}
            value={notesByPeriod[periodKey] || ''}
            onChange={(e) => setNotesByPeriod((prev) => ({ ...prev, [periodKey]: e.target.value }))}
            placeholder="Nota 1. Bases de preparación (NIIF para las PYMES) · Nota 2. Inventarios valuados al costo promedio ponderado · Nota 3. Obligaciones fiscales vigentes..."
            className="text-xs"
          />
        </CardContent>
      </Card>
    </div>
  );
}
