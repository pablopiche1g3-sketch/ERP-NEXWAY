'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  Landmark,
  Loader2,
  MessageSquareWarning,
  Printer,
  RefreshCw,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useUser } from '@/supabase/compat';
import { useToast } from '@/hooks/use-toast';
import { getSafeOperatorLabel } from '@/lib/session-operator';
import {
  formatClosingDateEs,
  getTwoDayPresetRange,
  loadBankRemittances,
  loadDailyClosingsForRemittance,
  mapRemittanceByClosingDate,
  updateRemittanceExecutiveReview,
  type BankRemittanceRecord,
  type NormalizedDailyClosing,
  type TwoDayPresetKey,
} from '@/lib/cash-remittances';
import {
  buildExecutiveRemittanceReportHtml,
  loadPrintBranding,
  printHtmlDocument,
} from '@/lib/print-engine';
import { EntityThreadButton } from '@/components/EntityThreadButton';

interface ExecutiveRemittanceReportTabProps {
  onPendingCountChange?: (count: number) => void;
}

export default function ExecutiveRemittanceReportTab({
  onPendingCountChange,
}: ExecutiveRemittanceReportTabProps) {
  const router = useRouter();
  const { user } = useUser();
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [closings, setClosings] = useState<NormalizedDailyClosing[]>([]);
  const [remittances, setRemittances] = useState<BankRemittanceRecord[]>([]);

  const [activePreset, setActivePreset] = useState<TwoDayPresetKey | 'custom'>('last_2_days');
  const [periodLabel, setPeriodLabel] = useState('Últimos 2 días cerrados');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Control de revisión ejecutiva (visto bueno / observación)
  const [busyRemId, setBusyRemId] = useState<string | null>(null);
  const [observingRemId, setObservingRemId] = useState<string | null>(null);
  const [observeNote, setObserveNote] = useState('');
  const [showAllUnreviewed, setShowAllUnreviewed] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [cl, rems] = await Promise.all([
        loadDailyClosingsForRemittance(90),
        loadBankRemittances(),
      ]);
      setClosings(cl);
      setRemittances(rems);

      const remMap = mapRemittanceByClosingDate(rems);
      const pendingDaysCount = cl.filter((c) => !remMap[c.date]).length;
      const pendingReviewsCount = rems.filter((r) => r.reviewStatus === 'PENDIENTE_REVISION').length;
      onPendingCountChange?.(pendingDaysCount + pendingReviewsCount);

      if (!fromDate || !toDate) {
        const initial = getTwoDayPresetRange('last_2_days', cl.map((c) => c.date));
        setFromDate(initial.from);
        setToDate(initial.to);
        setPeriodLabel(initial.label);
      }
    } catch (err) {
      console.error('Error cargando Reporte Ejecutivo de Cortes:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const remittanceByDate = useMemo(
    () => mapRemittanceByClosingDate(remittances),
    [remittances]
  );

  // Días cerrados en todo el historial reciente que siguen sin boleta bancaria
  const allPendingClosings = useMemo(
    () => closings.filter((c) => !remittanceByDate[c.date]),
    [closings, remittanceByDate]
  );

  const allPendingTotal = useMemo(
    () => Number(allPendingClosings.reduce((s, c) => s + c.remittableTotal, 0).toFixed(2)),
    [allPendingClosings]
  );

  const applyPreset = (preset: TwoDayPresetKey) => {
    const range = getTwoDayPresetRange(preset, closings.map((c) => c.date));
    setActivePreset(preset);
    setFromDate(range.from);
    setToDate(range.to);
    setPeriodLabel(range.label);
  };

  // Cortes dentro del rango seleccionado (orden cronológico para sábana ejecutiva)
  const filteredClosings = useMemo(() => {
    return closings
      .filter((c) => {
        if (fromDate && c.date < fromDate) return false;
        if (toDate && c.date > toDate) return false;
        return true;
      })
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [closings, fromDate, toDate]);

  // Remesas vinculadas a los cierres del rango seleccionado (o todas pendientes si el usuario activa el filtro)
  const periodRemittances = useMemo(() => {
    const periodDateSet = new Set(filteredClosings.map((c) => c.date));
    const matched = remittances.filter(
      (r) =>
        (r.closingDates || []).some((d) => periodDateSet.has(d)) ||
        (fromDate && toDate && r.depositDate >= fromDate && r.depositDate <= toDate)
    );
    if (showAllUnreviewed) {
      const ids = new Set(matched.map((m) => m.id));
      const extras = remittances.filter(
        (r) => r.reviewStatus !== 'APROBADO' && !ids.has(r.id)
      );
      return [...matched, ...extras];
    }
    return matched;
  }, [remittances, filteredClosings, fromDate, toDate, showAllUnreviewed]);

  const totals = useMemo(() => {
    const sum = (fn: (c: NormalizedDailyClosing) => number) =>
      Number(filteredClosings.reduce((acc, c) => acc + fn(c), 0).toFixed(2));

    const remittable = sum((c) => c.remittableTotal);
    // Sumamos lo depositado únicamente de las remesas que cubren días de este bloque
    const linkedIds = new Set<string>();
    let depositedForPeriod = 0;
    for (const c of filteredClosings) {
      const rem = remittanceByDate[c.date];
      if (rem && !linkedIds.has(rem.id)) {
        linkedIds.add(rem.id);
        depositedForPeriod += Number(rem.depositedAmount || 0);
      }
    }
    depositedForPeriod = Number(depositedForPeriod.toFixed(2));
    const pendingOrDiff = Number((remittable - depositedForPeriod).toFixed(2));

    return {
      cashSales: sum((c) => c.systemCashSales),
      expenses: sum((c) => c.expenses),
      deliveryCash: sum((c) => c.deliveryCashCounted),
      checks: sum((c) => c.physicalCheckFound),
      remittable,
      cards: sum((c) => c.physicalCardFound),
      transfers: sum((c) => c.physicalTransferFound),
      directBank: sum((c) => c.directBankTotal),
      credit: sum((c) => c.systemCreditSales),
      cashDiff: sum((c) => c.cashDifference),
      deposited: depositedForPeriod,
      pendingOrDiff,
    };
  }, [filteredClosings, remittanceByDate]);

  const handleReviewDecision = async (
    rem: BankRemittanceRecord,
    status: 'APROBADO' | 'OBSERVADO',
    note?: string
  ) => {
    if (status === 'OBSERVADO' && !String(note || '').trim()) {
      toast({
        variant: 'destructive',
        title: 'Nota obligatoria',
        description: 'Escribe qué observación encontraste antes de marcar el lote.',
      });
      return;
    }
    setBusyRemId(rem.id);
    try {
      const updated = await updateRemittanceExecutiveReview({
        remittanceId: rem.id,
        status,
        reviewedBy: user?.email || 'Gerencia',
        reviewNote: note,
      });
      setRemittances(updated);
      setObservingRemId(null);
      setObserveNote('');

      const remMap = mapRemittanceByClosingDate(updated);
      const pendingDaysCount = closings.filter((c) => !remMap[c.date]).length;
      const pendingReviewsCount = updated.filter((r) => r.reviewStatus === 'PENDIENTE_REVISION').length;
      onPendingCountChange?.(pendingDaysCount + pendingReviewsCount);

      toast({
        title: status === 'APROBADO' ? `Remesa ${rem.code} Aprobada ✓` : `Remesa ${rem.code} Observada`,
        description:
          status === 'APROBADO'
            ? 'Quedó registrado tu visto bueno de Gerencia en la bitácora.'
            : 'Finanzas verá tu observación en el historial de remesas.',
      });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message || 'No se pudo actualizar.' });
    } finally {
      setBusyRemId(null);
    }
  };

  const handlePrintReport = async () => {
    try {
      const branding = await loadPrintBranding('billing');
      const html = buildExecutiveRemittanceReportHtml({
        branding,
        periodLabel,
        fromDate: fromDate || 'Inicio',
        toDate: toDate || 'Hoy',
        generatedBy: getSafeOperatorLabel(user?.email, 'Gerencia'),
        closings: filteredClosings.map((c) => {
          const rem = remittanceByDate[c.date];
          return {
            ...c,
            remittanceCode: rem?.code,
            voucherNumber: rem?.voucherNumber,
          };
        }),
        remittances: periodRemittances,
      });
      printHtmlDocument(html, `Reporte_Cortes_Remesas_${fromDate}_${toDate}`);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error al imprimir', description: err?.message || 'No se pudo imprimir.' });
    }
  };

  const handleExportExcel = () => {
    try {
      const closingRows = filteredClosings.map((c) => {
        const rem = remittanceByDate[c.date];
        return {
          Fecha: c.date,
          Cajero: c.closedBy,
          'Ventas Efectivo ($)': c.systemCashSales,
          'Gastos Caja Chica ($)': c.expenses,
          'Efectivo a Entregar ($)': c.deliveryCashCounted,
          'Cheques ($)': c.physicalCheckFound,
          'Total Remesable ($)': c.remittableTotal,
          'Tarjetas POS ($)': c.physicalCardFound,
          'Transferencias ($)': c.physicalTransferFound,
          'Ventas Crédito ($)': c.systemCreditSales,
          'Diferencia Caja ($)': c.cashDifference,
          'Estado Remesa': rem ? `${rem.code} (Boleta #${rem.voucherNumber})` : 'PENDIENTE',
        };
      });

      const remRows = periodRemittances.map((r) => ({
        Lote: r.code,
        'Fecha Depósito': r.depositDate,
        Banco: r.bankAccountName,
        Boleta: r.voucherNumber,
        'Cierres Cubiertos': r.closingDates.join(', '),
        'Esperado ($)': r.expectedTotal,
        'Depositado ($)': r.depositedAmount,
        'Diferencia ($)': r.difference,
        Responsable: r.depositedBy,
        'Revisión Gerencia': r.reviewStatus,
        'Revisado Por': r.reviewedBy || '',
        Observación: r.reviewNote || r.notes || '',
      }));

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(closingRows.length ? closingRows : [{ Nota: 'Sin cierres en el rango' }]),
        'Detalle_Cortes_Diarios'
      );
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(remRows.length ? remRows : [{ Nota: 'Sin remesas en el rango' }]),
        'Remesas_Bancarias'
      );
      XLSX.writeFile(wb, `Reporte_Cortes_Remesas_${fromDate || 'inicio'}_${toDate || 'hoy'}.xlsx`);
      toast({ title: 'Excel Exportado ✓', description: 'Se descargaron las 2 hojas: Cortes Diarios y Remesas Bancarias.' });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message || 'No se pudo exportar Excel.' });
    }
  };

  if (loading) {
    return (
      <div className="py-16 flex items-center justify-center">
        <Loader2 className="animate-spin text-primary" size={28} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* 1. INDICADOR EXCLUSIVO DE GERENCIA: CIERRES PENDIENTES DE REMESA */}
      {allPendingClosings.length > 0 ? (
        <div className="p-3.5 rounded-2xl border border-amber-500/40 bg-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Clock size={18} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <div className="text-xs font-black text-amber-900 dark:text-amber-200 uppercase tracking-wide">
                {allPendingClosings.length} {allPendingClosings.length === 1 ? 'cierre pendiente' : 'cierres pendientes'} de remesar al banco ·{' '}
                <span className="font-mono">${allPendingTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
              </div>
              <p className="text-[11px] text-amber-800/90 dark:text-amber-300/90 mt-0.5">
                Fechas sin boleta bancaria:{' '}
                <span className="font-mono font-bold">
                  {allPendingClosings
                    .slice(0, 6)
                    .map((c) => c.date)
                    .join(', ')}
                  {allPendingClosings.length > 6 ? ` (+${allPendingClosings.length - 6} más)` : ''}
                </span>
              </p>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={() => router.push('/finanzas?tab=remesas')}
            className="h-8 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold gap-1.5 shrink-0"
          >
            <Landmark size={13} /> Remesar en Finanzas <ArrowUpRight size={13} />
          </Button>
        </div>
      ) : (
        <div className="px-4 py-2.5 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 flex items-center justify-between gap-2 text-xs text-emerald-800 dark:text-emerald-300">
          <span className="flex items-center gap-2 font-bold">
            <CheckCircle2 size={15} /> Todos los cierres diarios registrados ya cuentan con boleta de remesa bancaria.
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => router.push('/finanzas?tab=remesas')}
            className="h-7 text-[11px] font-bold text-emerald-700 dark:text-emerald-300"
          >
            Ver Finanzas →
          </Button>
        </div>
      )}

      {/* 2. CONTROLES DEL REPORTE EJECUTIVO (ATAJOS CADA 2 DÍAS + RANGO + IMPRIMIR / EXCEL) */}
      <Card className="rounded-2xl border-border/70">
        <CardContent className="p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mr-1">
                Bloque de Revisión:
              </span>
              {[
                { key: 'last_2_days', label: 'Últimos 2 días' },
                { key: 'lun_mar', label: 'Lun – Mar' },
                { key: 'mie_jue', label: 'Mié – Jue' },
                { key: 'vie_sab', label: 'Vie – Sáb' },
                { key: 'this_week', label: 'Esta Semana' },
                { key: 'last_14_days', label: '14 Días' },
              ].map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => applyPreset(p.key as TwoDayPresetKey)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                    activePreset === p.key
                      ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                      : 'bg-muted/40 text-muted-foreground border-border hover:text-foreground'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5">
                <Input
                  type="date"
                  value={fromDate}
                  onChange={(e) => {
                    setActivePreset('custom');
                    setPeriodLabel('Rango Personalizado');
                    setFromDate(e.target.value);
                  }}
                  className="h-8 w-36 text-xs font-mono rounded-lg"
                />
                <span className="text-xs text-muted-foreground">a</span>
                <Input
                  type="date"
                  value={toDate}
                  onChange={(e) => {
                    setActivePreset('custom');
                    setPeriodLabel('Rango Personalizado');
                    setToDate(e.target.value);
                  }}
                  className="h-8 w-36 text-xs font-mono rounded-lg"
                />
              </div>

              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handlePrintReport}
                className="h-8 rounded-lg text-xs font-bold gap-1.5"
              >
                <Printer size={13} /> Imprimir
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleExportExcel}
                className="h-8 rounded-lg text-xs font-bold gap-1.5"
              >
                <FileSpreadsheet size={13} className="text-emerald-600" /> Excel
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                onClick={loadAll}
                className="h-8 w-8 rounded-lg"
                title="Actualizar reporte"
              >
                <RefreshCw size={13} />
              </Button>
            </div>
          </div>

          {/* 5 KPIs CONSOLIDADOS DEL PERIODO */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5 pt-1">
            <div className="p-3 rounded-xl bg-primary/[0.06] border border-primary/25">
              <div className="text-[9.5px] font-bold uppercase tracking-wider text-muted-foreground">
                Efectivo + Cheques (Remes.)
              </div>
              <div className="text-lg font-black font-mono text-primary mt-0.5">
                ${totals.remittable.toFixed(2)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-emerald-500/[0.06] border border-emerald-500/25">
              <div className="text-[9.5px] font-bold uppercase tracking-wider text-muted-foreground">
                Remesado en Banco
              </div>
              <div className="text-lg font-black font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
                ${totals.deposited.toFixed(2)}
              </div>
            </div>
            <div
              className={`p-3 rounded-xl border ${
                Math.abs(totals.pendingOrDiff) < 0.01
                  ? 'bg-muted/30 border-border'
                  : 'bg-rose-500/10 border-rose-500/35'
              }`}
            >
              <div className="text-[9.5px] font-bold uppercase tracking-wider text-muted-foreground">
                Pendiente / Dif. Remesa
              </div>
              <div
                className={`text-lg font-black font-mono mt-0.5 ${
                  Math.abs(totals.pendingOrDiff) < 0.01
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                ${totals.pendingOrDiff.toFixed(2)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-muted/30 border border-border">
              <div className="text-[9.5px] font-bold uppercase tracking-wider text-muted-foreground">
                Tarj. POS + Transf.
              </div>
              <div className="text-lg font-black font-mono text-foreground mt-0.5">
                ${totals.directBank.toFixed(2)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-muted/30 border border-border">
              <div className="text-[9.5px] font-bold uppercase tracking-wider text-muted-foreground">
                Dif. Acumulada Caja
              </div>
              <div
                className={`text-lg font-black font-mono mt-0.5 ${
                  Math.abs(totals.cashDiff) < 0.01
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : totals.cashDiff < 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {totals.cashDiff >= 0 ? '+' : '-'}${Math.abs(totals.cashDiff).toFixed(2)}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 3. SÁBANA EJECUTIVA DÍA POR DÍA */}
      <Card className="rounded-2xl border-border/70 overflow-hidden">
        <CardHeader className="p-4 pb-3 border-b border-border flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle className="text-sm font-black flex items-center gap-2">
              <Wallet size={15} className="text-primary" />
              Sábana Consolidada de Arqueos — {periodLabel} ({filteredClosings.length} día(s))
            </CardTitle>
            <CardDescription className="text-xs">
              Cruce directo de cierres diarios de caja contra su boleta de remesa bancaria.
            </CardDescription>
          </div>
          <EntityThreadButton
            label="Consultar Bloque"
            input={{
              entityType: 'MODULO_GERENCIA',
              entityId: `corte_${fromDate}_${toDate}`,
              entityLabel: `Corte ${fromDate} a ${toDate}`,
              entityRoute: '/management',
              category: 'CONSULTA',
              priority: Math.abs(totals.pendingOrDiff) >= 0.01 || Math.abs(totals.cashDiff) >= 0.01 ? 'ALTA' : 'NORMAL',
              targetArea: 'TESORERIA',
              subject: `Revisión Gerencia Corte ${fromDate} a ${toDate} (Remesable $${totals.remittable.toFixed(2)})`,
              summaryPayload: {
                fromDate,
                toDate,
                remittable: totals.remittable,
                deposited: totals.deposited,
                cashDiff: totals.cashDiff,
              },
            }}
          />
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-muted/25">
                <TableRow>
                  <TableHead className="text-[10px] uppercase font-bold">Fecha / Cajero</TableHead>
                  <TableHead className="text-[10px] uppercase font-bold text-right">Vta Efec.</TableHead>
                  <TableHead className="text-[10px] uppercase font-bold text-right">Gastos</TableHead>
                  <TableHead className="text-[10px] uppercase font-bold text-right">Efec. Entr.</TableHead>
                  <TableHead className="text-[10px] uppercase font-bold text-right">Cheques</TableHead>
                  <TableHead className="text-[10px] uppercase font-bold text-right text-primary">Total Remes.</TableHead>
                  <TableHead className="text-[10px] uppercase font-bold text-right">Tarj. POS</TableHead>
                  <TableHead className="text-[10px] uppercase font-bold text-right">Transf.</TableHead>
                  <TableHead className="text-[10px] uppercase font-bold text-right">Crédito</TableHead>
                  <TableHead className="text-[10px] uppercase font-bold text-right">Dif. Caja</TableHead>
                  <TableHead className="text-[10px] uppercase font-bold">Remesa / Boleta</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredClosings.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={11} className="text-center py-10 text-xs text-muted-foreground">
                      No se encontraron cierres diarios registrados entre {fromDate} y {toDate}.
                    </TableCell>
                  </TableRow>
                ) : (
                  <>
                    {filteredClosings.map((c) => {
                      const rem = remittanceByDate[c.date];
                      return (
                        <TableRow key={c.date} className="hover:bg-muted/25">
                          <TableCell className="py-2.5 whitespace-nowrap">
                            <div className="text-xs font-bold">{formatClosingDateEs(c.date)}</div>
                            <div className="text-[10px] text-muted-foreground">
                              {c.date} · {c.closedBy}
                            </div>
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs">${c.systemCashSales.toFixed(2)}</TableCell>
                          <TableCell className="text-right font-mono text-xs text-muted-foreground">
                            ${c.expenses.toFixed(2)}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs font-bold">
                            ${c.deliveryCashCounted.toFixed(2)}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs">${c.physicalCheckFound.toFixed(2)}</TableCell>
                          <TableCell className="text-right font-mono text-xs font-black text-primary">
                            ${c.remittableTotal.toFixed(2)}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs text-muted-foreground">
                            ${c.physicalCardFound.toFixed(2)}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs text-muted-foreground">
                            ${c.physicalTransferFound.toFixed(2)}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs text-muted-foreground">
                            ${c.systemCreditSales.toFixed(2)}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs font-bold">
                            <span
                              className={
                                Math.abs(c.cashDifference) < 0.01
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : c.cashDifference < 0
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-amber-600 dark:text-amber-400'
                              }
                            >
                              {c.cashDifference >= 0 ? '+' : '-'}${Math.abs(c.cashDifference).toFixed(2)}
                            </span>
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            {rem ? (
                              <div>
                                <Badge
                                  variant="outline"
                                  className="text-[9.5px] font-mono font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                                >
                                  {rem.code} · #{rem.voucherNumber}
                                </Badge>
                              </div>
                            ) : (
                              <Badge
                                variant="outline"
                                className="text-[9.5px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35"
                              >
                                Pendiente
                              </Badge>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}

                    {/* FILA DE TOTALES CONSOLIDADOS */}
                    <TableRow className="bg-muted/40 font-black border-t-2 border-border hover:bg-muted/40">
                      <TableCell className="text-xs uppercase">Total Bloque</TableCell>
                      <TableCell className="text-right font-mono text-xs">${totals.cashSales.toFixed(2)}</TableCell>
                      <TableCell className="text-right font-mono text-xs">${totals.expenses.toFixed(2)}</TableCell>
                      <TableCell className="text-right font-mono text-xs">${totals.deliveryCash.toFixed(2)}</TableCell>
                      <TableCell className="text-right font-mono text-xs">${totals.checks.toFixed(2)}</TableCell>
                      <TableCell className="text-right font-mono text-xs text-primary">
                        ${totals.remittable.toFixed(2)}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs">${totals.cards.toFixed(2)}</TableCell>
                      <TableCell className="text-right font-mono text-xs">${totals.transfers.toFixed(2)}</TableCell>
                      <TableCell className="text-right font-mono text-xs">${totals.credit.toFixed(2)}</TableCell>
                      <TableCell className="text-right font-mono text-xs">
                        {totals.cashDiff >= 0 ? '+' : '-'}${Math.abs(totals.cashDiff).toFixed(2)}
                      </TableCell>
                      <TableCell className="text-[11px] font-mono">
                        Dep: ${totals.deposited.toFixed(2)}
                      </TableCell>
                    </TableRow>
                  </>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* 4. REVISIÓN Y VISTO BUENO DE GERENCIA POR LOTE DE REMESA */}
      <Card className="rounded-2xl border-border/70 overflow-hidden">
        <CardHeader className="p-4 pb-3 border-b border-border flex flex-wrap flex-row items-center justify-between gap-2">
          <div>
            <CardTitle className="text-sm font-black flex items-center gap-2">
              <ShieldCheck size={16} className="text-primary" />
              Visto Bueno de Gerencia — Remesas Bancarias ({periodRemittances.length})
            </CardTitle>
            <CardDescription className="text-xs">
              Revisa las boletas depositadas, aprueba el corte o marca observaciones hacia Finanzas.
            </CardDescription>
          </div>
          <Button
            type="button"
            size="sm"
            variant={showAllUnreviewed ? 'default' : 'outline'}
            onClick={() => setShowAllUnreviewed((prev) => !prev)}
            className="h-8 rounded-xl text-xs font-bold"
          >
            {showAllUnreviewed ? 'Mostrando también pendientes globales' : 'Ver todos los lotes por revisar'}
          </Button>
        </CardHeader>

        <CardContent className="p-0">
          {periodRemittances.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted-foreground">
              No hay lotes de remesa vinculados a este periodo todavía.
            </div>
          ) : (
            <div className="divide-y divide-border">
              {periodRemittances.map((r) => {
                const isObserving = observingRemId === r.id;
                const hasDiff = Math.abs(Number(r.difference || 0)) >= 0.01;
                return (
                  <div key={r.id} className="p-4 space-y-2.5 hover:bg-muted/20 transition-colors">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-black text-xs px-2 py-0.5 rounded bg-primary/10 text-primary border border-primary/25">
                            {r.code}
                          </span>
                          <span className="font-bold text-xs text-foreground">{r.bankAccountName}</span>
                          <span className="font-mono text-xs font-semibold text-muted-foreground">
                            Boleta #{r.voucherNumber}
                          </span>
                          <Badge
                            variant="outline"
                            className={`text-[10px] font-bold ${
                              r.reviewStatus === 'APROBADO'
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35'
                                : r.reviewStatus === 'OBSERVADO'
                                ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35'
                                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35'
                            }`}
                          >
                            {r.reviewStatus === 'APROBADO'
                              ? '✓ Aprobado por Gerencia'
                              : r.reviewStatus === 'OBSERVADO'
                              ? '⚠ Observado'
                              : 'Pendiente de Revisión'}
                          </Badge>
                        </div>

                        <div className="text-[11px] text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-0.5">
                          <span className="inline-flex items-center gap-1">
                            <Calendar size={11} /> Depósito: <strong>{r.depositDate}</strong>
                          </span>
                          <span>
                            Cierres cubiertos: <strong className="font-mono">{r.closingDates.join(', ')}</strong>
                          </span>
                          <span>Entregó: {r.depositedBy}</span>
                        </div>

                        {r.notes && (
                          <p className="text-[11px] text-muted-foreground italic">Nota Finanzas: &quot;{r.notes}&quot;</p>
                        )}
                        {r.reviewNote && (
                          <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                            Nota Gerencia ({r.reviewedBy}): {r.reviewNote}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <div className="text-right mr-2">
                          <div className="text-[10px] text-muted-foreground">
                            Esperado: <span className="font-mono">${r.expectedTotal.toFixed(2)}</span>
                          </div>
                          <div className="text-base font-black font-mono text-foreground">
                            ${r.depositedAmount.toFixed(2)}
                          </div>
                          {hasDiff && (
                            <div className="text-[10px] font-bold text-rose-600 dark:text-rose-400 flex items-center justify-end gap-1">
                              <AlertTriangle size={10} /> Dif: {r.difference > 0 ? '+' : '-'}$
                              {Math.abs(r.difference).toFixed(2)}
                            </div>
                          )}
                        </div>

                        {r.reviewStatus !== 'APROBADO' && (
                          <Button
                            type="button"
                            size="sm"
                            disabled={busyRemId === r.id}
                            onClick={() => handleReviewDecision(r, 'APROBADO')}
                            className="h-8 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold gap-1"
                          >
                            {busyRemId === r.id ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle2 size={13} />}
                            Aprobar
                          </Button>
                        )}

                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busyRemId === r.id}
                          onClick={() => {
                            if (isObserving) {
                              setObservingRemId(null);
                              setObserveNote('');
                            } else {
                              setObservingRemId(r.id);
                              setObserveNote(r.reviewNote || '');
                            }
                          }}
                          className="h-8 rounded-xl text-xs font-bold gap-1"
                        >
                          <MessageSquareWarning size={13} className="text-amber-600" />
                          Observar
                        </Button>

                        <EntityThreadButton
                          compact
                          input={{
                            entityType: 'BANCOS',
                            entityId: r.code,
                            entityLabel: `Remesa ${r.code} (#${r.voucherNumber})`,
                            entityRoute: '/finanzas',
                            category: 'CONSULTA',
                            priority: hasDiff ? 'ALTA' : 'NORMAL',
                            targetArea: 'TESORERIA',
                            subject: `Revisión Gerencia: ${r.code} ($${r.depositedAmount.toFixed(2)})`,
                            summaryPayload: {
                              code: r.code,
                              voucher: r.voucherNumber,
                              bank: r.bankAccountName,
                              deposited: r.depositedAmount,
                              expected: r.expectedTotal,
                            },
                          }}
                        />
                      </div>
                    </div>

                    {isObserving && (
                      <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-border/60">
                        <Input
                          placeholder="Escribe la observación para Finanzas (ej. Falta copia de boleta o diferencia de $10)..."
                          value={observeNote}
                          onChange={(e) => setObserveNote(e.target.value)}
                          className="h-9 text-xs rounded-xl flex-1"
                        />
                        <Button
                          type="button"
                          size="sm"
                          disabled={busyRemId === r.id}
                          onClick={() => handleReviewDecision(r, 'OBSERVADO', observeNote)}
                          className="h-9 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
                        >
                          Guardar Observación
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
