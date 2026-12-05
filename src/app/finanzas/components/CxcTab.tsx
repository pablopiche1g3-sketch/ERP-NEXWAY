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
  Mail
} from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import {
  buildAccountStatementHtml,
  loadPrintBranding,
  printHtmlDocument
} from '@/lib/print-engine';
import {
  openWhatsappStatement,
  sendEmailAccountStatement
} from '@/lib/statement-delivery';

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

  const loadData = async () => {
    setLoading(true);
    try {
      const [salesRes, custRes, journalRes, cfgRes] = await Promise.all([
        supabase
          .from('sales')
          .select('*, customers(name, phone, email, credit_limit, credit_days)')
          .order('created_at', { ascending: false }),
        supabase.from('customers').select('*').order('name'),
        supabase.from('journal').select('*').order('created_at', { ascending: false }),
        supabase
          .from('system_config')
          .select('key, value')
          .in('key', ['cxc_payments_registry', 'cxc_manual_records'])
      ]);

      if (custRes.data) setCustomersList(custRes.data);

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
    const isOverdue = saldoPendiente > 0.01 && new Date() > dueDate;
    const isPaid = saldoPendiente <= 0.01;

    let computedStatus: 'PAGADO' | 'VENCIDO' | 'PENDIENTE' = 'PENDIENTE';
    if (isPaid) computedStatus = 'PAGADO';
    else if (isOverdue) computedStatus = 'VENCIDO';

    return {
      ...s,
      creditDays,
      totalAbonado,
      saldoPendiente,
      dueDate,
      computedStatus
    };
  });

  const filteredSales = processedSales.filter(s => {
    const cName = (s.customer_name || s.customers?.name || 'Cliente Comercial').trim();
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
        name: string;
        phone: string;
        pendingCount: number;
        paidCount: number;
        overdueCount: number;
        pendingBalance: number;
        totalAbonado: number;
      }
    >();

    processedSales.forEach((s) => {
      const rawName = (s.customer_name || s.customers?.name || 'Cliente Comercial').trim();
      const key = rawName.toLowerCase();
      const existing = map.get(key) || {
        name: rawName,
        phone: s.customers?.phone || '',
        pendingCount: 0,
        paidCount: 0,
        overdueCount: 0,
        pendingBalance: 0,
        totalAbonado: 0,
      };
      if (s.saldoPendiente > 0.01) {
        existing.pendingCount += 1;
        existing.pendingBalance += s.saldoPendiente;
        if (s.computedStatus === 'VENCIDO') existing.overdueCount += 1;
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
        if (!q) return c.pendingCount > 0; // Sin búsqueda: solo clientes con saldo activo (sin ensuciar con ya pagados)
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
  }, [processedSales, searchTerm]);

  const activeClientSummary = React.useMemo(() => {
    if (!selectedClientKey) return null;
    const salesOfClient = processedSales.filter(
      (s) => (s.customer_name || s.customers?.name || 'Cliente Comercial').trim().toLowerCase() === selectedClientKey.toLowerCase()
    );
    const displayName =
      salesOfClient[0]?.customer_name || salesOfClient[0]?.customers?.name || selectedClientKey;
    const pendingBalance = salesOfClient.reduce((sum, s) => sum + s.saldoPendiente, 0);
    const paidCount = salesOfClient.filter((s) => s.computedStatus === 'PAGADO').length;
    const pendingCount = salesOfClient.filter((s) => s.saldoPendiente > 0.01).length;
    return { displayName, pendingBalance, paidCount, pendingCount };
  }, [processedSales, selectedClientKey]);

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
      // 1. Registrar en public.journal para sincronización contable y con Facturación POS
      const { data: insertedJournal } = await supabase
        .from('journal')
        .insert({
          description: `Abono a Crédito [${selectedSale.correlative}] - Cliente: ${custName} (${abonoMethod}${abonoRef ? ` Ref: ${abonoRef}` : ''})`,
          type: 'Ingreso',
          amount: val
        })
        .select('id')
        .maybeSingle();

      // 2. Guardar detalle completo en system_config (cxc_payments_registry)
      const { data: regRow } = await supabase
        .from('system_config')
        .select('value')
        .eq('key', 'cxc_payments_registry')
        .maybeSingle();

      const existingPayments: any[] = Array.isArray(regRow?.value) ? regRow.value : [];
      const newPaymentRecord = {
        id: 'cxc_pay_' + Date.now(),
        journal_id: insertedJournal?.id || null,
        sale_id: selectedSale.id,
        correlative: selectedSale.correlative,
        amount: val,
        payment_method: abonoMethod,
        reference: abonoRef || `ABONO-${Date.now().toString().slice(-5)}`,
        notes: abonoNotes,
        created_at: new Date().toISOString()
      };

      await supabase.from('system_config').upsert(
        {
          key: 'cxc_payments_registry',
          value: [newPaymentRecord, ...existingPayments]},
        { onConflict: 'key' }
      );

      // 3. Si el saldo queda cubierto, actualizar estado de la venta a ACTIVA
      if (selectedSale.saldoPendiente - val <= 0.01) {
        await supabase.from('sales').update({ status: 'ACTIVA' }).eq('id', selectedSale.id);
      }

      toast({
        title: 'Abono Registrado con Éxito',
        description: `Se abonaron $${val.toFixed(2)} al comprobante ${selectedSale.correlative}.`
      });
      setIsAbonoModalOpen(false);
      await loadData();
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
                      </td>
                      <td className="p-4 text-xs">
                        <div className="text-muted-foreground flex items-center gap-1">
                          <Calendar size={12} /> {new Date(s.created_at).toLocaleDateString('es-SV')}
                        </div>
                        <div className={`font-bold flex items-center gap-1 mt-0.5 ${s.computedStatus === 'VENCIDO' ? 'text-rose-500' : 'text-muted-foreground'}`}>
                          <Clock size={12} /> Vence: {s.dueDate.toLocaleDateString('es-SV')} ({s.creditDays}d)
                        </div>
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
                  <div key={ab.id} className="p-3 rounded-xl border border-border flex justify-between items-center bg-muted/30">
                    <div>
                      <div className="font-bold text-xs text-emerald-600 dark:text-emerald-400">
                        +${parseFloat(ab.amount).toFixed(2)} ({ab.payment_method})
                      </div>
                      <div className="text-[10px] text-muted-foreground">
                        Ref: {ab.reference || 'N/A'} {ab.notes ? `— ${ab.notes}` : ''}
                      </div>
                    </div>
                    <div className="text-[10px] text-muted-foreground font-mono">
                      {new Date(ab.created_at).toLocaleDateString('es-SV')}
                    </div>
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
    </div>
  );
}
