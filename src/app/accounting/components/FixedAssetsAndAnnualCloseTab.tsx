'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { supabase } from '@/supabase/client';
import { postDoubleEntryJournal } from '@/lib/accounting-journal';
import { useToast } from '@/hooks/use-toast';
import {
  Building2,
  Calculator,
  CheckCircle2,
  Download,
  Loader2,
  Lock,
  Plus,
  Trash2,
  TrendingDown,
} from 'lucide-react';

const FIXED_ASSETS_CONFIG_KEY = 'accounting_fixed_assets';
const ANNUAL_CLOSINGS_CONFIG_KEY = 'accounting_annual_closings';

export type FixedAssetCategorySv =
  | 'EQUIPO_COMPUTO'
  | 'VEHICULOS'
  | 'MAQUINARIA_MOBILIARIO'
  | 'EDIFICACIONES';

const ASSET_CATEGORY_SV: Record<FixedAssetCategorySv, { label: string; annualRatePct: number; usefulMonths: number }> = {
  EQUIPO_COMPUTO: { label: 'Equipo de Cómputo (50%/año · 2 años)', annualRatePct: 50, usefulMonths: 24 },
  VEHICULOS: { label: 'Vehículos (25%/año · 4 años)', annualRatePct: 25, usefulMonths: 48 },
  MAQUINARIA_MOBILIARIO: { label: 'Maquinaria y Mobiliario (20%/año · 5 años)', annualRatePct: 20, usefulMonths: 60 },
  EDIFICACIONES: { label: 'Edificaciones (5%/año · 20 años)', annualRatePct: 5, usefulMonths: 240 },
};

export interface FixedAssetItem {
  id: string;
  code: string;
  name: string;
  category: FixedAssetCategorySv;
  acquisitionDate: string; // YYYY-MM-DD
  cost: number;
  residualValue: number;
  branchName: string;
  depreciatedMonths: string[]; // ['2026-12', ...]
}

interface FixedAssetsAndAnnualCloseTabProps {
  sales: any[];
  purchases: any[];
  journal: any[];
  branches: any[];
  filterYear: string;
  filterMonth: string;
  onRefresh: () => void;
}

export default function FixedAssetsAndAnnualCloseTab({
  sales,
  purchases,
  journal,
  branches,
  filterYear,
  filterMonth,
  onRefresh,
}: FixedAssetsAndAnnualCloseTabProps) {
  const { toast } = useToast();
  const [assets, setAssets] = useState<FixedAssetItem[]>([]);
  const [annualClosings, setAnnualClosings] = useState<Record<string, any>>({});
  const [payrollHistory, setPayrollHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingAsset, setSavingAsset] = useState(false);
  const [postingDep, setPostingDep] = useState(false);
  const [postingAnnualClose, setPostingAnnualClose] = useState(false);

  const [assetCode, setAssetCode] = useState('');
  const [assetName, setAssetName] = useState('');
  const [assetCategory, setAssetCategory] = useState<FixedAssetCategorySv>('MAQUINARIA_MOBILIARIO');
  const [assetDate, setAssetDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [assetCost, setAssetCost] = useState('');
  const [assetResidual, setAssetResidual] = useState('0');
  const [assetBranch, setAssetBranch] = useState('');

  const periodKey = `${filterYear}-${filterMonth}`;

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const { data } = await supabase
          .from('system_config')
          .select('key, value')
          .in('key', [FIXED_ASSETS_CONFIG_KEY, ANNUAL_CLOSINGS_CONFIG_KEY, 'payroll_hr_registry']);
        const rows = data || [];
        const rawAssets = rows.find((r: any) => r.key === FIXED_ASSETS_CONFIG_KEY)?.value;
        const rawClosings = rows.find((r: any) => r.key === ANNUAL_CLOSINGS_CONFIG_KEY)?.value;
        const rawPayroll = rows.find((r: any) => r.key === 'payroll_hr_registry')?.value;

        setAssets(Array.isArray(rawAssets) ? rawAssets : []);
        setAnnualClosings(rawClosings && typeof rawClosings === 'object' ? rawClosings : {});
        setPayrollHistory(Array.isArray((rawPayroll as any)?.history) ? (rawPayroll as any).history : []);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const persistAssets = async (nextList: FixedAssetItem[]) => {
    const { error } = await supabase
      .from('system_config')
      .upsert({ key: FIXED_ASSETS_CONFIG_KEY, value: nextList }, { onConflict: 'key' });
    if (error) throw error;
    setAssets(nextList);
  };

  const handleAddAsset = async () => {
    const costNum = parseFloat(assetCost) || 0;
    const resNum = Math.max(0, parseFloat(assetResidual) || 0);
    if (!assetName.trim() || costNum <= 0) {
      toast({ variant: 'destructive', title: 'Campos incompletos', description: 'Ingresa nombre y costo del activo fijo.' });
      return;
    }
    setSavingAsset(true);
    try {
      const nextItem: FixedAssetItem = {
        id: `af_${Date.now()}`,
        code: assetCode.trim().toUpperCase() || `AF-${String(assets.length + 1).padStart(3, '0')}`,
        name: assetName.trim(),
        category: assetCategory,
        acquisitionDate: assetDate,
        cost: Number(costNum.toFixed(2)),
        residualValue: Number(Math.min(costNum, resNum).toFixed(2)),
        branchName: assetBranch || branches[0]?.name || 'Principal',
        depreciatedMonths: [],
      };
      await persistAssets([nextItem, ...assets]);
      setAssetCode('');
      setAssetName('');
      setAssetCost('');
      setAssetResidual('0');
      toast({ title: 'Activo fijo registrado ✓', description: `${nextItem.code} · ${nextItem.name}` });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message });
    } finally {
      setSavingAsset(false);
    }
  };

  const handleDeleteAsset = async (id: string) => {
    const nextList = assets.filter((a) => a.id !== id);
    await persistAssets(nextList);
    toast({ title: 'Activo eliminado' });
  };

  const assetCalcs = useMemo(() => {
    return assets.map((a) => {
      const meta = ASSET_CATEGORY_SV[a.category] || ASSET_CATEGORY_SV.MAQUINARIA_MOBILIARIO;
      const depreciable = Math.max(0, a.cost - (a.residualValue || 0));
      const monthlyDep = Number((depreciable / meta.usefulMonths).toFixed(2));
      const monthsDone = Array.isArray(a.depreciatedMonths) ? a.depreciatedMonths.length : 0;
      const accumulatedDep = Number(Math.min(depreciable, monthlyDep * monthsDone).toFixed(2));
      const bookValue = Number(Math.max(a.residualValue || 0, a.cost - accumulatedDep).toFixed(2));
      const alreadyPostedThisPeriod = Array.isArray(a.depreciatedMonths) && a.depreciatedMonths.includes(periodKey);
      const isFullyDepreciated = accumulatedDep >= depreciable - 0.01;
      return {
        ...a,
        meta,
        monthlyDep,
        accumulatedDep,
        bookValue,
        alreadyPostedThisPeriod,
        isFullyDepreciated,
      };
    });
  }, [assets, periodKey]);

  const pendingMonthlyDepTotal = useMemo(() => {
    return Number(
      assetCalcs
        .filter((a) => !a.alreadyPostedThisPeriod && !a.isFullyDepreciated)
        .reduce((s, a) => s + a.monthlyDep, 0)
        .toFixed(2)
    );
  }, [assetCalcs]);

  const handlePostMonthlyDepreciation = async () => {
    const eligible = assetCalcs.filter((a) => !a.alreadyPostedThisPeriod && !a.isFullyDepreciated && a.monthlyDep > 0);
    if (eligible.length === 0) {
      toast({ title: 'Sin depreciación pendiente', description: `Todos los activos ya fueron depreciados para ${periodKey}.` });
      return;
    }
    setPostingDep(true);
    try {
      const totalDep = Number(eligible.reduce((s, a) => s + a.monthlyDep, 0).toFixed(2));
      const res = await postDoubleEntryJournal({
        description: `Depreciación Mensual de Activos Fijos (${periodKey}) · ${eligible.length} activo(s) [Art. 30 Ley ISR]`,
        amount: totalDep,
        type: 'Avanzado',
        lines: [
          { account_code: '6106', account_name: 'Gasto por Depreciación', debit: totalDep, credit: 0 },
          { account_code: '1202', account_name: 'Depreciación Acumulada de PPE (-)', debit: 0, credit: totalDep },
        ],
      });
      if (!res.success) {
        throw res.error || new Error('No se pudo contabilizar la depreciación.');
      }
      const eligibleIds = new Set(eligible.map((e) => e.id));
      const nextList = assets.map((a) =>
        eligibleIds.has(a.id)
          ? { ...a, depreciatedMonths: Array.from(new Set([...(a.depreciatedMonths || []), periodKey])) }
          : a
      );
      await persistAssets(nextList);
      toast({
        title: `Depreciación ${periodKey} contabilizada ✓`,
        description: `Partida por $${totalDep.toFixed(2)} (6106 Debe vs 1202 Haber) asentada en Libro Diario.`,
      });
      onRefresh();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message || 'Error al contabilizar depreciación.' });
    } finally {
      setPostingDep(false);
    }
  };

  // --- CÁLCULO DE CIERRE FISCAL ANUAL (F-11 + F-910 + RESERVA LEGAL 7%) ---
  const annualSummary = useMemo(() => {
    const yearPrefix = `${filterYear}-`;
    const yearSales = (sales || []).filter(
      (s: any) => s.status !== 'CANCELADA' && String(s.timestamp || s.created_at || '').startsWith(yearPrefix)
    );
    const yearPurchases = (purchases || []).filter((p: any) =>
      String(p.timestamp || p.created_at || '').startsWith(yearPrefix)
    );
    const yearExpenses = (journal || []).filter(
      (j: any) => j.type === 'Egreso' && String(j.timestamp || '').startsWith(yearPrefix)
    );

    const grossIncome = Number(yearSales.reduce((s: number, r: any) => s + (Number(r.total) || 0), 0).toFixed(2));
    const totalCosts = Number(yearPurchases.reduce((s: number, r: any) => s + (Number(r.total) || 0), 0).toFixed(2));
    const totalOpEx = Number(yearExpenses.reduce((s: number, r: any) => s + (Number(r.amount) || 0), 0).toFixed(2));
    const preTaxProfit = Number((grossIncome - totalCosts - totalOpEx).toFixed(2));

    // Art. 123 Código de Comercio SV: Reserva Legal 7% sobre utilidades antes de impuesto
    const legalReserve7 = preTaxProfit > 0 ? Number((preTaxProfit * 0.07).toFixed(2)) : 0;
    const taxableBase = Math.max(0, Number((preTaxProfit - legalReserve7).toFixed(2)));
    // Art. 41 Ley ISR SV: 25% si ingresos <= $150,000; 30% si > $150,000
    const isrRate = grossIncome > 150000 ? 0.3 : 0.25;
    const annualIsr = Number((taxableBase * isrRate).toFixed(2));
    const estimatedPagoACuenta = Number((grossIncome * 0.0175).toFixed(2));
    const netIsrPayable = Number(Math.max(0, annualIsr - estimatedPagoACuenta).toFixed(2));
    const netProfitAfterTax = Number((preTaxProfit - legalReserve7 - annualIsr).toFixed(2));

    // F-910: Retenciones anuales de ISR por colaborador desde planillas procesadas
    const f910ByEmp = new Map<string, { name: string; email: string; gross: number; isr: number }>();
    (payrollHistory || [])
      .filter((run: any) => run.status !== 'ANULADA' && String(run.period || '').startsWith(yearPrefix))
      .forEach((run: any) => {
        (run.details || []).forEach((d: any) => {
          const key = d.profile_id || d.employee_email || d.employee_name;
          const prev = f910ByEmp.get(key) || {
            name: d.employee_name || 'Colaborador',
            email: d.employee_email || '',
            gross: 0,
            isr: 0,
          };
          prev.gross = Number((prev.gross + Number(d.baseSalary || 0) + Number(d.overtimeBonus || 0) + Number(d.commissionsBonus || 0)).toFixed(2));
          prev.isr = Number((prev.isr + Number(d.renta || 0)).toFixed(2));
          f910ByEmp.set(key, prev);
        });
      });

    const f910Rows = Array.from(f910ByEmp.values()).sort((a, b) => b.gross - a.gross);

    return {
      grossIncome,
      totalCosts,
      totalOpEx,
      preTaxProfit,
      legalReserve7,
      taxableBase,
      isrRatePct: isrRate * 100,
      annualIsr,
      estimatedPagoACuenta,
      netIsrPayable,
      netProfitAfterTax,
      f910Rows,
      isClosed: Boolean(annualClosings[filterYear]?.closed),
      closedAt: annualClosings[filterYear]?.closedAt || null,
    };
  }, [sales, purchases, journal, payrollHistory, filterYear, annualClosings]);

  const handleExecuteAnnualClose = async () => {
    if (annualSummary.isClosed) return;
    if (
      typeof window !== 'undefined' &&
      !window.confirm(
        `¿Ejecutar Asiento de Cierre Anual ${filterYear}? Se asentará Reserva Legal (7%: $${annualSummary.legalReserve7.toFixed(2)}) y Utilidad Neta ($${annualSummary.netProfitAfterTax.toFixed(2)}) en Patrimonio.`
      )
    ) {
      return;
    }
    setPostingAnnualClose(true);
    try {
      const amount = Math.max(0.01, Math.abs(annualSummary.preTaxProfit));
      const lines =
        annualSummary.preTaxProfit >= 0
          ? [
              { account_code: '4101', account_name: 'Cierre de Resultados del Ejercicio', debit: annualSummary.preTaxProfit, credit: 0 },
              ...(annualSummary.legalReserve7 > 0
                ? [{ account_code: '3102', account_name: 'Reserva Legal Obligatoria (7%)', debit: 0, credit: annualSummary.legalReserve7 }]
                : []),
              ...(annualSummary.annualIsr > 0
                ? [{ account_code: '2105', account_name: 'ISR Anual por Pagar (F-11)', debit: 0, credit: annualSummary.annualIsr }]
                : []),
              { account_code: '3103', account_name: 'Utilidades Acumuladas', debit: 0, credit: Math.max(0, annualSummary.netProfitAfterTax) },
            ]
          : [
              { account_code: '3103', account_name: 'Pérdida del Ejercicio (Patrimonio)', debit: amount, credit: 0 },
              { account_code: '5101', account_name: 'Cierre de Resultados del Ejercicio', debit: 0, credit: amount },
            ];

      const res = await postDoubleEntryJournal({
        description: `ASIENTO DE CIERRE CONTABLE ANUAL ${filterYear} (Reserva Legal 7% + ISR F-11 + Utilidad Neta)`,
        amount,
        type: 'Avanzado',
        lines,
      });
      if (!res.success) throw res.error || new Error('No se pudo asentar el cierre anual.');

      const nextClosings = {
        ...annualClosings,
        [filterYear]: {
          closed: true,
          closedAt: new Date().toISOString(),
          journalId: res.journalId || null,
          preTaxProfit: annualSummary.preTaxProfit,
          legalReserve7: annualSummary.legalReserve7,
          annualIsr: annualSummary.annualIsr,
          netProfitAfterTax: annualSummary.netProfitAfterTax,
        },
      };
      await supabase
        .from('system_config')
        .upsert({ key: ANNUAL_CLOSINGS_CONFIG_KEY, value: nextClosings }, { onConflict: 'key' });
      setAnnualClosings(nextClosings);
      toast({ title: `Cierre Anual ${filterYear} ejecutado ✓`, description: 'Partida de cierre registrada en el Libro Diario.' });
      onRefresh();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error en cierre anual', description: err?.message });
    } finally {
      setPostingAnnualClose(false);
    }
  };

  const handleExportAnnualPackageExcel = async () => {
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();

    const f11Sheet = XLSX.utils.json_to_sheet([
      { Concepto: `Ejercicio Fiscal`, Valor: filterYear },
      { Concepto: 'Ingresos Brutos Anuales ($)', Valor: annualSummary.grossIncome },
      { Concepto: 'Costos / Compras Anuales ($)', Valor: annualSummary.totalCosts },
      { Concepto: 'Gastos Operativos Anuales ($)', Valor: annualSummary.totalOpEx },
      { Concepto: 'Utilidad Antes de Reserva e ISR ($)', Valor: annualSummary.preTaxProfit },
      { Concepto: 'Reserva Legal Obligatoria 7% ($)', Valor: annualSummary.legalReserve7 },
      { Concepto: 'Renta Imponible ($)', Valor: annualSummary.taxableBase },
      { Concepto: `ISR Anual (${annualSummary.isrRatePct}%) ($)`, Valor: annualSummary.annualIsr },
      { Concepto: '(-) Pago a Cuenta Estimado 1.75% ($)', Valor: annualSummary.estimatedPagoACuenta },
      { Concepto: 'ISR Neto a Pagar F-11 ($)', Valor: annualSummary.netIsrPayable },
      { Concepto: 'Utilidad Neta del Ejercicio ($)', Valor: annualSummary.netProfitAfterTax },
    ]);
    XLSX.utils.book_append_sheet(wb, f11Sheet, `F11_Renta_${filterYear}`);

    const f910Sheet = XLSX.utils.json_to_sheet(
      annualSummary.f910Rows.length > 0
        ? annualSummary.f910Rows.map((r) => ({
            Colaborador: r.name,
            Correo: r.email,
            'Devengado Anual ($)': r.gross,
            'ISR Retenido Anual ($)': r.isr,
          }))
        : [{ Colaborador: 'Sin planillas procesadas en el año', Correo: '', 'Devengado Anual ($)': 0, 'ISR Retenido Anual ($)': 0 }]
    );
    XLSX.utils.book_append_sheet(wb, f910Sheet, `F910_Retenciones_${filterYear}`);

    const assetsSheet = XLSX.utils.json_to_sheet(
      assetCalcs.length > 0
        ? assetCalcs.map((a) => ({
            Código: a.code,
            Activo: a.name,
            Categoría: a.meta.label,
            'Fecha Adq.': a.acquisitionDate,
            Sucursal: a.branchName,
            'Costo Histórico ($)': a.cost,
            'Deprec. Mensual ($)': a.monthlyDep,
            'Deprec. Acumulada ($)': a.accumulatedDep,
            'Valor en Libros ($)': a.bookValue,
          }))
        : [{ Código: 'Sin activos registrados', Activo: '' }]
    );
    XLSX.utils.book_append_sheet(wb, assetsSheet, 'Activos_Fijos');

    XLSX.writeFile(wb, `Paquete_Cierre_Anual_SV_${filterYear}.xlsx`);
    toast({ title: 'Paquete Anual exportado ✓', description: `Archivo Paquete_Cierre_Anual_SV_${filterYear}.xlsx descargado.` });
  };

  return (
    <div className="space-y-6">
      {/* SECCIÓN 1: ACTIVOS FIJOS Y DEPRECIACIÓN (ART. 30 LEY ISR SV) */}
      <Card className="bg-card border-border shadow-sm rounded-2xl overflow-hidden">
        <CardHeader className="p-5 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base font-black flex items-center gap-2">
              <Building2 size={18} className="text-indigo-500" /> Activos Fijos y Depreciación Mensual (Art. 30 Ley ISR)
            </CardTitle>
            <CardDescription className="text-xs">
              Control de maquinaria, vehículos, equipo de cómputo y edificios con asiento automático mensual (6106 vs 1202).
            </CardDescription>
          </div>
          <Button
            type="button"
            size="sm"
            disabled={postingDep || pendingMonthlyDepTotal <= 0}
            onClick={handlePostMonthlyDepreciation}
            className="h-9 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black gap-1.5"
          >
            {postingDep ? <Loader2 size={14} className="animate-spin" /> : <TrendingDown size={14} />}
            Contabilizar Depreciación {periodKey} (${pendingMonthlyDepTotal.toFixed(2)})
          </Button>
        </CardHeader>

        <CardContent className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-3 rounded-xl bg-muted/40 border border-border">
            <Input placeholder="Código (AF-001)" value={assetCode} onChange={(e) => setAssetCode(e.target.value)} className="sm:col-span-2 h-8 text-xs font-mono" />
            <Input placeholder="Descripción del activo fijo..." value={assetName} onChange={(e) => setAssetName(e.target.value)} className="sm:col-span-3 h-8 text-xs" />
            <select
              value={assetCategory}
              onChange={(e) => setAssetCategory(e.target.value as FixedAssetCategorySv)}
              className="sm:col-span-3 h-8 rounded-lg border border-border bg-background px-2 text-[11px] font-semibold"
            >
              {Object.entries(ASSET_CATEGORY_SV).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
            <Input type="date" value={assetDate} onChange={(e) => setAssetDate(e.target.value)} className="sm:col-span-2 h-8 text-xs font-mono" />
            <Input type="number" step="0.01" placeholder="Costo ($)" value={assetCost} onChange={(e) => setAssetCost(e.target.value)} className="sm:col-span-1 h-8 text-xs font-mono" />
            <Button type="button" size="sm" disabled={savingAsset} onClick={handleAddAsset} className="sm:col-span-1 h-8 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold">
              {savingAsset ? <Loader2 size={13} className="animate-spin" /> : <Plus size={14} />}
            </Button>
          </div>

          {loading ? (
            <div className="py-8 flex justify-center"><Loader2 size={22} className="animate-spin text-indigo-500" /></div>
          ) : assetCalcs.length === 0 ? (
            <div className="text-center py-8 text-xs text-muted-foreground">
              No hay activos fijos registrados aún. Agrega equipos, vehículos o mobiliario arriba para automatizar su depreciación mensual.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-xs">
                <thead className="bg-muted/40 border-b border-border text-muted-foreground">
                  <tr className="text-left">
                    <th className="p-3 text-[10px] font-black uppercase">Activo</th>
                    <th className="p-3 text-[10px] font-black uppercase">Categoría ISR</th>
                    <th className="p-3 text-[10px] font-black uppercase text-right">Costo ($)</th>
                    <th className="p-3 text-[10px] font-black uppercase text-right">Cuota Mes ($)</th>
                    <th className="p-3 text-[10px] font-black uppercase text-right">Dep. Acum. ($)</th>
                    <th className="p-3 text-[10px] font-black uppercase text-right">Valor Libros ($)</th>
                    <th className="p-3 text-[10px] font-black uppercase text-center">Mes {periodKey}</th>
                    <th className="p-3 w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {assetCalcs.map((a) => (
                    <tr key={a.id} className="hover:bg-muted/20">
                      <td className="p-3">
                        <div className="font-bold text-foreground">{a.name}</div>
                        <div className="text-[10px] text-muted-foreground font-mono">{a.code} · Adq: {a.acquisitionDate}</div>
                      </td>
                      <td className="p-3 text-[11px]">{a.meta.label}</td>
                      <td className="p-3 text-right font-mono font-bold">${a.cost.toFixed(2)}</td>
                      <td className="p-3 text-right font-mono text-amber-600 dark:text-amber-400 font-bold">${a.monthlyDep.toFixed(2)}</td>
                      <td className="p-3 text-right font-mono text-rose-500">-${a.accumulatedDep.toFixed(2)}</td>
                      <td className="p-3 text-right font-mono font-black text-emerald-600 dark:text-emerald-400">${a.bookValue.toFixed(2)}</td>
                      <td className="p-3 text-center">
                        {a.isFullyDepreciated ? (
                          <Badge variant="outline" className="text-[9.5px]">Depreciado</Badge>
                        ) : a.alreadyPostedThisPeriod ? (
                          <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/35 text-[9.5px]">Asentado ✓</Badge>
                        ) : (
                          <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35 text-[9.5px]">Pendiente</Badge>
                        )}
                      </td>
                      <td className="p-3 text-right">
                        <Button type="button" variant="ghost" size="sm" onClick={() => handleDeleteAsset(a.id)} className="h-7 w-7 p-0 text-rose-500">
                          <Trash2 size={13} />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* SECCIÓN 2: CIERRE ANUAL + RESERVA LEGAL (7%) + F-11 / F-910 */}
      <Card className="bg-card border-border shadow-sm rounded-2xl overflow-hidden">
        <CardHeader className="p-5 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base font-black flex items-center gap-2">
              <Calculator size={18} className="text-emerald-500" /> Cierre Contable Anual {filterYear} · F-11 (Renta) y F-910 (Retenciones)
            </CardTitle>
            <CardDescription className="text-xs">
              Cálculo anual consolidado bajo Código de Comercio (Reserva Legal 7%) y Ley ISR (25% / 30%) con asiento de cierre.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant="outline" onClick={handleExportAnnualPackageExcel} className="h-9 rounded-xl text-xs font-bold gap-1.5 border-emerald-500/40 text-emerald-700 dark:text-emerald-400">
              <Download size={14} /> Exportar Paquete Anual (.xlsx)
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={postingAnnualClose || annualSummary.isClosed}
              onClick={handleExecuteAnnualClose}
              className="h-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black gap-1.5"
            >
              {postingAnnualClose ? <Loader2 size={14} className="animate-spin" /> : annualSummary.isClosed ? <CheckCircle2 size={14} /> : <Lock size={14} />}
              {annualSummary.isClosed ? `Ejercicio ${filterYear} Cerrado ✓` : `Ejecutar Cierre Anual ${filterYear}`}
            </Button>
          </div>
        </CardHeader>

        <CardContent className="p-5 space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border border-border bg-muted/30 p-3">
              <Label className="text-[10px] font-black uppercase text-muted-foreground">Ingresos Anuales ({filterYear})</Label>
              <div className="text-base font-black font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">${annualSummary.grossIncome.toFixed(2)}</div>
            </div>
            <div className="rounded-xl border border-border bg-muted/30 p-3">
              <Label className="text-[10px] font-black uppercase text-muted-foreground">Reserva Legal (7%)</Label>
              <div className="text-base font-black font-mono text-indigo-600 dark:text-indigo-400 mt-0.5">${annualSummary.legalReserve7.toFixed(2)}</div>
            </div>
            <div className="rounded-xl border border-border bg-muted/30 p-3">
              <Label className="text-[10px] font-black uppercase text-muted-foreground">ISR F-11 ({annualSummary.isrRatePct}%)</Label>
              <div className="text-base font-black font-mono text-amber-600 dark:text-amber-400 mt-0.5">${annualSummary.annualIsr.toFixed(2)}</div>
              <div className="text-[10px] text-muted-foreground">Neto tras Pago a Cta: ${annualSummary.netIsrPayable.toFixed(2)}</div>
            </div>
            <div className="rounded-xl border border-border bg-muted/30 p-3">
              <Label className="text-[10px] font-black uppercase text-muted-foreground">Utilidad Neta del Ejercicio</Label>
              <div className={`text-base font-black font-mono mt-0.5 ${annualSummary.netProfitAfterTax >= 0 ? 'text-blue-600 dark:text-blue-400' : 'text-rose-600'}`}>
                ${annualSummary.netProfitAfterTax.toFixed(2)}
              </div>
            </div>
          </div>

          {/* Resumen F-910 Retenciones Anuales */}
          <div className="space-y-2">
            <div className="text-xs font-black text-foreground">Anexo F-910 · Resumen Anual de Retenciones ISR en Planilla ({filterYear})</div>
            {annualSummary.f910Rows.length === 0 ? (
              <p className="text-xs text-muted-foreground">Sin planillas procesadas aún en {filterYear}.</p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full text-xs">
                  <thead className="bg-muted/40 border-b border-border text-muted-foreground">
                    <tr className="text-left">
                      <th className="p-2.5 text-[10px] font-black uppercase">Colaborador</th>
                      <th className="p-2.5 text-[10px] font-black uppercase text-right">Devengado Anual ($)</th>
                      <th className="p-2.5 text-[10px] font-black uppercase text-right">ISR Retenido Anual ($)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {annualSummary.f910Rows.map((r) => (
                      <tr key={r.name + r.email} className="hover:bg-muted/20">
                        <td className="p-2.5 font-semibold text-foreground">{r.name}</td>
                        <td className="p-2.5 text-right font-mono">${r.gross.toFixed(2)}</td>
                        <td className="p-2.5 text-right font-mono font-bold text-rose-600 dark:text-rose-400">${r.isr.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
