'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  CheckCircle2,
  Scale,
  Building2,
  Loader2,
  Save,
  AlertTriangle,
  Upload,
  Sparkles,
  PlusCircle,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { loadBankAccountsForTreasury } from '@/lib/treasury-documents';
import { postDoubleEntryJournal } from '@/lib/accounting-journal';
import { loadAccountingCatalog, type AccountingAccount } from '@/lib/accounting-catalog';

interface BankMovement {
  id: string;
  date: string;
  description: string;
  debit: number;
  credit: number;
}

interface BankStatementLine {
  id: string;
  date: string;
  description: string;
  debit: number; // salida en banco
  credit: number; // entrada en banco
  matchedBookId?: string | null;
}

export default function BankReconciliationTab() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [movements, setMovements] = useState<BankMovement[]>([]);
  const [reconciledIds, setReconciledIds] = useState<Record<string, boolean>>({});
  const [statementBalance, setStatementBalance] = useState<string>('0.00');
  const [bankAccounts, setBankAccounts] = useState<Array<{ id: string; bank_name: string; account_number?: string; current_balance?: number }>>([]);
  const [selectedBankId, setSelectedBankId] = useState<string>('ALL');
  const [bankLedgerAccounts, setBankLedgerAccounts] = useState<AccountingAccount[]>([]);
  const [selectedLedgerCode, setSelectedLedgerCode] = useState<string>('1102');
  const [statementLines, setStatementLines] = useState<BankStatementLine[]>([]);
  const [postingLineId, setPostingLineId] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [jRes, cfgRes, banksData, catalogData] = await Promise.all([
        supabase
          .from('journal')
          .select('id, created_at, description, amount, type, journal_lines(id, account_code, debit, credit)')
          .order('created_at', { ascending: false })
          .limit(500),
        supabase
          .from('system_config')
          .select('value')
          .eq('key', 'bank_reconciliation_state')
          .maybeSingle(),
        loadBankAccountsForTreasury().catch(() => []),
        loadAccountingCatalog().catch(() => []),
      ]);

      setBankAccounts(banksData || []);
      const bankAccs = (catalogData || []).filter((a) => a.code.startsWith('1102') && a.active !== false);
      setBankLedgerAccounts(bankAccs.length > 0 ? bankAccs : [{ code: '1102', name: 'Bancos e Instituciones Financieras', group: 'Activo', active: true }]);

      const rows: BankMovement[] = [];
      (jRes.data || []).forEach((j: any) => {
        const lines = j.journal_lines || [];
        const bankLines = lines.filter((l: any) => String(l.account_code || '').startsWith(selectedLedgerCode || '1102'));
        bankLines.forEach((l: any, idx: number) => {
          rows.push({
            id: l.id || `${j.id}_${idx}`,
            date: j.created_at,
            description: j.description || 'Movimiento Bancario',
            debit: Number(l.debit || 0),
            credit: Number(l.credit || 0),
          });
        });
      });

      setMovements(rows);
      const saved = cfgRes.data?.value;
      if (saved && typeof saved === 'object') {
        const byBank = (saved as any).byBank && typeof (saved as any).byBank === 'object' ? (saved as any).byBank : null;
        const slot = byBank ? byBank[selectedBankId] : saved;
        setReconciledIds(slot?.reconciledIds || {});
        setStatementBalance(slot?.statementBalance !== undefined ? String(slot.statementBalance) : '');
      }
    } catch (err) {
      console.error('Error cargando conciliación bancaria:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [selectedLedgerCode, selectedBankId]);

  const visibleMovements = useMemo(() => {
    if (selectedBankId === 'ALL') return movements;
    const bank = bankAccounts.find((b) => b.id === selectedBankId);
    if (!bank) return movements;
    const bankNameKey = String(bank.bank_name || '').toLowerCase().trim();
    const acctKey = String(bank.account_number || '').toLowerCase().trim();
    const filtered = movements.filter((m) => {
      const desc = String(m.description || '').toLowerCase();
      return (bankNameKey && desc.includes(bankNameKey)) || (acctKey && desc.includes(acctKey));
    });
    return filtered.length > 0 ? filtered : movements;
  }, [movements, selectedBankId, bankAccounts]);

  const handleImportBankStatement = async (file: File) => {
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      let rawRows: any[][] = [];
      if (ext === 'xlsx' || ext === 'xls') {
        const XLSX = await import('xlsx');
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(new Uint8Array(buf), { type: 'array' });
        rawRows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' }) as any[][];
      } else {
        const text = await file.text();
        const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
        const sep = (lines[0]?.match(/;/g) || []).length > (lines[0]?.match(/,/g) || []).length ? ';' : ',';
        rawRows = lines.map((l) => l.split(sep).map((c) => c.replace(/^"|"$/g, '').trim()));
      }

      if (rawRows.length < 2) {
        toast({ variant: 'destructive', title: 'Archivo vacío', description: 'El estado de cuenta debe tener encabezados y al menos una fila.' });
        return;
      }

      const hdrs = rawRows[0].map((h) => String(h || '').toLowerCase());
      const dateCol = hdrs.findIndex((h) => h.includes('fecha') || h.includes('date'));
      const descCol = hdrs.findIndex((h) => h.includes('descrip') || h.includes('concepto') || h.includes('detalle') || h.includes('ref'));
      const debitCol = hdrs.findIndex((h) => h.includes('cargo') || h.includes('debito') || h.includes('débito') || h.includes('retiro') || h.includes('egreso'));
      const creditCol = hdrs.findIndex((h) => h.includes('abono') || h.includes('credito') || h.includes('crédito') || h.includes('deposito') || h.includes('depósito') || h.includes('ingreso'));
      const amountCol = hdrs.findIndex((h) => h.includes('monto') || h.includes('importe') || h.includes('valor') || h.includes('amount'));

      const parsed: BankStatementLine[] = [];
      for (let i = 1; i < rawRows.length; i++) {
        const r = rawRows[i];
        if (!r || r.length === 0) continue;
        const cleanNum = (v: any) => parseFloat(String(v ?? '').replace(/[^0-9.-]/g, '')) || 0;
        let debit = debitCol !== -1 ? Math.abs(cleanNum(r[debitCol])) : 0;
        let credit = creditCol !== -1 ? Math.abs(cleanNum(r[creditCol])) : 0;
        if (debit === 0 && credit === 0 && amountCol !== -1) {
          const amt = cleanNum(r[amountCol]);
          if (amt < 0) debit = Math.abs(amt);
          else credit = amt;
        }
        if (debit === 0 && credit === 0) continue;
        parsed.push({
          id: `stmt_${i}_${Date.now()}`,
          date: dateCol !== -1 ? String(r[dateCol] || '') : '',
          description: descCol !== -1 ? String(r[descCol] || 'Movimiento bancario') : `Movimiento fila ${i}`,
          debit: Number(debit.toFixed(2)),
          credit: Number(credit.toFixed(2)),
          matchedBookId: null,
        });
      }

      // Auto-Match inteligente por monto (±$0.05) contra movimientos en libros
      const usedBookIds = new Set<string>();
      const nextReconciled = { ...reconciledIds };
      let matchedCount = 0;

      const matchedLines = parsed.map((line) => {
        // En banco: abono/depósito (credit) corresponde a Debe (debit) en cuenta 1102; cargo/retiro (debit) corresponde a Haber (credit)
        const hit = visibleMovements.find((m) => {
          if (usedBookIds.has(m.id)) return false;
          const matchDeposit = line.credit > 0 && Math.abs(m.debit - line.credit) <= 0.05;
          const matchWithdraw = line.debit > 0 && Math.abs(m.credit - line.debit) <= 0.05;
          return matchDeposit || matchWithdraw;
        });
        if (hit) {
          usedBookIds.add(hit.id);
          nextReconciled[hit.id] = true;
          matchedCount += 1;
          return { ...line, matchedBookId: hit.id };
        }
        return line;
      });

      setStatementLines(matchedLines);
      setReconciledIds(nextReconciled);
      toast({
        title: `Estado de cuenta importado (${parsed.length} líneas) ✓`,
        description: `Auto-Match concilió automáticamente ${matchedCount} movimiento(s) contra el Libro Diario.`,
      });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error leyendo estado de cuenta', description: err?.message });
    }
  };

  const handlePostUnmatchedBankLine = async (line: BankStatementLine) => {
    setPostingLineId(line.id);
    try {
      const isCharge = line.debit > 0;
      const amt = isCharge ? line.debit : line.credit;
      const bankLabel =
        selectedBankId !== 'ALL'
          ? bankAccounts.find((b) => b.id === selectedBankId)?.bank_name || 'Banco'
          : 'Banco';
      const res = await postDoubleEntryJournal({
        description: `${isCharge ? 'Comisión / Cargo Bancario' : 'Abono / Interés Bancario'} (${bankLabel}): ${line.description}`,
        amount: amt,
        type: 'Avanzado',
        lines: isCharge
          ? [
              { account_code: '6101', account_name: 'Gastos de Administración (Bancarios)', debit: amt, credit: 0 },
              { account_code: selectedLedgerCode || '1102', account_name: 'Bancos e Instituciones Financieras', debit: 0, credit: amt },
            ]
          : [
              { account_code: selectedLedgerCode || '1102', account_name: 'Bancos e Instituciones Financieras', debit: amt, credit: 0 },
              { account_code: '4103', account_name: 'Otros Ingresos Operacionales', debit: 0, credit: amt },
            ],
      });
      if (!res.success) throw res.error || new Error('No se pudo contabilizar.');
      setStatementLines((prev) => prev.map((l) => (l.id === line.id ? { ...l, matchedBookId: res.journalId || 'posted' } : l)));
      toast({ title: 'Partida bancaria asentada ✓', description: `$${amt.toFixed(2)} contabilizado en Libro Diario.` });
      await loadData();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message });
    } finally {
      setPostingLineId(null);
    }
  };

  const toggleReconciled = (id: string) => {
    setReconciledIds(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const handleSaveReconciliation = async () => {
    setSaving(true);
    try {
      const { data: prevCfg } = await supabase
        .from('system_config')
        .select('value')
        .eq('key', 'bank_reconciliation_state')
        .maybeSingle();
      const prevByBank =
        prevCfg?.value && typeof prevCfg.value === 'object' && (prevCfg.value as any).byBank
          ? { ...(prevCfg.value as any).byBank }
          : {};
      prevByBank[selectedBankId] = {
        reconciledIds,
        statementBalance: parseFloat(statementBalance) || 0,
        ledgerCode: selectedLedgerCode,
        savedAt: new Date().toISOString(),
      };
      const { error } = await supabase.from('system_config').upsert(
        {
          key: 'bank_reconciliation_state',
          value: {
            byBank: prevByBank,
            reconciledIds,
            statementBalance: parseFloat(statementBalance) || 0,
            savedAt: new Date().toISOString(),
          },
        },
        { onConflict: 'key' }
      );
      if (error) throw error;
      toast({
        title: 'Conciliación Guardada ✓',
        description: 'Se guardaron las marcas de movimientos conciliados contra el banco.',
      });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message || 'No se pudo guardar.' });
    } finally {
      setSaving(false);
    }
  };

  const summary = useMemo(() => {
    const bookBalance = visibleMovements.reduce((s, m) => s + m.debit - m.credit, 0);
    const reconciledBalance = visibleMovements
      .filter(m => reconciledIds[m.id])
      .reduce((s, m) => s + m.debit - m.credit, 0);
    const inTransit = bookBalance - reconciledBalance;
    const stmt = parseFloat(statementBalance) || 0;
    const difference = stmt - reconciledBalance;
    return {
      bookBalance,
      reconciledBalance,
      inTransit,
      difference,
      isConciliated: Math.abs(difference) < 0.02,
    };
  }, [visibleMovements, reconciledIds, statementBalance]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-muted-foreground gap-2 text-xs">
        <Loader2 size={16} className="animate-spin text-indigo-600" />
        Cargando movimientos de cuenta 1102 Bancos...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-card border border-border rounded-2xl p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <Label className="text-[10px] font-black uppercase text-muted-foreground block">Cuenta Bancaria</Label>
            <select
              value={selectedBankId}
              onChange={(e) => setSelectedBankId(e.target.value)}
              className="h-9 mt-1 rounded-xl border border-border bg-background px-3 text-xs font-bold"
            >
              <option value="ALL">Todas las cuentas (1102 Global)</option>
              {bankAccounts.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.bank_name} {b.account_number ? `(${b.account_number})` : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label className="text-[10px] font-black uppercase text-muted-foreground block">Cuenta Contable</Label>
            <select
              value={selectedLedgerCode}
              onChange={(e) => setSelectedLedgerCode(e.target.value)}
              className="h-9 mt-1 rounded-xl border border-border bg-background px-3 text-xs font-mono font-bold"
            >
              {bankLedgerAccounts.map((acc) => (
                <option key={acc.code} value={acc.code}>
                  {acc.code} · {acc.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label className="text-[10px] font-black uppercase text-muted-foreground block">Importar Estado de Cuenta (CSV / Excel)</Label>
            <label className="mt-1 inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-indigo-500/40 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 text-xs font-bold cursor-pointer hover:bg-indigo-500/20 transition-colors">
              <Upload size={13} /> Subir CSV/Excel + Auto-Match
              <input
                type="file"
                accept=".csv,.xlsx,.xls"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.[0]) handleImportBankStatement(e.target.files[0]);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </div>
        {statementLines.length > 0 && (
          <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35 text-xs font-bold gap-1">
            <Sparkles size={12} /> {statementLines.filter((l) => l.matchedBookId).length}/{statementLines.length} cruzadas automáticamente
          </Badge>
        )}
      </div>

      {statementLines.filter((l) => !l.matchedBookId).length > 0 && (
        <Card className="bg-card border-amber-500/35 rounded-2xl shadow-sm overflow-hidden">
          <CardHeader className="p-4 border-b border-border bg-amber-500/[0.06]">
            <CardTitle className="text-xs font-black text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
              <AlertTriangle size={14} /> Movimientos en Estado de Cuenta SIN partida en libros ({statementLines.filter((l) => !l.matchedBookId).length})
            </CardTitle>
            <CardDescription className="text-[11px]">
              Contabiliza en 1 clic comisiones bancarias, intereses o notas de cargo directamente al Libro Diario.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableBody>
                {statementLines
                  .filter((l) => !l.matchedBookId)
                  .slice(0, 15)
                  .map((l) => (
                    <TableRow key={l.id}>
                      <TableCell className="text-xs text-muted-foreground font-mono">{l.date || '—'}</TableCell>
                      <TableCell className="text-xs font-semibold">{l.description}</TableCell>
                      <TableCell className="text-right font-mono text-xs font-bold text-rose-600">
                        {l.debit > 0 ? `-$${l.debit.toFixed(2)}` : ''}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs font-bold text-emerald-600">
                        {l.credit > 0 ? `+$${l.credit.toFixed(2)}` : ''}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={postingLineId === l.id}
                          onClick={() => handlePostUnmatchedBankLine(l)}
                          className="h-7 px-2.5 text-[10.5px] font-bold gap-1 border-indigo-500/40 text-indigo-700 dark:text-indigo-300"
                        >
                          {postingLineId === l.id ? <Loader2 size={11} className="animate-spin" /> : <PlusCircle size={11} />}
                          Contabilizar
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-card border-border rounded-2xl p-4 shadow-sm">
          <Label className="text-[10px] font-black uppercase text-muted-foreground">Saldo según Estado de Cuenta ($)</Label>
          <Input
            type="number"
            step="0.01"
            value={statementBalance}
            onChange={e => setStatementBalance(e.target.value)}
            className="h-9 text-base font-mono font-black mt-1.5"
          />
        </Card>

        <Card className="bg-card border-border rounded-2xl p-4 shadow-sm">
          <p className="text-[10px] font-black uppercase text-muted-foreground">Saldo en Libros (1102)</p>
          <p className="text-2xl font-black font-mono text-foreground mt-1">
            ${summary.bookBalance.toFixed(2)}
          </p>
          <p className="text-[11px] text-muted-foreground">En tránsito: ${summary.inTransit.toFixed(2)}</p>
        </Card>

        <Card className="bg-card border-border rounded-2xl p-4 shadow-sm">
          <p className="text-[10px] font-black uppercase text-muted-foreground">Saldo Conciliado</p>
          <p className="text-2xl font-black font-mono text-indigo-600 dark:text-indigo-400 mt-1">
            ${summary.reconciledBalance.toFixed(2)}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {Object.values(reconciledIds).filter(Boolean).length} de {movements.length} marcados
          </p>
        </Card>

        <Card className="bg-card border-border rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-black uppercase text-muted-foreground">Diferencia</p>
            {summary.isConciliated ? (
              <CheckCircle2 size={15} className="text-emerald-600" />
            ) : (
              <AlertTriangle size={15} className="text-amber-600" />
            )}
          </div>
          <p
            className={`text-2xl font-black font-mono mt-1 ${
              summary.isConciliated ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600'
            }`}
          >
            ${summary.difference.toFixed(2)}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {summary.isConciliated ? '✓ Conciliación cuadrada' : 'Marca movimientos en tránsito'}
          </p>
        </Card>
      </div>

      <Card className="bg-card border-border rounded-2xl shadow-sm overflow-hidden">
        <CardHeader className="p-5 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-sm font-black flex items-center gap-2">
              <Scale size={16} className="text-indigo-600" />
              Conciliación Bancaria (Cuenta 1102 — Bancos)
            </CardTitle>
            <CardDescription className="text-xs">
              Marca cada depósito o transferencia que ya aparece reflejada en tu estado de cuenta bancario.
            </CardDescription>
          </div>
          <Button
            type="button"
            size="sm"
            disabled={saving}
            onClick={handleSaveReconciliation}
            className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold gap-1.5"
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            Guardar Conciliación
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-12 text-center text-[10px] font-black uppercase">OK</TableHead>
                <TableHead className="text-[10px] font-black uppercase">Fecha</TableHead>
                <TableHead className="text-[10px] font-black uppercase">Concepto / Partida</TableHead>
                <TableHead className="text-right text-[10px] font-black uppercase">Depósito / Cargo (+)</TableHead>
                <TableHead className="text-right text-[10px] font-black uppercase">Retiro / Abono (-)</TableHead>
                <TableHead className="text-center text-[10px] font-black uppercase">Estado</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visibleMovements.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-12 text-xs text-muted-foreground italic">
                    Aún no hay movimientos contabilizados en la cuenta 1102 Bancos. Registra pagos por transferencia en Libro Diario o con el Asistente Contable IA.
                  </TableCell>
                </TableRow>
              ) : (
                visibleMovements.map(m => {
                  const checked = Boolean(reconciledIds[m.id]);
                  return (
                    <TableRow key={m.id} className={checked ? 'bg-emerald-50/40 dark:bg-emerald-950/15' : ''}>
                      <TableCell className="text-center">
                        <Checkbox checked={checked} onCheckedChange={() => toggleReconciled(m.id)} />
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {m.date ? new Date(m.date).toLocaleDateString('es-SV') : '—'}
                      </TableCell>
                      <TableCell className="text-xs font-medium">{m.description}</TableCell>
                      <TableCell className="text-right font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400">
                        {m.debit > 0 ? `$${m.debit.toFixed(2)}` : '—'}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs font-bold text-rose-600 dark:text-rose-400">
                        {m.credit > 0 ? `$${m.credit.toFixed(2)}` : '—'}
                      </TableCell>
                      <TableCell className="text-center">
                        {checked ? (
                          <Badge className="bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-0 text-[10px]">
                            Conciliado
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[10px] text-amber-600 border-amber-300">
                            En tránsito
                          </Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
