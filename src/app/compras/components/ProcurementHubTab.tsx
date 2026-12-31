'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Download,
  FileCheck2,
  FileSpreadsheet,
  Loader2,
  Lock,
  Mail,
  MessageCircle,
  PackageCheck,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Store,
  Trash2,
  Warehouse,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { supabase } from '@/supabase/client';
import { fetchAllSupabaseRows } from '@/lib/supabase-pagination';
import { useUser } from '@/supabase/use-user';
import { useToast } from '@/hooks/use-toast';
import { loadPrintBranding } from '@/lib/print-engine';
import { sendDocumentEmailClient } from '@/lib/mail/client-mail';
import ProcurementRequisitionSheet from '@/components/ProcurementRequisitionSheet';
import { EntityThreadButton } from '@/components/EntityThreadButton';
import {
  FormalPurchaseOrder,
  PROCUREMENT_UPDATED_EVENT,
  RequisitionItemRecord,
  approvePurchaseOrderWithPin,
  createFormalPurchaseOrder,
  deduplicatePendingRequisitionItems,
  deleteFormalPurchaseOrder,
  deleteRequisitionItem,
  downloadFormalPoPdf,
  exportFormalPoExcel,
  loadFormalPurchaseOrders,
  loadRequisitionItems,
  markPurchaseOrderSent,
  updateDraftPurchaseOrderItems,
} from '@/lib/procurement-flow';

interface ProcurementHubTabProps {
  onReceiveFormalPo: (po: FormalPurchaseOrder) => void;
  onSwitchTab?: (tab: 'registro' | 'gmail') => void;
}

export default function ProcurementHubTab({ onReceiveFormalPo, onSwitchTab }: ProcurementHubTabProps) {
  const { user, branchId } = useUser();
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [reqItems, setReqItems] = useState<RequisitionItemRecord[]>([]);
  const [pos, setPos] = useState<FormalPurchaseOrder[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [activeStepView, setActiveStepView] = useState<'hojas' | 'borradores' | 'envio' | 'recepcion'>('hojas');
  const [showSalaSheetModal, setShowSalaSheetModal] = useState(false);
  // Modo ágil por defecto: OC solo con productos y cantidades (precio opcional / según factura DTE del proveedor)
  const [includePricesInPo, setIncludePricesInPo] = useState(false);

  // Edición de costos/cantidades en OC BORRADOR y Modal de Aprobación con PIN
  const [editingPo, setEditingPo] = useState<FormalPurchaseOrder | null>(null);
  const [draftEdits, setDraftEdits] = useState<
    Record<string, { ordered_qty: number; agreed_unit_cost: number; presentation: string }>
  >({});
  const [savingDraft, setSavingDraft] = useState(false);

  const [approvingPo, setApprovingPo] = useState<FormalPurchaseOrder | null>(null);
  const [approvalPin, setApprovalPin] = useState('');
  const [approvingLoading, setApprovingLoading] = useState(false);

  const [busyPoActionId, setBusyPoActionId] = useState<string | null>(null);

  // Modal: Nueva OC Directa desde Circuito OC (con aprobación PIN opcional al instante)
  const [showNewDirectPoModal, setShowNewDirectPoModal] = useState(false);
  const [directPoSupplierId, setDirectPoSupplierId] = useState('');
  const [directPoWarehouse, setDirectPoWarehouse] = useState('');
  const [directPoScope, setDirectPoScope] = useState<'BODEGA' | 'SALA_VENTAS' | 'CONSOLIDADA'>('BODEGA');
  const [directPoPaymentTerms, setDirectPoPaymentTerms] = useState('Crédito 30 días');
  const [directPoNotes, setDirectPoNotes] = useState('');
  const [directPoSearch, setDirectPoSearch] = useState('');
  const [directPoVisibleLimit, setDirectPoVisibleLimit] = useState<number>(100);
  const [directPoCatalog, setDirectPoCatalog] = useState<Array<{ sku: string; name: string; cost: number; unit: string }>>([]);
  const [directPoItems, setDirectPoItems] = useState<Array<{ sku: string; description: string; presentation: string; qty: number; cost: number }>>([]);
  const [creatingDirectPo, setCreatingDirectPo] = useState(false);

  const openNewDirectPoModal = async () => {
    setDirectPoSupplierId(suppliers[0]?.id || '');
    setDirectPoWarehouse(warehouses[0]?.name || 'Bodega Principal');
    setDirectPoScope('BODEGA');
    setDirectPoPaymentTerms('Crédito 30 días');
    setDirectPoNotes('');
    setDirectPoSearch('');
    setDirectPoVisibleLimit(100);
    setDirectPoItems([]);
    setShowNewDirectPoModal(true);
    if (directPoCatalog.length === 0) {
      const data = await fetchAllSupabaseRows<any>('inventory', 'sku, name, cost, unit', {
        orderBy: 'name',
      });
      setDirectPoCatalog(
        (data || []).map((r: any) => ({
          sku: String(r.sku || '').toUpperCase(),
          name: String(r.name || r.sku || ''),
          cost: Number(r.cost || 0),
          unit: String(r.unit || 'Unidad'),
        }))
      );
    }
  };

  const matchedDirectCatalog = useMemo(() => {
    const q = directPoSearch.trim().toLowerCase();
    return directPoCatalog.filter(
      (p) => !q || p.sku.toLowerCase().includes(q) || p.name.toLowerCase().includes(q)
    );
  }, [directPoCatalog, directPoSearch]);

  const filteredDirectCatalog = useMemo(() => {
    return matchedDirectCatalog.slice(0, directPoVisibleLimit);
  }, [matchedDirectCatalog, directPoVisibleLimit]);

  const handleCreateDirectPo = async (openPinAfter: boolean) => {
    const sup = suppliers.find((s) => s.id === directPoSupplierId);
    if (!sup) {
      toast({ variant: 'destructive', title: 'Selecciona un proveedor', description: 'Elige el proveedor de la Orden de Compra.' });
      return;
    }
    if (directPoItems.length === 0) {
      toast({ variant: 'destructive', title: 'Agrega productos', description: 'Agrega al menos 1 producto a la Orden de Compra.' });
      return;
    }
    setCreatingDirectPo(true);
    try {
      const expDate = new Date();
      expDate.setDate(expDate.getDate() + 5);
      const res = await createFormalPurchaseOrder({
        supplierId: sup.id,
        supplierName: sup.name,
        supplierNit: sup.nit || null,
        supplierEmail: sup.email || null,
        supplierPhone: sup.phone || null,
        destinationWarehouse: directPoWarehouse || warehouses[0]?.name || 'Bodega Principal',
        originScope: directPoScope,
        paymentTerms: directPoPaymentTerms || 'Crédito 30 días',
        expectedDate: expDate.toISOString().slice(0, 10),
        includeIva: includePricesInPo,
        notes: directPoNotes.trim() || undefined,
        createdBy: user?.email || 'Compras',
        sucursalId: branchId || (typeof window !== 'undefined' ? localStorage.getItem('active_branch_id') : null),
        items: directPoItems.map((it) => {
          const intQty = Math.max(1, Math.ceil(Number(it.qty || 1)));
          return {
            sku: it.sku,
            description: it.description,
            presentation: it.presentation || 'Unidad',
            qty_bodega: directPoScope === 'SALA_VENTAS' ? 0 : intQty,
            qty_sala: directPoScope === 'SALA_VENTAS' ? intQty : 0,
            ordered_qty: intQty,
            agreed_unit_cost: includePricesInPo ? Number(it.cost || 0) : 0,
            requisition_item_ids: [],
          };
        }),
      });
      if (!res.ok || !res.po) {
        toast({ variant: 'destructive', title: 'Error creando OC', description: res.error || 'Intenta nuevamente.' });
        return;
      }
      setShowNewDirectPoModal(false);
      toast({
        title: `OC ${res.po.po_number} creada ✓`,
        description: openPinAfter
          ? 'Ingresa el PIN de seguridad para autorizarla de inmediato.'
          : 'Guardada en Borrador para revisión y autorización con PIN.',
      });
      setActiveStepView('borradores');
      if (openPinAfter) {
        setApprovingPo(res.po);
        setApprovalPin('');
      }
      await loadAll();
    } finally {
      setCreatingDirectPo(false);
    }
  };

  const handleDownloadExcelBackup = async (po: FormalPurchaseOrder) => {
    setBusyPoActionId(po.id);
    try {
      const branding = await loadPrintBranding('purchases');
      const ok = await exportFormalPoExcel(po, branding);
      if (!ok) {
        toast({
          variant: 'destructive',
          title: 'No se pudo generar Excel',
          description: 'Intenta nuevamente.',
        });
      } else {
        toast({
          title: `Excel descargado (${po.po_number}) ✓`,
          description: 'Formato alineado al PDF con datos de empresa y autorización.',
        });
      }
    } finally {
      setBusyPoActionId(null);
    }
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [reqs, poList, supRes, whRes] = await Promise.all([
        loadRequisitionItems(),
        loadFormalPurchaseOrders(),
        supabase.from('suppliers').select('id, name, nit, email, phone').order('name').limit(300),
        supabase.from('warehouses').select('id, name').order('name'),
      ]);
      setReqItems(reqs);
      setPos(poList);
      setSuppliers(supRes.data || []);
      setWarehouses(whRes.data || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
    const onUpd = () => {
      void loadAll();
    };
    window.addEventListener(PROCUREMENT_UPDATED_EVENT, onUpd);
    window.addEventListener('nexway:global-refresh', onUpd);
    return () => {
      window.removeEventListener(PROCUREMENT_UPDATED_EVENT, onUpd);
      window.removeEventListener('nexway:global-refresh', onUpd);
    };
  }, [loadAll]);

  // Agrupación de líneas PENDIENTES por Proveedor (Bodega lado a lado con Sala de Ventas)
  const pendingBySupplier = useMemo(() => {
    const map = new Map<
      string,
      {
        supplierName: string;
        supplierObj: any | null;
        bodega: RequisitionItemRecord[];
        sala: RequisitionItemRecord[];
      }
    >();

    reqItems
      .filter((r) => r.status === 'PENDIENTE')
      .forEach((r) => {
        const key = (r.supplier_name || 'SIN PROVEEDOR ASIGNADO').trim();
        if (!map.has(key)) {
          const supObj =
            suppliers.find((s) => s.id === r.supplier_id) ||
            suppliers.find((s) => String(s.name || '').toLowerCase() === key.toLowerCase()) ||
            null;
          map.set(key, { supplierName: key, supplierObj: supObj, bodega: [], sala: [] });
        }
        const entry = map.get(key)!;
        if (r.origin_area === 'BODEGA') entry.bodega.push(r);
        else entry.sala.push(r);
      });

    return Array.from(map.values()).sort((a, b) => a.supplierName.localeCompare(b.supplierName));
  }, [reqItems, suppliers]);

  const counts = useMemo(() => {
    const pendingReqs = reqItems.filter((r) => r.status === 'PENDIENTE').length;
    const draftPos = pos.filter((p) => p.status === 'BORRADOR').length;
    const readyToSend = pos.filter((p) => p.status === 'APROBADA').length;
    const sentOrPartial = pos.filter((p) => p.status === 'ENVIADA' || p.status === 'RECIBIDA_PARCIAL').length;
    return { pendingReqs, draftPos, readyToSend, sentOrPartial };
  }, [reqItems, pos]);

  const duplicatePendingCount = useMemo(() => {
    const seen = new Set<string>();
    let dups = 0;
    reqItems
      .filter((r) => r.status === 'PENDIENTE')
      .forEach((r) => {
        const k = `${r.origin_area}::${String(r.product_sku || '').trim().toUpperCase()}`;
        if (seen.has(k)) dups++;
        else seen.add(k);
      });
    return dups;
  }, [reqItems]);

  const handleDeleteReqLine = async (it: RequisitionItemRecord) => {
    if (
      typeof window !== 'undefined' &&
      !window.confirm(`¿Borrar "${it.product_name}" [${it.product_sku}] de la Hoja de Pedido (${it.origin_area === 'BODEGA' ? 'Bodega' : 'Sala de Ventas'})?`)
    ) {
      return;
    }
    setBusyPoActionId(it.id);
    try {
      const res = await deleteRequisitionItem(it.id, it.origin_area);
      if (!res.ok) {
        toast({ variant: 'destructive', title: 'No se pudo borrar', description: res.error });
        return;
      }
      toast({ title: 'Ítem eliminado de la Hoja de Pedido', description: `[${it.product_sku}] ${it.product_name}` });
      await loadAll();
    } finally {
      setBusyPoActionId(null);
    }
  };

  const handleCleanDuplicateReqs = async () => {
    setBusyPoActionId('dedup');
    try {
      const { removed } = await deduplicatePendingRequisitionItems();
      toast({
        title: removed > 0 ? `${removed} duplicado(s) eliminados ✓` : 'Sin duplicados',
        description: 'Tu Hoja de Pedido quedó limpia sin líneas repetidas.',
      });
      await loadAll();
    } finally {
      setBusyPoActionId(null);
    }
  };

  const handleGeneratePoForSupplier = async (
    group: {
      supplierName: string;
      supplierObj: any | null;
      bodega: RequisitionItemRecord[];
      sala: RequisitionItemRecord[];
    },
    scope: 'CONSOLIDADA' | 'BODEGA' | 'SALA_VENTAS',
    openPinAfter = false
  ) => {
    if (busyPoActionId) return;
    const selectedLines =
      scope === 'BODEGA'
        ? group.bodega
        : scope === 'SALA_VENTAS'
        ? group.sala
        : [...group.bodega, ...group.sala];

    if (selectedLines.length === 0) return;
    setBusyPoActionId(`gen-${group.supplierName}`);
    try {

    // Consolidar por SKU dejando explícito cuánto va para Bodega y cuánto para Sala de Ventas
    const skuMap = new Map<
      string,
      {
        sku: string;
        description: string;
        presentation: string;
        qty_bodega: number;
        qty_sala: number;
        ordered_qty: number;
        agreed_unit_cost: number;
        requisition_item_ids: string[];
      }
    >();

    selectedLines.forEach((line) => {
      const k = line.product_sku.toUpperCase();
      const prev = skuMap.get(k);
      const intReqQty = Math.max(1, Math.ceil(Number(line.requested_qty || 1)));
      const addBod = line.origin_area === 'BODEGA' ? intReqQty : 0;
      const addSal = line.origin_area === 'SALA_VENTAS' ? intReqQty : 0;
      const unitCost = includePricesInPo ? Number(line.estimated_unit_cost || 0) : 0;
      if (!prev) {
        skuMap.set(k, {
          sku: k,
          description: line.product_name,
          presentation: line.presentation || 'Unidad',
          qty_bodega: addBod,
          qty_sala: addSal,
          ordered_qty: addBod + addSal,
          agreed_unit_cost: unitCost,
          requisition_item_ids: [line.id],
        });
      } else {
        prev.qty_bodega += addBod;
        prev.qty_sala += addSal;
        prev.ordered_qty = prev.qty_bodega + prev.qty_sala;
        prev.requisition_item_ids.push(line.id);
        if (includePricesInPo && prev.agreed_unit_cost <= 0 && line.estimated_unit_cost > 0) {
          prev.agreed_unit_cost = line.estimated_unit_cost;
        }
      }
    });

    const expDate = new Date();
    expDate.setDate(expDate.getDate() + 5);

    const res = await createFormalPurchaseOrder({
      supplierId: group.supplierObj?.id || null,
      supplierName: group.supplierObj?.name || group.supplierName,
      supplierNit: group.supplierObj?.nit || null,
      supplierEmail: group.supplierObj?.email || null,
      supplierPhone: group.supplierObj?.phone || null,
      destinationWarehouse: warehouses[0]?.name || 'Bodega Principal',
      originScope: scope,
      paymentTerms: 'Crédito 30 días',
      expectedDate: expDate.toISOString().slice(0, 10),
      includeIva: includePricesInPo,
      createdBy: user?.email || 'Compras',
      sucursalId:
        branchId || (typeof window !== 'undefined' ? localStorage.getItem('active_branch_id') : null),
      items: Array.from(skuMap.values()),
    });

    if (!res.ok || !res.po) {
      toast({ variant: 'destructive', title: 'Error generando OC', description: res.error || 'Intenta nuevamente.' });
      return;
    }

    toast({
      title: `OC ${res.po.po_number} creada en BORRADOR`,
      description: openPinAfter
        ? 'Ingresa tu PIN para autorizarla de inmediato y pasar al envío PDF.'
        : includePricesInPo
        ? 'Revisa cantidades y costos referenciales, luego aprueba con PIN para enviarla.'
        : 'OC generada por productos y cantidades (precio según factura del proveedor). Aprueba con PIN para enviarla.',
    });
    setActiveStepView('borradores');
    if (openPinAfter) {
      setApprovingPo(res.po);
      setApprovalPin('');
    }
    await loadAll();
    } finally {
      setBusyPoActionId(null);
    }
  };

  const handleDeletePo = async (po: FormalPurchaseOrder) => {
    if (
      typeof window !== 'undefined' &&
      !window.confirm(
        `¿Deseas borrar la Orden de Compra ${po.po_number} (${po.supplier_name})? Los productos regresarán a la Hoja de Pedido como Pendientes.`
      )
    ) {
      return;
    }
    setBusyPoActionId(po.id);
    try {
      const res = await deleteFormalPurchaseOrder(po);
      if (!res.ok) {
        toast({ variant: 'destructive', title: 'No se pudo borrar', description: res.error });
        return;
      }
      toast({
        title: `OC ${po.po_number} borrada`,
        description: 'Las solicitudes vinculadas volvieron a Pendientes.',
      });
      await loadAll();
    } finally {
      setBusyPoActionId(null);
    }
  };

  const openDraftEditor = (po: FormalPurchaseOrder) => {
    setEditingPo(po);
    const map: Record<string, { ordered_qty: number; agreed_unit_cost: number; presentation: string }> = {};
    po.items.forEach((it) => {
      map[it.id] = {
        ordered_qty: it.ordered_qty,
        agreed_unit_cost: it.agreed_unit_cost,
        presentation: it.presentation || 'Unidad',
      };
    });
    setDraftEdits(map);
  };

  const handleSaveDraftEdits = async () => {
    if (!editingPo) return;
    setSavingDraft(true);
    try {
      const payload = editingPo.items.map((it) => ({
        id: it.id,
        ordered_qty: Math.max(1, Math.ceil(Number(draftEdits[it.id]?.ordered_qty ?? it.ordered_qty) || 1)),
        agreed_unit_cost: Math.max(0, Number(draftEdits[it.id]?.agreed_unit_cost ?? it.agreed_unit_cost) || 0),
        presentation: draftEdits[it.id]?.presentation || it.presentation || 'Unidad',
      }));
      const hasAnyPrice = payload.some((p) => p.agreed_unit_cost > 0);
      const res = await updateDraftPurchaseOrderItems(editingPo.id, payload, hasAnyPrice);
      if (!res.ok) {
        toast({ variant: 'destructive', title: 'Error', description: res.error });
        return;
      }
      toast({ title: 'Borrador actualizado ✓', description: `${editingPo.po_number} lista para aprobación PIN.` });
      setEditingPo(null);
      await loadAll();
    } finally {
      setSavingDraft(false);
    }
  };

  const handleConfirmPinApproval = async () => {
    if (!approvingPo) return;
    setApprovingLoading(true);
    try {
      const res = await approvePurchaseOrderWithPin(approvingPo, approvalPin, user?.email || undefined);
      if (!res.ok) {
        toast({ variant: 'destructive', title: 'PIN inválido', description: res.error });
        return;
      }
      toast({
        title: `OC ${approvingPo.po_number} APROBADA Y CONGELADA 🔐`,
        description: `Autorizada por ${res.approvedBy}. Ahora puedes enviarla en PDF por Correo o WhatsApp.`,
      });
      setApprovingPo(null);
      setApprovalPin('');
      setActiveStepView('envio');
      await loadAll();
    } finally {
      setApprovingLoading(false);
    }
  };

  const handleDownloadPdfBackup = async (po: FormalPurchaseOrder) => {
    setBusyPoActionId(po.id);
    try {
      const branding = await loadPrintBranding('purchases');
      const ok = await downloadFormalPoPdf(po, branding);
      if (!ok) {
        toast({
          variant: 'destructive',
          title: 'No se pudo descargar PDF',
          description: 'Verifica la conexión con el servidor e intenta nuevamente.',
        });
      } else {
        toast({ title: `PDF descargado: ${po.po_number}.pdf`, description: 'Respaldo formal listo.' });
      }
    } finally {
      setBusyPoActionId(null);
    }
  };

  const handleSendPoByEmail = async (po: FormalPurchaseOrder) => {
    const targetEmail =
      (po.supplier_email || '').trim() ||
      (typeof window !== 'undefined' ? window.prompt(`Correo oficial de ${po.supplier_name}:`, '') || '' : '');
    if (!targetEmail.trim()) return;

    setBusyPoActionId(po.id);
    try {
      const res = await sendDocumentEmailClient({
        docCategory: 'COMPRA_DTE',
        correlative: po.po_number,
        docTypeLabel: 'Orden de Compra Oficial',
        to: targetEmail.trim(),
        subject: `Orden de Compra Oficial ${po.po_number} — ${po.supplier_name}`,
        customerName: po.supplier_name,
        total: po.total,
        subtotal: po.subtotal,
        iva: po.iva,
        paymentMethod: po.payment_terms,
        items: po.items.map((it) => ({
          sku: it.sku,
          name: `${it.description} (${it.presentation}) [Bod:${it.qty_bodega} / Sala:${it.qty_sala}]`,
          quantity: it.ordered_qty,
          price: it.agreed_unit_cost,
          total: Number((it.ordered_qty * it.agreed_unit_cost).toFixed(2)),
        })),
        customNote: `Orden de Compra aprobada por ${po.approved_by || 'Gerencia'}. Entrega en: ${po.destination_warehouse}. Referenciar ${po.po_number} en su DTE.`,
      });

      if (!res.ok) {
        toast({ variant: 'destructive', title: 'Error enviando correo', description: res.error });
        return;
      }

      await markPurchaseOrderSent(po, 'EMAIL', user?.email || 'Compras');
      toast({
        title: `OC ${po.po_number} ENVIADA por Correo ✉️`,
        description: `PDF despachado a ${targetEmail.trim()} y registrado en bitácora de respaldo.`,
      });
      await loadAll();
    } finally {
      setBusyPoActionId(null);
    }
  };

  const handleSendPoByWhatsapp = async (po: FormalPurchaseOrder) => {
    setBusyPoActionId(po.id);
    try {
      const branding = await loadPrintBranding('purchases');
      // 1. Descargar automáticamente el PDF oficial para adjuntarlo en WhatsApp al instante
      await downloadFormalPoPdf(po, branding);

      // 2. Construir mensaje formal prellenado con resumen de la OC
      const rawPhone = String(po.supplier_phone || '').replace(/\D/g, '');
      const phone = rawPhone.length === 8 ? `503${rawPhone}` : rawPhone;
      const hasPrices = po.items.some((it) => Number(it.agreed_unit_cost || 0) > 0);
      const linesTxt = po.items
        .slice(0, 15)
        .map((it, idx) => {
          const intQty = Math.max(1, Math.ceil(Number(it.ordered_qty || 1)));
          return hasPrices
            ? `${idx + 1}. [${it.sku}] ${it.description} (${it.presentation}) — Cant: ${intQty} x $${it.agreed_unit_cost.toFixed(2)}`
            : `${idx + 1}. [${it.sku}] ${it.description} (${it.presentation}) — Cant: ${intQty}`;
        })
        .join('\n');

      const totalUnits = po.items.reduce((acc, it) => acc + Math.max(1, Math.ceil(Number(it.ordered_qty || 1))), 0);
      const msg = [
        `Estimado proveedor *${po.supplier_name}*,`,
        `Adjuntamos nuestra *Orden de Compra Oficial ${po.po_number}* de *${branding.companyName}*:`,
        `• Entregar en: ${po.destination_warehouse}`,
        `• Condición: ${po.payment_terms}`,
        '',
        linesTxt,
        po.items.length > 15 ? `... (+${po.items.length - 15} ítems en el PDF adjunto)` : '',
        '',
        hasPrices
          ? `*TOTAL REFERENCIAL: $${po.total.toFixed(2)}*`
          : `*TOTAL UNIDADES SOLICITADAS: ${totalUnits} uds* _(Precios según factura DTE vigente)_`,
        `_(Se adjunta el PDF oficial ${po.po_number}.pdf como respaldo formal de pedido y recepción. Por favor referenciar ${po.po_number} en su factura DTE)._`,
      ]
        .filter(Boolean)
        .join('\n');

      const waUrl = phone
        ? `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`
        : `https://wa.me/?text=${encodeURIComponent(msg)}`;
      window.open(waUrl, '_blank', 'noopener,noreferrer');

      await markPurchaseOrderSent(po, 'WHATSAPP', user?.email || 'Compras');
      toast({
        title: `PDF ${po.po_number}.pdf descargado + WhatsApp abierto 💬`,
        description: 'Solo arrastra/adjunta el PDF descargado en el chat. Estado actualizado a ENVIADA.',
      });
      await loadAll();
    } finally {
      setBusyPoActionId(null);
    }
  };

  const filteredPos = useMemo(() => {
    if (activeStepView === 'borradores') return pos.filter((p) => p.status === 'BORRADOR');
    if (activeStepView === 'envio') return pos.filter((p) => p.status === 'APROBADA' || p.status === 'ENVIADA');
    if (activeStepView === 'recepcion')
      return pos.filter(
        (p) => p.status === 'APROBADA' || p.status === 'ENVIADA' || p.status === 'RECIBIDA_PARCIAL' || p.status === 'RECIBIDA'
      );
    return pos;
  }, [pos, activeStepView]);

  return (
    <div className="space-y-4">
      {/* BARRA VISUAL INTERACTIVA DE 4 PASOS — FLUJO OFICIAL DE COMPRAS CON RESPALDO */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            id: 'hojas' as const,
            step: '1. HOJAS DE PEDIDO',
            sub: 'Bodega + Sala (Por Proveedor)',
            count: counts.pendingReqs,
            badge: 'Pendientes',
            icon: ClipboardList,
            accent: 'border-teal-500/40 bg-teal-500/10 text-teal-700 dark:text-teal-300',
          },
          {
            id: 'borradores' as const,
            step: '2. ORDEN DE COMPRA',
            sub: 'De Rigor · Validada con PIN',
            count: counts.draftPos,
            badge: 'Por aprobar PIN',
            icon: ShieldCheck,
            accent: 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
          },
          {
            id: 'envio' as const,
            step: '3. ENVÍO FORMAL PDF',
            sub: 'Correo PDF / WhatsApp PDF',
            count: counts.readyToSend,
            badge: 'Listas envío',
            icon: Mail,
            accent: 'border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300',
          },
          {
            id: 'recepcion' as const,
            step: '4. RECEPCIÓN Y CRUCE',
            sub: 'Físico vs OC + DTE → Kárdex',
            count: counts.sentOrPartial,
            badge: 'En camino',
            icon: PackageCheck,
            accent: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
          },
        ].map((s) => {
          const Icon = s.icon;
          const isActive = activeStepView === s.id;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => setActiveStepView(s.id)}
              className={`p-3.5 rounded-2xl border text-left transition-all flex items-start justify-between gap-2 ${
                isActive
                  ? 'border-indigo-500 bg-indigo-500/10 ring-1 ring-indigo-500/40 shadow-sm'
                  : 'border-border bg-card hover:bg-muted/40'
              }`}
            >
              <div className="min-w-0">
                <div className="text-[11px] font-black uppercase tracking-wide text-foreground flex items-center gap-1.5">
                  <Icon size={14} className={isActive ? 'text-indigo-500' : 'text-muted-foreground'} />
                  {s.step}
                </div>
                <p className="text-[10.5px] text-muted-foreground mt-0.5">{s.sub}</p>
                <div className="mt-2">
                  <span className={`inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-full border ${s.accent}`}>
                    {s.count} {s.badge}
                  </span>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* BARRA DE ACCIONES RÁPIDAS COMPACTA */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
            {!includePricesInPo ? 'OC Ágil (precios según DTE)' : 'OC con costos referenciales'}
          </Badge>
          {duplicatePendingCount > 0 && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleCleanDuplicateReqs}
              disabled={busyPoActionId === 'dedup'}
              className="h-9 rounded-xl text-xs font-bold gap-1.5 border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20"
            >
              <Trash2 size={13} /> Limpiar {duplicatePendingCount} duplicado(s)
            </Button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            onClick={openNewDirectPoModal}
            className="h-9 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-black gap-1.5 shadow-sm"
          >
            <Plus size={14} /> Nueva OC Directa
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-9 rounded-xl text-xs font-bold gap-1.5"
              >
                <SlidersHorizontal size={13} /> Más opciones <ChevronDown size={13} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64 rounded-xl p-1.5">
              <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">
                Acciones y Preferencias de OC
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => setShowSalaSheetModal(true)} className="gap-2 text-xs font-semibold cursor-pointer rounded-lg">
                <Store size={14} className="text-indigo-500" /> Abrir Hoja Sala de Ventas
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setIncludePricesInPo((v) => !v)} className="gap-2 text-xs font-semibold cursor-pointer rounded-lg">
                <CheckCircle2 size={14} className={!includePricesInPo ? 'text-emerald-500' : 'text-amber-500'} />
                {!includePricesInPo ? 'Cambiar a incluir costos en OC' : 'Cambiar a Modo Ágil (precio DTE)'}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* PASO 1: PANEL DE HOJAS PENDIENTES POR PROVEEDOR (BODEGA LADO A LADO CON SALA DE VENTAS) */}
      {activeStepView === 'hojas' && (
        <>
          {loading ? (
            <div className="py-16 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
              <Loader2 size={16} className="animate-spin text-indigo-500" /> Cargando hojas por proveedor...
            </div>
          ) : pendingBySupplier.length === 0 ? (
            <Card className="rounded-2xl border-dashed bg-card/50 p-10 text-center space-y-2">
              <ClipboardList size={32} className="mx-auto text-muted-foreground/40" />
              <p className="text-sm font-black text-foreground">No hay solicitudes pendientes en Bodega ni Sala de Ventas</p>
              <p className="text-xs text-muted-foreground max-w-md mx-auto">
                Cuando Bodega (`/logistica` → Hoja de Pedido) o Sala de Ventas (`/billing` → Hoja Pedido Sala) registren faltantes, aparecerán aquí agrupados por proveedor para generar la OC en 1 clic.
              </p>
            </Card>
          ) : (
            <div className="space-y-4">
              {pendingBySupplier.map((group) => {
                const hasBoth = group.bodega.length > 0 && group.sala.length > 0;
                return (
                  <Card key={group.supplierName} className="rounded-2xl border-border bg-card shadow-sm overflow-hidden">
                    <CardHeader className="p-4 bg-muted/40 border-b border-border flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="p-2 rounded-xl bg-indigo-500/10 border border-indigo-500/25 text-indigo-600 dark:text-indigo-400">
                          <Building2 size={18} />
                        </div>
                        <div className="min-w-0">
                          <CardTitle className="text-sm font-black uppercase truncate">{group.supplierName}</CardTitle>
                          <CardDescription className="text-[11px]">
                            Bodega: <strong>{group.bodega.length}</strong> ítem(s) · Sala de Ventas:{' '}
                            <strong>{group.sala.length}</strong> ítem(s)
                            {group.supplierObj?.email ? ` · ✉️ ${group.supplierObj.email}` : ''}
                            {group.supplierObj?.phone ? ` · 📱 ${group.supplierObj.phone}` : ''}
                          </CardDescription>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          disabled={busyPoActionId === `gen-${group.supplierName}`}
                          onClick={() =>
                            handleGeneratePoForSupplier(
                              group,
                              hasBoth ? 'CONSOLIDADA' : group.bodega.length > 0 ? 'BODEGA' : 'SALA_VENTAS',
                              true
                            )
                          }
                          className="h-9 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black gap-1.5 shadow-sm"
                          title="Genera la OC y abre de inmediato el PIN para aprobar sin pasos extra"
                        >
                          <Lock size={13} />
                          Emitir + PIN (1 clic)
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busyPoActionId === `gen-${group.supplierName}`}
                          onClick={() => handleGeneratePoForSupplier(group, hasBoth ? 'CONSOLIDADA' : group.bodega.length > 0 ? 'BODEGA' : 'SALA_VENTAS')}
                          className="h-9 rounded-xl border-indigo-500/40 text-indigo-700 dark:text-indigo-300 text-xs font-bold gap-1.5"
                        >
                          <FileCheck2 size={14} />
                          {hasBoth ? 'Borrador Consolidado' : 'Solo Borrador OC'}
                        </Button>
                        {hasBoth && (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handleGeneratePoForSupplier(group, 'BODEGA')}
                              className="h-9 rounded-xl text-[11px] font-bold"
                            >
                              OC Solo Bodega
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handleGeneratePoForSupplier(group, 'SALA_VENTAS')}
                              className="h-9 rounded-xl text-[11px] font-bold"
                            >
                              OC Solo Sala
                            </Button>
                          </>
                        )}
                      </div>
                    </CardHeader>

                    {/* LADO A LADO: BODEGA vs SALA DE VENTAS */}
                    <CardContent className="p-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {/* Columna Bodega */}
                      <div className="rounded-xl border border-teal-500/25 bg-teal-500/[0.03] overflow-hidden">
                        <div className="px-3 py-2 bg-teal-500/10 border-b border-teal-500/20 flex items-center justify-between text-[11px] font-black uppercase text-teal-700 dark:text-teal-300">
                          <span className="flex items-center gap-1.5"><Warehouse size={13} /> Hoja de Pedido del Bodeguero ({group.bodega.length})</span>
                          {group.bodega.length > 0 && (
                            <span className="font-mono text-[10px]">
                              +{group.bodega.reduce((s, x) => s + Number(x.requested_qty || 0), 0)} uds
                            </span>
                          )}
                        </div>
                        {group.bodega.length === 0 ? (
                          <div className="p-4 text-[11px] text-muted-foreground italic">Sin pedidos pendientes desde Bodega.</div>
                        ) : (
                          <div className="divide-y divide-border/50">
                            {group.bodega.map((it) => (
                              <div key={it.id} className="p-2.5 flex items-center justify-between gap-2 text-xs">
                                <div className="min-w-0">
                                  <div className="font-mono font-bold text-indigo-600 dark:text-indigo-400 text-[11px]">
                                    {it.product_sku} {it.priority === 'URGENTE' ? '🔴' : ''}
                                  </div>
                                  <div className="font-semibold truncate">{it.product_name}</div>
                                  <div className="text-[10px] text-muted-foreground">
                                    {it.presentation} · Stock: {it.current_stock}
                                    {it.requested_by ? ` · Pidió: ${it.requested_by}` : ''}
                                    {it.note ? ` · ${it.note}` : ''}
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <Badge variant="secondary" className="font-mono font-black shrink-0">
                                    +{it.requested_qty}
                                  </Badge>
                                  <Button
                                    type="button"
                                    size="icon"
                                    variant="ghost"
                                    disabled={busyPoActionId === it.id}
                                    onClick={() => handleDeleteReqLine(it)}
                                    className="h-7 w-7 rounded-lg text-muted-foreground hover:text-rose-600 hover:bg-rose-500/10"
                                    title="Borrar de la Hoja de Pedido"
                                  >
                                    {busyPoActionId === it.id ? (
                                      <Loader2 size={12} className="animate-spin" />
                                    ) : (
                                      <Trash2 size={13} />
                                    )}
                                  </Button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Columna Sala de Ventas */}
                      <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/[0.03] overflow-hidden">
                        <div className="px-3 py-2 bg-indigo-500/10 border-b border-indigo-500/20 flex items-center justify-between text-[11px] font-black uppercase text-indigo-700 dark:text-indigo-300">
                          <span className="flex items-center gap-1.5"><Store size={13} /> Hoja de Sala de Ventas ({group.sala.length})</span>
                        </div>
                        {group.sala.length === 0 ? (
                          <div className="p-4 text-[11px] text-muted-foreground italic">Sin pedidos pendientes desde Sala de Ventas.</div>
                        ) : (
                          <div className="divide-y divide-border/50">
                            {group.sala.map((it) => (
                              <div key={it.id} className="p-2.5 flex items-center justify-between gap-2 text-xs">
                                <div className="min-w-0">
                                  <div className="font-mono font-bold text-indigo-600 dark:text-indigo-400 text-[11px]">
                                    {it.product_sku} {it.priority === 'URGENTE' ? '🔴' : ''}
                                  </div>
                                  <div className="font-semibold truncate">{it.product_name}</div>
                                  <div className="text-[10px] text-muted-foreground">
                                    {it.presentation} · Stock: {it.current_stock} {it.note ? `· ${it.note}` : ''}
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <Badge variant="secondary" className="font-mono font-black shrink-0">
                                    +{it.requested_qty}
                                  </Badge>
                                  <Button
                                    type="button"
                                    size="icon"
                                    variant="ghost"
                                    disabled={busyPoActionId === it.id}
                                    onClick={() => handleDeleteReqLine(it)}
                                    className="h-7 w-7 rounded-lg text-muted-foreground hover:text-rose-600 hover:bg-rose-500/10"
                                    title="Borrar de la Hoja de Pedido"
                                  >
                                    {busyPoActionId === it.id ? (
                                      <Loader2 size={12} className="animate-spin" />
                                    ) : (
                                      <Trash2 size={13} />
                                    )}
                                  </Button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* PASOS 2, 3 Y 4: LISTADO DE ÓRDENES DE COMPRA FORMALES CON PIN, ENVÍO PDF Y CRUCE 3 VÍAS */}
      {activeStepView !== 'hojas' && (
        <div className="space-y-3">
          {filteredPos.length === 0 ? (
            <Card className="rounded-2xl border-dashed bg-card/50 p-10 text-center text-xs text-muted-foreground">
              No hay Órdenes de Compra en esta etapa del circuito.
            </Card>
          ) : (
            filteredPos.map((po) => {
              const isBusy = busyPoActionId === po.id;
              return (
                <Card key={po.id} className="rounded-2xl border-border bg-card shadow-sm overflow-hidden">
                  <CardHeader className="p-4 bg-muted/30 border-b border-border flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-black text-sm text-indigo-600 dark:text-indigo-400">
                          {po.po_number}
                        </span>
                        <Badge
                          variant="outline"
                          className={`text-[10px] font-black ${
                            po.status === 'BORRADOR'
                              ? 'border-amber-500/40 bg-amber-500/10 text-amber-700'
                              : po.status === 'APROBADA'
                              ? 'border-indigo-500/40 bg-indigo-500/10 text-indigo-700'
                              : po.status === 'ENVIADA'
                              ? 'border-sky-500/40 bg-sky-500/10 text-sky-700'
                              : po.status === 'RECIBIDA'
                              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700'
                              : 'border-purple-500/40 bg-purple-500/10 text-purple-700'
                          }`}
                        >
                          {po.status}
                        </Badge>
                        <Badge variant="secondary" className="text-[10px] font-bold">
                          {po.origin_scope}
                        </Badge>
                        {po.has_discrepancy && (
                          <Badge className="bg-rose-600 text-white text-[10px] font-black gap-1">
                            <AlertTriangle size={11} /> DISCREPANCIA REPORTADA
                          </Badge>
                        )}
                      </div>
                      <div className="text-xs font-bold text-foreground">{po.supplier_name}</div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10.5px] text-muted-foreground">
                        <span>Entrega: <strong>{po.destination_warehouse}</strong></span>
                        <span>{po.items.length} SKU(s)</span>
                        {po.total > 0 ? (
                          <span>Total referencial: <strong className="font-mono text-foreground">${po.total.toFixed(2)}</strong></span>
                        ) : (
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                            Solo Cantidades · Precio según DTE
                          </span>
                        )}
                        {po.approved_by && (
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                            🔐 Aprobada PIN: {po.approved_by}
                          </span>
                        )}
                        {po.sent_channel && (
                          <span className="text-sky-600 dark:text-sky-400 font-semibold">
                            📤 Enviada vía {po.sent_channel} ({po.sent_at ? new Date(po.sent_at).toLocaleString('es-SV') : ''})
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Acciones según fase */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {po.status === 'BORRADOR' && (
                        <>
                          <Button type="button" size="sm" variant="outline" onClick={() => openDraftEditor(po)} className="h-8 rounded-xl text-xs font-bold">
                            Ajustar Cantidades / Costo
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => {
                              setApprovingPo(po);
                              setApprovalPin('');
                            }}
                            className="h-8 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black gap-1.5"
                          >
                            <Lock size={13} /> Aprobar con PIN
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isBusy}
                            onClick={() => handleDeletePo(po)}
                            className="h-8 rounded-xl text-xs font-bold border-rose-500/30 text-rose-600 hover:bg-rose-500/10 gap-1"
                          >
                            <Trash2 size={13} /> Borrar
                          </Button>
                        </>
                      )}
                      {po.status === 'CANCELADA' && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isBusy}
                          onClick={() => handleDeletePo(po)}
                          className="h-8 rounded-xl text-xs font-bold border-rose-500/30 text-rose-600 hover:bg-rose-500/10 gap-1"
                        >
                          <Trash2 size={13} /> Borrar
                        </Button>
                      )}

                      {po.status !== 'BORRADOR' && po.status !== 'CANCELADA' && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isBusy}
                            onClick={() => handleDownloadExcelBackup(po)}
                            className="h-8 rounded-xl text-xs font-bold gap-1.5 border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
                            title="Descargar Excel con formato y orden del PDF (empresa y aprobador)"
                          >
                            <FileSpreadsheet size={13} />
                            Excel OC
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isBusy}
                            onClick={() => handleDownloadPdfBackup(po)}
                            className="h-8 rounded-xl text-xs font-bold gap-1.5"
                            title="Descargar PDF oficial de respaldo"
                          >
                            {isBusy ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
                            PDF Respaldo
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => handleSendPoByEmail(po)}
                            className="h-8 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold gap-1.5"
                          >
                            <Mail size={13} /> Correo PDF
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => handleSendPoByWhatsapp(po)}
                            className="h-8 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold gap-1.5"
                          >
                            <MessageCircle size={13} /> WhatsApp PDF
                          </Button>
                        </>
                      )}

                      {(po.status === 'APROBADA' || po.status === 'ENVIADA' || po.status === 'RECIBIDA_PARCIAL') && (
                        <>
                          <Badge
                            variant="outline"
                            className="h-8 px-2.5 rounded-xl border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[10px] font-black"
                          >
                            ⏳ Esperando Factura
                          </Badge>
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => onReceiveFormalPo(po)}
                            className="h-8 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black gap-1.5"
                            title="Cargar esta OC en Recepción para ingresar factura directa o cruzar físico"
                          >
                            Factura Directa / Recepción <ArrowRight size={13} />
                          </Button>
                          {onSwitchTab && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => onSwitchTab('gmail')}
                              className="h-8 rounded-xl border-sky-500/40 text-sky-700 dark:text-sky-300 text-xs font-bold gap-1.5"
                              title="Ir a la Bandeja DTE para importar la factura electrónica recibida por correo"
                            >
                              <Mail size={13} /> Bandeja DTE (Correo)
                            </Button>
                          )}
                        </>
                      )}
                      <EntityThreadButton
                        compact
                        input={{
                          category: 'CONSULTA',
                          entityType: 'ORDEN_COMPRA',
                          entityId: po.id,
                          entityLabel: `${po.po_number} · ${po.supplier_name}`,
                          entityRoute: '/compras',
                          targetArea: 'COMPRAS',
                          summaryPayload: {
                            supplier: po.supplier_name,
                            amount: po.total > 0 ? po.total : undefined,
                            notes: `Estado OC: ${po.status}`,
                          },
                        }}
                      />
                    </div>
                  </CardHeader>

                  {/* Tabla compacta de ítems congelados */}
                  <CardContent className="p-0 overflow-x-auto">
                    <Table>
                      <TableHeader className="bg-muted/20 text-[10px]">
                        <TableRow>
                          <TableHead className="px-4">SKU / Descripción</TableHead>
                          <TableHead>Pres.</TableHead>
                          <TableHead className="text-right">Bod.</TableHead>
                          <TableHead className="text-right">Sala</TableHead>
                          <TableHead className="text-right">Pedido OC</TableHead>
                          <TableHead className="text-right">Recibido</TableHead>
                          <TableHead className="text-right">Costo Pactado</TableHead>
                          <TableHead className="text-right px-4">Subtotal</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody className="text-xs">
                        {po.items.map((it) => (
                          <TableRow key={it.id} className={it.discrepancy_flag ? 'bg-rose-500/5' : ''}>
                            <TableCell className="px-4 py-2">
                              <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400 mr-1.5">{it.sku}</span>
                              <span className="font-semibold">{it.description}</span>
                              {it.discrepancy_flag && (
                                <div className="text-[10px] font-bold text-rose-600 mt-0.5">
                                  ⚠️ Discrepancia: {it.discrepancy_note || 'Diferencia reportada'}
                                </div>
                              )}
                            </TableCell>
                            <TableCell>{it.presentation}</TableCell>
                            <TableCell className="text-right font-mono">{it.qty_bodega > 0 ? Math.ceil(it.qty_bodega) : '-'}</TableCell>
                            <TableCell className="text-right font-mono">{it.qty_sala > 0 ? Math.ceil(it.qty_sala) : '-'}</TableCell>
                            <TableCell className="text-right font-mono font-bold">{Math.max(1, Math.ceil(it.ordered_qty))}</TableCell>
                            <TableCell className="text-right font-mono font-bold text-emerald-600">{Math.ceil(it.received_qty)}</TableCell>
                            <TableCell className="text-right font-mono text-muted-foreground">
                              {it.agreed_unit_cost > 0 ? `$${it.agreed_unit_cost.toFixed(2)}` : 'Según DTE'}
                            </TableCell>
                            <TableCell className="text-right font-mono font-bold px-4">
                              {it.agreed_unit_cost > 0
                                ? `$${(Math.max(1, Math.ceil(it.ordered_qty)) * it.agreed_unit_cost).toFixed(2)}`
                                : '—'}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              );
            })
          )}
        </div>
      )}

      {/* MODAL EDITAR CANTIDADES Y COSTO OPCIONAL DE BORRADOR */}
      <Dialog open={Boolean(editingPo)} onOpenChange={(o) => !o && setEditingPo(null)}>
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-sm font-black">
              Ajustar Cantidades (Enteros) y Costo Opcional — {editingPo?.po_number} (BORRADOR)
            </DialogTitle>
            <DialogDescription className="text-xs">
              Las cantidades siempre se solicitan en unidades enteras. Puedes dejar el costo en 0 si el precio final vendrá en la factura del proveedor.
            </DialogDescription>
          </DialogHeader>
          {editingPo && (
            <div className="space-y-2 py-2">
              <div className="grid grid-cols-12 gap-2 px-2 text-[10px] font-bold uppercase text-muted-foreground">
                <div className="col-span-5">Producto</div>
                <div className="col-span-2">Presentación</div>
                <div className="col-span-2">Cant. (Entero)</div>
                <div className="col-span-3">Costo Unit. (Opcional $)</div>
              </div>
              {editingPo.items.map((it) => (
                <div key={it.id} className="grid grid-cols-12 gap-2 items-center p-2 rounded-xl border border-border text-xs">
                  <div className="col-span-5 min-w-0">
                    <div className="font-mono font-bold text-indigo-600">{it.sku}</div>
                    <div className="truncate font-semibold">{it.description}</div>
                  </div>
                  <div className="col-span-2">
                    <Input
                      value={draftEdits[it.id]?.presentation ?? it.presentation}
                      onChange={(e) =>
                        setDraftEdits((prev) => ({
                          ...prev,
                          [it.id]: { ...(prev[it.id] || it), presentation: e.target.value },
                        }))
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="col-span-2">
                    <Input
                      type="number"
                      min="1"
                      step="1"
                      value={Math.max(1, Math.ceil(Number(draftEdits[it.id]?.ordered_qty ?? it.ordered_qty) || 1))}
                      onChange={(e) =>
                        setDraftEdits((prev) => ({
                          ...prev,
                          [it.id]: {
                            ...(prev[it.id] || it),
                            ordered_qty: Math.max(1, Math.ceil(Number(e.target.value) || 1)),
                          },
                        }))
                      }
                      className="h-8 text-xs font-mono font-bold"
                    />
                  </div>
                  <div className="col-span-3">
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="0.00 (Opcional)"
                      value={draftEdits[it.id]?.agreed_unit_cost ?? it.agreed_unit_cost}
                      onChange={(e) =>
                        setDraftEdits((prev) => ({
                          ...prev,
                          [it.id]: { ...(prev[it.id] || it), agreed_unit_cost: Math.max(0, parseFloat(e.target.value) || 0) },
                        }))
                      }
                      className="h-8 text-xs font-mono font-bold"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setEditingPo(null)}>Cancelar</Button>
            <Button size="sm" disabled={savingDraft} onClick={handleSaveDraftEdits} className="bg-indigo-600 text-white font-bold">
              {savingDraft ? 'Guardando...' : 'Guardar Borrador'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL VALIDACIÓN CON PIN DE SEGURIDAD INTERNO */}
      <Dialog open={Boolean(approvingPo)} onOpenChange={(o) => !o && setApprovingPo(null)}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2 text-amber-600">
              <ShieldCheck size={18} /> Aprobar y Congelar {approvingPo?.po_number}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Proveedor: <strong>{approvingPo?.supplier_name}</strong> · Total Pactado:{' '}
              <strong>${Number(approvingPo?.total || 0).toFixed(2)}</strong>. Al aprobar con PIN se congelan precios/cantidades y se habilita el envío formal en PDF.
            </DialogDescription>
          </DialogHeader>
          <div className="py-2 space-y-2">
            <Label className="text-xs font-black uppercase text-muted-foreground">
              PIN de Seguridad Interno Unificado *
            </Label>
            <Input
              type="password"
              value={approvalPin}
              onChange={(e) => setApprovalPin(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleConfirmPinApproval();
              }}
              placeholder="Ingrese PIN de aprobación..."
              className="h-11 rounded-xl font-mono text-base tracking-widest"
            />
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setApprovingPo(null)} className="rounded-xl">Cancelar</Button>
            <Button
              disabled={approvingLoading || approvalPin.trim().length < 4}
              onClick={handleConfirmPinApproval}
              className="rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-black gap-1.5"
            >
              {approvingLoading ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
              Aprobar OC (De Rigor)
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL NUEVA OC DIRECTA DESDE CIRCUITO OC (CON PIN) */}
      <Dialog open={showNewDirectPoModal} onOpenChange={setShowNewDirectPoModal}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <FileCheck2 size={18} className="text-teal-600" /> Nueva Orden de Compra Directa (De Rigor)
            </DialogTitle>
            <DialogDescription className="text-xs">
              Inicia una OC directo desde Circuito OC, agrega productos y autorízala con PIN de Seguridad al instante.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <Label className="text-[10px] font-bold uppercase text-muted-foreground">Proveedor *</Label>
                <select
                  value={directPoSupplierId}
                  onChange={(e) => setDirectPoSupplierId(e.target.value)}
                  className="w-full mt-1 h-9 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold"
                >
                  <option value="">Seleccionar proveedor...</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <Label className="text-[10px] font-bold uppercase text-muted-foreground">Bodega / Destino</Label>
                <select
                  value={directPoWarehouse}
                  onChange={(e) => setDirectPoWarehouse(e.target.value)}
                  className="w-full mt-1 h-9 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold"
                >
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.name}>{w.name}</option>
                  ))}
                  {warehouses.length === 0 && <option value="Bodega Principal">Bodega Principal</option>}
                </select>
              </div>
              <div>
                <Label className="text-[10px] font-bold uppercase text-muted-foreground">Área / Origen</Label>
                <select
                  value={directPoScope}
                  onChange={(e) => setDirectPoScope(e.target.value as any)}
                  className="w-full mt-1 h-9 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold"
                >
                  <option value="BODEGA">BODEGA</option>
                  <option value="SALA_VENTAS">SALA DE VENTAS</option>
                  <option value="CONSOLIDADA">CONSOLIDADA</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <Label className="text-[10px] font-bold uppercase text-muted-foreground">Condición de Pago</Label>
                <Input value={directPoPaymentTerms} onChange={(e) => setDirectPoPaymentTerms(e.target.value)} className="h-8 text-xs mt-1" />
              </div>
              <div>
                <Label className="text-[10px] font-bold uppercase text-muted-foreground">Observaciones (Opcional)</Label>
                <Input value={directPoNotes} onChange={(e) => setDirectPoNotes(e.target.value)} placeholder="Ej. Entrega urgente en Matriz" className="h-8 text-xs mt-1" />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-[10px] font-bold uppercase text-muted-foreground">Buscar y Agregar Productos</Label>
              <div className="relative">
                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={directPoSearch}
                  onChange={(e) => {
                    setDirectPoSearch(e.target.value);
                    setDirectPoVisibleLimit(100);
                  }}
                  placeholder={`Escribe SKU o nombre del producto (${directPoCatalog.length.toLocaleString()} cargados)...`}
                  className="pl-8 h-8 text-xs rounded-lg"
                />
              </div>
              <div className="flex items-center justify-between text-[10px] text-muted-foreground px-1">
                <span>
                  Mostrando <strong className="text-foreground">{filteredDirectCatalog.length.toLocaleString()}</strong> de{' '}
                  <strong className="text-foreground">{matchedDirectCatalog.length.toLocaleString()}</strong> productos
                </span>
                {matchedDirectCatalog.length > directPoVisibleLimit && (
                  <button
                    type="button"
                    onClick={() => setDirectPoVisibleLimit(matchedDirectCatalog.length)}
                    className="font-bold text-indigo-500 hover:underline"
                  >
                    Mostrar todos
                  </button>
                )}
              </div>
              <div className="max-h-48 overflow-y-auto rounded-xl border border-border bg-background divide-y divide-border/50">
                {filteredDirectCatalog.map((p) => (
                  <button
                    key={p.sku}
                    type="button"
                    onClick={() => {
                      setDirectPoItems((prev) => {
                        const exists = prev.find((x) => x.sku === p.sku);
                        if (exists) {
                          return prev.map((x) => (x.sku === p.sku ? { ...x, qty: x.qty + 1 } : x));
                        }
                        return [...prev, { sku: p.sku, description: p.name, presentation: p.unit || 'Unidad', qty: 1, cost: p.cost }];
                      });
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-indigo-500/10 flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="truncate">
                      <strong className="font-mono text-indigo-600 dark:text-indigo-400 mr-1.5">{p.sku}</strong>
                      {p.name}
                    </span>
                    <span className="text-[10px] font-bold text-teal-600 shrink-0">+ Agregar</span>
                  </button>
                ))}
                {matchedDirectCatalog.length > directPoVisibleLimit && (
                  <button
                    type="button"
                    onClick={() => setDirectPoVisibleLimit((prev) => prev + 200)}
                    className="w-full py-2 text-center text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10"
                  >
                    Cargar más (+200) · quedan {(matchedDirectCatalog.length - directPoVisibleLimit).toLocaleString()}
                  </button>
                )}
              </div>
            </div>

            {directPoItems.length > 0 && (
              <div className="rounded-xl border border-border overflow-hidden">
                <div className="px-3 py-1.5 bg-muted/40 text-[10px] font-black uppercase text-muted-foreground">
                  Productos en esta OC ({directPoItems.length})
                </div>
                <div className="divide-y divide-border/50 max-h-44 overflow-y-auto">
                  {directPoItems.map((it) => (
                    <div key={it.sku} className="p-2 flex items-center gap-2 text-xs">
                      <div className="flex-1 min-w-0">
                        <span className="font-mono font-bold text-indigo-600 mr-1.5">{it.sku}</span>
                        <span className="font-semibold truncate">{it.description}</span>
                      </div>
                      <Input
                        type="number"
                        min={1}
                        step={1}
                        value={it.qty}
                        onChange={(e) => {
                          const v = Math.max(1, Math.ceil(Number(e.target.value) || 1));
                          setDirectPoItems((prev) => prev.map((x) => (x.sku === it.sku ? { ...x, qty: v } : x)));
                        }}
                        className="w-16 h-7 text-xs font-mono text-center"
                        title="Cantidad"
                      />
                      {includePricesInPo && (
                        <Input
                          type="number"
                          min={0}
                          step={0.01}
                          value={it.cost}
                          onChange={(e) => {
                            const v = Math.max(0, Number(e.target.value) || 0);
                            setDirectPoItems((prev) => prev.map((x) => (x.sku === it.sku ? { ...x, cost: v } : x)));
                          }}
                          className="w-20 h-7 text-xs font-mono text-right"
                          title="Costo unitario referencial"
                        />
                      )}
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={() => setDirectPoItems((prev) => prev.filter((x) => x.sku !== it.sku))}
                        className="h-7 w-7 text-rose-500"
                      >
                        <Trash2 size={13} />
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setShowNewDirectPoModal(false)} className="rounded-xl">
              Cancelar
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={creatingDirectPo || directPoItems.length === 0}
              onClick={() => handleCreateDirectPo(false)}
              className="rounded-xl font-bold"
            >
              Guardar Borrador
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={creatingDirectPo || directPoItems.length === 0}
              onClick={() => handleCreateDirectPo(true)}
              className="rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-black gap-1.5"
            >
              {creatingDirectPo ? <Loader2 size={13} className="animate-spin" /> : <Lock size={13} />}
              Crear y Aprobar con PIN
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL HOJA DE SALA DE VENTAS ACCESIBLE DESDE /COMPRAS */}
      <Dialog open={showSalaSheetModal} onOpenChange={setShowSalaSheetModal}>
        <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-black">Hoja de Pedido — Sala de Ventas</DialogTitle>
            <DialogDescription className="text-xs">
              Registra faltantes de Sala de Ventas sin alterar la hoja de Bodega.
            </DialogDescription>
          </DialogHeader>
          <ProcurementRequisitionSheet originArea="SALA_VENTAS" compact />
        </DialogContent>
      </Dialog>
    </div>
  );
}
