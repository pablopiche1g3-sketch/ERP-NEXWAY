'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  MoreHorizontal,
  Plus,
  Printer,
  Receipt,
  Search,
  Trash2,
  Truck,
  X,
  BarChart3,
  CheckSquare,
  Square,
  ArrowRight,
  Lock,
  ShieldCheck,
  Unlock,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { supabase } from '@/supabase/client';
import {
  buildInvoiceDocumentHtml,
  buildTransferGuideDocumentHtml,
  loadPrintBranding,
  printHtmlDocument,
} from '@/lib/print-engine';
import { sendDocumentEmailClient } from '@/lib/mail/client-mail';
import {
  buildRemissionSummaryText,
  exportTenderSheetToExcel,
  notifyInstitutionalUpdated,
  parseTenderExcelFile,
  postInstitutionalSaleJournal,
  saveInstitutionalInvoiceMeta,
  saveInstitutionalRemissions,
  verifyInternalSecurityPin,
  type InstitutionalProjectItem,
  type InstitutionalProjectRecord,
  type InstitutionalRemissionItem,
  type InstitutionalRemissionRecord,
  type InstitutionalRemissionStatus,
} from '@/lib/institutional-flow';

interface BuilderSelectionItem {
  itemId: string;
  sku: string;
  description: string;
  unit: string;
  qty: number;
  maxQty: number;
  unitPrice: number;
}

interface TenderSheetWorkspaceProps {
  projects: InstitutionalProjectRecord[];
  activeProject: InstitutionalProjectRecord | null;
  onSelectProject: (projectId: string) => void;
  customers: any[];
  allSales: any[];
  allPurchases: any[];
  remissions: InstitutionalRemissionRecord[];
  onRefreshAll: () => Promise<void>;
  onGoToCosts: (projectId: string) => void;
  onGoToAccounting: () => void;
  onTriggerNewExcelImport: () => void;
  toast: any;
}

export default function TenderSheetWorkspace({
  projects,
  activeProject,
  onSelectProject,
  customers,
  allSales,
  allPurchases,
  remissions,
  onRefreshAll,
  onGoToCosts,
  onGoToAccounting,
  onTriggerNewExcelImport,
  toast,
}: TenderSheetWorkspaceProps) {
  const excelAppendInputRef = useRef<HTMLInputElement | null>(null);

  const [sheetSearch, setSheetSearch] = useState('');
  const [builderMode, setBuilderMode] = useState<'remision' | 'factura'>('remision');
  const [selectedLines, setSelectedLines] = useState<BuilderSelectionItem[]>([]);
  const [fullPendingMode, setFullPendingMode] = useState(false);

  // Campos de Nota de Remisión (Constructor Rápido)
  const [remDestination, setRemDestination] = useState('');
  const [remDriver, setRemDriver] = useState('');
  const [remPlate, setRemPlate] = useState('');
  const [remNotes, setRemNotes] = useState('');
  const [savingRemission, setSavingRemission] = useState(false);

  // Modal de Recepción en Sitio / Incidencias (faltantes, devoluciones, dobles, 2ª Nota de Remisión)
  const [siteCheckRem, setSiteCheckRem] = useState<InstitutionalRemissionRecord | null>(null);
  const [siteReceiverInput, setSiteReceiverInput] = useState('');
  const [siteFieldObsInput, setSiteFieldObsInput] = useState('');
  const [siteCheckRows, setSiteCheckRows] = useState<InstitutionalRemissionItem[]>([]);
  const [savingSiteCheck, setSavingSiteCheck] = useState(false);
  const [generatingFollowupId, setGeneratingFollowupId] = useState<string | null>(null);

  // Modal de Cierre / Reapertura de Proyecto protegido con PIN interno
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [pinModalAction, setPinModalAction] = useState<'close' | 'reopen'>('close');
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [pinVerifying, setPinVerifying] = useState(false);

  const isProjectClosed = activeProject?.status === 'FINALIZADO';

  // Agregar fila manual a la hoja
  const [showAddRow, setShowAddRow] = useState(false);
  const [newRowSku, setNewRowSku] = useState('');
  const [newRowDesc, setNewRowDesc] = useState('');
  const [newRowUnit, setNewRowUnit] = useState('UNID');
  const [newRowQty, setNewRowQty] = useState('1');
  const [newRowPrice, setNewRowPrice] = useState('0');
  const [savingSheet, setSavingSheet] = useState(false);

  // Menú contextual de clic derecho sobre la fila
  const [contextRowMenu, setContextRowMenu] = useState<{
    x: number;
    y: number;
    item: InstitutionalProjectItem;
  } | null>(null);

  // Modal de "Revisión y Emisión de Factura" (área de chequeo antes de emitir DTE)
  const [isInvoiceReviewOpen, setIsInvoiceReviewOpen] = useState(false);
  const [invoiceSourceRemissionId, setInvoiceSourceRemissionId] = useState<string | null>(null);
  const [invoiceDocType, setInvoiceDocType] = useState<'CCF' | 'CF'>('CCF');
  const [invoiceDocNumber, setInvoiceDocNumber] = useState('');
  const [invoicePaymentMethod, setInvoicePaymentMethod] = useState('Credito');
  const [invoiceCreditDays, setInvoiceCreditDays] = useState('30');
  const [invoiceApplyRetention1, setInvoiceApplyRetention1] = useState(false);
  const [invoiceCustomerName, setInvoiceCustomerName] = useState('');
  const [invoiceCustomerNit, setInvoiceCustomerNit] = useState('');
  const [invoiceCustomerNrc, setInvoiceCustomerNrc] = useState('');
  const [invoiceCustomerEmail, setInvoiceCustomerEmail] = useState('');
  const [invoiceCustomerAddress, setInvoiceCustomerAddress] = useState('');
  const [invoiceConcept, setInvoiceConcept] = useState('');
  const [invoiceDeductStock, setInvoiceDeductStock] = useState(true);
  const [invoiceReviewItems, setInvoiceReviewItems] = useState<BuilderSelectionItem[]>([]);
  const [emittingInvoice, setEmittingInvoice] = useState(false);

  // Datos filtrados del proyecto activo
  const projectItems = activeProject?.items || [];
  const projectRemissions = useMemo(
    () => (remissions || []).filter((r) => r.projectId === activeProject?.id),
    [remissions, activeProject?.id]
  );
  const projectSales = useMemo(
    () => (allSales || []).filter((s) => s.projectId === activeProject?.id && s.status !== 'CANCELADA'),
    [allSales, activeProject?.id]
  );
  const projectPurchases = useMemo(
    () => (allPurchases || []).filter((p) => p.projectId === activeProject?.id),
    [allPurchases, activeProject?.id]
  );

  const filteredSheetItems = useMemo(() => {
    const q = sheetSearch.trim().toLowerCase();
    if (!q) return projectItems;
    return projectItems.filter(
      (it) =>
        it.sku.toLowerCase().includes(q) ||
        it.description.toLowerCase().includes(q) ||
        it.unit.toLowerCase().includes(q)
    );
  }, [projectItems, sheetSearch]);

  // Totales de la barra comparativa inferior
  const bottomStats = useMemo(() => {
    const budget =
      Number(activeProject?.totalBudget || 0) > 0
        ? Number(activeProject?.totalBudget)
        : projectItems.reduce((s, it) => s + it.awardedQty * it.unitPrice, 0);
    const invoiced = projectSales.reduce((s, x) => s + Number(x.total || 0), 0);
    const purchasesTotal = projectPurchases.reduce((s, x) => s + Number(x.total || 0), 0);
    const baseRef = invoiced > 0 ? invoiced : budget;
    const netProfit = baseRef - purchasesTotal;
    const marginPct = baseRef > 0 ? (netProfit / baseRef) * 100 : 0;
    return {
      budget,
      invoiced,
      purchasesTotal,
      purchasesCount: projectPurchases.length,
      netProfit,
      marginPct,
    };
  }, [activeProject, projectItems, projectSales, projectPurchases]);

  // Helper de saldo pendiente según el modo
  const getPendingForItem = (it: InstitutionalProjectItem, mode: 'remision' | 'factura') => {
    if (mode === 'remision') {
      return Math.max(0, Number((it.awardedQty - it.remittedQty).toFixed(4)));
    }
    return Math.max(0, Number((it.awardedQty - it.invoicedQty).toFixed(4)));
  };

  // Agregar o actualizar una fila en el Constructor Rápido
  const pushItemToBuilder = (
    it: InstitutionalProjectItem,
    mode: 'remision' | 'factura',
    useFullPending = true
  ) => {
    const maxQty = getPendingForItem(it, mode);
    if (maxQty <= 0) {
      toast({
        variant: 'destructive',
        title: mode === 'remision' ? 'Ya remisionado al 100%' : 'Ya facturado al 100%',
        description: `[${it.sku}] ${it.description} ya no tiene saldo pendiente en este concepto.`,
      });
      return;
    }

    setBuilderMode(mode);
    setSelectedLines((prev) => {
      const exists = prev.find((x) => x.itemId === it.id);
      if (exists) {
        return prev.map((x) =>
          x.itemId === it.id
            ? { ...x, maxQty, qty: useFullPending ? maxQty : Math.min(maxQty, x.qty) }
            : x
        );
      }
      return [
        ...prev,
        {
          itemId: it.id,
          sku: it.sku,
          description: it.description,
          unit: it.unit,
          qty: useFullPending ? maxQty : Math.min(maxQty, 1),
          maxQty,
          unitPrice: it.unitPrice,
        },
      ];
    });
  };

  const toggleRowSelection = (it: InstitutionalProjectItem) => {
    const exists = selectedLines.some((x) => x.itemId === it.id);
    if (exists) {
      setSelectedLines((prev) => prev.filter((x) => x.itemId !== it.id));
    } else {
      pushItemToBuilder(it, builderMode, true);
    }
  };

  const loadAllPendingToBuilder = (mode: 'remision' | 'factura') => {
    const list: BuilderSelectionItem[] = [];
    projectItems.forEach((it) => {
      const pending = getPendingForItem(it, mode);
      if (pending > 0) {
        list.push({
          itemId: it.id,
          sku: it.sku,
          description: it.description,
          unit: it.unit,
          qty: pending,
          maxQty: pending,
          unitPrice: it.unitPrice,
        });
      }
    });
    if (list.length === 0) {
      toast({
        title: 'Sin saldos pendientes',
        description:
          mode === 'remision'
            ? 'Todos los conceptos de esta hoja ya fueron remisionados.'
            : 'Todos los conceptos de esta hoja ya fueron facturados.',
      });
      return;
    }
    setBuilderMode(mode);
    setFullPendingMode(true);
    setSelectedLines(list);
    toast({
      title: `${list.length} concepto(s) cargados al Constructor`,
      description: mode === 'remision' ? 'Listos para emitir Nota de Remisión.' : 'Listos para revisar y facturar.',
    });
  };

  const builderSubtotal = useMemo(
    () => selectedLines.reduce((sum, l) => sum + Number(l.qty || 0) * Number(l.unitPrice || 0), 0),
    [selectedLines]
  );

  // Guardar filas actualizadas en Supabase institutional_projects
  const persistProjectItems = async (nextItems: InstitutionalProjectItem[], nextStatus?: string) => {
    if (!activeProject) return;
    const nextBudget = Number(
      nextItems.reduce((s, it) => s + Number(it.awardedQty || 0) * Number(it.unitPrice || 0), 0).toFixed(2)
    );
    const allInvoiced =
      nextItems.length > 0 && nextItems.every((it) => it.invoicedQty >= it.awardedQty - 0.0001);

    const { error } = await supabase
      .from('institutional_projects')
      .update({
        items: nextItems,
        total_budget: nextBudget > 0 ? nextBudget : activeProject.totalBudget,
        status: nextStatus || (allInvoiced ? 'COMPLETADO' : 'EN CURSO'),
      })
      .eq('id', activeProject.id);

    if (error) throw error;
    notifyInstitutionalUpdated();
    await onRefreshAll();
  };

  // Agregar fila manual a la hoja activa
  const handleAddManualRow = async () => {
    if (!activeProject || !newRowDesc.trim()) return;
    setSavingSheet(true);
    try {
      const nextLineNo = projectItems.length + 1;
      const newItem: InstitutionalProjectItem = {
        id: `row-${Date.now()}-${nextLineNo}`,
        lineNo: nextLineNo,
        sku: newRowSku.trim().toUpperCase() || `IT-${String(nextLineNo).padStart(3, '0')}`,
        description: newRowDesc.trim(),
        unit: newRowUnit.trim() || 'UNID',
        awardedQty: Math.max(1, parseFloat(newRowQty) || 1),
        remittedQty: 0,
        invoicedQty: 0,
        unitPrice: Math.max(0, parseFloat(newRowPrice) || 0),
      };
      await persistProjectItems([...projectItems, newItem]);
      setNewRowSku('');
      setNewRowDesc('');
      setNewRowQty('1');
      setNewRowPrice('0');
      setShowAddRow(false);
      toast({ title: 'Fila agregada a la hoja ✓' });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message || 'No se pudo agregar la fila.' });
    } finally {
      setSavingSheet(false);
    }
  };

  const handleDeleteRow = async (it: InstitutionalProjectItem) => {
    if (it.remittedQty > 0 || it.invoicedQty > 0) {
      toast({
        variant: 'destructive',
        title: 'Fila con movimientos',
        description: 'No se puede borrar una línea que ya tiene entregas o facturas registradas.',
      });
      return;
    }
    if (typeof window !== 'undefined' && !window.confirm(`¿Eliminar "${it.description}" de esta hoja?`)) {
      return;
    }
    setSavingSheet(true);
    try {
      const next = projectItems.filter((x) => x.id !== it.id);
      await persistProjectItems(next);
      setSelectedLines((prev) => prev.filter((x) => x.itemId !== it.id));
      toast({ title: 'Fila eliminada de la hoja' });
    } finally {
      setSavingSheet(false);
    }
  };

  // Importar filas de Excel dentro del proyecto activo
  const handleAppendExcelToCurrentSheet = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeProject) return;
    setSavingSheet(true);
    try {
      const parsed = await parseTenderExcelFile(file, activeProject.purchaseOrder || activeProject.name);
      if (parsed.items.length === 0) {
        toast({
          variant: 'destructive',
          title: 'Excel sin ítems detectados',
          description: 'Verifica que el archivo tenga columnas de Descripción, Cantidad y Precio Unitario.',
        });
        return;
      }
      const startNo = projectItems.length;
      const merged = [
        ...projectItems,
        ...parsed.items.map((it, i) => ({ ...it, lineNo: startNo + i + 1 })),
      ];
      await persistProjectItems(merged);
      toast({
        title: `📊 ${parsed.items.length} fila(s) importadas desde Excel`,
        description: `Hoja "${parsed.sheetName}" agregada a ${activeProject.name}.`,
      });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error leyendo Excel', description: err?.message });
    } finally {
      setSavingSheet(false);
    }
  };

  // EMITIR NOTA DE REMISIÓN (DTE-04) DESDE EL CONSTRUCTOR RÁPIDO
  const handleGenerateRemission = async () => {
    if (!activeProject || selectedLines.length === 0) return;
    const validLines = selectedLines.filter((l) => Number(l.qty) > 0);
    if (validLines.length === 0) {
      toast({ variant: 'destructive', title: 'Cantidades en cero', description: 'Define al menos 1 unidad a remisionar.' });
      return;
    }

    setSavingRemission(true);
    try {
      const correlative = `NR-${new Date().getFullYear()}-${String(remissions.length + 1).padStart(4, '0')}`;
      const todayIso = new Date().toISOString().split('T')[0];
      const totalAmt = Number(
        validLines.reduce((s, l) => s + Number(l.qty) * Number(l.unitPrice), 0).toFixed(2)
      );

      const deliverySummary = validLines.map((l) => {
        const orig = projectItems.find((p) => p.id === l.itemId);
        const awarded = Number(orig?.awardedQty || l.maxQty || l.qty);
        const prevDelivered = Number(orig?.remittedQty || 0);
        const nowQty = Number(l.qty || 0);
        const pendingAfter = Math.max(0, Number((awarded - prevDelivered - nowQty).toFixed(4)));
        return {
          sku: l.sku,
          description: l.description,
          unit: l.unit,
          awardedQty: awarded,
          previousDeliveredQty: prevDelivered,
          deliveredNowQty: nowQty,
          pendingAfterQty: pendingAfter,
        };
      });

      const newRem: InstitutionalRemissionRecord = {
        id: `rem-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        projectId: activeProject.id,
        projectName: activeProject.name,
        purchaseOrder: activeProject.purchaseOrder,
        customerName: activeProject.customerName || 'Entidad Institucional',
        correlative,
        date: todayIso,
        destination: remDestination.trim() || activeProject.customerName || 'Bodega de Destino Institucional',
        driverName: remDriver.trim() || undefined,
        vehiclePlate: remPlate.trim().toUpperCase() || undefined,
        notes: remNotes.trim() || `Entrega de OC ${activeProject.purchaseOrder || activeProject.name}`,
        status: 'EMITIDA',
        items: validLines.map((l) => ({
          itemId: l.itemId,
          sku: l.sku,
          description: l.description,
          unit: l.unit,
          qty: Number(l.qty),
          unitPrice: Number(l.unitPrice),
        })),
        deliverySummary,
        total: totalAmt,
        createdAt: new Date().toISOString(),
      };

      // 1. Actualizar columna Remisionado en la hoja del proyecto
      const addById = new Map<string, number>();
      validLines.forEach((l) => addById.set(l.itemId, (addById.get(l.itemId) || 0) + Number(l.qty)));
      const updatedItems = projectItems.map((it) => {
        const add = addById.get(it.id) || 0;
        if (add <= 0) return it;
        return {
          ...it,
          remittedQty: Number((Number(it.remittedQty || 0) + add).toFixed(4)),
        };
      });

      await saveInstitutionalRemissions([newRem, ...remissions]);
      await persistProjectItems(updatedItems);

      // 2. Imprimir Nota de Remisión Oficial (DTE-04)
      try {
        const branding = await loadPrintBranding('remission_note');
        const html = buildTransferGuideDocumentHtml({
          branding,
          correlativo: correlative,
          estado: 'EMITIDA',
          tipo: 'NOTA DE REMISIÓN INSTITUCIONAL',
          origenNombre: branding.companyName || 'Casa Matriz',
          destinoNombre: `${newRem.customerName} — ${newRem.destination}`,
          solicitadoPor: activeProject.purchaseOrder ? `OC: ${activeProject.purchaseOrder}` : activeProject.name,
          despachadoPor: 'Despacho Institucional',
          transportista: newRem.driverName,
          vehiculoPlaca: newRem.vehiclePlate,
          observaciones: buildRemissionSummaryText(newRem),
          isFiscalDte04: true,
          numeroControl: `DTE-04-M001P001-${String(remissions.length + 1).padStart(15, '0')}`,
          createdAt: newRem.createdAt,
          items: newRem.items.map((it) => ({
            sku: it.sku,
            name: `${it.description} (${it.unit})`,
            quantity: it.qty,
            unitPrice: it.unitPrice,
          })),
        });
        printHtmlDocument(html, `Nota de Remisión ${correlative}`);
      } catch (printErr) {
        console.warn('Error imprimiendo Nota de Remisión:', printErr);
      }

      setSelectedLines([]);
      setRemNotes('');
      toast({
        title: `🚚 Nota de Remisión ${correlative} emitida`,
        description: `Se actualizaron las cantidades remisionadas en la hoja (${validLines.length} ítem(s)).`,
      });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error emitiendo remisión', description: err?.message });
    } finally {
      setSavingRemission(false);
    }
  };

  const handleReprintRemission = async (rem: InstitutionalRemissionRecord) => {
    try {
      const branding = await loadPrintBranding('remission_note');
      const html = buildTransferGuideDocumentHtml({
        branding,
        correlativo: rem.correlative,
        estado: rem.status,
        tipo: rem.parentCorrelative
          ? `NOTA DE REMISIÓN #${rem.deliverySequence || 2} (SALDO DE ${rem.parentCorrelative})`
          : 'NOTA DE REMISIÓN INSTITUCIONAL',
        origenNombre: branding.companyName || 'Casa Matriz',
        destinoNombre: `${rem.customerName} — ${rem.destination}`,
        solicitadoPor: rem.purchaseOrder ? `OC: ${rem.purchaseOrder}` : rem.projectName,
        despachadoPor: 'Despacho Institucional',
        recibidoPor: rem.siteReceiverName,
        recibidoAt: rem.siteCheckedAt,
        transportista: rem.driverName,
        vehiculoPlaca: rem.vehiclePlate,
        observaciones: buildRemissionSummaryText(rem),
        isFiscalDte04: true,
        numeroControl: `DTE-04-M001P001-${rem.correlative.replace(/\D/g, '').padStart(15, '0').slice(-15)}`,
        createdAt: rem.createdAt,
        items: rem.items.map((it) => ({
          sku: it.sku,
          name: `${it.description} (${it.unit})`,
          quantity: it.qty,
          unitPrice: it.unitPrice,
        })),
      });
      printHtmlDocument(html, `Nota de Remisión ${rem.correlative}`);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error al imprimir', description: err?.message });
    }
  };

  // ABRIR ÁREA DE REVISIÓN DE FACTURA (pre-llenada 100% con los datos de la licitación)
  const openInvoiceReviewArea = (
    itemsToInvoice: BuilderSelectionItem[],
    sourceRemission?: InstitutionalRemissionRecord | null
  ) => {
    if (!activeProject) return;
    const valid = itemsToInvoice.filter((x) => Number(x.qty) > 0);
    if (valid.length === 0) {
      toast({ variant: 'destructive', title: 'Selecciona productos', description: 'Elige al menos un producto de la hoja para facturar.' });
      return;
    }

    const matchedCust = (customers || []).find(
      (c) =>
        String(c.name || '').trim().toLowerCase() ===
        String(activeProject.customerName || '').trim().toLowerCase()
    );

    const nextSeq = String((allSales || []).length + 1).padStart(4, '0');
    setInvoiceSourceRemissionId(sourceRemission?.id || null);
    setInvoiceDocType(matchedCust?.nrc ? 'CCF' : 'CCF');
    setInvoiceDocNumber(`INST-${new Date().getFullYear()}-${nextSeq}`);
    setInvoicePaymentMethod('Credito');
    setInvoiceCreditDays(String(matchedCust?.credit_days || 30));
    setInvoiceApplyRetention1(Boolean(matchedCust?.is_gran_contribuyente));
    setInvoiceCustomerName(matchedCust?.name || activeProject.customerName || '');
    setInvoiceCustomerNit(matchedCust?.nit || '');
    setInvoiceCustomerNrc(matchedCust?.nrc || '');
    setInvoiceCustomerEmail(matchedCust?.email || '');
    setInvoiceCustomerAddress(matchedCust?.address || '');
    setInvoiceConcept(
      sourceRemission
        ? `Facturación de ${sourceRemission.correlative} · OC ${activeProject.purchaseOrder || ''} · ${activeProject.name}`.trim()
        : `OC ${activeProject.purchaseOrder || 'S/N'} · ${activeProject.name}`
    );
    setInvoiceReviewItems(valid);
    setIsInvoiceReviewOpen(true);
  };

  // CONFIRMAR Y EMITIR FACTURA DTE DESDE EL ÁREA DE REVISIÓN
  const handleConfirmEmitInvoice = async () => {
    if (!activeProject || invoiceReviewItems.length === 0) return;
    if (!invoiceDocNumber.trim() || !invoiceCustomerName.trim()) {
      toast({
        variant: 'destructive',
        title: 'Datos incompletos',
        description: 'Verifica el nombre del cliente/institución y el número de documento.',
      });
      return;
    }

    setEmittingInvoice(true);
    try {
      const grossTotal = Number(
        invoiceReviewItems.reduce((s, it) => s + Number(it.qty) * Number(it.unitPrice), 0).toFixed(2)
      );
      const gravada = Number((grossTotal / 1.13).toFixed(2));
      const retention1 = invoiceApplyRetention1 ? Number((gravada * 0.01).toFixed(2)) : 0;
      const todayIso = new Date().toISOString().split('T')[0];

      const { data: createdSale, error: saleErr } = await supabase
        .from('institutional_sales')
        .insert({
          project_id: activeProject.id,
          doc_number: invoiceDocNumber.trim(),
          total: grossTotal,
          date: todayIso,
          items: invoiceReviewItems.map((i) => `${i.qty} ${i.description} @ $${i.unitPrice}`).join(', '),
          cart_items: invoiceReviewItems.map((i) => ({
            id: i.itemId,
            sku: i.sku,
            name: i.description,
            unit: i.unit,
            quantity: Number(i.qty),
            price: Number(i.unitPrice),
          })),
          concept: invoiceConcept.trim() || activeProject.name,
          customer_name: invoiceCustomerName.trim(),
          customer_email: invoiceCustomerEmail.trim() || null,
          status: 'COMPLETADA',
        })
        .select()
        .single();

      if (saleErr) throw saleErr;

      // 0. Guardar metadatos fiscales para reimpresión exacta desde la pestaña Facturas
      if (createdSale?.id) {
        const linkedRem = invoiceSourceRemissionId
          ? remissions.find((r) => r.id === invoiceSourceRemissionId)
          : undefined;
        await saveInstitutionalInvoiceMeta(createdSale.id, {
          docNumber: invoiceDocNumber.trim(),
          docType: invoiceDocType,
          paymentMethod: invoicePaymentMethod,
          creditDays: invoicePaymentMethod === 'Credito' ? Number(invoiceCreditDays || 30) : undefined,
          ivaRetention1: retention1,
          customerNit: invoiceCustomerNit.trim() || undefined,
          customerNrc: invoiceCustomerNrc.trim() || undefined,
          customerAddress: invoiceCustomerAddress.trim() || undefined,
          remissionId: linkedRem?.id,
          remissionCorrelative: linkedRem?.correlative,
        }).catch(() => {});
      }

      // 1. Actualizar columna Facturado en la hoja viva del proyecto
      const addInvById = new Map<string, number>();
      invoiceReviewItems.forEach((l) =>
        addInvById.set(l.itemId, (addInvById.get(l.itemId) || 0) + Number(l.qty))
      );
      const nextItems = projectItems.map((it) => {
        const add = addInvById.get(it.id) || 0;
        if (add <= 0) return it;
        return {
          ...it,
          invoicedQty: Number((Number(it.invoicedQty || 0) + add).toFixed(4)),
        };
      });
      await persistProjectItems(nextItems);

      // 2. Si provenía de una Nota de Remisión, marcarla como FACTURADA
      if (invoiceSourceRemissionId) {
        const nextRems = remissions.map((r) =>
          r.id === invoiceSourceRemissionId
            ? { ...r, status: 'FACTURADA' as const, invoicedDocNumber: invoiceDocNumber.trim() }
            : r
        );
        await saveInstitutionalRemissions(nextRems);
      }

      // 3. Descontar inventario y registrar Kárdex si está activado y el SKU existe en bodega
      const skippedTmpSkus: string[] = [];
      if (invoiceDeductStock) {
        try {
          const { data: whList } = await supabase.from('warehouses').select('id, name').limit(1);
          const defaultWhId = whList?.[0]?.id;
          const defaultWhName = whList?.[0]?.name || 'Bodega Principal';
          if (defaultWhId) {
            for (const it of invoiceReviewItems) {
              if (String(it.sku || '').toUpperCase().startsWith('TMP-')) {
                skippedTmpSkus.push(it.sku);
                continue;
              }
              const [{ data: stRow }, { data: invRow }] = await Promise.all([
                supabase
                  .from('inventory_stock')
                  .select('quantity')
                  .eq('sku', it.sku)
                  .eq('warehouse_id', defaultWhId)
                  .maybeSingle(),
                supabase
                  .from('inventory')
                  .select('cost')
                  .eq('sku', it.sku)
                  .maybeSingle(),
              ]);
              if (stRow) {
                const qtyOut = Number(it.qty || 0);
                const nextQty = Math.max(0, Number(stRow.quantity || 0) - qtyOut);
                const realUnitCost = Number(invRow?.cost || 0);
                await supabase
                  .from('inventory_stock')
                  .upsert({ sku: it.sku, warehouse_id: defaultWhId, quantity: nextQty }, { onConflict: 'sku,warehouse_id' });
                await supabase.from('kardex').insert({
                  sku: it.sku,
                  warehouse_id: defaultWhId,
                  movement_type: 'FACTURA_INSTITUCIONAL',
                  location: defaultWhName,
                  document_ref: `${invoiceDocNumber.trim()} (${activeProject.name})`,
                  qty_in: 0,
                  qty_out: qtyOut,
                  balance: nextQty,
                  unit_cost: realUnitCost,
                });
              }
            }
          }
        } catch {}
      }
      if (skippedTmpSkus.length > 0) {
        toast({
          title: `Aviso: ${skippedTmpSkus.length} ítem(s) TMP omitidos de Kárdex`,
          description: `Los códigos temporales (${skippedTmpSkus.slice(0, 3).join(', ')}) no tienen SKU en inventario; mapéalos para descontar existencia.`,
        });
      }

      // 4. Registrar partida contable de doble entrada vinculada a Contabilidad de Licitaciones
      try {
        await postInstitutionalSaleJournal({
          projectId: activeProject.id,
          projectName: activeProject.name,
          docNumber: invoiceDocNumber.trim(),
          customerName: invoiceCustomerName.trim(),
          total: grossTotal,
          ivaRetention1: retention1,
          paymentMethod: invoicePaymentMethod,
        });
      } catch (jErr) {
        console.warn('Advertencia registrando asiento contable institucional:', jErr);
      }

      // 5. Enviar correo DTE si el cliente tiene correo
      const cleanEmail = invoiceCustomerEmail.trim();
      if (cleanEmail && cleanEmail.includes('@')) {
        void sendDocumentEmailClient({
          to: cleanEmail,
          docCategory: 'DTE_VENTA',
          docType: invoiceDocType,
          docTypeLabel: invoiceDocType === 'CCF' ? 'Crédito Fiscal Institucional (DTE-03)' : 'Factura Institucional (DTE-01)',
          correlative: invoiceDocNumber.trim() || String(createdSale?.id || ''),
          customerName: invoiceCustomerName.trim(),
          total: grossTotal,
          items: invoiceReviewItems.map((i) => ({
            sku: i.sku,
            name: i.description,
            quantity: Number(i.qty),
            price: Number(i.unitPrice),
          })),
        }).catch(() => {});
      }

      // 6. Imprimir Factura DTE con el diseño oficial actual
      try {
        const branding = await loadPrintBranding('billing');
        const html = buildInvoiceDocumentHtml({
          branding,
          paperSize: 'letter',
          correlative: invoiceDocNumber.trim(),
          docType: invoiceDocType,
          customerName: invoiceCustomerName.trim(),
          customerNit: invoiceCustomerNit.trim() || undefined,
          customerNrc: invoiceCustomerNrc.trim() || undefined,
          customerEmail: cleanEmail || undefined,
          customerAddress: invoiceCustomerAddress.trim() || undefined,
          paymentMethod: invoicePaymentMethod,
          creditDays: invoicePaymentMethod === 'Credito' ? invoiceCreditDays : undefined,
          creditAmount: invoicePaymentMethod === 'Credito' ? grossTotal - retention1 : 0,
          creditAuthReason: invoiceConcept.trim() || undefined,
          ivaRetention1: retention1,
          total: grossTotal,
          items: invoiceReviewItems.map((i) => ({
            sku: i.sku,
            name: i.description,
            quantity: Number(i.qty),
            price: Number(i.unitPrice),
          })),
        });
        printHtmlDocument(html, `Factura ${invoiceDocNumber.trim()}`);
      } catch (pErr) {
        console.warn('Advertencia imprimiendo factura institucional:', pErr);
      }

      setIsInvoiceReviewOpen(false);
      setSelectedLines([]);
      setInvoiceSourceRemissionId(null);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('nexway:inventory-updated'));
      }
      toast({
        title: `🧾 Factura ${invoiceDocNumber.trim()} emitida y contabilizada ✓`,
        description: `Actualizada la hoja de ${activeProject.name} y sincronizada con Contabilidad de Licitaciones.`,
      });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error emitiendo factura', description: err?.message });
    } finally {
      setEmittingInvoice(false);
    }
  };

  const openSiteCheckModal = (rem: InstitutionalRemissionRecord) => {
    setSiteCheckRem(rem);
    setSiteReceiverInput(rem.siteReceiverName || '');
    setSiteFieldObsInput(rem.fieldObservations || '');
    setSiteCheckRows(
      (rem.items || []).map((it) => ({
        ...it,
        deliveredQty: typeof it.deliveredQty === 'number' ? it.deliveredQty : Number(it.qty || 0),
        shortageQty: Number(it.shortageQty || 0),
        returnedQty: Number(it.returnedQty || 0),
        duplicateOrExcessQty: Number(it.duplicateOrExcessQty || 0),
        supplierName: it.supplierName || '',
        incidenceNote: it.incidenceNote || '',
      }))
    );
  };

  const handleSaveSiteCheck = async () => {
    if (!siteCheckRem || !activeProject) return;
    setSavingSiteCheck(true);
    try {
      const normalizedRows = siteCheckRows.map((row) => {
        const dispatched = Math.max(0, Number(row.qty || 0));
        const delivered = Math.max(0, Number(row.deliveredQty ?? dispatched));
        const returned = Math.max(0, Number(row.returnedQty || 0));
        const duplicate = Math.max(0, Number(row.duplicateOrExcessQty || 0));
        const shortage = Math.max(0, Number((dispatched - delivered).toFixed(4)));
        return {
          ...row,
          deliveredQty: delivered,
          shortageQty: shortage,
          returnedQty: returned,
          duplicateOrExcessQty: duplicate,
          supplierName: row.supplierName?.trim() || undefined,
          incidenceNote: row.incidenceNote?.trim() || undefined,
        };
      });

      const hasReturns = normalizedRows.some((r) => Number(r.returnedQty || 0) > 0);
      const hasShortage = normalizedRows.some((r) => Number(r.shortageQty || 0) > 0);
      const nextStatus: InstitutionalRemissionStatus = hasReturns
        ? 'CON_DEVOLUCION'
        : hasShortage
        ? 'ENTREGA_PARCIAL'
        : 'ENTREGADA_COMPLETA';

      // Ajustar remittedQty en la hoja del proyecto contra lo previamente contabilizado en esta remisión
      const deltaById = new Map<string, number>();
      normalizedRows.forEach((row) => {
        const prevItem = siteCheckRem.items.find((x) => x.itemId === row.itemId);
        const prevCounted =
          typeof prevItem?.deliveredQty === 'number'
            ? Math.max(0, prevItem.deliveredQty - Number(prevItem.returnedQty || 0))
            : Number(prevItem?.qty || row.qty || 0);
        const newAccepted = Math.max(0, Number(row.deliveredQty || 0) - Number(row.returnedQty || 0));
        const delta = Number((newAccepted - prevCounted).toFixed(4));
        if (Math.abs(delta) > 0.0001) {
          deltaById.set(row.itemId, (deltaById.get(row.itemId) || 0) + delta);
        }
      });

      const updatedRem: InstitutionalRemissionRecord = {
        ...siteCheckRem,
        status: nextStatus,
        siteReceiverName: siteReceiverInput.trim() || undefined,
        siteCheckedAt: new Date().toISOString(),
        fieldObservations: siteFieldObsInput.trim() || undefined,
        items: normalizedRows,
      };

      const nextRems = remissions.map((r) => (r.id === updatedRem.id ? updatedRem : r));
      await saveInstitutionalRemissions(nextRems);

      if (deltaById.size > 0) {
        const nextProjectItems = projectItems.map((it) => {
          const delta = deltaById.get(it.id) || 0;
          if (!delta) return it;
          return {
            ...it,
            remittedQty: Math.max(0, Number((Number(it.remittedQty || 0) + delta).toFixed(4))),
          };
        });
        await persistProjectItems(nextProjectItems);
      }

      setSiteCheckRem(null);
      toast({
        title: `Entrega verificada (${nextStatus.replace(/_/g, ' ')})`,
        description:
          hasShortage || hasReturns
            ? 'El saldo faltante/devuelto quedó liberado. Puedes generar la 2ª Nota de Remisión en 1 clic.'
            : 'Recepción completa confirmada en sitio.',
      });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error guardando recepción', description: err?.message });
    } finally {
      setSavingSiteCheck(false);
    }
  };

  const handleGenerateFollowupRemission = async (parentRem: InstitutionalRemissionRecord) => {
    if (!activeProject) return;
    const pendingLines = (parentRem.items || [])
      .map((it) => {
        const dispatched = Number(it.qty || 0);
        const accepted =
          typeof it.deliveredQty === 'number'
            ? Math.max(0, Number(it.deliveredQty) - Number(it.returnedQty || 0))
            : dispatched;
        const missing = Math.max(0, Number((dispatched - accepted).toFixed(4)));
        return { it, missing };
      })
      .filter((x) => x.missing > 0);

    if (pendingLines.length === 0) {
      toast({
        title: 'Sin saldo pendiente en esta remisión',
        description: 'Primero registra faltantes o devoluciones en "Entrega / Incidencias".',
      });
      return;
    }

    setGeneratingFollowupId(parentRem.id);
    try {
      const nextSeq = (parentRem.deliverySequence || 1) + 1;
      const correlative = `NR-${new Date().getFullYear()}-${String(remissions.length + 1).padStart(4, '0')}`;
      const todayIso = new Date().toISOString().split('T')[0];
      const totalAmt = Number(
        pendingLines.reduce((s, x) => s + x.missing * Number(x.it.unitPrice || 0), 0).toFixed(2)
      );

      const deliverySummary = pendingLines.map(({ it, missing }) => {
        const orig = projectItems.find((p) => p.id === it.itemId);
        const awarded = Number(orig?.awardedQty || it.qty);
        const prevDelivered = Number(orig?.remittedQty || 0);
        const pendingAfter = Math.max(0, Number((awarded - prevDelivered - missing).toFixed(4)));
        return {
          sku: it.sku,
          description: it.description,
          unit: it.unit,
          awardedQty: awarded,
          previousDeliveredQty: prevDelivered,
          deliveredNowQty: missing,
          pendingAfterQty: pendingAfter,
          note: it.incidenceNote || `Reposición saldo ${parentRem.correlative}`,
        };
      });

      const followupRem: InstitutionalRemissionRecord = {
        id: `rem-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        projectId: activeProject.id,
        projectName: activeProject.name,
        purchaseOrder: activeProject.purchaseOrder,
        customerName: parentRem.customerName,
        correlative,
        date: todayIso,
        destination: parentRem.destination,
        driverName: parentRem.driverName,
        vehiclePlate: parentRem.vehiclePlate,
        parentRemissionId: parentRem.id,
        parentCorrelative: parentRem.correlative,
        deliverySequence: nextSeq,
        notes: `Complemento Entrega #${nextSeq} por diferencia/devolución de ${parentRem.correlative}.${parentRem.fieldObservations ? ` Ref: ${parentRem.fieldObservations}` : ''}`,
        status: 'EMITIDA',
        items: pendingLines.map(({ it, missing }) => ({
          itemId: it.itemId,
          sku: it.sku,
          description: it.description,
          unit: it.unit,
          qty: missing,
          unitPrice: it.unitPrice,
          note: it.incidenceNote,
          supplierName: it.supplierName,
        })),
        deliverySummary,
        total: totalAmt,
        createdAt: new Date().toISOString(),
      };

      const addById = new Map<string, number>();
      pendingLines.forEach(({ it, missing }) =>
        addById.set(it.itemId, (addById.get(it.itemId) || 0) + missing)
      );
      const updatedItems = projectItems.map((it) => {
        const add = addById.get(it.id) || 0;
        if (add <= 0) return it;
        return {
          ...it,
          remittedQty: Number((Number(it.remittedQty || 0) + add).toFixed(4)),
        };
      });

      await saveInstitutionalRemissions([followupRem, ...remissions]);
      await persistProjectItems(updatedItems);
      await handleReprintRemission(followupRem);

      toast({
        title: `🚚 2ª Nota de Remisión ${correlative} generada`,
        description: `Incluye ${pendingLines.length} ítem(s) de saldo pendiente de ${parentRem.correlative}.`,
      });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error generando 2ª remisión', description: err?.message });
    } finally {
      setGeneratingFollowupId(null);
    }
  };

  const openPinStatusModal = (action: 'close' | 'reopen') => {
    setPinModalAction(action);
    setPinInput('');
    setPinError('');
    setPinModalOpen(true);
  };

  const handleConfirmPinProjectStatus = async () => {
    if (!activeProject) return;
    if (pinInput.trim().length < 4) {
      setPinError('Ingresa tu PIN interno de al menos 4 dígitos.');
      return;
    }
    setPinVerifying(true);
    setPinError('');
    try {
      const check = await verifyInternalSecurityPin(pinInput.trim());
      if (!check.valid) {
        setPinError(check.error || 'PIN incorrecto o no autorizado.');
        return;
      }
      const nextStatus = pinModalAction === 'close' ? 'FINALIZADO' : 'EN_EJECUCION';
      const { error } = await supabase
        .from('institutional_projects')
        .update({ status: nextStatus })
        .eq('id', activeProject.id);
      if (error) throw error;

      notifyInstitutionalUpdated();
      await onRefreshAll();
      setPinModalOpen(false);
      setPinInput('');
      toast({
        title: nextStatus === 'FINALIZADO' ? 'Proyecto cerrado con PIN' : 'Proyecto reabierto con PIN',
        description: `Autorizado por ${check.authorizedByName || check.authorizedByEmail || 'Administrador'}.`,
      });
    } catch (err: any) {
      setPinError(err?.message || 'No se pudo actualizar el estado del proyecto.');
    } finally {
      setPinVerifying(false);
    }
  };

  if (!activeProject) {
    return (
      <Card className="rounded-2xl border-dashed bg-card/60 p-12 text-center space-y-3">
        <FileSpreadsheet size={36} className="mx-auto text-muted-foreground/40" />
        <p className="text-sm font-black text-foreground">Selecciona o importa un proyecto para abrir su Hoja Viva</p>
        <p className="text-xs text-muted-foreground max-w-md mx-auto">
          Sube la Orden de Compra en Excel y genera Notas de Remisión y Facturas parciales o totales directamente desde la misma hoja.
        </p>
        <div className="pt-2">
          <Button
            type="button"
            onClick={onTriggerNewExcelImport}
            className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black gap-1.5"
          >
            <FileSpreadsheet size={14} /> Importar Excel de Orden de Compra
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-4" onClick={() => contextRowMenu && setContextRowMenu(null)}>
      <input
        ref={excelAppendInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        className="hidden"
        onChange={handleAppendExcelToCurrentSheet}
      />

      {/* Tira superior de cuadritos compactos para cambiar de proyecto en 1 clic */}
      {projects.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {projects.slice(0, 6).map((p) => {
            const isSel = p.id === activeProject.id;
            const totalAw = (p.items || []).reduce((s, i) => s + i.awardedQty, 0);
            const totalInv = (p.items || []).reduce((s, i) => s + i.invoicedQty, 0);
            const pct = totalAw > 0 ? Math.min(100, Math.round((totalInv / totalAw) * 100)) : 0;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  onSelectProject(p.id);
                  setSelectedLines([]);
                }}
                className={`text-left p-3 rounded-2xl border transition-all ${
                  isSel
                    ? 'border-indigo-500 bg-indigo-500/10 ring-1 ring-indigo-500/35 shadow-sm'
                    : 'border-border bg-card hover:border-indigo-500/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-foreground truncate flex items-center gap-1.5">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${isSel ? 'bg-indigo-500' : 'bg-muted-foreground/40'}`} />
                    {p.name}
                  </span>
                  <Badge variant="outline" className="font-mono text-[9.5px] font-bold shrink-0">
                    {p.purchaseOrder || 'S/N'}
                  </Badge>
                </div>
                <div className="flex items-center gap-2 mt-2">
                  <div className="h-1.5 flex-1 rounded-full bg-muted overflow-hidden">
                    <div className="h-full bg-indigo-600 transition-all" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="text-[10px] font-mono font-black text-muted-foreground">{pct}%</span>
                </div>
                <p className="text-[10px] text-muted-foreground mt-1 truncate">
                  Adjudicado: <strong className="font-mono text-foreground">${Number(p.totalBudget || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}</strong> · {p.customerName || 'Institucional'}
                </p>
              </button>
            );
          })}
        </div>
      )}

      {/* ESPACIO PRINCIPAL DIVIDIDO: Hoja Viva estilo Excel (Izq ~68%) + Constructor Rápido (Der ~32%) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* COLUMNA IZQUIERDA: HOJA DE ORDEN DE COMPRA */}
        <Card className="xl:col-span-8 rounded-2xl border-border bg-card shadow-sm overflow-hidden">
          <div className="p-3.5 border-b border-border bg-muted/25 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div className="min-w-0">
              <h3 className="text-sm font-black text-foreground truncate flex items-center gap-2">
                <FileSpreadsheet size={16} className="text-emerald-500 shrink-0" />
                Hoja de Orden de Compra — {activeProject.name}
                {activeProject.purchaseOrder && (
                  <Badge variant="outline" className="font-mono text-[10px]">
                    {activeProject.purchaseOrder}
                  </Badge>
                )}
              </h3>
              <p className="text-[10.5px] text-muted-foreground">
                Haz clic en una fila, clic derecho o en <strong>⋯</strong> para enviar a Nota de Remisión o Facturar (parcial o total).
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <div className="relative w-44">
                <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={sheetSearch}
                  onChange={(e) => setSheetSearch(e.target.value)}
                  placeholder="Filtrar producto..."
                  className="h-8 pl-7 text-xs rounded-xl"
                />
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => excelAppendInputRef.current?.click()}
                disabled={savingSheet}
                className="h-8 px-2.5 rounded-xl text-[11px] font-bold gap-1"
                title="Agregar filas desde un archivo Excel a esta hoja"
              >
                <FileSpreadsheet size={12} className="text-emerald-500" /> + Excel
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setShowAddRow((v) => !v)}
                className="h-8 px-2.5 rounded-xl text-[11px] font-bold gap-1"
              >
                <Plus size={12} /> Fila
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => exportTenderSheetToExcel(activeProject)}
                className="h-8 px-2.5 rounded-xl text-[11px] font-bold gap-1"
                title="Descargar esta hoja actualizada a Excel"
              >
                <Download size={12} />
              </Button>
              {isProjectClosed ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => openPinStatusModal('reopen')}
                  className="h-8 px-2.5 rounded-xl text-[11px] font-bold gap-1 border-amber-500/40 text-amber-600 dark:text-amber-400"
                  title="Reabrir proyecto con PIN de autorización"
                >
                  <Unlock size={12} /> Reabrir (PIN)
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => openPinStatusModal('close')}
                  className="h-8 px-2.5 rounded-xl text-[11px] font-bold gap-1 border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                  title="Finalizar y cerrar este proyecto con PIN de autorización"
                >
                  <Lock size={12} /> Cerrar (PIN)
                </Button>
              )}
            </div>
          </div>

          {isProjectClosed && (
            <div className="px-3.5 py-2 bg-amber-500/10 border-b border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs font-bold flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <Lock size={13} /> Proyecto FINALIZADO y bloqueado con PIN. Solo lectura para consulta, reimpresión y contabilidad.
              </span>
              <Button type="button" size="sm" variant="ghost" onClick={() => openPinStatusModal('reopen')} className="h-6 text-[10.5px] font-bold">
                Reabrir con PIN
              </Button>
            </div>
          )}

          {/* Formulario rápido para agregar una fila manual a la hoja */}
          {showAddRow && (
            <div className="p-3 bg-muted/30 border-b border-border grid grid-cols-2 sm:grid-cols-6 gap-2 items-end">
              <Input
                placeholder="Código / SKU"
                value={newRowSku}
                onChange={(e) => setNewRowSku(e.target.value.toUpperCase())}
                className="h-8 text-xs font-mono rounded-lg"
              />
              <Input
                placeholder="Descripción del concepto *"
                value={newRowDesc}
                onChange={(e) => setNewRowDesc(e.target.value)}
                className="h-8 text-xs rounded-lg sm:col-span-2"
              />
              <Input
                placeholder="Unidad"
                value={newRowUnit}
                onChange={(e) => setNewRowUnit(e.target.value)}
                className="h-8 text-xs rounded-lg"
              />
              <div className="flex gap-1.5">
                <Input
                  type="number"
                  min={1}
                  placeholder="Cant."
                  value={newRowQty}
                  onChange={(e) => setNewRowQty(e.target.value)}
                  className="h-8 text-xs font-mono rounded-lg"
                />
                <Input
                  type="number"
                  step="0.01"
                  placeholder="P. Unit $"
                  value={newRowPrice}
                  onChange={(e) => setNewRowPrice(e.target.value)}
                  className="h-8 text-xs font-mono rounded-lg"
                />
              </div>
              <Button
                type="button"
                size="sm"
                onClick={handleAddManualRow}
                disabled={savingSheet || !newRowDesc.trim()}
                className="h-8 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
              >
                Guardar
              </Button>
            </div>
          )}

          {/* Acciones masivas rápidas */}
          <div className="px-3.5 py-2 border-b border-border/60 bg-muted/10 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[10.5px] font-bold text-muted-foreground">
              {filteredSheetItems.length} renglón(es) · {selectedLines.length} seleccionado(s) en Constructor
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => loadAllPendingToBuilder('remision')}
                className="h-7 px-2.5 rounded-lg text-[10.5px] font-bold border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 gap-1"
              >
                <Truck size={11} /> Remisionar Todo Pendiente
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => loadAllPendingToBuilder('factura')}
                className="h-7 px-2.5 rounded-lg text-[10.5px] font-bold border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 gap-1"
              >
                <Receipt size={11} /> Facturar Todo Pendiente
              </Button>
            </div>
          </div>

          {/* Tabla tipo Excel */}
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted/40 border-b border-border text-[10px] font-black uppercase text-muted-foreground">
                <tr>
                  <th className="py-2.5 pl-3 pr-1.5 text-center w-9">Sel.</th>
                  <th className="py-2.5 px-2 text-left">Código</th>
                  <th className="py-2.5 px-2 text-left">Producto / Concepto</th>
                  <th className="py-2.5 px-2 text-right">Adjudicado</th>
                  <th className="py-2.5 px-2 text-center">Remisionado</th>
                  <th className="py-2.5 px-2 text-center">Facturado</th>
                  <th className="py-2.5 px-2 text-center">Pendiente</th>
                  <th className="py-2.5 px-2 text-right">P. Unit.</th>
                  <th className="py-2.5 pr-3 pl-1 text-center w-12">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {filteredSheetItems.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-xs text-muted-foreground">
                      Esta hoja aún no tiene conceptos. Usa <strong>“+ Excel”</strong> o <strong>“+ Fila”</strong> para cargar los productos de la Orden de Compra.
                    </td>
                  </tr>
                ) : (
                  filteredSheetItems.map((it) => {
                    const isChecked = selectedLines.some((x) => x.itemId === it.id);
                    const pendingInv = Math.max(0, Number((it.awardedQty - it.invoicedQty).toFixed(2)));
                    return (
                      <tr
                        key={it.id}
                        onClick={() => toggleRowSelection(it)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setContextRowMenu({ x: e.clientX, y: e.clientY, item: it });
                        }}
                        className={`cursor-pointer transition-colors ${
                          isChecked ? 'bg-indigo-500/10' : 'hover:bg-muted/40'
                        }`}
                      >
                        <td className="py-2.5 pl-3 pr-1.5 text-center">
                          {isChecked ? (
                            <CheckSquare size={15} className="text-indigo-500 mx-auto" />
                          ) : (
                            <Square size={15} className="text-muted-foreground/50 mx-auto" />
                          )}
                        </td>
                        <td className="py-2.5 px-2 font-mono font-bold text-[11px] text-indigo-600 dark:text-indigo-400 whitespace-nowrap">
                          {it.sku}
                        </td>
                        <td className="py-2.5 px-2">
                          <div className="font-semibold text-foreground leading-snug">{it.description}</div>
                          <div className="text-[10px] text-muted-foreground">{it.unit}</div>
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono font-black text-foreground">
                          {it.awardedQty}
                        </td>
                        <td className="py-2.5 px-2 text-center">
                          <span className="inline-flex min-w-[30px] justify-center px-2 py-0.5 rounded-full text-[10.5px] font-mono font-black bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                            {it.remittedQty}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 text-center">
                          <span className="inline-flex min-w-[30px] justify-center px-2 py-0.5 rounded-full text-[10.5px] font-mono font-black bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                            {it.invoicedQty}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 text-center">
                          <span
                            className={`inline-flex min-w-[30px] justify-center px-2 py-0.5 rounded-full text-[10.5px] font-mono font-black border ${
                              pendingInv > 0
                                ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30'
                                : 'bg-muted text-muted-foreground border-border'
                            }`}
                          >
                            {pendingInv}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono font-bold text-foreground whitespace-nowrap">
                          ${Number(it.unitPrice || 0).toFixed(2)}
                        </td>
                        <td
                          className="py-2.5 pr-3 pl-1 text-center"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                className="h-7 w-7 rounded-lg"
                              >
                                <MoreHorizontal size={14} />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-56 rounded-xl">
                              <DropdownMenuItem
                                onClick={() => pushItemToBuilder(it, 'remision', false)}
                                className="text-xs font-semibold gap-2 cursor-pointer"
                              >
                                <Truck size={13} className="text-amber-500" /> Enviar a Nota de Remisión
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() => pushItemToBuilder(it, 'factura', false)}
                                className="text-xs font-semibold gap-2 cursor-pointer"
                              >
                                <Receipt size={13} className="text-indigo-500" /> Facturar Parcial
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() => {
                                  const pending = getPendingForItem(it, 'factura');
                                  if (pending <= 0) {
                                    toast({ title: 'Ya facturado al 100%' });
                                    return;
                                  }
                                  openInvoiceReviewArea([
                                    {
                                      itemId: it.id,
                                      sku: it.sku,
                                      description: it.description,
                                      unit: it.unit,
                                      qty: pending,
                                      maxQty: pending,
                                      unitPrice: it.unitPrice,
                                    },
                                  ]);
                                }}
                                className="text-xs font-semibold gap-2 cursor-pointer"
                              >
                                <CheckCircle2 size={13} className="text-emerald-500" /> Facturar Pendiente ({pendingInv})
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() => onGoToCosts(activeProject.id)}
                                className="text-xs font-semibold gap-2 cursor-pointer"
                              >
                                <BarChart3 size={13} className="text-sky-500" /> Ver Compras / Comparativa
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onClick={() => handleDeleteRow(it)}
                                className="text-xs font-semibold gap-2 text-rose-600 cursor-pointer"
                              >
                                <Trash2 size={13} /> Quitar fila de la hoja
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </Card>

        {/* COLUMNA DERECHA: CONSTRUCTOR RÁPIDO LATERAL (NOTA DE REMISIÓN / FACTURAR DTE) */}
        <Card className="xl:col-span-4 rounded-2xl border-border bg-card shadow-sm overflow-hidden sticky top-4">
          <CardContent className="p-4 space-y-3.5">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-black text-foreground">Constructor Rápido</h4>
              {selectedLines.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedLines([])}
                  className="text-[10.5px] font-bold text-muted-foreground hover:text-rose-500"
                >
                  Limpiar ({selectedLines.length})
                </button>
              )}
            </div>

            {/* Switch Nota de Remisión vs Facturar DTE */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-muted/60 border border-border">
              <button
                type="button"
                onClick={() => {
                  setBuilderMode('remision');
                  setSelectedLines((prev) =>
                    prev
                      .map((l) => {
                        const src = projectItems.find((x) => x.id === l.itemId);
                        const mx = src ? getPendingForItem(src, 'remision') : l.maxQty;
                        return { ...l, maxQty: mx, qty: Math.min(mx, l.qty) };
                      })
                      .filter((l) => l.maxQty > 0)
                  );
                }}
                className={`h-8 rounded-lg text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
                  builderMode === 'remision'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Truck size={13} /> Nota de Remisión
              </button>
              <button
                type="button"
                onClick={() => {
                  setBuilderMode('factura');
                  setSelectedLines((prev) =>
                    prev
                      .map((l) => {
                        const src = projectItems.find((x) => x.id === l.itemId);
                        const mx = src ? getPendingForItem(src, 'factura') : l.maxQty;
                        return { ...l, maxQty: mx, qty: Math.min(mx, l.qty) };
                      })
                      .filter((l) => l.maxQty > 0)
                  );
                }}
                className={`h-8 rounded-lg text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
                  builderMode === 'factura'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Receipt size={13} /> Facturar DTE
              </button>
            </div>

            {/* Ítems seleccionados desde la hoja */}
            {selectedLines.length === 0 ? (
              <div className="p-6 rounded-xl border border-dashed border-border text-center space-y-1.5">
                <p className="text-xs font-bold text-foreground">Sin productos seleccionados</p>
                <p className="text-[11px] text-muted-foreground">
                  Haz clic en cualquier fila de la hoja izquierda (o usa clic derecho) para armar aquí tu{' '}
                  {builderMode === 'remision' ? 'Nota de Remisión' : 'Factura DTE'}.
                </p>
              </div>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {selectedLines.map((line) => (
                  <div
                    key={line.itemId}
                    className="p-2.5 rounded-xl bg-muted/35 border border-border flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-foreground truncate">{line.description}</p>
                      <p className="text-[10px] font-mono text-muted-foreground">
                        {line.sku} · ${line.unitPrice.toFixed(2)} c/u
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[10px] text-muted-foreground">Cant:</span>
                      <Input
                        type="number"
                        min={0.01}
                        max={line.maxQty}
                        step="1"
                        value={line.qty}
                        onChange={(e) => {
                          const v = Math.min(line.maxQty, Math.max(0, parseFloat(e.target.value) || 0));
                          setSelectedLines((prev) =>
                            prev.map((x) => (x.itemId === line.itemId ? { ...x, qty: v } : x))
                          );
                        }}
                        className="h-7 w-16 text-center font-mono font-black text-xs rounded-lg px-1"
                      />
                      <span className="text-[10px] font-mono text-muted-foreground">de {line.maxQty}</span>
                      <button
                        type="button"
                        onClick={() => setSelectedLines((prev) => prev.filter((x) => x.itemId !== line.itemId))}
                        className="text-muted-foreground hover:text-rose-500 p-0.5"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Toggle Parcial / Todo */}
            {selectedLines.length > 0 && (
              <div className="flex items-center justify-between py-1">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <Switch
                    checked={fullPendingMode}
                    onCheckedChange={(checked) => {
                      setFullPendingMode(checked);
                      if (checked) {
                        setSelectedLines((prev) => prev.map((l) => ({ ...l, qty: l.maxQty })));
                      }
                    }}
                  />
                  <span className="text-xs font-bold text-foreground">Parcial / Todo pendiente</span>
                </label>
                <span className="text-[10.5px] font-mono text-muted-foreground">
                  {selectedLines.reduce((s, l) => s + Number(l.qty || 0), 0)} uds
                </span>
              </div>
            )}

            {/* Campos extra rápidos si está en modo Nota de Remisión */}
            {builderMode === 'remision' && selectedLines.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-border/60">
                <Input
                  placeholder={`Destino (ej. ${activeProject.customerName || 'Bodega Institución'})`}
                  value={remDestination}
                  onChange={(e) => setRemDestination(e.target.value)}
                  className="h-8 text-xs rounded-xl"
                />
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    placeholder="Motorista / Entrega"
                    value={remDriver}
                    onChange={(e) => setRemDriver(e.target.value)}
                    className="h-8 text-xs rounded-xl"
                  />
                  <Input
                    placeholder="Placa (opc.)"
                    value={remPlate}
                    onChange={(e) => setRemPlate(e.target.value.toUpperCase())}
                    className="h-8 text-xs font-mono rounded-xl uppercase"
                  />
                </div>
                <Input
                  placeholder="Observaciones de entrega (se imprimen en la Nota de Remisión)..."
                  value={remNotes}
                  onChange={(e) => setRemNotes(e.target.value)}
                  className="h-8 text-xs rounded-xl"
                />

                {/* Cuadro en vivo: Entregado vs. Pendiente */}
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 overflow-hidden">
                  <div className="px-2.5 py-1.5 bg-emerald-500/10 border-b border-emerald-500/20 flex items-center justify-between">
                    <span className="text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                      Cuadro Entregado vs. Pendiente
                    </span>
                    <span className="text-[10px] font-mono text-muted-foreground">Se incluye en DTE-04</span>
                  </div>
                  <div className="overflow-x-auto max-h-36">
                    <table className="w-full text-[10px]">
                      <thead>
                        <tr className="border-b border-border/60 text-muted-foreground font-black">
                          <th className="py-1 px-2 text-left">Producto</th>
                          <th className="py-1 px-1.5 text-center">Adj.</th>
                          <th className="py-1 px-1.5 text-center">Ant.</th>
                          <th className="py-1 px-1.5 text-center text-emerald-600 dark:text-emerald-400">Hoy</th>
                          <th className="py-1 px-1.5 text-center text-amber-600 dark:text-amber-400">Pend.</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/40">
                        {selectedLines.map((l) => {
                          const orig = projectItems.find((p) => p.id === l.itemId);
                          const adj = Number(orig?.awardedQty || l.maxQty || l.qty);
                          const ant = Number(orig?.remittedQty || 0);
                          const hoy = Number(l.qty || 0);
                          const pend = Math.max(0, Number((adj - ant - hoy).toFixed(2)));
                          return (
                            <tr key={`sum-${l.itemId}`}>
                              <td className="py-1 px-2 font-semibold truncate max-w-[115px]" title={l.description}>
                                {l.description}
                              </td>
                              <td className="py-1 px-1.5 text-center font-mono">{adj}</td>
                              <td className="py-1 px-1.5 text-center font-mono text-muted-foreground">{ant}</td>
                              <td className="py-1 px-1.5 text-center font-mono font-black text-emerald-600 dark:text-emerald-400">
                                +{hoy}
                              </td>
                              <td className={`py-1 px-1.5 text-center font-mono font-black ${pend > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600'}`}>
                                {pend}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* Subtotal + CTA principal */}
            <div className="pt-2.5 border-t border-border space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-muted-foreground">Subtotal Seleccionado</span>
                <span className="text-lg font-black font-mono text-foreground">
                  ${builderSubtotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>

              {builderMode === 'remision' ? (
                <Button
                  type="button"
                  onClick={handleGenerateRemission}
                  disabled={isProjectClosed || savingRemission || selectedLines.length === 0}
                  className="w-full h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black gap-1.5 shadow-sm"
                >
                  {savingRemission ? <Loader2 size={14} className="animate-spin" /> : <Truck size={14} />}
                  Generar Nota de Remisión (DTE-04)
                </Button>
              ) : (
                <Button
                  type="button"
                  onClick={() => openInvoiceReviewArea(selectedLines, null)}
                  disabled={selectedLines.length === 0}
                  className="w-full h-10 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black gap-1.5 shadow-sm"
                >
                  <Receipt size={14} /> Revisar y Emitir Factura DTE <ArrowRight size={13} />
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Historial compacto de Notas de Remisión de este proyecto (con botón Convertir a Factura) */}
      {projectRemissions.length > 0 && (
        <Card className="rounded-2xl border-border bg-card shadow-sm overflow-hidden">
          <div className="px-4 py-2.5 border-b border-border bg-muted/25 flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-wider text-foreground flex items-center gap-1.5">
              <Truck size={14} className="text-amber-500" /> Notas de Remisión Emitidas ({projectRemissions.length})
            </span>
            <span className="text-[10.5px] text-muted-foreground">
              Convierte cualquier remisión entregada a Factura DTE en 1 clic
            </span>
          </div>
          <div className="divide-y divide-border/60">
            {projectRemissions.map((rem) => {
              const totalPendingDiff = (rem.items || []).reduce((acc, it) => {
                const dispatched = Number(it.qty || 0);
                const accepted =
                  typeof it.deliveredQty === 'number'
                    ? Math.max(0, Number(it.deliveredQty) - Number(it.returnedQty || 0))
                    : dispatched;
                return acc + Math.max(0, dispatched - accepted);
              }, 0);
              const totalDuplicates = (rem.items || []).reduce(
                (acc, it) => acc + Number(it.duplicateOrExcessQty || 0),
                0
              );
              return (
                <div key={rem.id} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="font-mono font-black text-amber-600 dark:text-amber-400">{rem.correlative}</span>
                    {rem.parentCorrelative && (
                      <Badge variant="outline" className="text-[9px] font-bold border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300">
                        Entrega #{rem.deliverySequence || 2} (de {rem.parentCorrelative})
                      </Badge>
                    )}
                    <span className="text-muted-foreground">{rem.date}</span>
                    <span className="font-semibold text-foreground truncate">{rem.destination}</span>
                    <Badge variant="outline" className="text-[9.5px] font-mono">
                      {rem.items.length} ítem(s) · ${rem.total.toFixed(2)}
                    </Badge>
                    <Badge
                      variant="outline"
                      className={`text-[9.5px] font-black ${
                        rem.status === 'FACTURADA' || rem.status === 'ENTREGADA_COMPLETA'
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                          : rem.status === 'CON_DEVOLUCION' || rem.status === 'ENTREGA_PARCIAL'
                          ? 'border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400'
                          : 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {rem.status === 'FACTURADA'
                        ? `FACTURADA (${rem.invoicedDocNumber || 'OK'})`
                        : rem.status === 'ENTREGADA_COMPLETA'
                        ? 'ENTREGADA 100%'
                        : rem.status === 'ENTREGA_PARCIAL'
                        ? `PARCIAL (Faltan ${totalPendingDiff})`
                        : rem.status === 'CON_DEVOLUCION'
                        ? `CON DEVOLUCIÓN (${totalPendingDiff} pend.)`
                        : 'REMISIONADA'}
                    </Badge>
                    {totalDuplicates > 0 && (
                      <Badge variant="outline" className="text-[9px] font-bold border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300">
                        +{totalDuplicates} doble/sobrante
                      </Badge>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleReprintRemission(rem)}
                      className="h-7 px-2.5 rounded-lg text-[10.5px] font-bold gap-1"
                    >
                      <Printer size={11} /> DTE-04
                    </Button>
                    {rem.status !== 'FACTURADA' && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => openSiteCheckModal(rem)}
                          className="h-7 px-2.5 rounded-lg text-[10.5px] font-bold gap-1 border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10"
                        >
                          <ClipboardCheck size={11} /> Entrega / Incidencias
                        </Button>
                        {totalPendingDiff > 0 && (
                          <Button
                            type="button"
                            size="sm"
                            disabled={generatingFollowupId === rem.id}
                            onClick={() => handleGenerateFollowupRemission(rem)}
                            className="h-7 px-2.5 rounded-lg text-[10.5px] font-black bg-amber-600 hover:bg-amber-700 text-white gap-1"
                          >
                            {generatingFollowupId === rem.id ? (
                              <Loader2 size={11} className="animate-spin" />
                            ) : (
                              <Truck size={11} />
                            )}
                            2ª Remisión ({totalPendingDiff})
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          onClick={() =>
                            openInvoiceReviewArea(
                              rem.items
                                .map((x) => {
                                  const acceptedQty =
                                    typeof x.deliveredQty === 'number'
                                      ? Math.max(0, Number(x.deliveredQty) - Number(x.returnedQty || 0))
                                      : Number(x.qty || 0);
                                  return {
                                    itemId: x.itemId,
                                    sku: x.sku,
                                    description: x.description,
                                    unit: x.unit,
                                    qty: acceptedQty,
                                    maxQty: acceptedQty,
                                    unitPrice: x.unitPrice,
                                  };
                                })
                                .filter((x) => x.qty > 0),
                              rem
                            )
                          }
                          className="h-7 px-2.5 rounded-lg text-[10.5px] font-black bg-indigo-600 hover:bg-indigo-700 text-white gap-1"
                        >
                          <Receipt size={11} /> Facturar Remisión
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* BARRA INFERIOR COMPARATIVA DEL PROYECTO ACTIVO */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="rounded-2xl border-border bg-card p-3.5 shadow-sm">
          <span className="text-[10px] font-black uppercase text-muted-foreground block">Adjudicado OC</span>
          <p className="text-lg font-black font-mono text-foreground mt-0.5">
            ${bottomStats.budget.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
        </Card>
        <Card className="rounded-2xl border-border bg-card p-3.5 shadow-sm">
          <span className="text-[10px] font-black uppercase text-muted-foreground block">Facturado</span>
          <p className="text-lg font-black font-mono text-indigo-600 dark:text-indigo-400 mt-0.5">
            ${bottomStats.invoiced.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
        </Card>
        <Card
          onClick={() => onGoToCosts(activeProject.id)}
          className="rounded-2xl border-border bg-card p-3.5 shadow-sm cursor-pointer hover:border-rose-500/40 transition-colors"
        >
          <span className="text-[10px] font-black uppercase text-muted-foreground block">
            Compras del Proyecto ({bottomStats.purchasesCount} fact.)
          </span>
          <p className="text-lg font-black font-mono text-rose-600 dark:text-rose-400 mt-0.5">
            ${bottomStats.purchasesTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
        </Card>
        <Card
          onClick={onGoToAccounting}
          className="rounded-2xl border-emerald-500/35 bg-emerald-500/[0.06] p-3.5 shadow-sm cursor-pointer hover:bg-emerald-500/10 transition-colors"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] font-black uppercase text-muted-foreground">Utilidad Neta</span>
            <Badge className="bg-emerald-600/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-[9px] font-black">
              Contabilidad ✓
            </Badge>
          </div>
          <p
            className={`text-lg font-black font-mono mt-0.5 ${
              bottomStats.netProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600'
            }`}
          >
            {bottomStats.netProfit >= 0 ? '+' : '-'}$
            {Math.abs(bottomStats.netProfit).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}{' '}
            <span className="text-xs font-bold">({bottomStats.marginPct.toFixed(1)}%)</span>
          </p>
        </Card>
      </div>

      {/* Menú Contextual Flotante de Clic Derecho */}
      {contextRowMenu && (
        <div
          style={{ top: Math.min(contextRowMenu.y, typeof window !== 'undefined' ? window.innerHeight - 210 : contextRowMenu.y), left: Math.min(contextRowMenu.x, typeof window !== 'undefined' ? window.innerWidth - 230 : contextRowMenu.x) }}
          className="fixed z-50 w-56 rounded-xl border border-border bg-popover shadow-2xl p-1 text-xs animate-in fade-in zoom-in-95"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-2.5 py-1.5 text-[10px] font-mono font-bold text-muted-foreground border-b border-border/60 truncate">
            {contextRowMenu.item.sku} · {contextRowMenu.item.description}
          </div>
          <button
            type="button"
            onClick={() => {
              pushItemToBuilder(contextRowMenu.item, 'remision', false);
              setContextRowMenu(null);
            }}
            className="w-full px-2.5 py-2 text-left rounded-lg hover:bg-muted flex items-center gap-2 font-semibold"
          >
            <Truck size={13} className="text-amber-500" /> Enviar a Nota de Remisión
          </button>
          <button
            type="button"
            onClick={() => {
              pushItemToBuilder(contextRowMenu.item, 'factura', false);
              setContextRowMenu(null);
            }}
            className="w-full px-2.5 py-2 text-left rounded-lg hover:bg-muted flex items-center gap-2 font-semibold"
          >
            <Receipt size={13} className="text-indigo-500" /> Facturar Parcial
          </button>
          <button
            type="button"
            onClick={() => {
              const it = contextRowMenu.item;
              const pending = getPendingForItem(it, 'factura');
              setContextRowMenu(null);
              if (pending <= 0) {
                toast({ title: 'Ya facturado al 100%' });
                return;
              }
              openInvoiceReviewArea([
                {
                  itemId: it.id,
                  sku: it.sku,
                  description: it.description,
                  unit: it.unit,
                  qty: pending,
                  maxQty: pending,
                  unitPrice: it.unitPrice,
                },
              ]);
            }}
            className="w-full px-2.5 py-2 text-left rounded-lg hover:bg-muted flex items-center gap-2 font-semibold"
          >
            <CheckCircle2 size={13} className="text-emerald-500" /> Facturar Todo Pendiente
          </button>
          <button
            type="button"
            onClick={() => {
              setContextRowMenu(null);
              onGoToCosts(activeProject.id);
            }}
            className="w-full px-2.5 py-2 text-left rounded-lg hover:bg-muted flex items-center gap-2 font-semibold"
          >
            <BarChart3 size={13} className="text-sky-500" /> Ver Compras del Proyecto
          </button>
        </div>
      )}

      {/* ÁREA DE REVISIÓN Y EMISIÓN DE FACTURA (CHEQUEO PREVIO TRAÍDO DE LA HOJA) */}
      <Dialog open={isInvoiceReviewOpen} onOpenChange={setIsInvoiceReviewOpen}>
        <DialogContent className="sm:max-w-3xl max-h-[90dvh] flex flex-col p-0 overflow-hidden rounded-2xl gap-0">
          <DialogHeader className="px-5 py-4 border-b border-border bg-muted/30 shrink-0">
            <DialogTitle className="text-sm font-black flex items-center gap-2">
              <ShieldCheck size={16} className="text-emerald-500" />
              Revisión y Emisión de Factura Institucional (Desde Hoja de Licitación)
            </DialogTitle>
            <DialogDescription className="text-[11px]">
              Verifica los datos tomados automáticamente de <strong>{activeProject.name}</strong> ({activeProject.purchaseOrder || 'OC'}) antes de emitir e imprimir el DTE.
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-4">
            {/* Datos fiscales y de documento */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-[10px] font-bold uppercase text-muted-foreground">Tipo de DTE</Label>
                <Select value={invoiceDocType} onValueChange={(v: any) => setInvoiceDocType(v)}>
                  <SelectTrigger className="h-9 text-xs font-bold rounded-xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CCF" className="text-xs font-bold">Crédito Fiscal (DTE-03)</SelectItem>
                    <SelectItem value="CF" className="text-xs font-bold">Consumidor Final (DTE-01)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-[10px] font-bold uppercase text-muted-foreground">N° Correlativo / Factura *</Label>
                <Input
                  value={invoiceDocNumber}
                  onChange={(e) => setInvoiceDocNumber(e.target.value)}
                  className="h-9 text-xs font-mono font-bold rounded-xl"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[10px] font-bold uppercase text-muted-foreground">Condición de Pago</Label>
                <div className="flex gap-1.5">
                  <Select value={invoicePaymentMethod} onValueChange={setInvoicePaymentMethod}>
                    <SelectTrigger className="h-9 text-xs font-bold rounded-xl flex-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Credito" className="text-xs">Crédito</SelectItem>
                      <SelectItem value="Transferencia" className="text-xs">Transferencia</SelectItem>
                      <SelectItem value="Cheque" className="text-xs">Cheque</SelectItem>
                      <SelectItem value="Efectivo" className="text-xs">Efectivo</SelectItem>
                    </SelectContent>
                  </Select>
                  {invoicePaymentMethod === 'Credito' && (
                    <Input
                      type="number"
                      value={invoiceCreditDays}
                      onChange={(e) => setInvoiceCreditDays(e.target.value)}
                      className="h-9 w-16 text-xs font-mono font-bold rounded-xl text-center"
                      title="Días de crédito"
                    />
                  )}
                </div>
              </div>
            </div>

            {/* Datos del Receptor */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-muted/25 border border-border">
              <div className="space-y-1">
                <Label className="text-[10px] font-bold uppercase text-muted-foreground">Cliente / Institución *</Label>
                <Input
                  value={invoiceCustomerName}
                  onChange={(e) => setInvoiceCustomerName(e.target.value)}
                  className="h-8 text-xs font-bold rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">NIT / DUI</Label>
                  <Input
                    value={invoiceCustomerNit}
                    onChange={(e) => setInvoiceCustomerNit(e.target.value)}
                    placeholder="0614-..."
                    className="h-8 text-xs font-mono rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">NRC</Label>
                  <Input
                    value={invoiceCustomerNrc}
                    onChange={(e) => setInvoiceCustomerNrc(e.target.value)}
                    placeholder="123456-7"
                    className="h-8 text-xs font-mono rounded-lg"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-[10px] font-bold uppercase text-muted-foreground">Correo DTE (opcional)</Label>
                <Input
                  type="email"
                  value={invoiceCustomerEmail}
                  onChange={(e) => setInvoiceCustomerEmail(e.target.value)}
                  placeholder="compras@institucion.gob.sv"
                  className="h-8 text-xs rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[10px] font-bold uppercase text-muted-foreground">Concepto / Observaciones</Label>
                <Input
                  value={invoiceConcept}
                  onChange={(e) => setInvoiceConcept(e.target.value)}
                  className="h-8 text-xs rounded-lg"
                />
              </div>
            </div>

            {/* Tabla de ítems a facturar (editable en cantidad antes de emitir) */}
            <div className="rounded-xl border border-border overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-muted/50 text-[10px] font-black uppercase text-muted-foreground border-b border-border">
                  <tr>
                    <th className="py-2 px-3 text-left">Código</th>
                    <th className="py-2 px-3 text-left">Producto / Concepto</th>
                    <th className="py-2 px-2 text-center w-24">Cant.</th>
                    <th className="py-2 px-3 text-right">P. Unit.</th>
                    <th className="py-2 px-3 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {invoiceReviewItems.map((it) => (
                    <tr key={it.itemId}>
                      <td className="py-2 px-3 font-mono font-bold text-indigo-600 dark:text-indigo-400">{it.sku}</td>
                      <td className="py-2 px-3 font-semibold">{it.description}</td>
                      <td className="py-2 px-2 text-center">
                        <Input
                          type="number"
                          min={0.01}
                          max={it.maxQty}
                          value={it.qty}
                          onChange={(e) => {
                            const v = Math.min(it.maxQty, Math.max(0, parseFloat(e.target.value) || 0));
                            setInvoiceReviewItems((prev) =>
                              prev.map((x) => (x.itemId === it.itemId ? { ...x, qty: v } : x))
                            );
                          }}
                          className="h-7 w-20 mx-auto text-center font-mono font-bold text-xs rounded-lg"
                        />
                      </td>
                      <td className="py-2 px-3 text-right font-mono">${it.unitPrice.toFixed(2)}</td>
                      <td className="py-2 px-3 text-right font-mono font-black">
                        ${(Number(it.qty) * Number(it.unitPrice)).toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Opciones fiscales y totales finales */}
            {(() => {
              const gross = invoiceReviewItems.reduce((s, i) => s + Number(i.qty) * Number(i.unitPrice), 0);
              const grav = gross / 1.13;
              const iva = gross - grav;
              const ret1 = invoiceApplyRetention1 ? grav * 0.01 : 0;
              const net = Math.max(0, gross - ret1);
              return (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                  <div className="space-y-2">
                    <label className="flex items-center gap-2 cursor-pointer text-xs font-bold">
                      <Switch checked={invoiceApplyRetention1} onCheckedChange={setInvoiceApplyRetention1} />
                      <span>Aplicar Retención 1% IVA (Gobierno / Gran Contrib.)</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer text-xs font-bold">
                      <Switch checked={invoiceDeductStock} onCheckedChange={setInvoiceDeductStock} />
                      <span>Descontar del inventario (si el SKU existe en bodega)</span>
                    </label>
                  </div>
                  <div className="p-3 rounded-xl bg-muted/40 border border-border space-y-1 text-xs font-mono">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Gravado:</span>
                      <span>${grav.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">IVA (13%):</span>
                      <span>${iva.toFixed(2)}</span>
                    </div>
                    {ret1 > 0 && (
                      <div className="flex justify-between text-amber-600 dark:text-amber-400">
                        <span>Retención 1%:</span>
                        <span>-${ret1.toFixed(2)}</span>
                      </div>
                    )}
                    <div className="flex justify-between pt-1.5 border-t border-border text-sm font-black text-emerald-600 dark:text-emerald-400">
                      <span>TOTAL A PAGAR:</span>
                      <span>${net.toFixed(2)}</span>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>

          <DialogFooter className="px-5 py-3 border-t border-border bg-muted/20 shrink-0 flex flex-row justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setIsInvoiceReviewOpen(false)} className="h-9 rounded-xl text-xs">
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={isProjectClosed || emittingInvoice || invoiceReviewItems.length === 0}
              onClick={handleConfirmEmitInvoice}
              className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black gap-1.5"
            >
              {emittingInvoice ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={14} />}
              Confirmar, Emitir e Imprimir Factura DTE
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL DE CIERRE / REAPERTURA DE PROYECTO PROTEGIDO CON PIN INTERNO */}
      <Dialog open={pinModalOpen} onOpenChange={setPinModalOpen}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              {pinModalAction === 'close' ? (
                <Lock size={17} className="text-rose-500" />
              ) : (
                <Unlock size={17} className="text-amber-500" />
              )}
              {pinModalAction === 'close' ? 'Cerrar y Finalizar Proyecto' : 'Reabrir Proyecto Finalizado'}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {pinModalAction === 'close'
                ? 'Al cerrar el proyecto se bloquearán nuevas remisiones, facturas y ediciones en la Hoja Viva. Requiere PIN de autorización interno.'
                : 'Ingresa el PIN de autorización interno para volver a habilitar ediciones en este proyecto.'}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div className="p-3 rounded-xl bg-muted/40 border border-border text-xs space-y-1">
              <p className="font-black text-foreground">{activeProject.name}</p>
              <div className="flex justify-between text-muted-foreground">
                <span>Adjudicado OC:</span>
                <strong className="font-mono text-foreground">${bottomStats.budget.toFixed(2)}</strong>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Facturado:</span>
                <strong className="font-mono text-indigo-600 dark:text-indigo-400">${bottomStats.invoiced.toFixed(2)}</strong>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Utilidad Neta:</span>
                <strong className={`font-mono ${bottomStats.netProfit >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                  ${bottomStats.netProfit.toFixed(2)}
                </strong>
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-bold">PIN de Autorización Interno</Label>
              <Input
                type="password"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="Ingresa tu PIN..."
                value={pinInput}
                onChange={(e) => {
                  setPinInput(e.target.value);
                  setPinError('');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleConfirmPinProjectStatus();
                  }
                }}
                className="h-10 text-center font-mono text-base tracking-[0.35em] rounded-xl"
              />
              {pinError && <p className="text-[11px] font-bold text-rose-500">{pinError}</p>}
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setPinModalOpen(false)} className="h-9 rounded-xl text-xs">
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={pinVerifying || pinInput.trim().length < 4}
              onClick={handleConfirmPinProjectStatus}
              className={`h-9 px-4 rounded-xl text-xs font-black text-white gap-1.5 ${
                pinModalAction === 'close' ? 'bg-rose-600 hover:bg-rose-700' : 'bg-amber-600 hover:bg-amber-700'
              }`}
            >
              {pinVerifying ? <Loader2 size={13} className="animate-spin" /> : <ShieldCheck size={14} />}
              {pinModalAction === 'close' ? 'Confirmar Cierre' : 'Confirmar Reapertura'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL DE VERIFICACIÓN DE ENTREGA EN SITIO E INCIDENCIAS (Faltantes, Devoluciones, Dobles) */}
      <Dialog open={Boolean(siteCheckRem)} onOpenChange={(o) => !o && setSiteCheckRem(null)}>
        <DialogContent className="max-w-4xl rounded-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <ClipboardCheck size={17} className="text-amber-500" />
              Seguimiento de Entrega en Sitio — {siteCheckRem?.correlative}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Registra exactamente cuánto entregó el proveedor/transporte, si hubo faltantes, devoluciones o productos dobles. El saldo faltante quedará listo para emitir una 2ª Nota de Remisión al cliente.
            </DialogDescription>
          </DialogHeader>

          {siteCheckRem && (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold">Persona que recibe en sitio</Label>
                  <Input
                    value={siteReceiverInput}
                    onChange={(e) => setSiteReceiverInput(e.target.value)}
                    placeholder="Nombre del encargado / guardalmacén que recibe..."
                    className="h-9 text-xs rounded-xl"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold">Observaciones generales de campo</Label>
                  <Input
                    value={siteFieldObsInput}
                    onChange={(e) => setSiteFieldObsInput(e.target.value)}
                    placeholder="Ej. Proveedor entregó parcial, 2 cajas dañadas devueltas..."
                    className="h-9 text-xs rounded-xl"
                  />
                </div>
              </div>

              <div className="border border-border rounded-xl overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-muted/40 border-b border-border">
                    <tr>
                      <th className="p-2 text-left font-black text-[10px] uppercase">Producto / SKU</th>
                      <th className="p-2 text-center font-black text-[10px] uppercase w-20">Remisionado</th>
                      <th className="p-2 text-center font-black text-[10px] uppercase w-24">Entregado Real</th>
                      <th className="p-2 text-center font-black text-[10px] uppercase w-20">Faltante</th>
                      <th className="p-2 text-center font-black text-[10px] uppercase w-24">Devuelto</th>
                      <th className="p-2 text-center font-black text-[10px] uppercase w-24">Vino Doble</th>
                      <th className="p-2 text-left font-black text-[10px] uppercase min-w-[160px]">Proveedor / Observación</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {siteCheckRows.map((row, idx) => {
                      const dispatched = Number(row.qty || 0);
                      const delivered = Number(row.deliveredQty ?? dispatched);
                      const shortage = Math.max(0, Number((dispatched - delivered).toFixed(4)));
                      return (
                        <tr key={row.itemId || idx}>
                          <td className="p-2">
                            <div className="font-bold text-foreground">{row.description}</div>
                            <div className="text-[10px] font-mono text-muted-foreground">{row.sku} · {row.unit}</div>
                          </td>
                          <td className="p-2 text-center font-mono font-black">{dispatched}</td>
                          <td className="p-2">
                            <Input
                              type="number"
                              min={0}
                              max={dispatched}
                              step="any"
                              value={row.deliveredQty ?? dispatched}
                              onChange={(e) => {
                                const val = Math.max(0, parseFloat(e.target.value) || 0);
                                setSiteCheckRows((prev) =>
                                  prev.map((r, i) => (i === idx ? { ...r, deliveredQty: val } : r))
                                );
                              }}
                              className="h-8 text-center font-mono text-xs"
                            />
                          </td>
                          <td className="p-2 text-center font-mono font-black">
                            <span className={shortage > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600'}>
                              {shortage}
                            </span>
                          </td>
                          <td className="p-2">
                            <Input
                              type="number"
                              min={0}
                              step="any"
                              value={row.returnedQty ?? 0}
                              onChange={(e) => {
                                const val = Math.max(0, parseFloat(e.target.value) || 0);
                                setSiteCheckRows((prev) =>
                                  prev.map((r, i) => (i === idx ? { ...r, returnedQty: val } : r))
                                );
                              }}
                              className="h-8 text-center font-mono text-xs"
                            />
                          </td>
                          <td className="p-2">
                            <Input
                              type="number"
                              min={0}
                              step="any"
                              value={row.duplicateOrExcessQty ?? 0}
                              onChange={(e) => {
                                const val = Math.max(0, parseFloat(e.target.value) || 0);
                                setSiteCheckRows((prev) =>
                                  prev.map((r, i) => (i === idx ? { ...r, duplicateOrExcessQty: val } : r))
                                );
                              }}
                              className="h-8 text-center font-mono text-xs"
                            />
                          </td>
                          <td className="p-2 space-y-1">
                            <Input
                              value={row.supplierName || ''}
                              onChange={(e) =>
                                setSiteCheckRows((prev) =>
                                  prev.map((r, i) => (i === idx ? { ...r, supplierName: e.target.value } : r))
                                )
                              }
                              placeholder="Proveedor (opcional)"
                              className="h-7 text-[11px]"
                            />
                            <Input
                              value={row.incidenceNote || ''}
                              onChange={(e) =>
                                setSiteCheckRows((prev) =>
                                  prev.map((r, i) => (i === idx ? { ...r, incidenceNote: e.target.value } : r))
                                )
                              }
                              placeholder="Detalle (dañado, incompleto, doble...)"
                              className="h-7 text-[11px]"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center gap-2 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-800 dark:text-amber-300">
                <AlertTriangle size={14} className="shrink-0" />
                Al guardar, las unidades faltantes o devueltas se liberan del conteo remisionado para que puedas generar inmediatamente la <strong>2ª Nota de Remisión</strong> por el saldo pendiente.
              </div>
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setSiteCheckRem(null)}>
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={savingSiteCheck}
              onClick={handleSaveSiteCheck}
              className="bg-amber-600 hover:bg-amber-700 text-white font-black gap-1.5"
            >
              {savingSiteCheck ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={14} />}
              Guardar Acta de Entrega
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
