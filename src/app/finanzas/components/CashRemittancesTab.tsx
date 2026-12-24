'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  Landmark,
  Loader2,
  Printer,
  Receipt,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useUser } from '@/supabase/compat';
import { useToast } from '@/hooks/use-toast';
import {
  fetchSystemAppUsers,
  filterUsersAuthorizedForModule,
  getSafeOperatorLabel,
  isPlatformOwnerHiddenEmail,
  type SystemUserOption,
} from '@/lib/session-operator';
import {
  loadBankAccountsForTreasury,
  type TreasuryBankAccount,
} from '@/lib/treasury-documents';
import {
  formatClosingDateEs,
  getTwoDayPresetRange,
  loadBankRemittances,
  loadDailyClosingsForRemittance,
  mapRemittanceByClosingDate,
  registerBankRemittance,
  revertBankRemittance,
  toLocalIsoDate,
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

export default function CashRemittancesTab() {
  const { user } = useUser();
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [revertingId, setRevertingId] = useState<string | null>(null);

  const [closings, setClosings] = useState<NormalizedDailyClosing[]>([]);
  const [remittances, setRemittances] = useState<BankRemittanceRecord[]>([]);
  const [banks, setBanks] = useState<TreasuryBankAccount[]>([]);
  const [finanzasUsers, setFinanzasUsers] = useState<SystemUserOption[]>([]);

  // Selección de días pendientes para el lote de remesa
  const [selectedDates, setSelectedDates] = useState<string[]>([]);

  // Formulario de boleta bancaria
  const [bankAccountId, setBankAccountId] = useState<string>('');
  const [depositDate, setDepositDate] = useState<string>(() => toLocalIsoDate(new Date()));
  const [voucherNumber, setVoucherNumber] = useState<string>('');
  const [depositedBy, setDepositedBy] = useState<string>('');
  const [depositedAmount, setDepositedAmount] = useState<string>('');
  const [amountTouched, setAmountTouched] = useState(false);
  const [notes, setNotes] = useState<string>('');

  const loadData = async () => {
    setLoading(true);
    try {
      const [cl, rems, bankList, allUsers] = await Promise.all([
        loadDailyClosingsForRemittance(90),
        loadBankRemittances(),
        loadBankAccountsForTreasury(),
        fetchSystemAppUsers(),
      ]);
      const authorizedFinanzasUsers = filterUsersAuthorizedForModule(allUsers, 'finanzas');
      setClosings(cl);
      setRemittances(rems);
      setBanks(bankList);
      setFinanzasUsers(authorizedFinanzasUsers);
      if (bankList.length > 0 && !bankAccountId) {
        setBankAccountId(bankList[0].id);
      }

      // Seleccionar responsable por defecto únicamente entre usuarios autorizados del módulo Finanzas
      if (authorizedFinanzasUsers.length > 0) {
        setDepositedBy((prev) => {
          if (prev && authorizedFinanzasUsers.some((u) => u.full_name === prev)) {
            return prev;
          }
          const currentEmail = (user?.email || '').toLowerCase().trim();
          const matchedSelf =
            currentEmail && !isPlatformOwnerHiddenEmail(currentEmail)
              ? authorizedFinanzasUsers.find((u) => u.email.toLowerCase().trim() === currentEmail)
              : null;
          return matchedSelf?.full_name || authorizedFinanzasUsers[0].full_name;
        });
      } else {
        setDepositedBy('');
      }

      // Preseleccionar los últimos 2 días pendientes de remesa automáticamente
      const remMap = mapRemittanceByClosingDate(rems);
      const pending = cl.filter((c) => !remMap[c.date]);
      const autoPick = pending.slice(0, 2).map((c) => c.date);
      setSelectedDates(autoPick);
      setAmountTouched(false);
    } catch (err) {
      console.error('Error cargando Remesas de Caja:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [user?.email]);

  const remittanceByDate = useMemo(
    () => mapRemittanceByClosingDate(remittances),
    [remittances]
  );

  const pendingClosings = useMemo(
    () => closings.filter((c) => !remittanceByDate[c.date]),
    [closings, remittanceByDate]
  );

  const selectedClosings = useMemo(
    () => pendingClosings.filter((c) => selectedDates.includes(c.date)),
    [pendingClosings, selectedDates]
  );

  const selectedTotals = useMemo(() => {
    const cash = selectedClosings.reduce((s, c) => s + c.deliveryCashCounted, 0);
    const checks = selectedClosings.reduce((s, c) => s + c.physicalCheckFound, 0);
    const directBank = selectedClosings.reduce((s, c) => s + c.directBankTotal, 0);
    const cashDiff = selectedClosings.reduce((s, c) => s + c.cashDifference, 0);
    return {
      cash: Number(cash.toFixed(2)),
      checks: Number(checks.toFixed(2)),
      total: Number((cash + checks).toFixed(2)),
      directBank: Number(directBank.toFixed(2)),
      cashDiff: Number(cashDiff.toFixed(2)),
    };
  }, [selectedClosings]);

  useEffect(() => {
    if (!amountTouched) {
      setDepositedAmount(selectedTotals.total > 0 ? selectedTotals.total.toFixed(2) : '');
    }
  }, [selectedTotals.total, amountTouched]);

  const kpis = useMemo(() => {
    const pendingTotal = pendingClosings.reduce((s, c) => s + c.remittableTotal, 0);
    const monthPrefix = toLocalIsoDate(new Date()).slice(0, 7);
    const monthDeposited = remittances
      .filter((r) => String(r.depositDate || '').startsWith(monthPrefix))
      .reduce((s, r) => s + Number(r.depositedAmount || 0), 0);
    const pendingReviewCount = remittances.filter((r) => r.reviewStatus === 'PENDIENTE_REVISION').length;
    const totalDiff = remittances.reduce((s, r) => s + Number(r.difference || 0), 0);
    return {
      pendingTotal: Number(pendingTotal.toFixed(2)),
      pendingDays: pendingClosings.length,
      monthDeposited: Number(monthDeposited.toFixed(2)),
      pendingReviewCount,
      totalDiff: Number(totalDiff.toFixed(2)),
    };
  }, [pendingClosings, remittances]);

  const toggleDate = (dateStr: string) => {
    setAmountTouched(false);
    setSelectedDates((prev) =>
      prev.includes(dateStr) ? prev.filter((d) => d !== dateStr) : [...prev, dateStr]
    );
  };

  const applyPresetSelection = (preset: TwoDayPresetKey | 'all_pending') => {
    setAmountTouched(false);
    if (preset === 'all_pending') {
      setSelectedDates(pendingClosings.map((c) => c.date));
      return;
    }
    const range = getTwoDayPresetRange(
      preset,
      pendingClosings.map((c) => c.date)
    );
    const matched = pendingClosings
      .filter((c) => c.date >= range.from && c.date <= range.to)
      .map((c) => c.date);
    setSelectedDates(matched);
    if (matched.length === 0) {
      toast({
        title: `Sin cierres pendientes en ${range.label}`,
        description: `No hay arqueos sin remesar entre ${range.from} y ${range.to}.`,
      });
    }
  };

  const parsedDeposited = parseFloat(depositedAmount) || 0;
  const liveDiff = Number((parsedDeposited - selectedTotals.total).toFixed(2));

  const handleSubmitRemittance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedClosings.length === 0) {
      toast({
        variant: 'destructive',
        title: 'Selecciona al menos un cierre',
        description: 'Marca los días cerrados que incluye esta boleta bancaria.',
      });
      return;
    }
    if (!voucherNumber.trim()) {
      toast({
        variant: 'destructive',
        title: 'Boleta requerida',
        description: 'Ingresa el número de boleta o comprobante de depósito.',
      });
      return;
    }
    if (parsedDeposited <= 0) {
      toast({
        variant: 'destructive',
        title: 'Monto inválido',
        description: 'El monto depositado debe ser mayor a $0.00.',
      });
      return;
    }

    const bank = banks.find((b) => b.id === bankAccountId);

    setSubmitting(true);
    try {
      const safeActor =
        user?.email && !isPlatformOwnerHiddenEmail(user.email)
          ? user.email
          : depositedBy || 'Finanzas';

      const created = await registerBankRemittance({
        closings: selectedClosings,
        bankAccountId: bank?.id || 'none',
        bankAccountName: bank?.bank_name || 'Banco General (Sin cuenta vinculada)',
        bankAccountNumber: bank?.account_number || '',
        depositDate,
        voucherNumber,
        depositedBy: depositedBy || 'Finanzas',
        depositedAmount: parsedDeposited,
        notes,
        createdBy: safeActor,
      });

      toast({
        title: `Remesa ${created.code} Registrada ✓`,
        description: `Acreditados $${created.depositedAmount.toFixed(2)} a ${created.bankAccountName} y registrada partida contable (1102 / 1101).`,
      });

      setVoucherNumber('');
      setNotes('');
      setAmountTouched(false);
      await loadData();
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'No se pudo registrar la remesa',
        description: err?.message || 'Ocurrió un error al guardar.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevert = async (rem: BankRemittanceRecord) => {
    if (rem.reviewStatus === 'APROBADO') {
      toast({
        variant: 'destructive',
        title: 'Remesa Aprobada por Gerencia',
        description: 'No se puede revertir una remesa que ya tiene visto bueno de Gerencia.',
      });
      return;
    }
    if (!window.confirm(`¿Revertir la remesa ${rem.code} ($${rem.depositedAmount.toFixed(2)}) y devolver esos días a Pendiente?`)) {
      return;
    }
    setRevertingId(rem.id);
    try {
      await revertBankRemittance(rem.id, user?.email || 'Finanzas');
      toast({
        title: `Remesa ${rem.code} revertida`,
        description: 'El saldo bancario fue ajustado y los cierres volvieron a pendientes.',
      });
      await loadData();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message || 'No se pudo revertir.' });
    } finally {
      setRevertingId(null);
    }
  };

  const handlePrintSingleRemittance = async (rem: BankRemittanceRecord) => {
    try {
      const branding = await loadPrintBranding('billing');
      const linkedClosings = closings
        .filter((c) => rem.closingDates.includes(c.date))
        .sort((a, b) => a.date.localeCompare(b.date));
      const fromDate = rem.closingDates[0] || rem.depositDate;
      const toDate = rem.closingDates[rem.closingDates.length - 1] || rem.depositDate;

      const html = buildExecutiveRemittanceReportHtml({
        branding,
        periodLabel: `Comprobante de Remesa ${rem.code}`,
        fromDate,
        toDate,
        generatedBy: getSafeOperatorLabel(user?.email, 'Tesorería / Administración'),
        closings: linkedClosings.map((c) => ({
          ...c,
          remittanceCode: rem.code,
          voucherNumber: rem.voucherNumber,
        })),
        remittances: [rem],
      });
      printHtmlDocument(html, `Remesa_${rem.code}`);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error al imprimir', description: err?.message || 'No se pudo generar el documento.' });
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
    <div className="space-y-5">
      {/* KPIs DE CONTROL DE REMESAS (SOLO FINANZAS / GERENCIA) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="rounded-2xl border-amber-500/30 bg-amber-500/[0.06]">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
              <span>Pendiente de Remesar</span>
              <Clock size={14} />
            </div>
            <div className="text-2xl font-black font-mono mt-1 text-foreground">
              ${kpis.pendingTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {kpis.pendingDays} {kpis.pendingDays === 1 ? 'cierre diario' : 'cierres diarios'} sin boleta
            </p>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-emerald-500/30 bg-emerald-500/[0.06]">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
              <span>Remesado este Mes</span>
              <Landmark size={14} />
            </div>
            <div className="text-2xl font-black font-mono mt-1 text-foreground">
              ${kpis.monthDeposited.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Acreditado en cuentas bancarias
            </p>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-border/70">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              <span>Por Revisar en Gerencia</span>
              <ShieldCheck size={14} className="text-primary" />
            </div>
            <div className="text-2xl font-black font-mono mt-1 text-foreground">
              {kpis.pendingReviewCount}
            </div>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Lotes esperando visto bueno
            </p>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-border/70">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              <span>Dif. Acumulada Remesas</span>
              <AlertTriangle size={14} className={Math.abs(kpis.totalDiff) < 0.01 ? 'text-emerald-500' : 'text-rose-500'} />
            </div>
            <div
              className={`text-2xl font-black font-mono mt-1 ${
                Math.abs(kpis.totalDiff) < 0.01
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {kpis.totalDiff >= 0 ? '+' : '-'}${Math.abs(kpis.totalDiff).toFixed(2)}
            </div>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Depositado vs. Arqueado
            </p>
          </CardContent>
        </Card>
      </div>

      {/* ÁREA DE ARMADO DE LOTE DE REMESA (BLOQUES DE 2 DÍAS O SELECCIÓN LIBRE) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* IZQUIERDA (7/12): CIERRES DIARIOS PENDIENTES DE REMESA */}
        <Card className="lg:col-span-7 rounded-2xl border-border/70 overflow-hidden">
          <CardHeader className="p-4 pb-3 border-b border-border flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-sm font-black flex items-center gap-2">
                  <Wallet size={16} className="text-primary" />
                  Cierres de Caja Pendientes de Remesar ({pendingClosings.length})
                </CardTitle>
                <CardDescription className="text-xs mt-0.5">
                  Solo incluye efectivo a entregar y cheques. Tarjetas POS y transferencias se muestran aparte como referencia.
                </CardDescription>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={loadData} className="h-8 rounded-lg gap-1.5 text-xs">
                <RefreshCw size={12} /> Actualizar
              </Button>
            </div>

            {/* Atajos rápidos de bloques cada 2 días */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mr-1">
                Selección rápida:
              </span>
              {[
                { key: 'last_2_days', label: 'Últimos 2 días' },
                { key: 'lun_mar', label: 'Lun – Mar' },
                { key: 'mie_jue', label: 'Mié – Jue' },
                { key: 'vie_sab', label: 'Vie – Sáb' },
                { key: 'all_pending', label: 'Todos pendientes' },
              ].map((btn) => (
                <button
                  key={btn.key}
                  type="button"
                  onClick={() => applyPresetSelection(btn.key as any)}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-border bg-muted/40 hover:bg-primary hover:text-primary-foreground hover:border-primary transition-colors"
                >
                  {btn.label}
                </button>
              ))}
            </div>
          </CardHeader>

          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-muted/25">
                  <TableRow>
                    <TableHead className="w-10 text-center"></TableHead>
                    <TableHead className="text-[10px] uppercase font-bold">Fecha / Cajero</TableHead>
                    <TableHead className="text-[10px] uppercase font-bold text-right">Efectivo</TableHead>
                    <TableHead className="text-[10px] uppercase font-bold text-right">Cheques</TableHead>
                    <TableHead className="text-[10px] uppercase font-bold text-right text-primary">Remesable</TableHead>
                    <TableHead className="text-[10px] uppercase font-bold text-right">POS / Transf.</TableHead>
                    <TableHead className="text-[10px] uppercase font-bold text-right">Dif. Caja</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pendingClosings.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-12 text-xs text-muted-foreground">
                        <CheckCircle2 size={28} className="mx-auto mb-2 text-emerald-500 opacity-70" />
                        <p className="font-bold text-foreground">¡Todo al día!</p>
                        <p className="mt-0.5">No hay cierres diarios pendientes de remesa al banco.</p>
                      </TableCell>
                    </TableRow>
                  ) : (
                    pendingClosings.map((c) => {
                      const checked = selectedDates.includes(c.date);
                      return (
                        <TableRow
                          key={c.date}
                          onClick={() => toggleDate(c.date)}
                          className={`cursor-pointer transition-colors ${
                            checked ? 'bg-primary/[0.07] hover:bg-primary/[0.11]' : 'hover:bg-muted/30'
                          }`}
                        >
                          <TableCell className="text-center" onClick={(e) => e.stopPropagation()}>
                            <Checkbox checked={checked} onCheckedChange={() => toggleDate(c.date)} />
                          </TableCell>
                          <TableCell className="py-2.5">
                            <div className="text-xs font-bold text-foreground">{formatClosingDateEs(c.date)}</div>
                            <div className="text-[10px] text-muted-foreground">
                              {c.date} · {c.closedBy}
                            </div>
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs">${c.deliveryCashCounted.toFixed(2)}</TableCell>
                          <TableCell className="text-right font-mono text-xs">${c.physicalCheckFound.toFixed(2)}</TableCell>
                          <TableCell className="text-right font-mono text-xs font-black text-primary">
                            ${c.remittableTotal.toFixed(2)}
                          </TableCell>
                          <TableCell className="text-right font-mono text-[11px] text-muted-foreground">
                            ${c.directBankTotal.toFixed(2)}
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
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>

        {/* DERECHA (5/12): FORMULARIO DE BOLETA BANCARIA */}
        <Card className="lg:col-span-5 rounded-2xl border-border/70">
          <CardHeader className="p-4 pb-3 border-b border-border">
            <CardTitle className="text-sm font-black flex items-center gap-2">
              <Building2 size={16} className="text-primary" />
              Registrar Remesa al Banco
            </CardTitle>
            <CardDescription className="text-xs">
              Vincula los días seleccionados a una boleta de depósito, acredita el banco y genera la partida contable.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-4">
            <form onSubmit={handleSubmitRemittance} className="space-y-3.5">
              {/* Resumen del lote seleccionado */}
              <div className="p-3 rounded-xl bg-muted/40 border border-border space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground font-semibold">Días incluidos</span>
                  <Badge variant="secondary" className="font-mono font-bold text-[10px]">
                    {selectedClosings.length} cierre(s)
                  </Badge>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Efectivo a entregar</span>
                  <span className="font-mono font-semibold">${selectedTotals.cash.toFixed(2)}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Cheques</span>
                  <span className="font-mono font-semibold">${selectedTotals.checks.toFixed(2)}</span>
                </div>
                <div className="pt-1.5 border-t border-border flex items-baseline justify-between">
                  <span className="text-xs font-bold uppercase text-foreground">Total Esperado</span>
                  <span className="text-xl font-black font-mono text-primary">
                    ${selectedTotals.total.toFixed(2)}
                  </span>
                </div>
                {selectedTotals.directBank > 0 && (
                  <p className="text-[10px] text-muted-foreground flex items-center gap-1 pt-0.5">
                    <CreditCard size={11} /> Tarjetas/Transf. del periodo (directo a banco):{' '}
                    <strong className="font-mono">${selectedTotals.directBank.toFixed(2)}</strong>
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label className="text-[11px] font-bold uppercase text-muted-foreground">Cuenta Bancaria Destino</Label>
                {banks.length === 0 ? (
                  <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-800 dark:text-amber-200">
                    No hay cuentas bancarias creadas aún. Puedes registrarla en <strong>Cuentas Bancarias</strong> o continuar y vincularla después.
                  </div>
                ) : (
                  <Select value={bankAccountId} onValueChange={setBankAccountId}>
                    <SelectTrigger className="h-9 rounded-lg text-xs font-semibold">
                      <SelectValue placeholder="Seleccionar cuenta..." />
                    </SelectTrigger>
                    <SelectContent>
                      {banks.map((b) => (
                        <SelectItem key={b.id} value={b.id} className="text-xs">
                          {b.bank_name} {b.account_number ? `(${b.account_number})` : ''} — Saldo: $
                          {Number(b.current_balance || 0).toFixed(2)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold uppercase text-muted-foreground">Nº Boleta / Ref. *</Label>
                  <Input
                    required
                    placeholder="Ej. BOL-88412"
                    value={voucherNumber}
                    onChange={(e) => setVoucherNumber(e.target.value)}
                    className="h-9 rounded-lg text-xs font-mono font-bold"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold uppercase text-muted-foreground">Fecha Depósito</Label>
                  <Input
                    type="date"
                    value={depositDate}
                    onChange={(e) => setDepositDate(e.target.value)}
                    className="h-9 rounded-lg text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold uppercase text-muted-foreground">Monto Depositado ($)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    placeholder="0.00"
                    value={depositedAmount}
                    onChange={(e) => {
                      setAmountTouched(true);
                      setDepositedAmount(e.target.value);
                    }}
                    className="h-9 rounded-lg text-sm font-mono font-black"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold uppercase text-muted-foreground">Responsable (Finanzas)</Label>
                  {finanzasUsers.length > 0 ? (
                    <Select value={depositedBy} onValueChange={setDepositedBy}>
                      <SelectTrigger className="h-9 rounded-lg text-xs font-semibold">
                        <SelectValue placeholder="Seleccionar usuario..." />
                      </SelectTrigger>
                      <SelectContent>
                        {finanzasUsers.map((u) => (
                          <SelectItem key={u.id} value={u.full_name} className="text-xs">
                            {u.full_name} <span className="text-muted-foreground">({u.role})</span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      placeholder="Asigna permiso Finanzas en Usuarios"
                      value={depositedBy}
                      onChange={(e) => setDepositedBy(e.target.value)}
                      className="h-9 rounded-lg text-xs"
                    />
                  )}
                </div>
              </div>

              {selectedClosings.length > 0 && Math.abs(liveDiff) >= 0.01 && (
                <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                  <AlertTriangle size={14} className="shrink-0" />
                  <span>
                    Diferencia vs. Arqueado:{' '}
                    <strong className="font-mono">
                      {liveDiff > 0 ? '+' : '-'}${Math.abs(liveDiff).toFixed(2)}
                    </strong>{' '}
                    (quedará visible para revisión de Gerencia).
                  </span>
                </div>
              )}

              <div className="space-y-1">
                <Label className="text-[11px] font-bold uppercase text-muted-foreground">Observaciones</Label>
                <Input
                  placeholder="Ej. Remesa Lun-Mar depositada en agencia Metrocentro"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="h-9 rounded-lg text-xs"
                />
              </div>

              <Button
                type="submit"
                disabled={submitting || selectedClosings.length === 0}
                className="w-full h-10 rounded-xl font-bold text-xs gap-2"
              >
                {submitting ? <Loader2 size={15} className="animate-spin" /> : <Send size={14} />}
                {submitting ? 'Registrando Remesa...' : 'Confirmar Remesa y Acreditar Banco'}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* HISTORIAL DE REMESAS BANCARIAS REGISTRADAS */}
      <Card className="rounded-2xl border-border/70 overflow-hidden">
        <CardHeader className="p-4 pb-3 border-b border-border flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-sm font-black flex items-center gap-2">
              <Receipt size={16} className="text-primary" />
              Historial de Remesas Realizadas ({remittances.length})
            </CardTitle>
            <CardDescription className="text-xs">
              Cada remesa acredita el saldo del banco, genera asiento 1102/1101 y pasa a revisión ejecutiva en Gerencia.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-muted/25">
                <TableRow>
                  <TableHead className="text-[10px] uppercase font-bold">Lote / Boleta</TableHead>
                  <TableHead className="text-[10px] uppercase font-bold">Cierres Cubiertos</TableHead>
                  <TableHead className="text-[10px] uppercase font-bold">Banco / Fecha Dep.</TableHead>
                  <TableHead className="text-[10px] uppercase font-bold text-right">Esperado</TableHead>
                  <TableHead className="text-[10px] uppercase font-bold text-right">Depositado</TableHead>
                  <TableHead className="text-[10px] uppercase font-bold text-center">Gerencia</TableHead>
                  <TableHead className="text-[10px] uppercase font-bold text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {remittances.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-10 text-xs text-muted-foreground">
                      Aún no se han registrado remesas bancarias desde cierres de caja.
                    </TableCell>
                  </TableRow>
                ) : (
                  remittances.map((r) => (
                    <TableRow key={r.id} className="hover:bg-muted/25">
                      <TableCell className="py-2.5">
                        <div className="font-mono font-bold text-xs text-primary">{r.code}</div>
                        <div className="text-[10px] font-mono text-muted-foreground">Boleta #{r.voucherNumber}</div>
                      </TableCell>
                      <TableCell className="py-2.5">
                        <div className="flex flex-wrap gap-1">
                          {r.closingDates.map((d) => (
                            <span
                              key={d}
                              className="px-1.5 py-0.5 rounded bg-muted text-[10px] font-mono font-semibold"
                            >
                              {d}
                            </span>
                          ))}
                        </div>
                        {r.notes && <p className="text-[10px] text-muted-foreground mt-0.5 truncate max-w-[220px]">{r.notes}</p>}
                      </TableCell>
                      <TableCell className="py-2.5">
                        <div className="text-xs font-bold">{r.bankAccountName}</div>
                        <div className="text-[10px] text-muted-foreground flex items-center gap-1">
                          <Calendar size={10} /> {r.depositDate} · {r.depositedBy}
                        </div>
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs text-muted-foreground">
                        ${Number(r.expectedTotal || 0).toFixed(2)}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs">
                        <div className="font-black text-foreground">${Number(r.depositedAmount || 0).toFixed(2)}</div>
                        {Math.abs(Number(r.difference || 0)) >= 0.01 && (
                          <div className="text-[10px] font-bold text-rose-600 dark:text-rose-400">
                            Dif: {r.difference > 0 ? '+' : '-'}${Math.abs(r.difference).toFixed(2)}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-center">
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
                            ? 'Aprobado'
                            : r.reviewStatus === 'OBSERVADO'
                            ? 'Observado'
                            : 'Por Revisar'}
                        </Badge>
                        {r.reviewNote && (
                          <p className="text-[9.5px] text-muted-foreground mt-0.5 max-w-[140px] mx-auto truncate" title={r.reviewNote}>
                            {r.reviewNote}
                          </p>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handlePrintSingleRemittance(r)}
                            className="h-8 px-2 rounded-lg text-xs"
                            title="Imprimir comprobante de remesa"
                          >
                            <Printer size={13} />
                          </Button>
                          <EntityThreadButton
                            compact
                            input={{
                              entityType: 'BANCOS',
                              entityId: r.code,
                              entityLabel: `Remesa ${r.code} (#${r.voucherNumber})`,
                              entityRoute: '/finanzas',
                              category: 'CONSULTA',
                              priority: Math.abs(r.difference) >= 0.01 ? 'ALTA' : 'NORMAL',
                              targetArea: 'GERENCIA',
                              subject: `Seguimiento Remesa ${r.code} — $${r.depositedAmount.toFixed(2)}`,
                              summaryPayload: {
                                code: r.code,
                                voucher: r.voucherNumber,
                                bank: r.bankAccountName,
                                dates: r.closingDates.join(', '),
                                deposited: r.depositedAmount,
                              },
                            }}
                          />
                          {r.reviewStatus !== 'APROBADO' && (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={revertingId === r.id}
                              onClick={() => handleRevert(r)}
                              className="h-8 w-8 p-0 text-muted-foreground hover:text-rose-500 rounded-lg"
                              title="Revertir remesa"
                            >
                              {revertingId === r.id ? (
                                <Loader2 size={13} className="animate-spin" />
                              ) : (
                                <RotateCcw size={13} />
                              )}
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
