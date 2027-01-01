'use client';

import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { supabase } from '@/supabase/client';
import { useToast } from '@/hooks/use-toast';
import {
  DollarSign,
  TrendingUp,
  AlertTriangle,
  CheckCircle2,
  PlusCircle,
  Search,
  Loader2,
  MessageCircle,
  FileText,
  Clock,
  Calendar,
  History,
  Plus,
  Printer,
  Mail,
  Receipt,
  Landmark,
  Layers,
  ShieldAlert,
  FileSpreadsheet,
  Download,
} from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import {
  buildAccountStatementHtml,
  buildTreasuryReceiptHtml,
  loadPrintBranding,
  printHtmlDocument
} from '@/lib/print-engine';
import {
  GUARANTEE_TYPE_LABELS,
  buildCreditApplicationContractHtml,
  loadAllCustomerCreditDossiers,
  type CustomerCreditDossier,
} from '@/lib/credit-dossier';
import {
  openWhatsappStatement,
  sendEmailAccountStatement
} from '@/lib/statement-delivery';
import {
  adjustBankAccountBalance,
  clearCollectionFollowUp,
  generateNextTreasuryCorrelative,
  loadBankAccountsForTreasury,
  loadCollectionFollowUps,
  loadTreasuryReceipts,
  postTreasuryDoubleEntry,
  saveCollectionFollowUp,
  saveTreasuryReceipt,
  type CollectionFollowUp,
  type TreasuryAppliedDoc,
  type TreasuryBankAccount,
  type TreasuryReceiptRecord,
} from '@/lib/treasury-documents';

export default function CxcTab() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [salesCredit, setSalesCredit] = useState<any[]>([]);
  const [customersList, setCustomersList] = useState<any[]>([]);
  const [paymentsMap, setPaymentsMap] = useState<Record<string, any[]>>({});

  // Filtros y proceso guiado por cliente
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedClientKey, setSelectedClientKey] = useState<string | null>(null);
  const [showPaidForClient, setShowPaidForClient] = useState(false);
  const [showAllPortfolio, setShowAllPortfolio] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'TODOS' | 'PENDIENTE' | 'VENCIDO' | 'PAGADO'>('TODOS');
  const [agingFilter, setAgingFilter] = useState<'ALL' | 'CURRENT' | '1_30' | '31_60' | '61_90' | '90_PLUS'>('ALL');

  // Tesorería Pro: Recibos Oficiales REC, Bancos y Promesas de Pago (Follow-ups)
  const [bankAccounts, setBankAccounts] = useState<TreasuryBankAccount[]>([]);
  const [receiptsLog, setReceiptsLog] = useState<TreasuryReceiptRecord[]>([]);
  const [followUpsMap, setFollowUpsMap] = useState<Record<string, CollectionFollowUp>>({});

  // Cobro Multi-Factura (FIFO o Selección Manual)
  const [isMultiPayOpen, setIsMultiPayOpen] = useState(false);
  const [multiPayMode, setMultiPayMode] = useState<'FIFO' | 'MANUAL'>('FIFO');
  const [multiPayAmount, setMultiPayAmount] = useState('');
  const [multiPaySelectedIds, setMultiPaySelectedIds] = useState<string[]>([]);
  const [multiPayMethod, setMultiPayMethod] = useState('Transferencia');
  const [multiPayBankId, setMultiPayBankId] = useState('none');
  const [multiPayRef, setMultiPayRef] = useState('');
  const [multiPayNotes, setMultiPayNotes] = useState('');
  const [isSavingMultiPay, setIsSavingMultiPay] = useState(false);

  // Gestión de Cobranza / Promesa de Pago del cliente activo
  const [promiseDateInput, setPromiseDateInput] = useState('');
  const [promiseNoteInput, setPromiseNoteInput] = useState('');
  const [promiseLevelInput, setPromiseLevelInput] = useState<'NIVEL_1' | 'NIVEL_2' | 'NIVEL_3'>('NIVEL_1');
  const [savingPromise, setSavingPromise] = useState(false);

  // Modal para abonar
  const [selectedSale, setSelectedSale] = useState<any | null>(null);
  const [isAbonoModalOpen, setIsAbonoModalOpen] = useState(false);
  const [abonoAmount, setAbonoAmount] = useState('');
  const [abonoMethod, setAbonoMethod] = useState('Efectivo');
  const [abonoRef, setAbonoRef] = useState('');
  const [abonoNotes, setAbonoNotes] = useState('');
  const [isSavingAbono, setIsSavingAbono] = useState(false);

  // Modal para registrar nueva Cuenta por Cobrar manual
  const [isNewCxcOpen, setIsNewCxcOpen] = useState(false);
  const [newCxcCustomerId, setNewCxcCustomerId] = useState('none');
  const [newCxcCustomerName, setNewCxcCustomerName] = useState('');
  const [newCxcDocType, setNewCxcDocType] = useState('CCF');
  const [newCxcCorrelative, setNewCxcCorrelative] = useState('');
  const [newCxcTotal, setNewCxcTotal] = useState('');
  const [newCxcDays, setNewCxcDays] = useState('30');
  const [isSavingNewCxc, setIsSavingNewCxc] = useState(false);

  // Modal de Historial
  const [historySale, setHistorySale] = useState<any | null>(null);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);

  // Modal de Envío de Estado de Cuenta por Correo
  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [emailTargetCustomer, setEmailTargetCustomer] = useState('');
  const [emailTargetAddress, setEmailTargetAddress] = useState('');
  const [emailStatementMode, setEmailStatementMode] = useState<'GLOBAL' | 'DESGLOSADO'>('GLOBAL');
  const [sendingEmailStatement, setSendingEmailStatement] = useState(false);

  // Modal de Reporte Cartera Pendiente (PDF / Excel, ordenada de más antigua a más nueva, resaltada en rojo)
  const [isPendingReportOpen, setIsPendingReportOpen] = useState(false);
  const [pendingReportSelectedClients, setPendingReportSelectedClients] = useState<string[]>([]);
  const [pendingReportGrouping, setPendingReportGrouping] = useState<'BY_CLIENT' | 'CHRONOLOGICAL'>('BY_CLIENT');
  const [pendingReportOrder, setPendingReportOrder] = useState<'OLDEST_FIRST' | 'NEWEST_FIRST'>('OLDEST_FIRST');
  const [exportingPendingReport, setExportingPendingReport] = useState(false);
  const [creditDossiersMap, setCreditDossiersMap] = useState<Record<string, CustomerCreditDossier>>({});

  const loadData = async () => {
    setLoading(true);
    try {
      const [salesRes, custRes, journalRes, cfgRes, banksData, receiptsData, followUpsData, dossiersData] = await Promise.all([
        supabase
          .from('sales')
          .select('*, customers(name, phone, email, credit_limit, credit_days)')
          .order('created_at', { ascending: false }),
        supabase.from('customers').select('*').order('name'),
        supabase.from('journal').select('*').order('created_at', { ascending: false }),
        supabase
          .from('system_config')
          .select('key, value')
          .in('key', ['cxc_payments_registry', 'cxc_manual_records']),
        loadBankAccountsForTreasury(),
        loadTreasuryReceipts('CXC_RECIBO'),
        loadCollectionFollowUps(),
        loadAllCustomerCreditDossiers(),
      ]);

      if (custRes.data) setCustomersList(custRes.data);
      setBankAccounts(banksData || []);
      setReceiptsLog(receiptsData || []);
      setFollowUpsMap(followUpsData || {});
      setCreditDossiersMap(dossiersData || {});

      const allSales = salesRes.data || [];
      // Filtrar ventas al crédito o pendientes (soportando acentos "Crédito", "Credito", "Mixto" o status "PENDIENTE")
      const creditSalesFromDb = allSales.filter((s: any) => {
        if (s.status === 'CANCELADA') return false;
        const pm = (s.payment_method || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        const tp = (s.type || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        return pm.includes('credito') || tp.includes('credito') || s.status === 'PENDIENTE';
      });

      const cfgRows = cfgRes.data || [];
      const manualRecords: any[] =
        cfgRows.find((r: any) => r.key === 'cxc_manual_records')?.value || [];
      const registryPayments: any[] =
        cfgRows.find((r: any) => r.key === 'cxc_payments_registry')?.value || [];

      const combinedSales = [...creditSalesFromDb];
      manualRecords.forEach((m: any) => {
        if (!combinedSales.some((s: any) => s.id === m.id || s.correlative === m.correlative)) {
          combinedSales.push(m);
        }
      });

      // Mapear abonos desde system_config (cxc_payments_registry) y desde journal (Abono a Crédito [CORRELATIVO])
      const pMap: Record<string, any[]> = {};
      const seenPaymentKeys = new Set<string>();

      registryPayments.forEach((p: any) => {
        if (!p?.sale_id) return;
        const key = `${p.sale_id}_${p.amount}_${p.created_at || ''}`;
        seenPaymentKeys.add(key);
        if (!pMap[p.sale_id]) pMap[p.sale_id] = [];
        pMap[p.sale_id].push(p);
      });

      // Sincronizar también abonos registrados desde Facturación POS en public.journal
      const journalEntries = journalRes.data || [];
      combinedSales.forEach((sale: any) => {
        if (!sale.correlative) return;
        const matchingJournals = journalEntries.filter(
          (j: any) =>
            j.description &&
            j.description.includes(`[${sale.correlative}]`) &&
            j.description.toLowerCase().includes('abono')
        );
        matchingJournals.forEach((j: any) => {
          const alreadyListed = (pMap[sale.id] || []).some(
            (existing: any) =>
              existing.journal_id === j.id ||
              (Math.abs(Number(existing.amount) - Number(j.amount)) < 0.01 &&
                existing.reference === `JOURNAL-${j.id}`)
          );
          if (!alreadyListed) {
            if (!pMap[sale.id]) pMap[sale.id] = [];
            pMap[sale.id].push({
              id: `jrnl-${j.id}`,
              journal_id: j.id,
              sale_id: sale.id,
              amount: parseFloat(j.amount) || 0,
              payment_method: 'Caja POS',
              reference: `POS-${String(j.id).slice(0, 6)}`,
              notes: j.description,
              created_at: j.created_at || new Date().toISOString()
            });
          }
        });
      });

      setPaymentsMap(pMap);
      setSalesCredit(combinedSales);
    } catch (e: any) {
      console.error('Error cargando CXC:', e);
      toast({ variant: 'destructive', title: 'Error', description: 'No se pudieron cargar las Cuentas por Cobrar.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Procesar cálculos
  const processedSales = salesCredit.map(s => {
    const abonos = paymentsMap[s.id] || [];
    const totalAbonado = abonos.reduce((sum, a) => sum + (parseFloat(a.amount) || 0), 0);
    const totalVenta = parseFloat(s.total) || 0;
    const saldoPendiente = Math.max(0, totalVenta - totalAbonado);

    const createdAt = new Date(s.created_at || new Date());
    const creditDays = Number(s.credit_days || s.customers?.credit_days) || 30;
    const dueDate = new Date(createdAt.getTime() + creditDays * 24 * 60 * 60 * 1000);
    const daysOverdue = Math.floor((Date.now() - dueDate.getTime()) / (24 * 60 * 60 * 1000));
    const isOverdue = saldoPendiente > 0.01 && daysOverdue > 0;
    const isPaid = saldoPendiente <= 0.01;

    let agingBucket: 'CURRENT' | '1_30' | '31_60' | '61_90' | '90_PLUS' | 'PAID' = 'CURRENT';
    if (isPaid) agingBucket = 'PAID';
    else if (daysOverdue <= 0) agingBucket = 'CURRENT';
    else if (daysOverdue <= 30) agingBucket = '1_30';
    else if (daysOverdue <= 60) agingBucket = '31_60';
    else if (daysOverdue <= 90) agingBucket = '61_90';
    else agingBucket = '90_PLUS';

    let computedStatus: 'PAGADO' | 'VENCIDO' | 'PENDIENTE' = 'PENDIENTE';
    if (isPaid) computedStatus = 'PAGADO';
    else if (isOverdue) computedStatus = 'VENCIDO';

    return {
      ...s,
      creditDays,
      totalAbonado,
      saldoPendiente,
      dueDate,
      daysOverdue,
      agingBucket,
      computedStatus
    };
  });

  // Resumen de Antigüedad de Saldos (Aging estilo SAP)
  const agingSummary = React.useMemo(() => {
    const init: Record<'CURRENT' | '1_30' | '31_60' | '61_90' | '90_PLUS', { count: number; amount: number }> = {
      CURRENT: { count: 0, amount: 0 },
      '1_30': { count: 0, amount: 0 },
      '31_60': { count: 0, amount: 0 },
      '61_90': { count: 0, amount: 0 },
      '90_PLUS': { count: 0, amount: 0 },
    };
    processedSales.forEach((s) => {
      const bucket = s.agingBucket as keyof typeof init | 'PAID';
      if (s.saldoPendiente <= 0.01 || bucket === 'PAID' || !init[bucket]) return;
      init[bucket].count += 1;
      init[bucket].amount += s.saldoPendiente;
    });
    return init;
  }, [processedSales]);

  const filteredSales = processedSales.filter(s => {
    const cName = (s.customer_name || s.customers?.name || 'Cliente Comercial').trim();
    if (agingFilter !== 'ALL' && s.agingBucket !== agingFilter) return false;

    if (selectedClientKey) {
      if (cName.toLowerCase() !== selectedClientKey.toLowerCase()) return false;
      if (!showPaidForClient && s.computedStatus === 'PAGADO') return false;
      return true;
    }

    const matchesSearch =
      (s.correlative || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      cName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (s.customers?.phone || '').toLowerCase().includes(searchTerm.toLowerCase());

    if (statusFilter === 'TODOS') return matchesSearch;
    return matchesSearch && s.computedStatus === statusFilter;
  });

  // Agrupación de Clientes para el Paso 1 (Buscador + Tarjetas de Clientes)
  const clientDirectory = React.useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        name: string;
        phone: string;
        pendingCount: number;
        paidCount: number;
        overdueCount: number;
        maxDaysOverdue: number;
        pendingBalance: number;
        totalAbonado: number;
        matchesAging: boolean;
      }
    >();

    processedSales.forEach((s) => {
      const rawName = (s.customer_name || s.customers?.name || 'Cliente Comercial').trim();
      const key = rawName.toLowerCase();
      const existing = map.get(key) || {
        key,
        name: rawName,
        phone: s.customers?.phone || '',
        pendingCount: 0,
        paidCount: 0,
        overdueCount: 0,
        maxDaysOverdue: 0,
        pendingBalance: 0,
        totalAbonado: 0,
        matchesAging: agingFilter === 'ALL',
      };
      if (agingFilter !== 'ALL' && s.agingBucket === agingFilter) {
        existing.matchesAging = true;
      }
      if (s.saldoPendiente > 0.01) {
        existing.pendingCount += 1;
        existing.pendingBalance += s.saldoPendiente;
        if (s.computedStatus === 'VENCIDO') {
          existing.overdueCount += 1;
          existing.maxDaysOverdue = Math.max(existing.maxDaysOverdue, s.daysOverdue);
        }
      } else {
        existing.paidCount += 1;
      }
      existing.totalAbonado += s.totalAbonado;
      if (!existing.phone && s.customers?.phone) existing.phone = s.customers.phone;
      map.set(key, existing);
    });

    const q = searchTerm.trim().toLowerCase();
    return Array.from(map.values())
      .filter((c) => {
        if (!c.matchesAging) return false;
        if (!q) return c.pendingCount > 0;
        return (
          c.name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          processedSales.some(
            (s) =>
              (s.customer_name || s.customers?.name || '').trim().toLowerCase() === c.name.toLowerCase() &&
              (s.correlative || '').toLowerCase().includes(q)
          )
        );
      })
      .sort((a, b) => b.pendingBalance - a.pendingBalance);
  }, [processedSales, searchTerm, agingFilter]);

  const activeClientSummary = React.useMemo(() => {
    if (!selectedClientKey) return null;
    const keyLower = selectedClientKey.toLowerCase();
    const salesOfClient = processedSales.filter(
      (s) => (s.customer_name || s.customers?.name || 'Cliente Comercial').trim().toLowerCase() === keyLower
    );
    const displayName =
      salesOfClient[0]?.customer_name || salesOfClient[0]?.customers?.name || selectedClientKey;
    const openInvoices = salesOfClient
      .filter((s) => s.saldoPendiente > 0.01)
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
    const pendingBalance = openInvoices.reduce((sum, s) => sum + s.saldoPendiente, 0);
    const paidCount = salesOfClient.filter((s) => s.computedStatus === 'PAGADO').length;
    const pendingCount = openInvoices.length;
    const maxDaysOverdue = openInvoices.reduce((m, s) => Math.max(m, s.daysOverdue || 0), 0);
    const delinquencyLevel: 'AL_DIA' | 'NIVEL_1' | 'NIVEL_2' | 'NIVEL_3' =
      maxDaysOverdue <= 0 ? 'AL_DIA' : maxDaysOverdue <= 30 ? 'NIVEL_1' : maxDaysOverdue <= 60 ? 'NIVEL_2' : 'NIVEL_3';
    const clientReceipts = receiptsLog.filter(
      (r) => r.entityName.trim().toLowerCase() === displayName.trim().toLowerCase()
    );
    const followUp = followUpsMap[keyLower] || null;
    return {
      keyLower,
      displayName,
      pendingBalance,
      paidCount,
      pendingCount,
      openInvoices,
      maxDaysOverdue,
      delinquencyLevel,
      clientReceipts,
      followUp,
    };
  }, [processedSales, selectedClientKey, receiptsLog, followUpsMap]);

  useEffect(() => {
    if (activeClientSummary?.followUp) {
      setPromiseDateInput(activeClientSummary.followUp.promiseDate || '');
      setPromiseNoteInput(activeClientSummary.followUp.note || '');
      setPromiseLevelInput(activeClientSummary.followUp.level || 'NIVEL_1');
    } else if (activeClientSummary) {
      setPromiseDateInput('');
      setPromiseNoteInput('');
      setPromiseLevelInput(
        activeClientSummary.delinquencyLevel === 'NIVEL_3'
          ? 'NIVEL_3'
          : activeClientSummary.delinquencyLevel === 'NIVEL_2'
          ? 'NIVEL_2'
          : 'NIVEL_1'
      );
    }
  }, [selectedClientKey]);

  const handlePrintTreasuryReceipt = async (receipt: TreasuryReceiptRecord) => {
    try {
      const branding = await loadPrintBranding('billing');
      const html = buildTreasuryReceiptHtml({
        branding,
        type: receipt.type,
        correlative: receipt.correlative,
        entityName: receipt.entityName,
        entityNit: receipt.entityNit,
        totalAmount: receipt.totalAmount,
        paymentMethod: receipt.paymentMethod,
        bankAccountName: receipt.bankAccountName,
        reference: receipt.reference,
        notes: receipt.notes,
        authorizedBy: receipt.authorizedBy,
        createdAt: receipt.createdAt,
        appliedDocs: receipt.appliedDocs,
      });
      printHtmlDocument(html, `Recibo ${receipt.correlative}`);
    } catch {
      toast({ variant: 'destructive', title: 'Error', description: 'No se pudo generar el comprobante PDF.' });
    }
  };

  const handlePrintAbonoHistoryItem = async (ab: any) => {
    if (!historySale) return;
    const refText = String(ab?.reference || '').trim();
    const notesText = String(ab?.notes || '').trim();
    const matched = receiptsLog.find(
      (r) =>
        (refText && (r.correlative === refText || r.reference === refText)) ||
        (notesText && notesText.includes(r.correlative))
    );
    if (matched) {
      await handlePrintTreasuryReceipt(matched);
      return;
    }
    const amt = parseFloat(ab?.amount) || 0;
    const saleTotal = Number(historySale?.total || 0);
    const currentBal = Number(historySale?.saldoPendiente ?? Math.max(0, saleTotal - amt));
    const fallbackReceipt: TreasuryReceiptRecord = {
      id: String(ab?.id || `rec_${Date.now()}`),
      correlative: refText && /^(REC|AB)-/i.test(refText) ? refText : `REC-AB-${String(ab?.id || '').slice(-6).toUpperCase() || Date.now().toString().slice(-6)}`,
      type: 'CXC_RECIBO',
      entityName: historySale?.customer || 'Cliente',
      entityNit: historySale?.nit || undefined,
      totalAmount: amt,
      paymentMethod: ab?.payment_method || ab?.method || 'Efectivo',
      reference: refText || '',
      notes: notesText || `Abono aplicado a ${historySale?.correlative || 'documento CXC'}`,
      authorizedBy: 'Tesorería / Caja',
      createdAt: ab?.created_at || new Date().toISOString(),
      appliedDocs: [
        {
          docId: String(historySale?.id || ''),
          docLabel: historySale?.correlative || String(historySale?.id || ''),
          previousBalance: Number((currentBal + amt).toFixed(2)),
          appliedAmount: amt,
          newBalance: Number(currentBal.toFixed(2)),
          statusAfter: currentBal <= 0.01 ? 'PAGADO' : 'PARCIAL',
        },
      ],
    };
    await handlePrintTreasuryReceipt(fallbackReceipt);
  };

  const handleSavePromise = async () => {
    if (!activeClientSummary) return;
    if (!promiseDateInput && !promiseNoteInput.trim()) {
      toast({ variant: 'destructive', title: 'Datos requeridos', description: 'Indica una fecha de promesa o una nota de gestión.' });
      return;
    }
    setSavingPromise(true);
    try {
      const updated = await saveCollectionFollowUp({
        clientKey: activeClientSummary.keyLower,
        clientName: activeClientSummary.displayName,
        promiseDate: promiseDateInput,
        note: promiseNoteInput.trim(),
        level: promiseLevelInput,
        updatedAt: new Date().toISOString(),
      });
      setFollowUpsMap(updated);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('nexway:bms-sync'));
      toast({ title: 'Gestión de Cobro Guardada ✓', description: `Promesa registrada para ${activeClientSummary.displayName}.` });
    } catch {
      toast({ variant: 'destructive', title: 'Error', description: 'No se pudo guardar la promesa de pago.' });
    } finally {
      setSavingPromise(false);
    }
  };

  const handleClearPromise = async () => {
    if (!activeClientSummary) return;
    const updated = await clearCollectionFollowUp(activeClientSummary.keyLower);
    setFollowUpsMap(updated);
    setPromiseDateInput('');
    setPromiseNoteInput('');
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('nexway:bms-sync'));
    toast({ title: 'Promesa cerrada', description: 'Se limpió la gestión de cobro activa.' });
  };

  const openMultiPayModal = () => {
    if (!activeClientSummary || activeClientSummary.openInvoices.length === 0) return;
    setMultiPayMode('FIFO');
    setMultiPayAmount(activeClientSummary.pendingBalance.toFixed(2));
    setMultiPaySelectedIds(activeClientSummary.openInvoices.map((s: any) => s.id));
    setMultiPayMethod('Transferencia');
    setMultiPayBankId(bankAccounts[0]?.id || 'none');
    setMultiPayRef('');
    setMultiPayNotes('');
    setIsMultiPayOpen(true);
  };

  // Vista previa exacta de cómo se distribuirá el cobro multi-factura (FIFO o Manual)
  const multiPayAllocationPreview = React.useMemo<TreasuryAppliedDoc[]>(() => {
    if (!activeClientSummary) return [];
    const targetList =
      multiPayMode === 'FIFO'
        ? activeClientSummary.openInvoices
        : activeClientSummary.openInvoices.filter((s: any) => multiPaySelectedIds.includes(s.id));

    if (multiPayMode === 'MANUAL') {
      return targetList.map((s: any) => ({
        docId: s.id,
        docLabel: s.correlative || s.id,
        previousBalance: Number(s.saldoPendiente.toFixed(2)),
        appliedAmount: Number(s.saldoPendiente.toFixed(2)),
        newBalance: 0,
        statusAfter: 'PAGADO' as const,
      }));
    }

    let remaining = Math.max(0, parseFloat(multiPayAmount) || 0);
    const alloc: TreasuryAppliedDoc[] = [];
    for (const s of targetList) {
      if (remaining <= 0.005) break;
      const bal = Number(s.saldoPendiente || 0);
      const apply = Number(Math.min(bal, remaining).toFixed(2));
      const newBal = Number(Math.max(0, bal - apply).toFixed(2));
      alloc.push({
        docId: s.id,
        docLabel: s.correlative || s.id,
        previousBalance: Number(bal.toFixed(2)),
        appliedAmount: apply,
        newBalance: newBal,
        statusAfter: newBal <= 0.01 ? 'PAGADO' : 'PARCIAL',
      });
      remaining = Number((remaining - apply).toFixed(2));
    }
    return alloc;
  }, [activeClientSummary, multiPayMode, multiPayAmount, multiPaySelectedIds]);

  const handleExecuteMultiPay = async () => {
    if (!activeClientSummary || multiPayAllocationPreview.length === 0) {
      toast({ variant: 'destructive', title: 'Sin facturas por aplicar', description: 'Ingresa un monto o selecciona al menos una factura.' });
      return;
    }
    const totalApplied = Number(
      multiPayAllocationPreview.reduce((s, d) => s + d.appliedAmount, 0).toFixed(2)
    );
    if (totalApplied <= 0) return;

    setIsSavingMultiPay(true);
    try {
      const correlative = await generateNextTreasuryCorrelative('CXC_RECIBO');
      const selectedBank = bankAccounts.find((b) => b.id === multiPayBankId);
      const nowIso = new Date().toISOString();
      const refCode = multiPayRef.trim() || correlative;

      // 1. Registrar abono individual por factura en cxc_payments_registry y actualizar sales pagadas
      const { data: regRow } = await supabase
        .from('system_config')
        .select('value')
        .eq('key', 'cxc_payments_registry')
        .maybeSingle();
      const existingPayments: any[] = Array.isArray(regRow?.value) ? regRow.value : [];
      const newEntries: any[] = [];

      for (const doc of multiPayAllocationPreview) {
        newEntries.push({
          id: `cxc_pay_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          receipt_correlative: correlative,
          sale_id: doc.docId,
          correlative: doc.docLabel,
          amount: doc.appliedAmount,
          payment_method: multiPayMethod,
          bank_account_name: selectedBank?.bank_name || undefined,
          reference: refCode,
          notes: multiPayNotes.trim() || `Recibo Oficial ${correlative}`,
          created_at: nowIso,
        });

        if (doc.statusAfter === 'PAGADO' && !String(doc.docId).startsWith('CXC-MAN')) {
          await supabase.from('sales').update({ status: 'ACTIVA' }).eq('id', doc.docId);
        }
      }

      await supabase.from('system_config').upsert(
        { key: 'cxc_payments_registry', value: [...newEntries, ...existingPayments] },
        { onConflict: 'key' }
      );

      // 2. Asiento contable Partida Doble consolidado
      const docsSummary = multiPayAllocationPreview.map((d) => d.docLabel).join(', ');
      await postTreasuryDoubleEntry({
        type: 'CXC_RECIBO',
        correlative,
        entityName: activeClientSummary.displayName,
        totalAmount: totalApplied,
        paymentMethod: multiPayMethod,
        bankAccountName: selectedBank?.bank_name,
        docsSummary,
      });

      // 3. Actualizar saldo de cuenta bancaria si aplica
      if (selectedBank && !multiPayMethod.toLowerCase().includes('efectivo')) {
        await adjustBankAccountBalance(selectedBank.id, totalApplied);
      }

      // 4. Guardar Recibo Oficial en treasury_receipts_log
      const receiptRecord: TreasuryReceiptRecord = {
        id: `rec_${Date.now()}`,
        correlative,
        type: 'CXC_RECIBO',
        entityName: activeClientSummary.displayName,
        totalAmount: totalApplied,
        paymentMethod: multiPayMethod,
        bankAccountId: selectedBank?.id,
        bankAccountName: selectedBank?.bank_name,
        reference: refCode,
        notes: multiPayNotes.trim() || undefined,
        authorizedBy: 'Tesorería / Finanzas',
        createdAt: nowIso,
        appliedDocs: multiPayAllocationPreview,
      };
      await saveTreasuryReceipt(receiptRecord);

      if (typeof window !== 'undefined') window.dispatchEvent(new Event('nexway:bms-sync'));
      setIsMultiPayOpen(false);
      await loadData();

      toast({
        title: `Recibo ${correlative} Emitido ✓`,
        description: `Se aplicaron $${totalApplied.toFixed(2)} a ${multiPayAllocationPreview.length} factura(s). Abriendo comprobante PDF...`,
      });
      await handlePrintTreasuryReceipt(receiptRecord);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error al aplicar cobro', description: err?.message || 'Intente nuevamente.' });
    } finally {
      setIsSavingMultiPay(false);
    }
  };

  // Métricas
  const totalCartera = processedSales.reduce((acc, s) => acc + s.saldoPendiente, 0);
  const totalVencido = processedSales.filter(s => s.computedStatus === 'VENCIDO').reduce((acc, s) => acc + s.saldoPendiente, 0);
  const totalAlDia = processedSales.filter(s => s.computedStatus === 'PENDIENTE').reduce((acc, s) => acc + s.saldoPendiente, 0);
  const totalRecaudado = processedSales.reduce((acc, s) => acc + s.totalAbonado, 0);

  const handleOpenAbonoModal = (sale: any) => {
    setSelectedSale(sale);
    setAbonoAmount(sale.saldoPendiente.toFixed(2));
    setAbonoRef('');
    setAbonoNotes('');
    setAbonoMethod('Efectivo');
    setIsAbonoModalOpen(true);
  };

  const handleSaveAbono = async () => {
    if (!selectedSale || !abonoAmount || parseFloat(abonoAmount) <= 0) {
      toast({ variant: 'destructive', title: 'Monto Inválido', description: 'Por favor ingresa un monto válido a abonar.' });
      return;
    }

    const val = parseFloat(abonoAmount);
    if (val > selectedSale.saldoPendiente + 0.01) {
      toast({
        variant: 'destructive',
        title: 'Exceso de Abono',
        description: `El abono ($${val.toFixed(2)}) supera el saldo pendiente ($${selectedSale.saldoPendiente.toFixed(2)}).`
      });
      return;
    }

    setIsSavingAbono(true);
    try {
      const custName = selectedSale.customer_name || selectedSale.customers?.name || 'Cliente';
      const correlative = await generateNextTreasuryCorrelative('CXC_RECIBO');
      const nowIso = new Date().toISOString();
      const refCode = abonoRef.trim() || correlative;

      // 1. Asiento contable Partida Doble + Registro en public.journal
      await postTreasuryDoubleEntry({
        type: 'CXC_RECIBO',
        correlative,
        entityName: custName,
        totalAmount: val,
        paymentMethod: abonoMethod,
        docsSummary: selectedSale.correlative || selectedSale.id,
      });

      // 2. Guardar detalle completo en system_config (cxc_payments_registry)
      const { data: regRow } = await supabase
        .from('system_config')
        .select('value')
        .eq('key', 'cxc_payments_registry')
        .maybeSingle();

      const existingPayments: any[] = Array.isArray(regRow?.value) ? regRow.value : [];
      const newPaymentRecord = {
        id: 'cxc_pay_' + Date.now(),
        receipt_correlative: correlative,
        sale_id: selectedSale.id,
        correlative: selectedSale.correlative,
        amount: val,
        payment_method: abonoMethod,
        reference: refCode,
        notes: abonoNotes || `Recibo Oficial ${correlative}`,
        created_at: nowIso
      };

      await supabase.from('system_config').upsert(
        {
          key: 'cxc_payments_registry',
          value: [newPaymentRecord, ...existingPayments]},
        { onConflict: 'key' }
      );

      const newBal = Number(Math.max(0, selectedSale.saldoPendiente - val).toFixed(2));
      // 3. Si el saldo queda cubierto, actualizar estado de la venta a ACTIVA
      if (newBal <= 0.01 && !String(selectedSale.id).startsWith('CXC-MAN')) {
        await supabase.from('sales').update({ status: 'ACTIVA' }).eq('id', selectedSale.id);
      }

      // 4. Emitir y guardar Recibo Oficial REC-YYYY-NNNN
      const receiptRecord: TreasuryReceiptRecord = {
        id: `rec_${Date.now()}`,
        correlative,
        type: 'CXC_RECIBO',
        entityName: custName,
        totalAmount: val,
        paymentMethod: abonoMethod,
        reference: refCode,
        notes: abonoNotes.trim() || undefined,
        authorizedBy: 'Tesorería / Finanzas',
        createdAt: nowIso,
        appliedDocs: [
          {
            docId: selectedSale.id,
            docLabel: selectedSale.correlative || selectedSale.id,
            previousBalance: Number(selectedSale.saldoPendiente.toFixed(2)),
            appliedAmount: val,
            newBalance: newBal,
            statusAfter: newBal <= 0.01 ? 'PAGADO' : 'PARCIAL',
          },
        ],
      };
      await saveTreasuryReceipt(receiptRecord);

      if (typeof window !== 'undefined') window.dispatchEvent(new Event('nexway:bms-sync'));

      toast({
        title: `Recibo ${correlative} Emitido ✓`,
        description: `Se abonaron $${val.toFixed(2)} al comprobante ${selectedSale.correlative}.`
      });
      setIsAbonoModalOpen(false);
      await loadData();
      await handlePrintTreasuryReceipt(receiptRecord);
    } catch (e: any) {
      console.error(e);
      toast({ variant: 'destructive', title: 'Error al registrar abono', description: e.message || 'No se pudo guardar el abono.' });
    } finally {
      setIsSavingAbono(false);
    }
  };

  const handleCreateManualCxc = async (e: React.FormEvent) => {
    e.preventDefault();
    const totalNum = parseFloat(newCxcTotal);
    const chosenCust = customersList.find(c => c.id === newCxcCustomerId);
    const finalCustomerName = chosenCust?.name || newCxcCustomerName.trim();

    if (!finalCustomerName || isNaN(totalNum) || totalNum <= 0) {
      toast({
        variant: 'destructive',
        title: 'Datos Incompletos',
        description: 'Selecciona o escribe el nombre del cliente y un monto mayor a $0.00.'
      });
      return;
    }

    setIsSavingNewCxc(true);
    try {
      const correlative =
        newCxcCorrelative.trim() ||
        `${newCxcDocType}-CXC-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`;

      // Intentar insertar como venta al crédito en public.sales
      const { data: insertedSale, error: saleErr } = await supabase
        .from('sales')
        .insert({
          correlative,
          doc_type: newCxcDocType,
          customer_id: chosenCust ? chosenCust.id : null,
          customer_name: finalCustomerName,
          total: totalNum,
          status: 'PENDIENTE',
          payment_method: 'Credito'
        })
        .select('*')
        .maybeSingle();

      if (saleErr || !insertedSale) {
        // Respaldo en system_config (cxc_manual_records)
        const { data: manualRow } = await supabase
          .from('system_config')
          .select('value')
          .eq('key', 'cxc_manual_records')
          .maybeSingle();
        const currManual: any[] = Array.isArray(manualRow?.value) ? manualRow.value : [];
        const manualItem = {
          id: 'cxc_man_' + Date.now(),
          correlative,
          doc_type: newCxcDocType,
          customer_id: chosenCust ? chosenCust.id : null,
          customer_name: finalCustomerName,
          total: totalNum,
          credit_days: parseInt(newCxcDays) || 30,
          status: 'PENDIENTE',
          payment_method: 'Credito',
          created_at: new Date().toISOString()
        };
        await supabase.from('system_config').upsert(
          {
            key: 'cxc_manual_records',
            value: [manualItem, ...currManual]},
          { onConflict: 'key' }
        );
      }

      toast({
        title: 'Cuenta por Cobrar Registrada',
        description: `Se registró ${correlative} para ${finalCustomerName} por $${totalNum.toFixed(2)}.`
      });

      setIsNewCxcOpen(false);
      setNewCxcCustomerId('none');
      setNewCxcCustomerName('');
      setNewCxcCorrelative('');
      setNewCxcTotal('');
      await loadData();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err.message });
    } finally {
      setIsSavingNewCxc(false);
    }
  };

  const handlePrintCxcStatement = async (
    mode: 'GLOBAL' | 'DESGLOSADO',
    customerFilterName?: string
  ) => {
    try {
      const branding = await loadPrintBranding('billing');
      const sourceList = customerFilterName
        ? processedSales.filter(
            (s) =>
              String(s.customer_name || s.customers?.name || '')
                .trim()
                .toLowerCase() === customerFilterName.trim().toLowerCase()
          )
        : filteredSales;

      const resolvedName =
        customerFilterName ||
        (sourceList.length > 0 &&
        new Set(sourceList.map((s) => String(s.customer_name || s.customers?.name || '').trim().toLowerCase())).size === 1
          ? String(sourceList[0].customer_name || sourceList[0].customers?.name || 'Cliente')
          : searchTerm.trim()
          ? `Filtro: ${searchTerm.trim()}`
          : 'Cartera General de Clientes');

      const custObj = customersList.find(
        (c) => String(c?.name || '').trim().toLowerCase() === resolvedName.trim().toLowerCase()
      );
      const todayIso = new Date().toISOString().slice(0, 10);

      const invoices = sourceList.map((s) => {
        const saleDate = s.created_at ? new Date(s.created_at) : new Date();
        const dueDate = s.dueDate ? new Date(s.dueDate) : new Date(saleDate.getTime() + 30 * 86400000);
        const pays = (paymentsMap[s.id] || []).map((p: any) => ({
          dateStr: p.created_at ? new Date(p.created_at).toLocaleDateString('es-SV') : '—',
          isoDate: p.created_at ? String(p.created_at).slice(0, 10) : undefined,
          method: p.method || 'Abono',
          reference: p.reference || (p.id ? String(p.id).slice(-5) : undefined),
          amount: Number(p.amount || 0),
          notes: p.notes || '',
        }));

        return {
          correlative: s.correlative || String(s.id || '').slice(0, 8),
          docType: s.doc_type || 'Comprobante',
          customerName: s.customer_name || s.customers?.name || 'Cliente',
          dateStr: saleDate.toLocaleDateString('es-SV'),
          isoDate: saleDate.toISOString().slice(0, 10),
          dueDateStr: dueDate.toLocaleDateString('es-SV'),
          dueIsoDate: dueDate.toISOString().slice(0, 10),
          total: Number(s.total || 0),
          paid: Number(s.totalAbonado || 0),
          balance: Number(s.saldoPendiente || 0),
          status: s.computedStatus || 'PENDIENTE',
          payments: pays,
        };
      });

      const html = buildAccountStatementHtml({
        branding,
        mode,
        customerName: resolvedName,
        customerCode: custObj?.nrc || custObj?.nit || undefined,
        customerNit: custObj?.nit || undefined,
        customerNrc: custObj?.nrc || undefined,
        customerPhone: custObj?.phone || undefined,
        customerAddress: custObj?.address || custObj?.direccion || undefined,
        creditDays: Number(custObj?.credit_days || 30),
        dateFrom: `${todayIso.slice(0, 4)}-01-01`,
        dateTo: todayIso,
        invoices,
      });
      printHtmlDocument(html, `Estado_Cuenta_CXC_${mode}_${resolvedName}`);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error al imprimir', description: err?.message || 'No se pudo generar el estado de cuenta.' });
    }
  };

  const buildClientStatementInput = (customerName: string, mode: 'GLOBAL' | 'DESGLOSADO') => {
    const sourceList = processedSales.filter(
      (s) =>
        String(s.customer_name || s.customers?.name || '')
          .trim()
          .toLowerCase() === customerName.trim().toLowerCase()
    );
    const custObj = customersList.find(
      (c) => String(c?.name || '').trim().toLowerCase() === customerName.trim().toLowerCase()
    );
    const invoices = sourceList.map((s) => {
      const saleDate = s.created_at ? new Date(s.created_at) : new Date();
      const dueDate = s.dueDate ? new Date(s.dueDate) : new Date(saleDate.getTime() + 30 * 86400000);
      const pays = (paymentsMap[s.id] || []).map((p: any) => ({
        dateStr: p.created_at ? new Date(p.created_at).toLocaleDateString('es-SV') : '—',
        isoDate: p.created_at ? String(p.created_at).slice(0, 10) : undefined,
        method: p.method || p.payment_method || 'Abono',
        reference: p.reference || (p.id ? String(p.id).slice(-5) : undefined),
        amount: Number(p.amount || 0),
        notes: p.notes || '',
      }));
      return {
        correlative: s.correlative || String(s.id || '').slice(0, 8),
        docType: s.doc_type || 'Comprobante',
        customerName: s.customer_name || s.customers?.name || customerName,
        dateStr: saleDate.toLocaleDateString('es-SV'),
        isoDate: saleDate.toISOString().slice(0, 10),
        dueDateStr: dueDate.toLocaleDateString('es-SV'),
        dueIsoDate: dueDate.toISOString().slice(0, 10),
        total: Number(s.total || 0),
        paid: Number(s.totalAbonado || 0),
        balance: Number(s.saldoPendiente || 0),
        status: s.computedStatus || 'PENDIENTE',
        payments: pays,
      };
    });
    return {
      mode,
      customerName,
      customerEmail: custObj?.email || '',
      customerPhone: custObj?.phone || sourceList[0]?.customers?.phone || '',
      customerNit: custObj?.nit || undefined,
      customerNrc: custObj?.nrc || undefined,
      customerAddress: custObj?.address || custObj?.direccion || undefined,
      creditDays: Number(custObj?.credit_days || 30),
      invoices,
    };
  };

  const handleOpenEmailStatement = (customerName: string) => {
    const payload = buildClientStatementInput(customerName, 'GLOBAL');
    setEmailTargetCustomer(customerName);
    setEmailTargetAddress(payload.customerEmail || '');
    setEmailStatementMode('GLOBAL');
    setEmailModalOpen(true);
  };

  const handleConfirmSendEmailStatement = async () => {
    if (!emailTargetAddress.trim() || !emailTargetAddress.includes('@')) {
      toast({ variant: 'destructive', title: 'Correo inválido', description: 'Ingresa un correo válido para el cliente.' });
      return;
    }
    setSendingEmailStatement(true);
    try {
      const payload = buildClientStatementInput(emailTargetCustomer, emailStatementMode);
      const res = await sendEmailAccountStatement({
        ...payload,
        toEmail: emailTargetAddress.trim(),
      });
      toast({
        title: res.via === 'gmail' ? 'Estado de Cuenta Enviado por Gmail ✓' : 'Correo Preparado ✓',
        description:
          res.via === 'gmail'
            ? `Se envió el Estado de Cuenta de ${emailTargetCustomer} a ${emailTargetAddress.trim()}.`
            : `Gmail no está conectado: se abrió tu cliente de correo con el resumen listo para enviar.`,
      });
      setEmailModalOpen(false);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error al enviar', description: err?.message || 'No se pudo enviar.' });
    } finally {
      setSendingEmailStatement(false);
    }
  };

  const sendWhatsappReminder = async (sale: any) => {
    const name = sale.customer_name || sale.customers?.name || 'Cliente';
    const payload = buildClientStatementInput(name, 'GLOBAL');
    const res = await openWhatsappStatement(payload);
    if (!res.opened) {
      toast({
        title: res.copied ? 'Resumen copiado al portapapeles ✓' : 'Sin teléfono registrado',
        description: res.copied
          ? `${name} no tiene teléfono guardado. Ya copiamos el Estado de Cuenta listo para pegar en WhatsApp.`
          : `Agrega el teléfono de ${name} en Directorio → Clientes para abrir WhatsApp directo.`,
      });
    }
  };

  // Clientes y cuentas pendientes para el Reporte Cartera Pendiente (Antigua -> Nueva, resaltado en rojo)
  const pendingClientsPortfolio = React.useMemo(() => {
    const map = new Map<
      string,
      {
        clientKey: string;
        clientName: string;
        phone: string;
        totalPending: number;
        overdueAmount: number;
        oldestDateTs: number;
        invoices: any[];
      }
    >();
    processedSales
      .filter((s) => Number(s.saldoPendiente || 0) > 0.01)
      .forEach((s) => {
        const name = String(s.customer_name || s.customers?.name || 'Cliente sin nombre').trim();
        const key = name.toLowerCase();
        const ts = new Date(s.created_at || Date.now()).getTime();
        const entry = map.get(key) || {
          clientKey: key,
          clientName: name,
          phone: String(s.customers?.phone || ''),
          totalPending: 0,
          overdueAmount: 0,
          oldestDateTs: ts,
          invoices: [],
        };
        entry.totalPending += Number(s.saldoPendiente || 0);
        if (s.isOverdue) entry.overdueAmount += Number(s.saldoPendiente || 0);
        if (ts < entry.oldestDateTs) entry.oldestDateTs = ts;
        entry.invoices.push(s);
        map.set(key, entry);
      });

    const groups = Array.from(map.values()).map((g) => ({
      ...g,
      invoices: [...g.invoices].sort((a, b) => {
        const ta = new Date(a.created_at || 0).getTime();
        const tb = new Date(b.created_at || 0).getTime();
        return pendingReportOrder === 'OLDEST_FIRST' ? ta - tb : tb - ta;
      }),
    }));

    return groups.sort((a, b) =>
      pendingReportOrder === 'OLDEST_FIRST'
        ? a.oldestDateTs - b.oldestDateTs
        : b.oldestDateTs - a.oldestDateTs
    );
  }, [processedSales, pendingReportOrder]);

  const openPendingReportModal = () => {
    setPendingReportSelectedClients(pendingClientsPortfolio.map((g) => g.clientKey));
    setIsPendingReportOpen(true);
  };

  const selectedPendingGroups = React.useMemo(() => {
    const sel = new Set(pendingReportSelectedClients);
    return pendingClientsPortfolio.filter((g) => sel.has(g.clientKey));
  }, [pendingClientsPortfolio, pendingReportSelectedClients]);

  const handleExportPendingPortfolioPdf = async () => {
    if (selectedPendingGroups.length === 0) {
      toast({ variant: 'destructive', title: 'Selecciona al menos un cliente', description: 'Marca uno o más clientes con saldo pendiente.' });
      return;
    }
    setExportingPendingReport(true);
    try {
      const branding = await loadPrintBranding('billing');
      const grandTotal = selectedPendingGroups.reduce((s, g) => s + g.totalPending, 0);
      const totalDocs = selectedPendingGroups.reduce((s, g) => s + g.invoices.length, 0);
      const orderLabel =
        pendingReportOrder === 'OLDEST_FIRST'
          ? 'Más antigua → Más nueva'
          : 'Más nueva → Más antigua';
      const nowStr = new Date().toLocaleString('es-SV');

      const escHtml = (v: any) =>
        String(v ?? '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');

      let bodyHtml = '';
      if (pendingReportGrouping === 'BY_CLIENT') {
        bodyHtml = selectedPendingGroups
          .map((group) => {
            const rowsHtml = group.invoices
              .map((inv: any) => {
                const emision = inv.created_at ? new Date(inv.created_at).toLocaleDateString('es-SV') : '—';
                const vence = inv.dueDate ? new Date(inv.dueDate).toLocaleDateString('es-SV') : '—';
                const estado = inv.isOverdue
                  ? `VENCIDA (${inv.daysOverdue} d)`
                  : 'PENDIENTE';
                return `
                  <tr style="background:#fff5f5;">
                    <td style="padding:6px 8px;border:1px solid #fecaca;font-family:monospace;font-weight:700;">${escHtml(inv.correlative || inv.id?.slice(0, 8))}</td>
                    <td style="padding:6px 8px;border:1px solid #fecaca;">${emision}</td>
                    <td style="padding:6px 8px;border:1px solid #fecaca;">${vence}</td>
                    <td style="padding:6px 8px;border:1px solid #fecaca;text-align:right;font-family:monospace;">$${Number(inv.total || 0).toFixed(2)}</td>
                    <td style="padding:6px 8px;border:1px solid #fecaca;text-align:right;font-family:monospace;">$${Number(inv.totalAbonado || 0).toFixed(2)}</td>
                    <td style="padding:6px 8px;border:1px solid #fecaca;text-align:right;font-family:monospace;font-weight:900;color:#b91c1c;">$${Number(inv.saldoPendiente || 0).toFixed(2)}</td>
                    <td style="padding:6px 8px;border:1px solid #fecaca;text-align:center;font-weight:800;color:#b91c1c;">${estado}</td>
                  </tr>`;
              })
              .join('');

            return `
              <div style="margin-bottom:18px;page-break-inside:avoid;border:1.5px solid #fca5a5;border-radius:10px;overflow:hidden;">
                <div style="background:#fee2e2;color:#991b1b;padding:8px 12px;display:flex;justify-content:space-between;align-items:center;">
                  <div>
                    <strong style="font-size:13px;">${escHtml(group.clientName)}</strong>
                    ${group.phone ? `<span style="font-size:11px;margin-left:8px;">Tel: ${escHtml(group.phone)}</span>` : ''}
                  </div>
                  <div style="font-family:monospace;font-weight:900;font-size:13px;">
                    Pendiente: $${group.totalPending.toFixed(2)} (${group.invoices.length} doc.)
                  </div>
                </div>
                <table style="width:100%;border-collapse:collapse;font-size:11px;">
                  <thead>
                    <tr style="background:#fef2f2;color:#7f1d1d;">
                      <th style="padding:6px 8px;border:1px solid #fecaca;text-align:left;">Documento / DTE</th>
                      <th style="padding:6px 8px;border:1px solid #fecaca;text-align:left;">Fecha Emisión</th>
                      <th style="padding:6px 8px;border:1px solid #fecaca;text-align:left;">Vencimiento</th>
                      <th style="padding:6px 8px;border:1px solid #fecaca;text-align:right;">Total</th>
                      <th style="padding:6px 8px;border:1px solid #fecaca;text-align:right;">Abonado</th>
                      <th style="padding:6px 8px;border:1px solid #fecaca;text-align:right;">Saldo Pendiente</th>
                      <th style="padding:6px 8px;border:1px solid #fecaca;text-align:center;">Estado</th>
                    </tr>
                  </thead>
                  <tbody>${rowsHtml}</tbody>
                </table>
              </div>`;
          })
          .join('');
      } else {
        const flat = selectedPendingGroups
          .flatMap((g) => g.invoices.map((inv: any) => ({ ...inv, _clientName: g.clientName })))
          .sort((a: any, b: any) => {
            const ta = new Date(a.created_at || 0).getTime();
            const tb = new Date(b.created_at || 0).getTime();
            return pendingReportOrder === 'OLDEST_FIRST' ? ta - tb : tb - ta;
          });
        bodyHtml = `
          <table style="width:100%;border-collapse:collapse;font-size:11px;">
            <thead>
              <tr style="background:#fee2e2;color:#991b1b;">
                <th style="padding:6px 8px;border:1px solid #fca5a5;text-align:left;">Cliente</th>
                <th style="padding:6px 8px;border:1px solid #fca5a5;text-align:left;">Documento</th>
                <th style="padding:6px 8px;border:1px solid #fca5a5;text-align:left;">Emisión</th>
                <th style="padding:6px 8px;border:1px solid #fca5a5;text-align:left;">Vencimiento</th>
                <th style="padding:6px 8px;border:1px solid #fca5a5;text-align:right;">Saldo Pendiente</th>
                <th style="padding:6px 8px;border:1px solid #fca5a5;text-align:center;">Estado</th>
              </tr>
            </thead>
            <tbody>
              ${flat
                .map((inv: any) => {
                  const em = inv.created_at ? new Date(inv.created_at).toLocaleDateString('es-SV') : '—';
                  const vn = inv.dueDate ? new Date(inv.dueDate).toLocaleDateString('es-SV') : '—';
                  const st = inv.isOverdue ? `VENCIDA (${inv.daysOverdue} d)` : 'PENDIENTE';
                  return `<tr style="background:#fff5f5;">
                    <td style="padding:6px 8px;border:1px solid #fecaca;font-weight:700;">${escHtml(inv._clientName)}</td>
                    <td style="padding:6px 8px;border:1px solid #fecaca;font-family:monospace;">${escHtml(inv.correlative || inv.id?.slice(0, 8))}</td>
                    <td style="padding:6px 8px;border:1px solid #fecaca;">${em}</td>
                    <td style="padding:6px 8px;border:1px solid #fecaca;">${vn}</td>
                    <td style="padding:6px 8px;border:1px solid #fecaca;text-align:right;font-family:monospace;font-weight:900;color:#b91c1c;">$${Number(inv.saldoPendiente || 0).toFixed(2)}</td>
                    <td style="padding:6px 8px;border:1px solid #fecaca;text-align:center;font-weight:800;color:#b91c1c;">${st}</td>
                  </tr>`;
                })
                .join('')}
            </tbody>
          </table>`;
      }

      const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"/><title>Cartera Pendiente CXC</title>
        <style>@page{size:letter;margin:14mm;}body{font-family:Segoe UI,Arial,sans-serif;color:#0f172a;margin:0;}</style>
        </head><body>
          <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #dc2626;padding-bottom:10px;margin-bottom:14px;">
            <div>
              <div style="font-size:16px;font-weight:900;color:#0f172a;">${escHtml(branding.companyName || 'ERP NEXWAY')}</div>
              <div style="font-size:13px;font-weight:800;color:#b91c1c;margin-top:2px;">REPORTE DE CUENTAS PENDIENTES POR COBRAR (SEPARACIÓN POR CLIENTE)</div>
              <div style="font-size:11px;color:#475569;">Orden: ${orderLabel} · Generado: ${nowStr}</div>
            </div>
            <div style="text-align:right;background:#fef2f2;border:1.5px solid #dc2626;border-radius:8px;padding:8px 12px;">
              <div style="font-size:10px;font-weight:800;color:#991b1b;text-transform:uppercase;">Total Pendiente en Rojo</div>
              <div style="font-size:18px;font-weight:900;font-family:monospace;color:#b91c1c;">$${grandTotal.toFixed(2)}</div>
              <div style="font-size:10px;color:#7f1d1d;">${selectedPendingGroups.length} cliente(s) · ${totalDocs} factura(s)</div>
            </div>
          </div>
          ${bodyHtml}
        </body></html>`;

      printHtmlDocument(html, `Cartera Pendiente CXC - ${new Date().toISOString().slice(0, 10)}`);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error generando PDF', description: err?.message });
    } finally {
      setExportingPendingReport(false);
    }
  };

  const handleExportPendingPortfolioExcel = async () => {
    if (selectedPendingGroups.length === 0) {
      toast({ variant: 'destructive', title: 'Selecciona al menos un cliente', description: 'Marca uno o más clientes con saldo pendiente.' });
      return;
    }
    setExportingPendingReport(true);
    try {
      const XLSX = await import('xlsx');
      const summaryRows = selectedPendingGroups.map((g) => ({
        Cliente: g.clientName,
        Telefono: g.phone || '—',
        'Facturas Pendientes': g.invoices.length,
        'Factura Más Antigua': new Date(g.oldestDateTs).toLocaleDateString('es-SV'),
        'Saldo Vencido (USD)': Number(g.overdueAmount.toFixed(2)),
        'Total Pendiente (USD)': Number(g.totalPending.toFixed(2)),
        Estado: g.overdueAmount > 0 ? 'ROJO - CON MORA' : 'ROJO - PENDIENTE',
      }));

      const detailRows = selectedPendingGroups.flatMap((g) =>
        g.invoices.map((inv: any) => ({
          Cliente: g.clientName,
          Documento: inv.correlative || inv.id?.slice(0, 8),
          'Fecha Emisión': inv.created_at ? new Date(inv.created_at).toLocaleDateString('es-SV') : '—',
          'Fecha Vencimiento': inv.dueDate ? new Date(inv.dueDate).toLocaleDateString('es-SV') : '—',
          'Días Atraso': inv.isOverdue ? inv.daysOverdue : 0,
          'Total Factura (USD)': Number(Number(inv.total || 0).toFixed(2)),
          'Total Abonado (USD)': Number(Number(inv.totalAbonado || 0).toFixed(2)),
          'Saldo Pendiente (USD)': Number(Number(inv.saldoPendiente || 0).toFixed(2)),
          Estado: inv.isOverdue ? 'PENDIENTE VENCIDA (ROJO)' : 'PENDIENTE (ROJO)',
        }))
      );

      const wb = XLSX.utils.book_new();
      const ws1 = XLSX.utils.json_to_sheet(summaryRows);
      const ws2 = XLSX.utils.json_to_sheet(detailRows);
      XLSX.utils.book_append_sheet(wb, ws1, 'Resumen Clientes');
      XLSX.utils.book_append_sheet(wb, ws2, 'Detalle Antigua a Nueva');
      XLSX.writeFile(wb, `CXC_Cartera_Pendiente_${new Date().toISOString().slice(0, 10)}.xlsx`);
      toast({ title: 'Excel de Cartera Pendiente descargado ✓', description: `${detailRows.length} factura(s) exportadas.` });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error exportando Excel', description: err?.message });
    } finally {
      setExportingPendingReport(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Tarjetas de Métricas Resumen */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-card border border-border rounded-2xl p-4 relative overflow-hidden shadow-sm">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Cartera Total CXC</p>
              <h3 className="text-2xl font-black mt-1 text-indigo-600 dark:text-indigo-400">
                ${totalCartera.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </h3>
              <p className="text-[10px] text-muted-foreground mt-1">{processedSales.filter(s => s.saldoPendiente > 0).length} cuentas activas</p>
            </div>
            <div className="p-2.5 bg-indigo-500/10 rounded-xl text-indigo-600 dark:text-indigo-400">
              <DollarSign size={20} />
            </div>
          </div>
          <div className="h-1 bg-indigo-500 w-full absolute bottom-0 left-0" />
        </Card>

        <Card className="bg-card border border-border rounded-2xl p-4 relative overflow-hidden shadow-sm">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Saldos Vencidos</p>
              <h3 className="text-2xl font-black mt-1 text-rose-600 dark:text-rose-400">
                ${totalVencido.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </h3>
              <p className="text-[10px] text-muted-foreground mt-1">{processedSales.filter(s => s.computedStatus === 'VENCIDO').length} en mora</p>
            </div>
            <div className="p-2.5 bg-rose-500/10 rounded-xl text-rose-600 dark:text-rose-400">
              <AlertTriangle size={20} />
            </div>
          </div>
          <div className="h-1 bg-rose-500 w-full absolute bottom-0 left-0" />
        </Card>

        <Card className="bg-card border border-border rounded-2xl p-4 relative overflow-hidden shadow-sm">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Por Vencer (Al Día)</p>
              <h3 className="text-2xl font-black mt-1 text-emerald-600 dark:text-emerald-400">
                ${totalAlDia.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </h3>
              <p className="text-[10px] text-muted-foreground mt-1">Dentro del plazo de crédito</p>
            </div>
            <div className="p-2.5 bg-emerald-500/10 rounded-xl text-emerald-600 dark:text-emerald-400">
              <Clock size={20} />
            </div>
          </div>
          <div className="h-1 bg-emerald-500 w-full absolute bottom-0 left-0" />
        </Card>

        <Card className="bg-card border border-border rounded-2xl p-4 relative overflow-hidden shadow-sm">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Total Recaudado</p>
              <h3 className="text-2xl font-black mt-1 text-blue-600 dark:text-blue-400">
                ${totalRecaudado.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </h3>
              <p className="text-[10px] text-muted-foreground mt-1">Abonos y liquidaciones</p>
            </div>
            <div className="p-2.5 bg-blue-500/10 rounded-xl text-blue-600 dark:text-blue-400">
              <TrendingUp size={20} />
            </div>
          </div>
          <div className="h-1 bg-blue-500 w-full absolute bottom-0 left-0" />
        </Card>
      </div>

      {/* Franja Interactiva de Antigüedad de Saldos (Aging estilo SAP) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {[
          { key: 'ALL', label: 'Toda la Cartera', amount: totalCartera, count: processedSales.filter(s => s.saldoPendiente > 0.01).length, tone: 'border-indigo-500/30 text-indigo-600 dark:text-indigo-400' },
          { key: 'CURRENT', label: 'Al Día (Vigente)', amount: agingSummary.CURRENT.amount, count: agingSummary.CURRENT.count, tone: 'border-emerald-500/30 text-emerald-600 dark:text-emerald-400' },
          { key: '1_30', label: 'Vencido 1–30d', amount: agingSummary['1_30'].amount, count: agingSummary['1_30'].count, tone: 'border-amber-500/30 text-amber-600 dark:text-amber-400' },
          { key: '31_60', label: 'Vencido 31–60d', amount: agingSummary['31_60'].amount, count: agingSummary['31_60'].count, tone: 'border-orange-500/30 text-orange-600 dark:text-orange-400' },
          { key: '61_90', label: 'Vencido 61–90d', amount: agingSummary['61_90'].amount, count: agingSummary['61_90'].count, tone: 'border-rose-500/30 text-rose-600 dark:text-rose-400' },
          { key: '90_PLUS', label: 'Crítico +90d', amount: agingSummary['90_PLUS'].amount, count: agingSummary['90_PLUS'].count, tone: 'border-red-600/40 text-red-600 dark:text-red-400' },
        ].map((bucket) => {
          const active = agingFilter === bucket.key;
          return (
            <button
              key={bucket.key}
              type="button"
              onClick={() => setAgingFilter(bucket.key as any)}
              className={`text-left p-3 rounded-xl border transition-all ${
                active
                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-md'
                  : `bg-card hover:bg-muted/40 ${bucket.tone}`
              }`}
            >
              <div className={`text-[9.5px] font-black uppercase tracking-wider ${active ? 'text-indigo-100' : 'text-muted-foreground'}`}>
                {bucket.label}
              </div>
              <div className={`text-sm font-mono font-black mt-0.5 ${active ? 'text-white' : ''}`}>
                ${bucket.amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
              <div className={`text-[10px] font-semibold ${active ? 'text-indigo-100' : 'text-muted-foreground'}`}>
                {bucket.count} factura(s)
              </div>
            </button>
          );
        })}
      </div>

      {/* Barra de Filtros y Búsqueda */}
      <Card className="border border-border shadow-sm rounded-2xl bg-card overflow-hidden">
        <CardHeader className="bg-muted/30 border-b border-border p-5 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
          <div>
            <CardTitle className="text-base font-black uppercase tracking-tight flex items-center gap-2 text-foreground">
              <FileText className="text-indigo-500" size={18} />
              Cuentas por Cobrar a Clientes (CXC)
            </CardTitle>
            <CardDescription className="text-muted-foreground text-xs">
              Sincronizado con Facturación POS al crédito y Libro Diario. Registra abonos o nuevas cuentas por cobrar.
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
            <div className="relative flex-1 sm:w-60">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Buscar por cliente o DTE..."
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
                <SelectItem value="TODOS">Todos los Estados</SelectItem>
                <SelectItem value="PENDIENTE">Por Vencer (Al Día)</SelectItem>
                <SelectItem value="VENCIDO">Vencidas (En Mora)</SelectItem>
                <SelectItem value="PAGADO">Pagadas Completas</SelectItem>
              </SelectContent>
            </Select>
            <Button
              type="button"
              variant="outline"
              onClick={openPendingReportModal}
              className="h-9 text-xs font-black rounded-xl gap-1.5 border-rose-500/50 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20"
              title="Generar archivo PDF o Excel separado por cliente con cuentas pendientes (de la más antigua a la más nueva, resaltadas en rojo)"
            >
              <AlertTriangle size={14} /> Pendientes PDF / Excel
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => handlePrintCxcStatement('GLOBAL')}
              className="h-9 text-xs font-bold rounded-xl gap-1.5"
              title="Imprimir Estado de Cuenta con Cuadro de Antigüedad de Saldos (30/60/90/120+)"
            >
              <Printer size={14} /> Saldos y Antigüedad
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => handlePrintCxcStatement('DESGLOSADO')}
              className="h-9 text-xs font-bold rounded-xl gap-1.5 border-indigo-400/50 text-indigo-600 dark:text-indigo-300"
              title="Imprimir Auxiliar Cronológico con Saldo Acumulado"
            >
              <FileText size={14} /> Auxiliar Detallado
            </Button>
            <Button
              onClick={() => setIsNewCxcOpen(true)}
              className="h-9 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl gap-1.5 shadow-sm"
            >
              <Plus size={14} /> Nueva Cuenta CXC
            </Button>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {loading ? (
            <div className="flex justify-center p-12"><Loader2 className="animate-spin text-indigo-500" size={32} /></div>
          ) : !selectedClientKey && !showAllPortfolio ? (
            /* PASO 1: BUSCADOR PROMINENTE DE CLIENTE + TARJETAS DE SALDOS ACTIVOS */
            <div className="p-5 sm:p-6 space-y-5">
              <div className="max-w-2xl mx-auto space-y-2 text-center">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 text-[10px] font-black uppercase tracking-wider">
                  Paso 1 · Selecciona o Busca al Cliente
                </span>
                <h4 className="text-sm sm:text-base font-black text-foreground">
                  ¿A qué cliente deseas registrar un abono o consultar su estado de cuenta?
                </h4>
                <div className="relative pt-1">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-indigo-500" />
                  <Input
                    placeholder="Escribe nombre del cliente, teléfono o número DTE (incluye clientes ya liquidados)..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-10 h-11 text-xs sm:text-sm font-semibold bg-background border-indigo-500/30 rounded-xl shadow-sm"
                  />
                </div>
              </div>

              {clientDirectory.length === 0 ? (
                <div className="py-8 text-center space-y-2 border border-dashed border-border rounded-2xl">
                  <p className="text-xs font-bold text-muted-foreground">
                    {searchTerm.trim()
                      ? `No se encontraron clientes con "${searchTerm}".`
                      : 'No hay clientes con saldo pendiente activo en este momento.'}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Si deseas consultar abonos históricos de un cliente ya liquidado, escribe su nombre arriba.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground px-1">
                    <span className="font-bold uppercase tracking-wider">
                      {searchTerm.trim()
                        ? `Resultados encontrados (${clientDirectory.length})`
                        : `Clientes con Saldo Activo (${clientDirectory.length})`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAllPortfolio(true)}
                      className="text-indigo-600 dark:text-indigo-400 font-bold hover:underline"
                    >
                      Ver tabla global completa →
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {clientDirectory.map((client) => (
                      <div
                        key={client.name}
                        onClick={() => {
                          setSelectedClientKey(client.name);
                          setShowPaidForClient(client.pendingCount === 0);
                        }}
                        className="p-4 rounded-2xl border border-border bg-background hover:border-indigo-500/50 hover:bg-indigo-500/[0.03] cursor-pointer transition-all flex items-center justify-between gap-3 shadow-sm"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="font-black text-xs sm:text-sm text-foreground truncate">
                            {client.name}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                            <span>{client.pendingCount} pend.</span>
                            {client.overdueCount > 0 && (
                              <Badge className="bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30 text-[9px] h-4 px-1.5">
                                {client.overdueCount} en mora
                              </Badge>
                            )}
                            {client.pendingCount === 0 && client.paidCount > 0 && (
                              <Badge className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 text-[9px] h-4 px-1.5">
                                Liquidado ({client.paidCount})
                              </Badge>
                            )}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className={`font-mono font-black text-sm ${client.pendingBalance > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600'}`}>
                            ${client.pendingBalance.toFixed(2)}
                          </div>
                          <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
                            Ver cuenta →
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-0">
              {/* Barra superior del Expediente del Cliente (Paso 2) o Vista Global */}
              <div className="px-4 py-3 bg-indigo-500/[0.06] border-b border-border flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSelectedClientKey(null);
                      setShowAllPortfolio(false);
                      setShowPaidForClient(false);
                    }}
                    className="h-8 text-xs font-bold rounded-xl"
                  >
                    ← Buscar otro cliente
                  </Button>
                  {activeClientSummary ? (
                    <div className="text-xs">
                      <span className="font-black text-foreground">{activeClientSummary.displayName}</span>
                      <span className="text-muted-foreground ml-2">
                        Saldo pendiente:{' '}
                        <strong className="font-mono text-rose-600 dark:text-rose-400">
                          ${activeClientSummary.pendingBalance.toFixed(2)}
                        </strong>
                      </span>
                    </div>
                  ) : (
                    <span className="text-xs font-bold text-muted-foreground">Vista global de cartera</span>
                  )}
                </div>

                {activeClientSummary && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {activeClientSummary.pendingCount > 0 && (
                      <Button
                        type="button"
                        size="sm"
                        onClick={openMultiPayModal}
                        className="h-8 px-3.5 text-[11px] font-black rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5 shadow-sm"
                      >
                        <Layers size={13} /> Cobrar Varias Facturas (Recibo Oficial)
                      </Button>
                    )}
                    {activeClientSummary.paidCount > 0 && (
                      <Button
                        type="button"
                        variant={showPaidForClient ? 'default' : 'outline'}
                        size="sm"
                        onClick={() => setShowPaidForClient((v) => !v)}
                        className="h-8 text-[11px] font-bold rounded-xl"
                      >
                        {showPaidForClient
                          ? `Ocultar ya pagadas (${activeClientSummary.paidCount})`
                          : `Ver abonos / facturas pagadas (${activeClientSummary.paidCount})`}
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handlePrintCxcStatement('DESGLOSADO', activeClientSummary.displayName)}
                      className="h-8 text-[11px] font-bold rounded-xl gap-1"
                    >
                      <Printer size={12} /> Estado de Cuenta
                    </Button>
                  </div>
                )}
              </div>

              {/* Panel de Seguimiento de Cobranza (Nivel de Mora + Promesa de Pago + Recibos Emitidos) */}
              {activeClientSummary && (
                <div className="px-4 py-3 bg-muted/20 border-b border-border grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
                  <div className="lg:col-span-7 flex flex-wrap items-center gap-2">
                    <Badge
                      className={`text-[10px] font-black border-0 px-2.5 h-6 ${
                        activeClientSummary.delinquencyLevel === 'AL_DIA'
                          ? 'bg-emerald-600 text-white'
                          : activeClientSummary.delinquencyLevel === 'NIVEL_1'
                          ? 'bg-amber-500 text-white'
                          : activeClientSummary.delinquencyLevel === 'NIVEL_2'
                          ? 'bg-orange-600 text-white'
                          : 'bg-rose-600 text-white'
                      }`}
                    >
                      {activeClientSummary.delinquencyLevel === 'AL_DIA'
                        ? 'Al Día'
                        : activeClientSummary.delinquencyLevel === 'NIVEL_1'
                        ? `Nivel 1 · Recordatorio (${activeClientSummary.maxDaysOverdue}d)`
                        : activeClientSummary.delinquencyLevel === 'NIVEL_2'
                        ? `Nivel 2 · Aviso Firme (${activeClientSummary.maxDaysOverdue}d)`
                        : `Nivel 3 · Riesgo / Bloqueo (${activeClientSummary.maxDaysOverdue}d)`}
                    </Badge>
                    <Input
                      type="date"
                      value={promiseDateInput}
                      onChange={(e) => setPromiseDateInput(e.target.value)}
                      className="h-8 w-36 text-xs rounded-lg bg-background"
                      title="Fecha de promesa de pago"
                    />
                    <Input
                      placeholder="Nota de cobranza / promesa de pago..."
                      value={promiseNoteInput}
                      onChange={(e) => setPromiseNoteInput(e.target.value)}
                      className="h-8 flex-1 min-w-[180px] text-xs rounded-lg bg-background"
                    />
                    <Button
                      type="button"
                      size="sm"
                      disabled={savingPromise}
                      onClick={handleSavePromise}
                      className="h-8 px-3 text-[11px] font-bold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white"
                    >
                      {savingPromise ? <Loader2 size={12} className="animate-spin" /> : 'Guardar Promesa'}
                    </Button>
                    {activeClientSummary.followUp && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={handleClearPromise}
                        className="h-8 px-2 text-[10px] font-bold text-muted-foreground"
                      >
                        Limpiar
                      </Button>
                    )}
                  </div>

                  <div className="lg:col-span-5 flex flex-wrap items-center justify-start lg:justify-end gap-1.5">
                    <span className="text-[10px] font-black uppercase text-muted-foreground">
                      Recibos Oficiales ({activeClientSummary.clientReceipts.length}):
                    </span>
                    {activeClientSummary.clientReceipts.slice(0, 3).map((rec) => (
                      <Button
                        key={rec.id}
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handlePrintTreasuryReceipt(rec)}
                        className="h-7 px-2 text-[10px] font-mono font-bold rounded-lg gap-1 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                        title={`Reimprimir ${rec.correlative} ($${rec.totalAmount.toFixed(2)})`}
                      >
                        <Receipt size={11} /> {rec.correlative} (${rec.totalAmount.toFixed(2)})
                      </Button>
                    ))}
                  </div>
                </div>
              )}

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 border-b border-border">
                  <tr className="text-left text-muted-foreground">
                    <th className="p-4 font-bold text-[10px] uppercase">DTE / Comprobante</th>
                    <th className="p-4 font-bold text-[10px] uppercase">Cliente</th>
                    <th className="p-4 font-bold text-[10px] uppercase">Emisión / Vencimiento</th>
                    <th className="p-4 font-bold text-[10px] uppercase text-right">Total ($)</th>
                    <th className="p-4 font-bold text-[10px] uppercase text-right">Abonos ($)</th>
                    <th className="p-4 font-bold text-[10px] uppercase text-right">Saldo Pendiente</th>
                    <th className="p-4 font-bold text-[10px] uppercase text-center">Estado</th>
                    <th className="p-4 font-bold text-[10px] uppercase text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSales.map(s => (
                    <tr key={s.id} className="border-b border-border/60 hover:bg-muted/30 transition-colors">
                      <td className="p-4 font-bold text-indigo-600 dark:text-indigo-400 font-mono text-xs">
                        {s.correlative || 'SIN-NÚMERO'}
                        <div className="text-[10px] text-muted-foreground font-sans font-normal">{s.doc_type || 'Crédito'}</div>
                      </td>
                      <td className="p-4 font-semibold text-foreground text-xs">
                        {s.customer_name || s.customers?.name || 'Cliente Comercial'}
                        {s.customers?.phone && (
                          <div className="text-[10px] text-muted-foreground flex items-center gap-1 mt-0.5">
                            📱 {s.customers.phone}
                          </div>
                        )}
                        {(() => {
                          const dossier = s.customer_id ? creditDossiersMap[s.customer_id] : undefined;
                          if (!dossier || !dossier.guaranteeType || dossier.guaranteeType === 'NINGUNA') return null;
                          return (
                            <button
                              type="button"
                              onClick={async () => {
                                const custObj = customersList.find((c: any) => c.id === s.customer_id) || s.customers || {};
                                const branding = await loadPrintBranding('billing');
                                const html = buildCreditApplicationContractHtml({
                                  branding,
                                  customer: {
                                    name: s.customer_name || custObj.name || 'Cliente',
                                    commercial_name: custObj.commercial_name,
                                    nit: custObj.nit,
                                    nrc: custObj.nrc,
                                    giro: custObj.giro,
                                    phone: custObj.phone,
                                    email: custObj.email,
                                    address: custObj.address,
                                    credit_limit: Number(custObj.credit_limit || 0),
                                    credit_days: Number(custObj.credit_days || s.creditDays || 30),
                                  },
                                  dossier,
                                });
                                printHtmlDocument(html, `Expediente_Credito_${(s.customer_name || 'Cliente').replace(/\s+/g, '_')}`);
                              }}
                              title={dossier.guaranteeDetail || 'Clic para ver/imprimir expediente de garantía'}
                              className="inline-flex items-center gap-1 mt-1 px-1.5 py-0.5 rounded-md bg-indigo-500/10 border border-indigo-500/30 text-[9.5px] font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/20"
                            >
                              🛡️ {GUARANTEE_TYPE_LABELS[dossier.guaranteeType]}
                            </button>
                          );
                        })()}
                      </td>
                      <td className="p-4 text-xs">
                        <div className="text-muted-foreground flex items-center gap-1">
                          <Calendar size={12} /> {new Date(s.created_at).toLocaleDateString('es-SV')}
                        </div>
                        <div className={`font-bold flex items-center gap-1 mt-0.5 ${s.computedStatus === 'VENCIDO' ? 'text-rose-500' : 'text-muted-foreground'}`}>
                          <Clock size={12} /> Vence: {s.dueDate.toLocaleDateString('es-SV')} ({s.creditDays}d)
                        </div>
                        {s.saldoPendiente > 0.01 && (() => {
                          const daysLeft = Math.ceil((s.dueDate.getTime() - Date.now()) / (24 * 60 * 60 * 1000));
                          return (
                            <span
                              className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-black border ${
                                daysLeft < 0
                                  ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/35'
                                  : daysLeft <= 7
                                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35'
                                  : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35'
                              }`}
                            >
                              {daysLeft < 0
                                ? `Vencida hace ${Math.abs(daysLeft)} día(s)`
                                : daysLeft === 0
                                ? 'Vence HOY'
                                : `Faltan ${daysLeft} día(s)`}
                            </span>
                          );
                        })()}
                      </td>
                      <td className="p-4 text-right font-mono font-bold text-foreground text-xs">
                        ${(parseFloat(s.total) || 0).toFixed(2)}
                      </td>
                      <td className="p-4 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400 text-xs">
                        ${s.totalAbonado.toFixed(2)}
                      </td>
                      <td className="p-4 text-right font-mono font-black text-rose-600 dark:text-rose-400 text-xs">
                        ${s.saldoPendiente.toFixed(2)}
                      </td>
                      <td className="p-4 text-center">
                        {s.computedStatus === 'PAGADO' && (
                          <Badge className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 font-bold text-[10px]">
                            <CheckCircle2 size={11} className="mr-1" /> PAGADO
                          </Badge>
                        )}
                        {s.computedStatus === 'VENCIDO' && (
                          <Badge className="bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30 font-bold text-[10px]">
                            <AlertTriangle size={11} className="mr-1" /> VENCIDO
                          </Badge>
                        )}
                        {s.computedStatus === 'PENDIENTE' && (
                          <Badge className="bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30 font-bold text-[10px]">
                            <Clock size={11} className="mr-1" /> PENDIENTE
                          </Badge>
                        )}
                      </td>
                      <td className="p-4 text-right">
                        <div className="flex justify-end gap-1.5">
                          {s.saldoPendiente > 0.01 && (
                            <Button
                              size="sm"
                              onClick={() => handleOpenAbonoModal(s)}
                              className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs h-8 rounded-xl"
                            >
                              <PlusCircle size={13} className="mr-1" /> Abonar
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handlePrintCxcStatement('GLOBAL', s.customer_name || s.customers?.name)}
                            className="h-8 text-xs font-bold rounded-xl"
                            title="Estado de Cuenta (Saldos y Antigüedad) de este cliente"
                          >
                            <Printer size={13} />
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handlePrintCxcStatement('DESGLOSADO', s.customer_name || s.customers?.name)}
                            className="h-8 text-xs font-bold rounded-xl border-indigo-400/50 text-indigo-600 dark:text-indigo-300"
                            title="Auxiliar Detallado (Saldo Acumulado) de este cliente"
                          >
                            <FileText size={13} />
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => { setHistorySale(s); setIsHistoryModalOpen(true); }}
                            className="h-8 text-xs font-bold rounded-xl"
                            title="Historial de Abonos"
                          >
                            <History size={13} />
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleOpenEmailStatement(s.customer_name || s.customers?.name || 'Cliente')}
                            className="h-8 text-xs font-bold text-sky-600 border-sky-500/30 hover:bg-sky-500/10 rounded-xl"
                            title="Enviar Estado de Cuenta por Correo (Gmail)"
                          >
                            <Mail size={13} />
                          </Button>
                          {s.saldoPendiente > 0.01 && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => sendWhatsappReminder(s)}
                              className="h-8 text-xs font-bold text-emerald-600 border-emerald-500/30 hover:bg-emerald-500/10 rounded-xl"
                              title="Enviar Estado de Cuenta y Cobro por WhatsApp"
                            >
                              <MessageCircle size={13} />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}

                  {filteredSales.length === 0 && (
                    <tr>
                      <td colSpan={8} className="text-center p-12 text-muted-foreground">
                        <div className="max-w-md mx-auto space-y-3">
                          <FileText className="mx-auto text-muted-foreground/40" size={32} />
                          <p className="text-xs font-semibold">
                            No hay cuentas por cobrar registradas en la categoría seleccionada.
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            Las facturas emitidas con forma de pago <strong>Crédito</strong> en Facturación POS aparecen aquí automáticamente, o puedes registrar un saldo por cobrar manualmente.
                          </p>
                          <Button
                            size="sm"
                            onClick={() => setIsNewCxcOpen(true)}
                            className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl"
                          >
                            <Plus size={14} className="mr-1" /> Registrar Primera Cuenta por Cobrar
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Modal para Registrar Nueva Cuenta por Cobrar */}
      <Dialog open={isNewCxcOpen} onOpenChange={setIsNewCxcOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <PlusCircle className="text-indigo-500" size={18} />
              Registrar Cuenta por Cobrar (CXC)
            </DialogTitle>
            <DialogDescription className="text-xs">
              Registra una factura al crédito o saldo inicial pendiente de cobro de un cliente.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateManualCxc} className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold">Seleccionar Cliente del Directorio</Label>
              <Select
                value={newCxcCustomerId}
                onValueChange={(val) => {
                  setNewCxcCustomerId(val);
                  const found = customersList.find(c => c.id === val);
                  if (found) {
                    setNewCxcCustomerName(found.name);
                    if (found.credit_days) setNewCxcDays(String(found.credit_days));
                  }
                }}
              >
                <SelectTrigger className="rounded-xl text-xs h-9">
                  <SelectValue placeholder="Seleccionar cliente..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">-- Escribir Nombre Manualmente --</SelectItem>
                  {customersList.map(c => (
                    <SelectItem key={c.id} value={c.id} className="text-xs">
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {newCxcCustomerId === 'none' && (
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Nombre / Razón Social del Cliente *</Label>
                <Input
                  value={newCxcCustomerName}
                  onChange={e => setNewCxcCustomerName(e.target.value)}
                  placeholder="Ej. Constructora del Valle S.A. de C.V."
                  className="rounded-xl text-xs h-9"
                  required
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Tipo Documento</Label>
                <Select value={newCxcDocType} onValueChange={setNewCxcDocType}>
                  <SelectTrigger className="rounded-xl text-xs h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CCF">Crédito Fiscal (CCF)</SelectItem>
                    <SelectItem value="CF">Factura Consumidor (CF)</SelectItem>
                    <SelectItem value="PAGARE">Pagaré / Saldo Inicial</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">N° DTE / Comprobante</Label>
                <Input
                  value={newCxcCorrelative}
                  onChange={e => setNewCxcCorrelative(e.target.value)}
                  placeholder="Auto si se deja vacío"
                  className="rounded-xl text-xs h-9 font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Monto Total a Cobrar ($) *</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={newCxcTotal}
                  onChange={e => setNewCxcTotal(e.target.value)}
                  placeholder="0.00"
                  className="rounded-xl text-xs h-9 font-bold"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Plazo de Crédito (Días)</Label>
                <Input
                  type="number"
                  value={newCxcDays}
                  onChange={e => setNewCxcDays(e.target.value)}
                  placeholder="30"
                  className="rounded-xl text-xs h-9"
                />
              </div>
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setIsNewCxcOpen(false)} className="rounded-xl text-xs">
                Cancelar
              </Button>
              <Button type="submit" disabled={isSavingNewCxc} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs">
                {isSavingNewCxc ? <Loader2 className="animate-spin mr-1.5" size={14} /> : null}
                Guardar Cuenta CXC
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal para Registrar Abono */}
      <Dialog open={isAbonoModalOpen} onOpenChange={setIsAbonoModalOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <DollarSign className="text-indigo-500" size={18} />
              Registrar Abono a Cuenta por Cobrar
            </DialogTitle>
            <DialogDescription className="text-xs">
              Comprobante: <strong className="text-foreground">{selectedSale?.correlative}</strong> — Saldo Pendiente:{' '}
              <strong className="text-rose-500">${selectedSale?.saldoPendiente.toFixed(2)}</strong>
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold">Monto a Abonar ($)</Label>
              <Input
                type="number"
                step="0.01"
                placeholder="0.00"
                value={abonoAmount}
                onChange={e => setAbonoAmount(e.target.value)}
                className="font-mono font-bold text-base h-11 rounded-xl"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Método de Pago</Label>
                <Select value={abonoMethod} onValueChange={setAbonoMethod}>
                  <SelectTrigger className="rounded-xl text-xs h-10">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Efectivo">Efectivo</SelectItem>
                    <SelectItem value="Transferencia">Transferencia Bancaria</SelectItem>
                    <SelectItem value="Cheque">Cheque</SelectItem>
                    <SelectItem value="Tarjeta">Tarjeta POS</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold">N° Referencia /Recibo</Label>
                <Input
                  placeholder="Ej. TRF-99412"
                  value={abonoRef}
                  onChange={e => setAbonoRef(e.target.value)}
                  className="text-xs h-10 rounded-xl"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold">Observaciones</Label>
              <Input
                placeholder="Nota opcional del abono..."
                value={abonoNotes}
                onChange={e => setAbonoNotes(e.target.value)}
                className="text-xs h-10 rounded-xl"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setIsAbonoModalOpen(false)} className="rounded-xl text-xs">
              Cancelar
            </Button>
            <Button onClick={handleSaveAbono} disabled={isSavingAbono} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs">
              {isSavingAbono ? <Loader2 className="animate-spin mr-1.5" size={14} /> : null}
              Confirmar Abono
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Historial de Abonos */}
      <Dialog open={isHistoryModalOpen} onOpenChange={setIsHistoryModalOpen}>
        <DialogContent className="sm:max-w-lg rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <History className="text-indigo-500" size={18} />
              Historial de Abonos — {historySale?.correlative}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Desglose de pagos aplicados a esta cuenta por cobrar.
            </DialogDescription>
          </DialogHeader>

          <div className="py-2">
            {(paymentsMap[historySale?.id] || []).length === 0 ? (
              <p className="text-center text-xs text-muted-foreground py-6">
                No se han registrado abonos para este documento todavía.
              </p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {(paymentsMap[historySale?.id] || []).map((ab: any) => (
                  <div key={ab.id} className="p-3 rounded-xl border border-border flex justify-between items-center gap-3 bg-muted/30">
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-xs text-emerald-600 dark:text-emerald-400">
                        +${parseFloat(ab.amount).toFixed(2)} ({ab.payment_method || ab.method || 'Efectivo'})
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
                      onClick={() => handlePrintAbonoHistoryItem(ab)}
                      className="h-8 px-2.5 rounded-lg text-[11px] font-bold gap-1 shrink-0 border-indigo-500/35 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10"
                      title="Imprimir comprobante de este abono"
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

      {/* Modal Enviar Estado de Cuenta por Correo */}
      <Dialog open={emailModalOpen} onOpenChange={setEmailModalOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <Mail className="text-sky-500" size={18} />
              Enviar Estado de Cuenta por Correo
            </DialogTitle>
            <DialogDescription className="text-xs">
              Cliente: <strong>{emailTargetCustomer}</strong>. Se enviará el formato ejecutivo HTML por Gmail (o correo local).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label className="text-xs font-bold">Correo electrónico del cliente</Label>
              <Input
                type="email"
                value={emailTargetAddress}
                onChange={(e) => setEmailTargetAddress(e.target.value)}
                placeholder="cliente@empresa.com"
                className="h-9 text-xs rounded-xl"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-bold">Formato del Estado de Cuenta</Label>
              <Select value={emailStatementMode} onValueChange={(v: 'GLOBAL' | 'DESGLOSADO') => setEmailStatementMode(v)}>
                <SelectTrigger className="h-9 text-xs rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="GLOBAL">Saldos Pendientes y Antigüedad (30/60/90/120+)</SelectItem>
                  <SelectItem value="DESGLOSADO">Auxiliar Detallado (Saldo Acumulado + Abonos)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setEmailModalOpen(false)} className="rounded-xl text-xs">
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={sendingEmailStatement}
              onClick={handleConfirmSendEmailStatement}
              className="rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5"
            >
              {sendingEmailStatement ? <Loader2 size={13} className="animate-spin" /> : <Mail size={13} />}
              Enviar Ahora
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Profesional de Cobro Multi-Factura (FIFO o Selección Manual + Recibo Oficial REC) */}
      <Dialog open={isMultiPayOpen} onOpenChange={setIsMultiPayOpen}>
        <DialogContent className="max-w-2xl rounded-2xl border border-border bg-card">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <Layers size={18} className="text-emerald-600" />
              Cobro Multi-Factura y Recibo Oficial (CXC)
            </DialogTitle>
            <DialogDescription className="text-xs">
              Cliente: <strong>{activeClientSummary?.displayName}</strong> · Saldo total pendiente:{' '}
              <strong className="font-mono text-rose-600">${Number(activeClientSummary?.pendingBalance || 0).toFixed(2)}</strong>
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-1 max-h-[68vh] overflow-y-auto pr-1">
            {/* Selector de Modo: FIFO automático vs Selección Manual */}
            <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-muted/50 border border-border">
              <button
                type="button"
                onClick={() => setMultiPayMode('FIFO')}
                className={`py-2 px-3 rounded-lg text-xs font-bold transition-all ${
                  multiPayMode === 'FIFO' ? 'bg-indigo-600 text-white shadow-sm' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                1. Automático FIFO (Más antigua → Nueva)
              </button>
              <button
                type="button"
                onClick={() => setMultiPayMode('MANUAL')}
                className={`py-2 px-3 rounded-lg text-xs font-bold transition-all ${
                  multiPayMode === 'MANUAL' ? 'bg-indigo-600 text-white shadow-sm' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                2. Selección Manual (Checkboxes)
              </button>
            </div>

            {multiPayMode === 'FIFO' ? (
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Monto Recibido del Cliente ($)</Label>
                <div className="flex gap-2">
                  <Input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={multiPayAmount}
                    onChange={(e) => setMultiPayAmount(e.target.value)}
                    className="h-11 text-lg font-mono font-black text-emerald-600 rounded-xl"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setMultiPayAmount(Number(activeClientSummary?.pendingBalance || 0).toFixed(2))}
                    className="h-11 text-xs font-bold rounded-xl shrink-0"
                  >
                    Liquidar Todo
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Marca las facturas a liquidar en este Recibo:</Label>
                <div className="border border-border rounded-xl divide-y divide-border max-h-44 overflow-y-auto">
                  {(activeClientSummary?.openInvoices || []).map((inv: any) => {
                    const checked = multiPaySelectedIds.includes(inv.id);
                    return (
                      <label
                        key={inv.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-muted/30 cursor-pointer"
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              if (e.target.checked) setMultiPaySelectedIds((p) => [...p, inv.id]);
                              else setMultiPaySelectedIds((p) => p.filter((id) => id !== inv.id));
                            }}
                            className="h-4 w-4 rounded"
                          />
                          <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">{inv.correlative}</span>
                          <span className="text-[10px] text-muted-foreground">
                            {new Date(inv.created_at).toLocaleDateString('es-SV')}
                          </span>
                        </div>
                        <span className="font-mono font-black">${Number(inv.saldoPendiente).toFixed(2)}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Método, Banco y Referencia */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-[11px] font-bold uppercase text-muted-foreground">Forma de Pago</Label>
                <Select value={multiPayMethod} onValueChange={setMultiPayMethod}>
                  <SelectTrigger className="h-9 text-xs rounded-xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Transferencia">Transferencia Bancaria</SelectItem>
                    <SelectItem value="Cheque">Cheque</SelectItem>
                    <SelectItem value="Efectivo">Efectivo (Caja)</SelectItem>
                    <SelectItem value="Tarjeta">Tarjeta POS</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] font-bold uppercase text-muted-foreground">Cuenta Destino</Label>
                <Select value={multiPayBankId} onValueChange={setMultiPayBankId}>
                  <SelectTrigger className="h-9 text-xs rounded-xl">
                    <SelectValue placeholder="Caja / Banco..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Caja General / Sin asignar</SelectItem>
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
                  placeholder="Ej. TRF-99812..."
                  value={multiPayRef}
                  onChange={(e) => setMultiPayRef(e.target.value)}
                  className="h-9 text-xs rounded-xl"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-[11px] font-bold uppercase text-muted-foreground">Concepto / Observación (Opcional)</Label>
              <Input
                placeholder="Ej. Pago quincenal por transferencia..."
                value={multiPayNotes}
                onChange={(e) => setMultiPayNotes(e.target.value)}
                className="h-9 text-xs rounded-xl"
              />
            </div>

            {/* Vista Previa de Aplicación Exacta */}
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/[0.04] overflow-hidden">
              <div className="px-3.5 py-2 bg-emerald-500/10 border-b border-emerald-500/20 flex items-center justify-between text-xs font-black text-emerald-700 dark:text-emerald-300">
                <span>Vista Previa de Distribución ({multiPayAllocationPreview.length} factura(s))</span>
                <span className="font-mono">
                  Total a Recibir: $
                  {multiPayAllocationPreview.reduce((s, d) => s + d.appliedAmount, 0).toFixed(2)}
                </span>
              </div>
              <div className="divide-y divide-border/60 max-h-40 overflow-y-auto">
                {multiPayAllocationPreview.map((d) => (
                  <div key={d.docId} className="px-3.5 py-2 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-mono font-bold text-foreground">{d.docLabel}</span>
                      <span className="text-[10px] text-muted-foreground ml-2">
                        Antes: ${d.previousBalance.toFixed(2)} ➔ Nuevo: ${d.newBalance.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-black text-emerald-600">+${d.appliedAmount.toFixed(2)}</span>
                      <Badge className={`text-[9px] border-0 ${d.statusAfter === 'PAGADO' ? 'bg-emerald-600 text-white' : 'bg-amber-500 text-white'}`}>
                        {d.statusAfter === 'PAGADO' ? 'LIQUIDADA' : 'PARCIAL'}
                      </Badge>
                    </div>
                  </div>
                ))}
                {multiPayAllocationPreview.length === 0 && (
                  <div className="p-4 text-center text-xs text-muted-foreground">
                    Ingresa un monto mayor a $0.00 o selecciona facturas arriba.
                  </div>
                )}
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setIsMultiPayOpen(false)} className="rounded-xl text-xs">
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isSavingMultiPay || multiPayAllocationPreview.length === 0}
              onClick={handleExecuteMultiPay}
              className="rounded-xl text-xs font-black bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
            >
              {isSavingMultiPay ? <Loader2 size={13} className="animate-spin" /> : <Receipt size={13} />}
              Aplicar Cobro y Emitir Recibo Oficial
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: REPORTE DE CARTERA PENDIENTE (PDF / EXCEL, MÁS ANTIGUA A MÁS NUEVA, EN ROJO) */}
      <Dialog open={isPendingReportOpen} onOpenChange={setIsPendingReportOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] flex flex-col p-0 overflow-hidden rounded-2xl">
          <DialogHeader className="px-5 py-4 border-b border-rose-500/25 bg-rose-500/[0.06] shrink-0">
            <DialogTitle className="text-base font-black text-rose-700 dark:text-rose-400 flex items-center gap-2">
              <AlertTriangle size={18} />
              Separación de Cuentas Pendientes (PDF / Excel)
            </DialogTitle>
            <DialogDescription className="text-xs">
              Selecciona los clientes con saldo pendiente. Todas las cuentas pendientes aparecen resaltadas en rojo y ordenadas cronológicamente.
            </DialogDescription>
          </DialogHeader>

          <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
            {/* Controles de Orden y Separación */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border">
              <div className="flex flex-wrap items-center gap-2">
                <Select value={pendingReportOrder} onValueChange={(v: any) => setPendingReportOrder(v)}>
                  <SelectTrigger className="h-8 w-52 text-xs font-bold rounded-xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="OLDEST_FIRST">Más antigua → Más nueva</SelectItem>
                    <SelectItem value="NEWEST_FIRST">Más nueva → Más antigua</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={pendingReportGrouping} onValueChange={(v: any) => setPendingReportGrouping(v)}>
                  <SelectTrigger className="h-8 w-48 text-xs font-bold rounded-xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="BY_CLIENT">Separado por cliente</SelectItem>
                    <SelectItem value="CHRONOLOGICAL">Listado global cronológico</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setPendingReportSelectedClients(pendingClientsPortfolio.map((g) => g.clientKey))}
                  className="font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  Marcar todos
                </button>
                <span className="text-muted-foreground">·</span>
                <button
                  type="button"
                  onClick={() => setPendingReportSelectedClients([])}
                  className="font-bold text-muted-foreground hover:text-foreground hover:underline"
                >
                  Desmarcar
                </button>
              </div>
            </div>

            {pendingClientsPortfolio.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted-foreground">
                No hay cuentas pendientes por cobrar en este momento.
              </div>
            ) : (
              <div className="space-y-3">
                {pendingClientsPortfolio.map((group) => {
                  const checked = pendingReportSelectedClients.includes(group.clientKey);
                  return (
                    <div
                      key={group.clientKey}
                      className={`rounded-xl border transition-all overflow-hidden ${
                        checked
                          ? 'border-rose-500/50 bg-rose-500/[0.05]'
                          : 'border-border bg-muted/20 opacity-65'
                      }`}
                    >
                      <label className="px-3.5 py-2.5 flex items-center justify-between gap-2 cursor-pointer border-b border-rose-500/20">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setPendingReportSelectedClients((prev) => [...prev, group.clientKey]);
                              } else {
                                setPendingReportSelectedClients((prev) => prev.filter((k) => k !== group.clientKey));
                              }
                            }}
                            className="h-4 w-4 accent-rose-600 rounded"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-black text-foreground truncate">{group.clientName}</p>
                            <p className="text-[10px] text-rose-600 dark:text-rose-400 font-bold">
                              {group.invoices.length} factura(s) pendiente(s) · Desde{' '}
                              {new Date(group.oldestDateTs).toLocaleDateString('es-SV')}
                            </p>
                          </div>
                        </div>
                        <Badge className="bg-rose-600 text-white border-0 font-mono text-xs font-black shrink-0">
                          ${group.totalPending.toFixed(2)}
                        </Badge>
                      </label>
                      {checked && (
                        <div className="divide-y divide-rose-500/15 px-3.5 py-1">
                          {group.invoices.map((inv: any) => (
                            <div key={inv.id} className="py-1.5 flex items-center justify-between gap-2 text-[11px]">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="font-mono font-bold text-rose-700 dark:text-rose-300">
                                  {inv.correlative || inv.id?.slice(0, 8)}
                                </span>
                                <span className="text-muted-foreground">
                                  {inv.created_at ? new Date(inv.created_at).toLocaleDateString('es-SV') : '—'}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="font-mono font-black text-rose-600 dark:text-rose-400">
                                  ${Number(inv.saldoPendiente || 0).toFixed(2)}
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-rose-600/15 text-rose-600 dark:text-rose-400 text-[9.5px] font-black uppercase">
                                  {inv.isOverdue ? `Vencida ${inv.daysOverdue}d` : 'Pendiente'}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <DialogFooter className="px-5 py-3 border-t border-border bg-muted/20 shrink-0 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-black text-rose-600 dark:text-rose-400 font-mono">
              Total seleccionado: $
              {selectedPendingGroups.reduce((s, g) => s + g.totalPending, 0).toFixed(2)} ({selectedPendingGroups.length} clientes)
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={exportingPendingReport || selectedPendingGroups.length === 0}
                onClick={handleExportPendingPortfolioExcel}
                className="h-9 rounded-xl text-xs font-bold gap-1.5 border-emerald-500/40 text-emerald-600 dark:text-emerald-400"
              >
                <FileSpreadsheet size={14} /> Descargar Excel
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={exportingPendingReport || selectedPendingGroups.length === 0}
                onClick={handleExportPendingPortfolioPdf}
                className="h-9 rounded-xl text-xs font-black gap-1.5 bg-rose-600 hover:bg-rose-700 text-white"
              >
                {exportingPendingReport ? <Loader2 size={13} className="animate-spin" /> : <Printer size={14} />}
                Generar PDF en Rojo
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
