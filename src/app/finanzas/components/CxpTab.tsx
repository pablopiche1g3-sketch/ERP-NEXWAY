'use client';

import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { supabase } from '@/supabase/client';
import { useToast } from '@/hooks/use-toast';
import {
  Building2,
  DollarSign,
  AlertCircle,
  PlusCircle,
  Search,
  Loader2,
  Clock,
  History,
  FileCheck,
  Calendar,
  Plus,
  ShieldCheck,
  Wallet,
  RotateCcw,
  Layers,
  Receipt,
  Printer
} from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { verifySecurityPin } from '@/lib/credit-authorization';
import { EntityThreadButton } from '@/components/EntityThreadButton';
import {
  buildTreasuryReceiptHtml,
  loadPrintBranding,
  printHtmlDocument,
} from '@/lib/print-engine';
import {
  adjustBankAccountBalance,
  generateNextTreasuryCorrelative,
  loadBankAccountsForTreasury,
  loadTreasuryReceipts,
  postTreasuryDoubleEntry,
  saveTreasuryReceipt,
  type TreasuryAppliedDoc,
  type TreasuryBankAccount,
  type TreasuryReceiptRecord,
} from '@/lib/treasury-documents';

interface PaymentAuthEntry {
  authorized: boolean;
  authorizedAt: string;
  authorizedBy: string;
}

export default function CxpTab() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [purchasesCredit, setPurchasesCredit] = useState<any[]>([]);
  const [suppliersList, setSuppliersList] = useState<any[]>([]);
  const [paymentsMap, setPaymentsMap] = useState<Record<string, any[]>>({});
  const [authMap, setAuthMap] = useState<Record<string, PaymentAuthEntry>>({});
  const [bankBalance, setBankBalance] = useState<number>(0);
  const [bankAccounts, setBankAccounts] = useState<TreasuryBankAccount[]>([]);
  const [egresosLog, setEgresosLog] = useState<TreasuryReceiptRecord[]>([]);

  // Filtros, Aging y Vista por Proveedor / Pago en Lote
  const [viewMode, setViewMode] = useState<'FACTURAS' | 'PROVEEDORES'>('FACTURAS');
  const [agingFilter, setAgingFilter] = useState<'ALL' | 'FUTURE' | 'WEEK' | 'OVERDUE_30' | 'OVERDUE_30_PLUS'>('ALL');
  const [selectedBatchIds, setSelectedBatchIds] = useState<string[]>([]);
  const [isBatchModalOpen, setIsBatchModalOpen] = useState(false);
  const [batchBankId, setBatchBankId] = useState('none');
  const [batchMethod, setBatchMethod] = useState('Transferencia');
  const [batchRef, setBatchRef] = useState('');
  const [batchNotes, setBatchNotes] = useState('');
  const [isSavingBatch, setIsSavingBatch] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'TODOS' | 'POR_AUTORIZAR' | 'AUTORIZADAS' | 'VENCIDO' | 'PAGADO'>('TODOS');

  // Modal para abonar/pagar a proveedor
  const [selectedPurchase, setSelectedPurchase] = useState<any | null>(null);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Transferencia');
  const [paymentRef, setPaymentRef] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [isSavingPayment, setIsSavingPayment] = useState(false);

  // Modal para registrar nueva Cuenta por Pagar manual
  const [isNewCxpOpen, setIsNewCxpOpen] = useState(false);
  const [newCxpSupplierId, setNewCxpSupplierId] = useState('none');
  const [newCxpSupplierName, setNewCxpSupplierName] = useState('');
  const [newCxpDocNumber, setNewCxpDocNumber] = useState('');
  const [newCxpTotal, setNewCxpTotal] = useState('');
  const [newCxpDays, setNewCxpDays] = useState('30');
  const [isSavingNewCxp, setIsSavingNewCxp] = useState(false);

  // Modal de Historial
  const [historyPurchase, setHistoryPurchase] = useState<any | null>(null);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [purchasesRes, supRes, banksList, egresosList, cfgRes] = await Promise.all([
        supabase
          .from('purchases')
          .select('*, suppliers(name, phone, email)')
          .order('created_at', { ascending: false }),
        supabase.from('suppliers').select('id, name, phone, email').order('name'),
        loadBankAccountsForTreasury(),
        loadTreasuryReceipts('CXP_EGRESO'),
        supabase
          .from('system_config')
          .select('key, value')
          .in('key', ['cxp_payments_registry', 'cxp_manual_records', 'cxp_payment_authorizations'])
      ]);

      if (supRes.data) setSuppliersList(supRes.data);
      setBankAccounts(banksList || []);
      setEgresosLog(egresosList || []);
      const totalBank = (banksList || []).reduce((sum, b) => sum + (Number(b.current_balance) || 0), 0);
      setBankBalance(totalBank);

      const allPurchases = purchasesRes.data || [];
      const creditPurchasesFromDb = allPurchases.filter((p: any) => {
        const pm = (p.payment_method || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        return pm.includes('credito') || p.status === 'PENDIENTE' || p.payment_status === 'PENDIENTE';
      });

      const cfgRows = cfgRes.data || [];
      const manualRecords: any[] =
        cfgRows.find((r: any) => r.key === 'cxp_manual_records')?.value || [];
      const registryPayments: any[] =
        cfgRows.find((r: any) => r.key === 'cxp_payments_registry')?.value || [];
      const savedAuthMap: Record<string, PaymentAuthEntry> =
        cfgRows.find((r: any) => r.key === 'cxp_payment_authorizations')?.value || {};
      setAuthMap(savedAuthMap && typeof savedAuthMap === 'object' ? savedAuthMap : {});

      const combinedPurchases = [...creditPurchasesFromDb];
      manualRecords.forEach((m: any) => {
        if (!combinedPurchases.some((p: any) => p.id === m.id)) {
          combinedPurchases.push(m);
        }
      });

      const pMap: Record<string, any[]> = {};
      registryPayments.forEach((p: any) => {
        if (!p?.purchase_id) return;
        if (!pMap[p.purchase_id]) pMap[p.purchase_id] = [];
        pMap[p.purchase_id].push(p);
      });

      setPaymentsMap(pMap);
      setPurchasesCredit(combinedPurchases);
    } catch (e: any) {
      console.error('Error cargando CXP:', e);
      toast({ variant: 'destructive', title: 'Error', description: 'No se pudieron cargar las Cuentas por Pagar.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const onSync = () => {
      loadData();
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('nexway:bms-sync', onSync);
    }
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('nexway:bms-sync', onSync);
      }
    };
  }, []);

  // Procesar cálculos
  const processedPurchases = purchasesCredit.map(p => {
    const pagos = paymentsMap[p.id] || [];
    const totalPagado = pagos.reduce((sum, item) => sum + (parseFloat(item.amount) || 0), 0);
    const totalCompra = parseFloat(p.total) || 0;
    const saldoPendiente = p.payment_status === 'PAGADO' ? 0 : Math.max(0, totalCompra - totalPagado);

    const createdAt = new Date(p.created_at || new Date());
    const days = Number(p.credit_days) || 30;
    const dueDate = new Date(createdAt.getTime() + days * 24 * 60 * 60 * 1000);
    const daysUntilDue = Math.ceil((dueDate.getTime() - Date.now()) / (24 * 60 * 60 * 1000));
    const isOverdue = saldoPendiente > 0.01 && daysUntilDue < 0;
    const isPaid = saldoPendiente <= 0.01 || p.payment_status === 'PAGADO';

    let agingBucket: 'FUTURE' | 'WEEK' | 'OVERDUE_30' | 'OVERDUE_30_PLUS' | 'PAID' = 'FUTURE';
    if (isPaid) agingBucket = 'PAID';
    else if (daysUntilDue > 7) agingBucket = 'FUTURE';
    else if (daysUntilDue >= 0) agingBucket = 'WEEK';
    else if (daysUntilDue >= -30) agingBucket = 'OVERDUE_30';
    else agingBucket = 'OVERDUE_30_PLUS';

    let computedStatus: 'PAGADO' | 'VENCIDO' | 'PENDIENTE' = 'PENDIENTE';
    if (isPaid) computedStatus = 'PAGADO';
    else if (isOverdue) computedStatus = 'VENCIDO';

    const docLabel = p.document_number || p.dte_control || p.order_id || `CXP-${String(p.id).slice(0, 6)}`;
    const supplierLabel = p.supplier_name || p.suppliers?.name || 'Proveedor General';

    return {
      ...p,
      docLabel,
      supplierLabel,
      totalPagado: isPaid ? totalCompra : totalPagado,
      saldoPendiente,
      dueDate,
      daysUntilDue,
      agingBucket,
      computedStatus
    };
  });

  // Resumen de Antigüedad CXP
  const cxpAgingSummary = React.useMemo(() => {
    const res: Record<'FUTURE' | 'WEEK' | 'OVERDUE_30' | 'OVERDUE_30_PLUS', { count: number; amount: number }> = {
      FUTURE: { count: 0, amount: 0 },
      WEEK: { count: 0, amount: 0 },
      OVERDUE_30: { count: 0, amount: 0 },
      OVERDUE_30_PLUS: { count: 0, amount: 0 },
    };
    processedPurchases.forEach((p) => {
      const bucket = p.agingBucket as keyof typeof res | 'PAID';
      if (p.saldoPendiente <= 0.01 || bucket === 'PAID' || !res[bucket]) return;
      res[bucket].count += 1;
      res[bucket].amount += p.saldoPendiente;
    });
    return res;
  }, [processedPurchases]);

  const filteredPurchases = processedPurchases.filter(p => {
    if (agingFilter !== 'ALL' && p.agingBucket !== agingFilter) return false;
    const matchesSearch =
      p.docLabel.toLowerCase().includes(searchTerm.toLowerCase()) ||
      p.supplierLabel.toLowerCase().includes(searchTerm.toLowerCase());
    if (!matchesSearch) return false;

    const isAuth = Boolean(authMap[p.id]?.authorized);
    if (statusFilter === 'TODOS') return true;
    if (statusFilter === 'POR_AUTORIZAR') return p.saldoPendiente > 0.01 && !isAuth;
    if (statusFilter === 'AUTORIZADAS') return p.saldoPendiente > 0.01 && isAuth;
    return p.computedStatus === statusFilter;
  });

  // Agrupación por Proveedor (Estilo Dynamics 365)
  const supplierGroups = React.useMemo(() => {
    const map = new Map<
      string,
      {
        supplier: string;
        totalPending: number;
        authorizedTotal: number;
        authorizedIds: string[];
        pendingCount: number;
        overdueCount: number;
        docs: any[];
      }
    >();
    filteredPurchases.forEach((p) => {
      if (p.saldoPendiente <= 0.01) return;
      const key = p.supplierLabel.toLowerCase();
      const entry = map.get(key) || {
        supplier: p.supplierLabel,
        totalPending: 0,
        authorizedTotal: 0,
        authorizedIds: [] as string[],
        pendingCount: 0,
        overdueCount: 0,
        docs: [] as any[],
      };
      entry.totalPending += p.saldoPendiente;
      entry.pendingCount += 1;
      if (p.computedStatus === 'VENCIDO') entry.overdueCount += 1;
      if (authMap[p.id]?.authorized) {
        entry.authorizedTotal += p.saldoPendiente;
        entry.authorizedIds.push(p.id);
      }
      entry.docs.push(p);
      map.set(key, entry);
    });
    return Array.from(map.values()).sort((a, b) => b.totalPending - a.totalPending);
  }, [filteredPurchases, authMap]);

  const selectedBatchPurchases = React.useMemo(
    () =>
      processedPurchases.filter(
        (p) => selectedBatchIds.includes(p.id) && p.saldoPendiente > 0.01 && Boolean(authMap[p.id]?.authorized)
      ),
    [processedPurchases, selectedBatchIds, authMap]
  );

  const selectedBatchTotal = selectedBatchPurchases.reduce((s, p) => s + p.saldoPendiente, 0);

  const handlePrintEgresoReceipt = async (receipt: TreasuryReceiptRecord) => {
    try {
      const branding = await loadPrintBranding('purchases');
      const html = buildTreasuryReceiptHtml({
        branding,
        type: receipt.type,
        correlative: receipt.correlative,
        entityName: receipt.entityName,
        totalAmount: receipt.totalAmount,
        paymentMethod: receipt.paymentMethod,
        bankAccountName: receipt.bankAccountName,
        reference: receipt.reference,
        notes: receipt.notes,
        authorizedBy: receipt.authorizedBy,
        createdAt: receipt.createdAt,
        appliedDocs: receipt.appliedDocs,
      });
      printHtmlDocument(html, `Egreso ${receipt.correlative}`);
    } catch {
      toast({ variant: 'destructive', title: 'Error', description: 'No se pudo generar el Comprobante de Egreso PDF.' });
    }
  };

  const handlePrintPagoHistoryItem = async (ab: any) => {
    if (!historyPurchase) return;
    const refText = String(ab?.reference || '').trim();
    const notesText = String(ab?.notes || '').trim();
    const matched = egresosLog.find(
      (r) =>
        (refText && (r.correlative === refText || r.reference === refText)) ||
        (notesText && notesText.includes(r.correlative))
    );
    if (matched) {
      await handlePrintEgresoReceipt(matched);
      return;
    }
    const amt = parseFloat(ab?.amount) || 0;
    const currentBal = Number(historyPurchase?.saldoPendiente ?? 0);
    const fallbackReceipt: TreasuryReceiptRecord = {
      id: String(ab?.id || `egr_${Date.now()}`),
      correlative: refText && /^EGR-/i.test(refText) ? refText : `EGR-${String(ab?.id || '').slice(-6).toUpperCase() || Date.now().toString().slice(-6)}`,
      type: 'CXP_EGRESO',
      entityName: historyPurchase?.supplierName || historyPurchase?.supplier || 'Proveedor',
      totalAmount: amt,
      paymentMethod: ab?.payment_method || ab?.method || 'Transferencia',
      reference: refText || '',
      notes: notesText || `Pago aplicado a ${historyPurchase?.docLabel || 'documento CXP'}`,
      authorizedBy: 'Tesorería / Finanzas',
      createdAt: ab?.created_at || new Date().toISOString(),
      appliedDocs: [
        {
          docId: String(historyPurchase?.id || ''),
          docLabel: historyPurchase?.docLabel || String(historyPurchase?.id || ''),
          previousBalance: Number((currentBal + amt).toFixed(2)),
          appliedAmount: amt,
          newBalance: Number(currentBal.toFixed(2)),
          statusAfter: currentBal <= 0.01 ? 'PAGADO' : 'PARCIAL',
        },
      ],
    };
    await handlePrintEgresoReceipt(fallbackReceipt);
  };

  const openBatchPaymentForIds = (ids: string[]) => {
    if (ids.length === 0) return;
    setSelectedBatchIds(ids);
    setBatchBankId(bankAccounts[0]?.id || 'none');
    setBatchMethod('Transferencia');
    setBatchRef('');
    setBatchNotes('');
    setIsBatchModalOpen(true);
  };

  const handleExecuteBatchPayment = async () => {
    if (selectedBatchPurchases.length === 0) return;
    setIsSavingBatch(true);
    try {
      const correlative = await generateNextTreasuryCorrelative('CXP_EGRESO');
      const chosenBank = bankAccounts.find((b) => b.id === batchBankId);
      const nowIso = new Date().toISOString();
      const refCode = batchRef.trim() || correlative;

      const { data: regRow } = await supabase
        .from('system_config')
        .select('value')
        .eq('key', 'cxp_payments_registry')
        .maybeSingle();
      const existingPayments: any[] = Array.isArray(regRow?.value) ? regRow.value : [];
      const newPayments: any[] = [];
      const appliedDocs: TreasuryAppliedDoc[] = [];

      for (const p of selectedBatchPurchases) {
        const payVal = Number(p.saldoPendiente.toFixed(2));
        newPayments.push({
          id: `cxp_pay_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          receipt_correlative: correlative,
          purchase_id: p.id,
          amount: payVal,
          payment_method: batchMethod,
          bank_account_name: chosenBank?.bank_name || undefined,
          reference: refCode,
          notes: batchNotes.trim() || `Pago en Lote ${correlative}`,
          created_at: nowIso,
        });
        appliedDocs.push({
          docId: p.id,
          docLabel: `${p.docLabel} (${p.supplierLabel})`,
          previousBalance: payVal,
          appliedAmount: payVal,
          newBalance: 0,
          statusAfter: 'PAGADO',
        });
        if (!String(p.id).startsWith('cxp_man_')) {
          await supabase
            .from('purchases')
            .update({ payment_status: 'PAGADO', status: 'COMPLETADO' })
            .eq('id', p.id);
        }
      }

      await supabase.from('system_config').upsert(
        { key: 'cxp_payments_registry', value: [...newPayments, ...existingPayments] },
        { onConflict: 'key' }
      );

      const uniqueSuppliers = Array.from(new Set(selectedBatchPurchases.map((p) => p.supplierLabel)));
      const entityLabel = uniqueSuppliers.length === 1 ? uniqueSuppliers[0] : `Lote Varios Proveedores (${uniqueSuppliers.length})`;
      const docsSummary = selectedBatchPurchases.map((p) => p.docLabel).join(', ');

      await postTreasuryDoubleEntry({
        type: 'CXP_EGRESO',
        correlative,
        entityName: entityLabel,
        totalAmount: Number(selectedBatchTotal.toFixed(2)),
        paymentMethod: batchMethod,
        bankAccountName: chosenBank?.bank_name,
        docsSummary,
      });

      if (chosenBank && !batchMethod.toLowerCase().includes('efectivo')) {
        await adjustBankAccountBalance(chosenBank.id, -Number(selectedBatchTotal.toFixed(2)));
      }

      const receiptRecord: TreasuryReceiptRecord = {
        id: `egr_${Date.now()}`,
        correlative,
        type: 'CXP_EGRESO',
        entityName: entityLabel,
        totalAmount: Number(selectedBatchTotal.toFixed(2)),
        paymentMethod: batchMethod,
        bankAccountId: chosenBank?.id,
        bankAccountName: chosenBank?.bank_name,
        reference: refCode,
        notes: batchNotes.trim() || undefined,
        authorizedBy: 'Autorizado con PIN · Tesorería',
        createdAt: nowIso,
        appliedDocs,
      };
      await saveTreasuryReceipt(receiptRecord);

      setSelectedBatchIds([]);
      setIsBatchModalOpen(false);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('nexway:bms-sync'));
      await loadData();

      toast({
        title: `Comprobante ${correlative} Emitido ✓`,
        description: `Se liquidaron ${appliedDocs.length} factura(s) por $${selectedBatchTotal.toFixed(2)}.`,
      });
      await handlePrintEgresoReceipt(receiptRecord);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error en Pago en Lote', description: err?.message || 'Intente nuevamente.' });
    } finally {
      setIsSavingBatch(false);
    }
  };

  // Métricas unificadas (CXP + Disponibilidad Bancaria + Autorización)
  const totalCxp = processedPurchases.reduce((acc, p) => acc + p.saldoPendiente, 0);
  const totalVencido = processedPurchases.filter(p => p.computedStatus === 'VENCIDO').reduce((acc, p) => acc + p.saldoPendiente, 0);
  const totalAuthorized = processedPurchases
    .filter(p => p.saldoPendiente > 0.01 && Boolean(authMap[p.id]?.authorized))
    .reduce((acc, p) => acc + p.saldoPendiente, 0);
  const authorizedCount = processedPurchases.filter(p => p.saldoPendiente > 0.01 && Boolean(authMap[p.id]?.authorized)).length;
  const remainingBankAfterAuth = bankBalance - totalAuthorized;

  const [pendingAuthPurchase, setPendingAuthPurchase] = useState<any | null>(null);
  const [authPinInput, setAuthPinInput] = useState('');
  const [verifyingAuthPin, setVerifyingAuthPin] = useState(false);

  const commitAuthorizeToggle = async (purchase: any, authorizerName?: string) => {
    const isCurrentlyAuth = Boolean(authMap[purchase.id]?.authorized);
    const nextAuthMap: Record<string, PaymentAuthEntry> = { ...authMap };
    if (isCurrentlyAuth) {
      delete nextAuthMap[purchase.id];
    } else {
      nextAuthMap[purchase.id] = {
        authorized: true,
        authorizedAt: new Date().toISOString(),
        authorizedBy: authorizerName || 'Autorizado con PIN',
      };
    }

    setAuthMap(nextAuthMap);
    try {
      await supabase
        .from('system_config')
        .upsert({ key: 'cxp_payment_authorizations', value: nextAuthMap }, { onConflict: 'key' });
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('nexway:bms-sync'));
      toast({
        title: isCurrentlyAuth ? 'Autorización revocada' : '✓ Factura Autorizada para Pago',
        description: isCurrentlyAuth
          ? `${purchase.docLabel} volvió a estado Por Autorizar.`
          : `Ahora puedes desembolsar ${purchase.docLabel} ($${purchase.saldoPendiente.toFixed(2)}) ahí mismo.`,
      });
    } catch {
      toast({ variant: 'destructive', title: 'Error', description: 'No se pudo guardar la autorización.' });
    }
  };

  const handleToggleAuthorize = async (purchase: any) => {
    const isCurrentlyAuth = Boolean(authMap[purchase.id]?.authorized);
    if (!isCurrentlyAuth) {
      setPendingAuthPurchase(purchase);
      setAuthPinInput('');
      return;
    }
    await commitAuthorizeToggle(purchase);
  };

  const handleConfirmAuthPin = async () => {
    if (!pendingAuthPurchase) return;
    setVerifyingAuthPin(true);
    try {
      const check = await verifySecurityPin(authPinInput);
      if (!check.valid) {
        toast({
          variant: 'destructive',
          title: 'PIN Incorrecto',
          description: 'Ingresa tu PIN de usuario (o el PIN de Gerencia configurado en Gestión de Usuarios).',
        });
        return;
      }
      const target = pendingAuthPurchase;
      setPendingAuthPurchase(null);
      setAuthPinInput('');
      await commitAuthorizeToggle(target, check.authorizedByName);
    } finally {
      setVerifyingAuthPin(false);
    }
  };

  const handleOpenPaymentModal = (purchase: any) => {
    setSelectedPurchase(purchase);
    setPaymentAmount(purchase.saldoPendiente.toFixed(2));
    setPaymentRef('');
    setPaymentNotes('');
    setPaymentMethod('Transferencia');
    setIsPaymentModalOpen(true);
  };

  const handleSavePayment = async () => {
    if (!selectedPurchase || !paymentAmount || parseFloat(paymentAmount) <= 0) {
      toast({ variant: 'destructive', title: 'Monto Inválido', description: 'Ingresa un monto válido a pagar.' });
      return;
    }

    const val = parseFloat(paymentAmount);
    if (val > selectedPurchase.saldoPendiente + 0.01) {
      toast({
        variant: 'destructive',
        title: 'Exceso de Pago',
        description: `El pago ($${val.toFixed(2)}) supera el saldo pendiente ($${selectedPurchase.saldoPendiente.toFixed(2)}).`
      });
      return;
    }

    setIsSavingPayment(true);
    try {
      const correlative = await generateNextTreasuryCorrelative('CXP_EGRESO');
      const nowIso = new Date().toISOString();
      const refCode = paymentRef.trim() || correlative;

      // 1. Asiento contable Partida Doble + Registro en public.journal
      await postTreasuryDoubleEntry({
        type: 'CXP_EGRESO',
        correlative,
        entityName: selectedPurchase.supplierLabel,
        totalAmount: val,
        paymentMethod,
        docsSummary: selectedPurchase.docLabel,
      });

      // 2. Guardar pago en system_config (cxp_payments_registry)
      const { data: regRow } = await supabase
        .from('system_config')
        .select('value')
        .eq('key', 'cxp_payments_registry')
        .maybeSingle();

      const existingPayments: any[] = Array.isArray(regRow?.value) ? regRow.value : [];
      const newPayment = {
        id: 'cxp_pay_' + Date.now(),
        receipt_correlative: correlative,
        purchase_id: selectedPurchase.id,
        amount: val,
        payment_method: paymentMethod,
        reference: refCode,
        notes: paymentNotes || `Comprobante de Egreso ${correlative}`,
        created_at: nowIso
      };

      await supabase.from('system_config').upsert(
        {
          key: 'cxp_payments_registry',
          value: [newPayment, ...existingPayments]},
        { onConflict: 'key' }
      );

      const newBal = Number(Math.max(0, selectedPurchase.saldoPendiente - val).toFixed(2));
      // 3. Si cubre el total y es una compra en public.purchases, marcar PAGADO
      if (newBal <= 0.01 && !String(selectedPurchase.id).startsWith('cxp_man_')) {
        await supabase
          .from('purchases')
          .update({ payment_status: 'PAGADO', status: 'COMPLETADO' })
          .eq('id', selectedPurchase.id);
      }

      // 4. Emitir Comprobante de Egreso EGR-YYYY-NNNN
      const receiptRecord: TreasuryReceiptRecord = {
        id: `egr_${Date.now()}`,
        correlative,
        type: 'CXP_EGRESO',
        entityName: selectedPurchase.supplierLabel,
        totalAmount: val,
        paymentMethod,
        reference: refCode,
        notes: paymentNotes.trim() || undefined,
        authorizedBy: 'Autorizado con PIN · Tesorería',
        createdAt: nowIso,
        appliedDocs: [
          {
            docId: selectedPurchase.id,
            docLabel: selectedPurchase.docLabel,
            previousBalance: Number(selectedPurchase.saldoPendiente.toFixed(2)),
            appliedAmount: val,
            newBalance: newBal,
            statusAfter: newBal <= 0.01 ? 'PAGADO' : 'PARCIAL',
          },
        ],
      };
      await saveTreasuryReceipt(receiptRecord);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('nexway:bms-sync'));

      toast({ title: `Comprobante ${correlative} Emitido ✓`, description: `Se procesaron $${val.toFixed(2)} correctamente.` });
      setIsPaymentModalOpen(false);
      await loadData();
      await handlePrintEgresoReceipt(receiptRecord);
    } catch (e: any) {
      console.error(e);
      toast({ variant: 'destructive', title: 'Error', description: 'No se pudo guardar el pago.' });
    } finally {
      setIsSavingPayment(false);
    }
  };

  const handleCreateManualCxp = async (e: React.FormEvent) => {
    e.preventDefault();
    const totalNum = parseFloat(newCxpTotal);
    const chosenSup = suppliersList.find(s => s.id === newCxpSupplierId);
    const finalSupName = chosenSup?.name || newCxpSupplierName.trim();

    if (!finalSupName || isNaN(totalNum) || totalNum <= 0) {
      toast({
        variant: 'destructive',
        title: 'Datos Incompletos',
        description: 'Selecciona o escribe el proveedor y un monto mayor a $0.00.'
      });
      return;
    }

    setIsSavingNewCxp(true);
    try {
      const docNum =
        newCxpDocNumber.trim() ||
        `CCF-PROV-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`;

      const { data: manualRow } = await supabase
        .from('system_config')
        .select('value')
        .eq('key', 'cxp_manual_records')
        .maybeSingle();

      const currManual: any[] = Array.isArray(manualRow?.value) ? manualRow.value : [];
      const newManualCxp = {
        id: 'cxp_man_' + Date.now(),
        order_id: docNum,
        document_number: docNum,
        supplier_id: chosenSup ? chosenSup.id : null,
        supplier_name: finalSupName,
        total: totalNum,
        credit_days: parseInt(newCxpDays) || 30,
        payment_method: 'Crédito',
        status: 'PENDIENTE',
        payment_status: 'PENDIENTE',
        created_at: new Date().toISOString()
      };

      await supabase.from('system_config').upsert(
        {
          key: 'cxp_manual_records',
          value: [newManualCxp, ...currManual]},
        { onConflict: 'key' }
      );

      toast({
        title: 'Cuenta por Pagar Registrada',
        description: `Se registró ${docNum} de ${finalSupName} por $${totalNum.toFixed(2)}.`
      });

      setIsNewCxpOpen(false);
      setNewCxpSupplierId('none');
      setNewCxpSupplierName('');
      setNewCxpDocNumber('');
      setNewCxpTotal('');
      await loadData();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err.message });
    } finally {
      setIsSavingNewCxp(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Tarjetas Ejecutivas Unificadas: Disponibilidad Bancos + CXP + Autorizado + Saldo Restante */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-card border border-border rounded-2xl p-4 relative overflow-hidden shadow-sm">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Disponibilidad Bancos</p>
              <h3 className="text-2xl font-black mt-1 text-emerald-600 dark:text-emerald-400 font-mono">
                ${bankBalance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </h3>
              <p className="text-[10px] text-muted-foreground mt-1">Saldo actual en cuentas bancarias</p>
            </div>
            <div className="p-2.5 bg-emerald-500/10 rounded-xl text-emerald-600 dark:text-emerald-400">
              <Wallet size={20} />
            </div>
          </div>
          <div className="h-1 bg-emerald-500 w-full absolute bottom-0 left-0" />
        </Card>

        <Card className="bg-card border border-border rounded-2xl p-4 relative overflow-hidden shadow-sm">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Total CXP por Pagar</p>
              <h3 className="text-2xl font-black mt-1 text-amber-600 dark:text-amber-400 font-mono">
                ${totalCxp.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </h3>
              <p className="text-[10px] text-rose-600 dark:text-rose-400 font-semibold mt-1">
                Vencido: ${totalVencido.toFixed(2)} ({processedPurchases.filter(p => p.saldoPendiente > 0).length} pendientes)
              </p>
            </div>
            <div className="p-2.5 bg-amber-500/10 rounded-xl text-amber-600 dark:text-amber-400">
              <Building2 size={20} />
            </div>
          </div>
          <div className="h-1 bg-amber-500 w-full absolute bottom-0 left-0" />
        </Card>

        <Card className="bg-card border border-border rounded-2xl p-4 relative overflow-hidden shadow-sm">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Autorizado a Pagar</p>
              <h3 className="text-2xl font-black mt-1 text-indigo-600 dark:text-indigo-400 font-mono">
                ${totalAuthorized.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </h3>
              <p className="text-[10px] text-muted-foreground mt-1">{authorizedCount} factura(s) aprobadas listas para pago</p>
            </div>
            <div className="p-2.5 bg-indigo-500/10 rounded-xl text-indigo-600 dark:text-indigo-400">
              <ShieldCheck size={20} />
            </div>
          </div>
          <div className="h-1 bg-indigo-500 w-full absolute bottom-0 left-0" />
        </Card>

        <Card className="bg-card border border-border rounded-2xl p-4 relative overflow-hidden shadow-sm">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Banco tras Autorizados</p>
              <h3 className={`text-2xl font-black mt-1 font-mono ${remainingBankAfterAuth >= 0 ? 'text-foreground' : 'text-rose-600 dark:text-rose-400'}`}>
                ${remainingBankAfterAuth.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </h3>
              <p className="text-[10px] text-muted-foreground mt-1">
                {remainingBankAfterAuth >= 0 ? '✓ Liquidez suficiente' : '⚠️ Supera saldo bancario actual'}
              </p>
            </div>
            <div className="p-2.5 bg-blue-500/10 rounded-xl text-blue-600 dark:text-blue-400">
              <FileCheck size={20} />
            </div>
          </div>
          <div className={`h-1 w-full absolute bottom-0 left-0 ${remainingBankAfterAuth >= 0 ? 'bg-blue-500' : 'bg-rose-500'}`} />
        </Card>
      </div>

      {/* Franja Interactiva de Antigüedad CXP (Estilo SAP / Dynamics) */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        {[
          { key: 'ALL', label: 'Todo Pendiente', amount: totalCxp, count: processedPurchases.filter(p => p.saldoPendiente > 0.01).length, tone: 'border-indigo-500/30 text-indigo-600 dark:text-indigo-400' },
          { key: 'FUTURE', label: 'Por Vencer (>7d)', amount: cxpAgingSummary.FUTURE.amount, count: cxpAgingSummary.FUTURE.count, tone: 'border-emerald-500/30 text-emerald-600 dark:text-emerald-400' },
          { key: 'WEEK', label: 'Vence esta semana', amount: cxpAgingSummary.WEEK.amount, count: cxpAgingSummary.WEEK.count, tone: 'border-amber-500/30 text-amber-600 dark:text-amber-400' },
          { key: 'OVERDUE_30', label: 'Vencido 1–30d', amount: cxpAgingSummary.OVERDUE_30.amount, count: cxpAgingSummary.OVERDUE_30.count, tone: 'border-orange-500/30 text-orange-600 dark:text-orange-400' },
          { key: 'OVERDUE_30_PLUS', label: 'Vencido +30d', amount: cxpAgingSummary.OVERDUE_30_PLUS.amount, count: cxpAgingSummary.OVERDUE_30_PLUS.count, tone: 'border-rose-600/40 text-rose-600 dark:text-rose-400' },
        ].map((b) => {
          const active = agingFilter === b.key;
          return (
            <button
              key={b.key}
              type="button"
              onClick={() => setAgingFilter(b.key as any)}
              className={`text-left p-3 rounded-xl border transition-all ${
                active ? 'bg-indigo-600 text-white border-indigo-600 shadow-md' : `bg-card hover:bg-muted/40 ${b.tone}`
              }`}
            >
              <div className={`text-[9.5px] font-black uppercase tracking-wider ${active ? 'text-indigo-100' : 'text-muted-foreground'}`}>
                {b.label}
              </div>
              <div className={`text-sm font-mono font-black mt-0.5 ${active ? 'text-white' : ''}`}>
                ${b.amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
              <div className={`text-[10px] font-semibold ${active ? 'text-indigo-100' : 'text-muted-foreground'}`}>
                {b.count} factura(s)
              </div>
            </button>
          );
        })}
      </div>

      {/* Barra Flotante de Pago en Lote (Payment Run estilo Dynamics 365) */}
      {selectedBatchPurchases.length > 0 && (
        <div className="p-3.5 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 flex flex-wrap items-center justify-between gap-3 shadow-sm">
          <div className="text-xs">
            <span className="font-black text-emerald-800 dark:text-emerald-300">
              {selectedBatchPurchases.length} factura(s) autorizadas seleccionadas para Pago en Lote
            </span>
            <span className="ml-2 font-mono font-black text-foreground">
              Total: ${selectedBatchTotal.toFixed(2)}
            </span>
            <span className="ml-2 text-[11px] text-muted-foreground">
              (Banco después del lote: <strong className={bankBalance - selectedBatchTotal >= 0 ? 'text-emerald-600' : 'text-rose-600'}>${(bankBalance - selectedBatchTotal).toFixed(2)}</strong>)
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setSelectedBatchIds([])} className="h-8 text-xs rounded-xl">
              Limpiar
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => openBatchPaymentForIds(selectedBatchPurchases.map((p) => p.id))}
              className="h-8 px-4 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black rounded-xl gap-1.5"
            >
              <Layers size={13} /> Ejecutar Pago en Lote (EGR)
            </Button>
          </div>
        </div>
      )}

      {/* Tabla CXP Unificada */}
      <Card className="border border-border shadow-sm rounded-2xl bg-card overflow-hidden">
        <CardHeader className="bg-muted/30 border-b border-border p-5 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
          <div>
            <CardTitle className="text-base font-black uppercase tracking-tight flex items-center gap-2 text-foreground">
              <ShieldCheck className="text-indigo-500" size={18} />
              Flujo Único CXP: Autorización (PIN) y Pago en Lote
            </CardTitle>
            <CardDescription className="text-muted-foreground text-xs">
              <strong>1. Autorizar con PIN</strong> → <strong>2. Pagar individual o en Lote</strong> con Comprobante de Egreso oficial (`EGR`).
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
            <div className="inline-flex p-0.5 rounded-xl bg-muted border border-border">
              <button
                type="button"
                onClick={() => setViewMode('FACTURAS')}
                className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-all ${
                  viewMode === 'FACTURAS' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'
                }`}
              >
                Por Factura
              </button>
              <button
                type="button"
                onClick={() => setViewMode('PROVEEDORES')}
                className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-all ${
                  viewMode === 'PROVEEDORES' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'
                }`}
              >
                Por Proveedor ({supplierGroups.length})
              </button>
            </div>
            <div className="relative flex-1 sm:w-52">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Buscar proveedor o doc..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className="pl-9 h-9 text-xs bg-background border-border rounded-xl"
              />
            </div>
            <Select value={statusFilter} onValueChange={(v: any) => setStatusFilter(v)}>
              <SelectTrigger className="w-40 h-9 text-xs bg-background border-border rounded-xl font-semibold">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="TODOS">Todas las Facturas</SelectItem>
                <SelectItem value="POR_AUTORIZAR">1. Por Autorizar</SelectItem>
                <SelectItem value="AUTORIZADAS">2. Autorizadas (Listas)</SelectItem>
                <SelectItem value="VENCIDO">Vencidas</SelectItem>
                <SelectItem value="PAGADO">Pagadas</SelectItem>
              </SelectContent>
            </Select>
            <Button
              onClick={() => setIsNewCxpOpen(true)}
              className="h-9 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-xl gap-1.5 shadow-sm"
            >
              <Plus size={14} /> Nueva Cuenta CXP
            </Button>
          </div>
        </CardHeader>

        {/* Últimos Comprobantes de Egreso Emitidos (Reimpresión rápida) */}
        {egresosLog.length > 0 && (
          <div className="px-5 py-2.5 bg-indigo-500/[0.04] border-b border-border flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-black uppercase text-muted-foreground">
              Últimos Comprobantes de Egreso:
            </span>
            {egresosLog.slice(0, 4).map((eg) => (
              <Button
                key={eg.id}
                type="button"
                size="sm"
                variant="outline"
                onClick={() => handlePrintEgresoReceipt(eg)}
                className="h-7 px-2.5 text-[10px] font-mono font-bold rounded-lg gap-1 border-indigo-500/30 text-indigo-700 dark:text-indigo-300"
              >
                <Printer size={11} /> {eg.correlative} · {eg.entityName.slice(0, 18)} (${eg.totalAmount.toFixed(2)})
              </Button>
            ))}
          </div>
        )}

        <CardContent className="p-0">
          {loading ? (
            <div className="flex justify-center p-12"><Loader2 className="animate-spin text-amber-500" size={32} /></div>
          ) : viewMode === 'PROVEEDORES' ? (
            <div className="p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {supplierGroups.length === 0 ? (
                <div className="col-span-full py-10 text-center text-xs text-muted-foreground">
                  No hay proveedores con saldo pendiente en este filtro.
                </div>
              ) : (
                supplierGroups.map((sg) => (
                  <div key={sg.supplier} className="p-4 rounded-2xl border border-border bg-background space-y-3 shadow-sm">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-black text-sm text-foreground truncate">{sg.supplier}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {sg.pendingCount} factura(s) · {sg.overdueCount > 0 ? <strong className="text-rose-500">{sg.overdueCount} vencida(s)</strong> : 'Al día'}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono font-black text-base text-rose-600 dark:text-rose-400">
                          ${sg.totalPending.toFixed(2)}
                        </div>
                        <div className="text-[10px] text-indigo-600 dark:text-indigo-400 font-bold">
                          Autorizado: ${sg.authorizedTotal.toFixed(2)}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5 pt-1 border-t border-border/60">
                      {sg.authorizedIds.length > 0 && (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => openBatchPaymentForIds(sg.authorizedIds)}
                          className="h-8 flex-1 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black rounded-xl gap-1"
                        >
                          <Layers size={12} /> Pagar {sg.authorizedIds.length} Autorizada(s)
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setSearchTerm(sg.supplier);
                          setViewMode('FACTURAS');
                        }}
                        className="h-8 text-[11px] font-bold rounded-xl"
                      >
                        Ver Facturas
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 border-b border-border">
                  <tr className="text-left text-muted-foreground">
                    <th className="p-4 w-10 text-center font-bold text-[10px] uppercase">Lote</th>
                    <th className="p-4 font-bold text-[10px] uppercase">Comprobante / Orden</th>
                    <th className="p-4 font-bold text-[10px] uppercase">Proveedor</th>
                    <th className="p-4 font-bold text-[10px] uppercase">Emisión / Vencimiento</th>
                    <th className="p-4 font-bold text-[10px] uppercase text-right">Total ($)</th>
                    <th className="p-4 font-bold text-[10px] uppercase text-right">Pagado ($)</th>
                    <th className="p-4 font-bold text-[10px] uppercase text-right">Saldo por Pagar</th>
                    <th className="p-4 font-bold text-[10px] uppercase text-center">Estado</th>
                    <th className="p-4 font-bold text-[10px] uppercase text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredPurchases.map(p => {
                    const isAuthForBatch = p.saldoPendiente > 0.01 && Boolean(authMap[p.id]?.authorized);
                    const isCheckedBatch = selectedBatchIds.includes(p.id);
                    return (
                    <tr key={p.id} className={`border-b border-border/60 hover:bg-muted/30 transition-colors ${isCheckedBatch ? 'bg-emerald-500/[0.06]' : ''}`}>
                      <td className="p-4 text-center">
                        {isAuthForBatch ? (
                          <input
                            type="checkbox"
                            checked={isCheckedBatch}
                            onChange={(e) => {
                              if (e.target.checked) setSelectedBatchIds((prev) => [...prev, p.id]);
                              else setSelectedBatchIds((prev) => prev.filter((id) => id !== p.id));
                            }}
                            className="h-4 w-4 rounded cursor-pointer"
                            title="Incluir en Pago en Lote"
                          />
                        ) : (
                          <span className="text-[10px] text-muted-foreground/40">—</span>
                        )}
                      </td>
                      <td className="p-4 font-bold text-amber-600 dark:text-amber-400 font-mono text-xs">
                        {p.docLabel}
                      </td>
                      <td className="p-4 font-semibold text-foreground text-xs">
                        {p.supplierLabel}
                      </td>
                      <td className="p-4 text-xs">
                        <div className="text-muted-foreground flex items-center gap-1">
                          <Calendar size={12} /> {new Date(p.created_at).toLocaleDateString('es-SV')}
                        </div>
                        <div className={`font-bold flex items-center gap-1 mt-0.5 ${p.computedStatus === 'VENCIDO' ? 'text-rose-500' : 'text-muted-foreground'}`}>
                          <Clock size={12} /> Vence: {p.dueDate.toLocaleDateString('es-SV')}
                        </div>
                        {p.saldoPendiente > 0.01 && (
                          <span
                            className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-black border ${
                              p.daysUntilDue < 0
                                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/35'
                                : p.daysUntilDue <= 7
                                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35'
                                : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35'
                            }`}
                          >
                            {p.daysUntilDue < 0
                              ? `Vencida hace ${Math.abs(p.daysUntilDue)} día(s)`
                              : p.daysUntilDue === 0
                              ? 'Vence HOY'
                              : `Faltan ${p.daysUntilDue} día(s)`}
                          </span>
                        )}
                      </td>
                      <td className="p-4 text-right font-mono font-bold text-foreground text-xs">
                        ${(parseFloat(p.total) || 0).toFixed(2)}
                      </td>
                      <td className="p-4 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400 text-xs">
                        ${p.totalPagado.toFixed(2)}
                      </td>
                      <td className="p-4 text-right font-mono font-black text-rose-600 dark:text-rose-400 text-xs">
                        ${p.saldoPendiente.toFixed(2)}
                      </td>
                      <td className="p-4 text-center">
                        <div className="flex flex-col items-center gap-1">
                          <Badge
                            className={`text-[10px] font-bold ${
                              p.computedStatus === 'PAGADO'
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                                : p.computedStatus === 'VENCIDO'
                                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30'
                                : 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30'
                            }`}
                          >
                            {p.computedStatus}
                          </Badge>
                          {p.saldoPendiente > 0.01 && (
                            authMap[p.id]?.authorized ? (
                              <span className="text-[9.5px] font-black text-indigo-600 dark:text-indigo-400">
                                ✓ Autorizada
                              </span>
                            ) : (
                              <span className="text-[9.5px] font-semibold text-muted-foreground">
                                Por autorizar
                              </span>
                            )
                          )}
                        </div>
                      </td>
                      <td className="p-4 text-right">
                        <div className="flex justify-end items-center gap-1.5">
                          {p.saldoPendiente > 0.01 && (
                            authMap[p.id]?.authorized ? (
                              <>
                                <Button
                                  size="sm"
                                  onClick={() => handleOpenPaymentModal(p)}
                                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs h-8 rounded-xl gap-1 shadow-sm"
                                >
                                  <PlusCircle size={13} /> 2. Pagar
                                </Button>
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  onClick={() => handleToggleAuthorize(p)}
                                  className="h-8 w-8 rounded-xl text-muted-foreground hover:text-rose-500"
                                  title="Revocar autorización"
                                >
                                  <RotateCcw size={13} />
                                </Button>
                              </>
                            ) : (
                              <>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleToggleAuthorize(p)}
                                  className="border-indigo-500/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/10 font-bold text-xs h-8 rounded-xl gap-1"
                                >
                                  <ShieldCheck size={13} /> 1. Autorizar
                                </Button>
                                <EntityThreadButton
                                  label="Pedir PIN"
                                  className="border-amber-500/40 text-amber-700 dark:text-amber-300 bg-amber-500/10 hover:bg-amber-500/20"
                                  input={{
                                    category: 'APROBACION',
                                    entityType: 'CXP_PAGO',
                                    entityId: String(p.id),
                                    entityLabel: `Pago CXP · ${p.supplierLabel} (${p.docLabel})`,
                                    entityRoute: '/finanzas',
                                    targetArea: 'GERENCIA',
                                    summaryPayload: {
                                      supplier: p.supplierLabel,
                                      amount: Number(p.saldoPendiente || 0),
                                      purchaseIds: [String(p.id)],
                                      notes: `Documento ${p.docLabel} · Estado: ${p.computedStatus}`,
                                    },
                                  }}
                                />
                              </>
                            )
                          )}
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => { setHistoryPurchase(p); setIsHistoryModalOpen(true); }}
                            className="h-8 text-xs font-bold rounded-xl"
                            title="Historial de Pagos"
                          >
                            <History size={13} />
                          </Button>
                          <EntityThreadButton
                            compact
                            input={{
                              category: 'CONSULTA',
                              entityType: 'COMPRA_DTE',
                              entityId: String(p.id),
                              entityLabel: `CXP ${p.docLabel} · ${p.supplierLabel}`,
                              entityRoute: '/finanzas',
                              targetArea: 'COMPRAS',
                              summaryPayload: {
                                supplier: p.supplierLabel,
                                amount: Number(p.saldoPendiente || 0),
                              },
                            }}
                          />
                        </div>
                      </td>
                    </tr>
                    );
                  })}

                  {filteredPurchases.length === 0 && (
                    <tr>
                      <td colSpan={9} className="text-center p-12 text-muted-foreground">
                        <div className="max-w-md mx-auto space-y-3">
                          <Building2 className="mx-auto text-muted-foreground/40" size={32} />
                          <p className="text-xs font-semibold">
                            No hay cuentas por pagar registradas en esta categoría.
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            Las compras registradas al crédito en Abastecimiento aparecen aquí automáticamente, o puedes registrar una factura de proveedor manualmente.
                          </p>
                          <Button
                            size="sm"
                            onClick={() => setIsNewCxpOpen(true)}
                            className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-xl"
                          >
                            <Plus size={14} className="mr-1" /> Registrar Factura por Pagar
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Modal para Registrar Nueva Cuenta por Pagar */}
      <Dialog open={isNewCxpOpen} onOpenChange={setIsNewCxpOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <Building2 className="text-amber-500" size={18} />
              Registrar Cuenta por Pagar a Proveedor
            </DialogTitle>
            <DialogDescription className="text-xs">
              Registra una factura o compromiso de pago al crédito con un proveedor.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateManualCxp} className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold">Seleccionar Proveedor del Directorio</Label>
              <Select
                value={newCxpSupplierId}
                onValueChange={(val) => {
                  setNewCxpSupplierId(val);
                  const found = suppliersList.find(s => s.id === val);
                  if (found) setNewCxpSupplierName(found.name);
                }}
              >
                <SelectTrigger className="rounded-xl text-xs h-9">
                  <SelectValue placeholder="Seleccionar proveedor..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">-- Escribir Proveedor Manualmente --</SelectItem>
                  {suppliersList.map(s => (
                    <SelectItem key={s.id} value={s.id} className="text-xs">
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {newCxpSupplierId === 'none' && (
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Nombre / Razón Social del Proveedor *</Label>
                <Input
                  value={newCxpSupplierName}
                  onChange={e => setNewCxpSupplierName(e.target.value)}
                  placeholder="Ej. Distribuidora Industrial S.A. de C.V."
                  className="rounded-xl text-xs h-9"
                  required
                />
              </div>
            )}

            <div className="space-y-1.5">
              <Label className="text-xs font-bold">N° Comprobante / CCF / Factura</Label>
              <Input
                value={newCxpDocNumber}
                onChange={e => setNewCxpDocNumber(e.target.value)}
                placeholder="Ej. DTE-03-0001425 (Auto si se deja vacío)"
                className="rounded-xl text-xs h-9 font-mono"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Monto Total a Pagar ($) *</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={newCxpTotal}
                  onChange={e => setNewCxpTotal(e.target.value)}
                  placeholder="0.00"
                  className="rounded-xl text-xs h-9 font-bold"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Plazo de Crédito (Días)</Label>
                <Input
                  type="number"
                  value={newCxpDays}
                  onChange={e => setNewCxpDays(e.target.value)}
                  placeholder="30"
                  className="rounded-xl text-xs h-9"
                />
              </div>
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setIsNewCxpOpen(false)} className="rounded-xl text-xs">
                Cancelar
              </Button>
              <Button type="submit" disabled={isSavingNewCxp} className="bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl text-xs">
                {isSavingNewCxp ? <Loader2 className="animate-spin mr-1.5" size={14} /> : null}
                Guardar Cuenta CXP
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal para Registrar Pago */}
      <Dialog open={isPaymentModalOpen} onOpenChange={setIsPaymentModalOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <DollarSign className="text-amber-500" size={18} />
              Registrar Pago a Proveedor
            </DialogTitle>
            <DialogDescription className="text-xs">
              Comprobante: <strong className="text-foreground">{selectedPurchase?.docLabel}</strong> — Saldo Pendiente:{' '}
              <strong className="text-rose-500">${selectedPurchase?.saldoPendiente.toFixed(2)}</strong>
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold">Monto a Pagar ($)</Label>
              <Input
                type="number"
                step="0.01"
                placeholder="0.00"
                value={paymentAmount}
                onChange={e => setPaymentAmount(e.target.value)}
                className="font-mono font-bold text-base h-11 rounded-xl"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Método de Pago</Label>
                <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                  <SelectTrigger className="rounded-xl text-xs h-10">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Transferencia">Transferencia Bancaria</SelectItem>
                    <SelectItem value="Cheque">Cheque</SelectItem>
                    <SelectItem value="Efectivo">Efectivo</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold">N° Referencia / Voucher</Label>
                <Input
                  placeholder="Ej. CHQ-1042"
                  value={paymentRef}
                  onChange={e => setPaymentRef(e.target.value)}
                  className="text-xs h-10 rounded-xl"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold">Observaciones</Label>
              <Input
                placeholder="Nota opcional del pago..."
                value={paymentNotes}
                onChange={e => setPaymentNotes(e.target.value)}
                className="text-xs h-10 rounded-xl"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setIsPaymentModalOpen(false)} className="rounded-xl text-xs">
              Cancelar
            </Button>
            <Button onClick={handleSavePayment} disabled={isSavingPayment} className="bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl text-xs">
              {isSavingPayment ? <Loader2 className="animate-spin mr-1.5" size={14} /> : null}
              Confirmar Pago
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Historial de Pagos */}
      <Dialog open={isHistoryModalOpen} onOpenChange={setIsHistoryModalOpen}>
        <DialogContent className="sm:max-w-lg rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <History className="text-amber-500" size={18} />
              Historial de Pagos — {historyPurchase?.docLabel}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Pagos efectuados al proveedor para este documento.
            </DialogDescription>
          </DialogHeader>

          <div className="py-2">
            {(paymentsMap[historyPurchase?.id] || []).length === 0 ? (
              <p className="text-center text-xs text-muted-foreground py-6">
                No se han registrado pagos para este documento todavía.
              </p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {(paymentsMap[historyPurchase?.id] || []).map((ab: any) => (
                  <div key={ab.id} className="p-3 rounded-xl border border-border flex justify-between items-center gap-3 bg-muted/30">
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-xs text-emerald-600 dark:text-emerald-400">
                        -${parseFloat(ab.amount).toFixed(2)} ({ab.payment_method || ab.method || 'Transferencia'})
                      </div>
                      <div className="text-[10px] text-muted-foreground break-words">
                        Ref: {ab.reference || 'N/A'} {ab.notes ? `— ${ab.notes}` : ''}
                      </div>
                      <div className="text-[10px] text-muted-foreground font-mono mt-0.5">
                        {new Date(ab.created_at).toLocaleDateString('es-SV')}
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handlePrintPagoHistoryItem(ab)}
                      className="h-8 px-2.5 rounded-lg text-[11px] font-bold gap-1 shrink-0 border-amber-500/35 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10"
                      title="Imprimir comprobante de egreso"
                    >
                      <Printer size={13} />
                      Imprimir
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal PIN de Seguridad para Autorizar Pago CXP */}
      <Dialog open={pendingAuthPurchase !== null} onOpenChange={(o) => { if (!o) { setPendingAuthPurchase(null); setAuthPinInput(''); } }}>
        <DialogContent className="max-w-sm rounded-2xl border border-border bg-card">
          <DialogHeader>
            <DialogTitle className="text-sm font-black flex items-center gap-2">
              <ShieldCheck size={16} className="text-indigo-600" />
              Confirmar Autorización con PIN
            </DialogTitle>
            <DialogDescription className="text-xs">
              Para autorizar el pago de <strong>{pendingAuthPurchase?.docLabel}</strong> (${Number(pendingAuthPurchase?.saldoPendiente || 0).toFixed(2)}) ingresa tu PIN de seguridad.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label className="text-[11px] font-bold uppercase text-muted-foreground">PIN de Seguridad *</Label>
            <Input
              type="password"
              inputMode="numeric"
              autoFocus
              placeholder="••••"
              value={authPinInput}
              onChange={(e) => setAuthPinInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleConfirmAuthPin(); } }}
              className="h-11 text-center font-mono text-lg tracking-widest rounded-xl"
            />
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => { setPendingAuthPurchase(null); setAuthPinInput(''); }}>
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={verifyingAuthPin || !authPinInput.trim()}
              onClick={handleConfirmAuthPin}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold gap-1.5"
            >
              {verifyingAuthPin ? <Loader2 size={13} className="animate-spin" /> : <ShieldCheck size={13} />}
              Autorizar Pago
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Pago en Lote (Payment Run + Comprobante de Egreso EGR) */}
      <Dialog open={isBatchModalOpen} onOpenChange={setIsBatchModalOpen}>
        <DialogContent className="max-w-xl rounded-2xl border border-border bg-card">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <Layers size={18} className="text-emerald-600" />
              Ejecutar Pago en Lote (Comprobante Oficial EGR)
            </DialogTitle>
            <DialogDescription className="text-xs">
              Se liquidarán <strong>{selectedBatchPurchases.length} factura(s) autorizadas</strong> en una sola operación contable y bancaria.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-1 max-h-[65vh] overflow-y-auto">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-[11px] font-bold uppercase text-muted-foreground">Forma de Pago</Label>
                <Select value={batchMethod} onValueChange={setBatchMethod}>
                  <SelectTrigger className="h-9 text-xs rounded-xl"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Transferencia">Transferencia Bancaria</SelectItem>
                    <SelectItem value="Cheque">Cheque Único</SelectItem>
                    <SelectItem value="Efectivo">Efectivo</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] font-bold uppercase text-muted-foreground">Cuenta Bancaria de Salida</Label>
                <Select value={batchBankId} onValueChange={setBatchBankId}>
                  <SelectTrigger className="h-9 text-xs rounded-xl"><SelectValue placeholder="Seleccionar banco..." /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Caja / Sin cuenta específica</SelectItem>
                    {bankAccounts.map((b) => (
                      <SelectItem key={b.id} value={b.id} className="text-xs">
                        {b.bank_name} (${b.current_balance.toFixed(2)})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] font-bold uppercase text-muted-foreground">Referencia / N° Cheque</Label>
                <Input
                  placeholder="Ej. CHQ-4012 / TRF-..."
                  value={batchRef}
                  onChange={(e) => setBatchRef(e.target.value)}
                  className="h-9 text-xs rounded-xl"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-[11px] font-bold uppercase text-muted-foreground">Observaciones del Lote (Opcional)</Label>
              <Input
                placeholder="Ej. Pago semanal a proveedores autorizados..."
                value={batchNotes}
                onChange={(e) => setBatchNotes(e.target.value)}
                className="h-9 text-xs rounded-xl"
              />
            </div>

            <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/[0.04] overflow-hidden">
              <div className="px-3.5 py-2 bg-indigo-500/10 border-b border-indigo-500/20 flex items-center justify-between text-xs font-black text-indigo-700 dark:text-indigo-300">
                <span>Facturas incluidas ({selectedBatchPurchases.length})</span>
                <span className="font-mono">Total Desembolso: ${selectedBatchTotal.toFixed(2)}</span>
              </div>
              <div className="divide-y divide-border/60 max-h-44 overflow-y-auto">
                {selectedBatchPurchases.map((p) => (
                  <div key={p.id} className="px-3.5 py-2 flex items-center justify-between text-xs">
                    <div className="min-w-0">
                      <span className="font-mono font-bold text-foreground">{p.docLabel}</span>
                      <span className="text-[10px] text-muted-foreground ml-2">{p.supplierLabel}</span>
                    </div>
                    <span className="font-mono font-black text-rose-600 dark:text-rose-400">
                      ${p.saldoPendiente.toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setIsBatchModalOpen(false)} className="rounded-xl text-xs">
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isSavingBatch || selectedBatchPurchases.length === 0}
              onClick={handleExecuteBatchPayment}
              className="rounded-xl text-xs font-black bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
            >
              {isSavingBatch ? <Loader2 size={13} className="animate-spin" /> : <Receipt size={13} />}
              Confirmar Pago y Emitir Comprobante EGR
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
