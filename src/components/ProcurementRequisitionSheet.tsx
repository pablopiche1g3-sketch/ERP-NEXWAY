'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ClipboardList,
  Loader2,
  Package,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { supabase } from '@/supabase/client';
import { fetchAllSupabaseRows } from '@/lib/supabase-pagination';
import { useUser } from '@/supabase/use-user';
import { useBms } from '@/contexts/BmsContext';
import { useToast } from '@/hooks/use-toast';
import {
  PROCUREMENT_UPDATED_EVENT,
  RequisitionItemRecord,
  RequisitionOriginArea,
  RequisitionPriority,
  SkuSupplierBinding,
  addRequisitionItem,
  deleteRequisitionItem,
  loadRequisitionItems,
  loadSkuDefaultSuppliers,
  saveSkuDefaultSupplier,
  updateRequisitionItem,
} from '@/lib/procurement-flow';

interface ProcurementRequisitionSheetProps {
  originArea: RequisitionOriginArea;
  compact?: boolean;
}

const STATUS_META: Record<
  RequisitionItemRecord['status'],
  { label: string; cls: string }
> = {
  PENDIENTE: {
    label: 'PENDIENTE',
    cls: 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  },
  EN_OC: {
    label: 'EN OC',
    cls: 'border-indigo-500/40 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300',
  },
  ENVIADA: {
    label: 'ENVIADA AL PROVEEDOR',
    cls: 'border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300',
  },
  RECIBIDA_PARCIAL: {
    label: 'RECIBIDA PARCIAL',
    cls: 'border-purple-500/40 bg-purple-500/10 text-purple-700 dark:text-purple-300',
  },
  RECIBIDA: {
    label: 'RECIBIDA',
    cls: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  },
  CANCELADA: {
    label: 'CANCELADA',
    cls: 'border-slate-400/40 bg-slate-500/10 text-muted-foreground',
  },
};

export default function ProcurementRequisitionSheet({
  originArea,
  compact = false,
}: ProcurementRequisitionSheetProps) {
  const { user, branchId } = useUser();
  const { stats } = useBms();
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<RequisitionItemRecord[]>([]);
  const [suppliers, setSuppliers] = useState<Array<{ id: string; name: string; email?: string; phone?: string }>>([]);
  const [skuSupplierMap, setSkuSupplierMap] = useState<Record<string, SkuSupplierBinding>>({});
  const [inventoryList, setInventoryList] = useState<any[]>([]);
  const [stockBySku, setStockBySku] = useState<Record<string, number>>({});

  // Buscador de producto en MAYÚSCULAS
  const [productSearch, setProductSearch] = useState('');
  const [selectedProd, setSelectedProd] = useState<any | null>(null);
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>('__none');
  const [manualSupplierName, setManualSupplierName] = useState('');
  const [presentation, setPresentation] = useState('Unidad');
  const [requestedQty, setRequestedQty] = useState('6');
  const [priority, setPriority] = useState<RequisitionPriority>('NORMAL');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [pullingBms, setPullingBms] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'ACTIVOS' | 'PENDIENTE' | 'TODOS'>('ACTIVOS');

  const areaLabel = originArea === 'BODEGA' ? 'Bodega' : 'Sala de Ventas';

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [reqItems, supRes, invRows, stockRows, mapRes] = await Promise.all([
        loadRequisitionItems(originArea),
        supabase.from('suppliers').select('id, name, email, phone').order('name').limit(500),
        fetchAllSupabaseRows<any>('inventory', 'sku, name, category, cost, price, unit', { orderBy: 'name' }),
        fetchAllSupabaseRows<any>('inventory_stock', 'sku, quantity'),
        loadSkuDefaultSuppliers(),
      ]);

      setItems(reqItems);
      setSuppliers(supRes.data || []);
      setInventoryList(invRows || []);
      setSkuSupplierMap(mapRes);

      const stMap: Record<string, number> = {};
      (stockRows || []).forEach((r: any) => {
        const k = String(r.sku || '').trim().toUpperCase();
        if (!k) return;
        stMap[k] = (stMap[k] || 0) + (Number(r.quantity) || 0);
      });
      setStockBySku(stMap);
    } finally {
      setLoading(false);
    }
  }, [originArea]);

  useEffect(() => {
    loadAll();
    const onUpdated = () => {
      void loadAll();
    };
    window.addEventListener(PROCUREMENT_UPDATED_EVENT, onUpdated);
    window.addEventListener('nexway:global-refresh', onUpdated);
    return () => {
      window.removeEventListener(PROCUREMENT_UPDATED_EVENT, onUpdated);
      window.removeEventListener('nexway:global-refresh', onUpdated);
    };
  }, [loadAll]);

  const matchedProducts = useMemo(() => {
    const q = productSearch.trim().toUpperCase();
    if (!q || selectedProd) return [];
    return inventoryList
      .filter(
        (p) =>
          String(p.sku || '').toUpperCase().includes(q) ||
          String(p.name || '').toUpperCase().includes(q)
      )
      .slice(0, 40);
  }, [productSearch, inventoryList, selectedProd]);

  const handlePickProduct = (prod: any) => {
    const skuKey = String(prod.sku || '').trim().toUpperCase();
    setSelectedProd(prod);
    setProductSearch(`[${skuKey}] ${String(prod.name || '').toUpperCase()}`);
    setPresentation(prod.unit || skuSupplierMap[skuKey]?.presentation || 'Unidad');

    const binding = skuSupplierMap[skuKey];
    if (binding) {
      const supObj =
        suppliers.find((s) => s.id === binding.supplier_id) ||
        suppliers.find((s) => s.name.toLowerCase() === binding.supplier_name.toLowerCase());
      setSelectedSupplierId(supObj?.id || '__none');
      setManualSupplierName(supObj?.name || binding.supplier_name);
    } else if (prod.default_supplier_name) {
      const supObj = suppliers.find(
        (s) => s.name.toLowerCase() === String(prod.default_supplier_name).toLowerCase()
      );
      setSelectedSupplierId(supObj?.id || '__none');
      setManualSupplierName(supObj?.name || prod.default_supplier_name);
    }
  };

  const handleAddLine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!selectedProd) {
      toast({
        variant: 'destructive',
        title: 'Selecciona un producto',
        description: 'Busca y elige un SKU del catálogo antes de agregarlo a la hoja.',
      });
      return;
    }

    const supObj = suppliers.find((s) => s.id === selectedSupplierId);
    const resolvedSupName = (supObj?.name || manualSupplierName || '').trim();
    if (!resolvedSupName) {
      toast({
        variant: 'destructive',
        title: 'Proveedor habitual requerido',
        description: 'Asigna un proveedor para agrupar esta línea en la Hoja de Pedido.',
      });
      return;
    }

    const skuKey = String(selectedProd.sku || '').trim().toUpperCase();
    const alreadyOpen = items.find(
      (it) =>
        it.product_sku.toUpperCase() === skuKey &&
        ['PENDIENTE', 'EN_OC', 'ENVIADA'].includes(it.status)
    );
    if (alreadyOpen) {
      toast({
        variant: 'destructive',
        title: 'Producto ya solicitado',
        description: `${skuKey} ya está en tu hoja con estado ${alreadyOpen.status}${
          alreadyOpen.linked_po_number ? ` (${alreadyOpen.linked_po_number})` : ''
        }.`,
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await addRequisitionItem({
        originArea,
        sucursalId:
          branchId ||
          (typeof window !== 'undefined' ? localStorage.getItem('active_branch_id') : null),
        supplierId: supObj?.id || null,
        supplierName: resolvedSupName,
        productSku: skuKey,
        productName: selectedProd.name || skuKey,
        presentation,
        currentStock: stockBySku[skuKey] || 0,
        requestedQty: Math.max(1, Math.ceil(parseFloat(requestedQty) || 1)),
        estimatedUnitCost: Number(selectedProd.cost || 0) || Number(((Number(selectedProd.price) || 0) * 0.65).toFixed(2)),
        priority,
        note,
        requestedBy: user?.email || areaLabel,
      });

      if (!res.ok) {
        toast({ variant: 'destructive', title: 'Error', description: res.error || 'No se pudo agregar.' });
        return;
      }

      toast({
        title: `Agregado a Hoja — ${areaLabel}`,
        description: `[${skuKey}] ${selectedProd.name} agrupado bajo ${resolvedSupName}.`,
      });
      setSelectedProd(null);
      setProductSearch('');
      setRequestedQty('6');
      setNote('');
      setPriority('NORMAL');
      await loadAll();
    } finally {
      setSubmitting(false);
    }
  };

  const handlePullFromBms = async () => {
    const critList = stats.criticalProductsList || [];
    if (critList.length === 0) {
      toast({
        title: 'Sin faltantes críticos en BMS',
        description: 'No hay productos en punto de reorden o agotados pendientes en este momento.',
      });
      return;
    }

    setPullingBms(true);
    try {
      const openSkuSet = new Set(
        items
          .filter((it) => ['PENDIENTE', 'EN_OC', 'ENVIADA'].includes(it.status))
          .map((it) => it.product_sku.toUpperCase())
      );

      let added = 0;
      for (const crit of critList.slice(0, 25)) {
        const skuKey = String(crit.sku || '').trim().toUpperCase();
        if (!skuKey || openSkuSet.has(skuKey)) continue;
        const binding = skuSupplierMap[skuKey];
        const supName = binding?.supplier_name || crit.supplierName || suppliers[0]?.name || 'SIN PROVEEDOR ASIGNADO';
        const supObj = suppliers.find((s) => s.name.toLowerCase() === supName.toLowerCase());
        const res = await addRequisitionItem({
          originArea,
          sucursalId:
            branchId ||
            (typeof window !== 'undefined' ? localStorage.getItem('active_branch_id') : null),
          supplierId: binding?.supplier_id || supObj?.id || null,
          supplierName: supObj?.name || supName,
          productSku: skuKey,
          productName: crit.name || skuKey,
          presentation: binding?.presentation || 'Unidad',
          currentStock: Number(crit.currentStock || 0),
          requestedQty: Math.max(1, Math.ceil(Number(crit.suggestedOrderQty || 6))),
          estimatedUnitCost: Number(crit.unitCost || 0),
          priority: crit.currentStock <= 0 ? 'URGENTE' : 'NORMAL',
          note: 'Jalado automáticamente desde Stock Mínimo / BMS',
          requestedBy: user?.email || areaLabel,
        });
        if (res.ok) {
          added++;
          openSkuSet.add(skuKey);
        }
      }

      toast({
        title: added > 0 ? `${added} faltante(s) cargados del BMS` : 'Todos los faltantes ya estaban pedidos',
        description:
          added > 0
            ? `Se agruparon automáticamente por proveedor en tu Hoja de Pedido (${areaLabel}).`
            : 'No se duplicó ninguna línea ya solicitada.',
      });
      await loadAll();
    } finally {
      setPullingBms(false);
    }
  };

  const handleChangeLineSupplier = async (line: RequisitionItemRecord, newSupId: string) => {
    const sup = suppliers.find((s) => s.id === newSupId);
    if (!sup) return;
    await saveSkuDefaultSupplier(line.product_sku, sup.id, sup.name, line.presentation);
    const res = await updateRequisitionItem(line.id, originArea, {
      supplier_id: sup.id,
      supplier_name: sup.name,
    });
    if (res.ok) {
      toast({ title: 'Proveedor asignado', description: `${line.product_sku} movido a ${sup.name}.` });
      await loadAll();
    }
  };

  const handleRemoveLine = async (line: RequisitionItemRecord) => {
    const res = await deleteRequisitionItem(line.id, originArea);
    if (res.ok) {
      toast({ title: 'Línea eliminada de la hoja' });
      await loadAll();
    }
  };

  const visibleItems = useMemo(() => {
    return items.filter((it) => {
      if (statusFilter === 'PENDIENTE') return it.status === 'PENDIENTE';
      if (statusFilter === 'ACTIVOS') return it.status !== 'RECIBIDA' && it.status !== 'CANCELADA';
      return true;
    });
  }, [items, statusFilter]);

  // Agrupación obligatoria por Proveedor
  const groupedBySupplier = useMemo(() => {
    const map = new Map<string, RequisitionItemRecord[]>();
    visibleItems.forEach((it) => {
      const key = (it.supplier_name || 'SIN PROVEEDOR ASIGNADO').trim();
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(it);
    });
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [visibleItems]);

  const pendingCount = items.filter((i) => i.status === 'PENDIENTE').length;
  const inPoCount = items.filter((i) => i.status === 'EN_OC' || i.status === 'ENVIADA').length;

  return (
    <div className="space-y-4">
      {/* Encabezado de Hoja Independiente */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-card border border-border shadow-sm">
        <div className="flex items-center gap-3">
          <div
            className={`p-2.5 rounded-xl border ${
              originArea === 'BODEGA'
                ? 'bg-teal-500/10 border-teal-500/30 text-teal-600 dark:text-teal-400'
                : 'bg-indigo-500/10 border-indigo-500/30 text-indigo-600 dark:text-indigo-400'
            }`}
          >
            {originArea === 'BODEGA' ? <Warehouse size={20} /> : <Store size={20} />}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm md:text-base font-black text-foreground">
                Hoja de Pedido Independiente — {areaLabel}
              </h3>
              <Badge variant="outline" className="text-[10px] font-black border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300">
                {pendingCount} Pendiente(s)
              </Badge>
              {inPoCount > 0 && (
                <Badge variant="outline" className="text-[10px] font-black border-indigo-500/40 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300">
                  {inPoCount} En OC / Enviada(s)
                </Badge>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Hoja exclusiva de <strong>{areaLabel}</strong> (aislada de {originArea === 'BODEGA' ? 'Sala de Ventas' : 'Bodega'}). Todo se agrupa por Proveedor Habitual para Compras.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={pullingBms}
            onClick={handlePullFromBms}
            className="h-9 rounded-xl text-xs font-bold gap-1.5 border-amber-500/40 text-amber-700 dark:text-amber-300 bg-amber-500/10 hover:bg-amber-500/20"
          >
            {pullingBms ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
            Jalar Faltantes BMS ({stats.criticalProductsList?.length || 0})
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={loadAll} disabled={loading} className="h-9 rounded-xl text-xs font-bold gap-1.5">
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Sincronizar
          </Button>
        </div>
      </div>

      {/* Formulario rápido para agregar producto a la Hoja */}
      <Card className="rounded-2xl border-border bg-card shadow-sm">
        <CardHeader className="p-4 pb-2">
          <CardTitle className="text-xs font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <ClipboardList size={14} className="text-indigo-500" /> Agregar Faltante a Hoja ({areaLabel})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-4 pt-2">
          <form onSubmit={handleAddLine} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            {/* Buscador en MAYÚSCULAS */}
            <div className="md:col-span-4 space-y-1 relative">
              <Label className="text-[10px] font-bold uppercase text-muted-foreground">Producto / SKU (MAYÚSCULAS) *</Label>
              <div className="relative">
                <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={productSearch}
                  onChange={(e) => {
                    setProductSearch(e.target.value.toUpperCase());
                    if (selectedProd) setSelectedProd(null);
                  }}
                  placeholder="BUSCAR SKU O NOMBRE..."
                  className="pl-8 h-9 text-xs font-bold uppercase rounded-xl"
                />
              </div>
              {matchedProducts.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1 z-[95] rounded-xl border border-indigo-500/30 bg-card shadow-2xl max-h-56 overflow-y-auto divide-y divide-border/60">
                  {matchedProducts.map((p) => {
                    const sk = String(p.sku || '').toUpperCase();
                    const st = stockBySku[sk] || 0;
                    const supBind = skuSupplierMap[sk]?.supplier_name;
                    return (
                      <button
                        key={p.sku}
                        type="button"
                        onClick={() => handlePickProduct(p)}
                        className="w-full text-left px-3 py-2 hover:bg-indigo-500/10 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-foreground truncate">{p.name}</div>
                          <div className="text-[10px] font-mono text-muted-foreground">
                            {sk} {supBind ? `· Prov: ${supBind}` : ''}
                          </div>
                        </div>
                        <Badge variant="outline" className="text-[10px] font-mono shrink-0">
                          Stock: {st}
                        </Badge>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Proveedor Habitual */}
            <div className="md:col-span-3 space-y-1">
              <Label className="text-[10px] font-bold uppercase text-muted-foreground">Proveedor Habitual *</Label>
              <Select
                value={selectedSupplierId}
                onValueChange={(v) => {
                  setSelectedSupplierId(v);
                  const found = suppliers.find((s) => s.id === v);
                  if (found) setManualSupplierName(found.name);
                }}
              >
                <SelectTrigger className="h-9 text-xs rounded-xl">
                  <SelectValue placeholder="Asignar proveedor..." />
                </SelectTrigger>
                <SelectContent className="max-h-56">
                  <SelectItem value="__none" className="text-xs">-- Elegir proveedor --</SelectItem>
                  {suppliers.map((s) => (
                    <SelectItem key={s.id} value={s.id} className="text-xs">
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Presentación */}
            <div className="md:col-span-2 space-y-1">
              <Label className="text-[10px] font-bold uppercase text-muted-foreground">Presentación</Label>
              <Input
                value={presentation}
                onChange={(e) => setPresentation(e.target.value)}
                placeholder="Unidad / Galón / Caja"
                className="h-9 text-xs rounded-xl"
              />
            </div>

            {/* Cantidad (solo enteros, sin decimales de fracción) */}
            <div className="md:col-span-1 space-y-1">
              <Label className="text-[10px] font-bold uppercase text-muted-foreground">Cant. *</Label>
              <Input
                type="number"
                min="1"
                step="1"
                value={requestedQty}
                onChange={(e) => {
                  const raw = e.target.value;
                  if (!raw) {
                    setRequestedQty('');
                    return;
                  }
                  const intVal = Math.max(1, Math.ceil(Number(raw)));
                  setRequestedQty(Number.isFinite(intVal) ? String(intVal) : '1');
                }}
                className="h-9 text-xs font-mono font-bold rounded-xl"
              />
            </div>

            {/* Prioridad */}
            <div className="md:col-span-2 space-y-1">
              <Label className="text-[10px] font-bold uppercase text-muted-foreground">Prioridad</Label>
              <Select value={priority} onValueChange={(v) => setPriority(v as RequisitionPriority)}>
                <SelectTrigger className="h-9 text-xs rounded-xl font-bold">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NORMAL" className="text-xs">Normal</SelectItem>
                  <SelectItem value="URGENTE" className="text-xs font-bold text-rose-600">🔴 URGENTE</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Nota + Botón Agregar */}
            <div className="md:col-span-9 space-y-1">
              <Input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Nota breve opcional (ej: cliente espera el viernes, pedir presentación caja x12)..."
                className="h-9 text-xs rounded-xl"
              />
            </div>
            <div className="md:col-span-3">
              <Button
                type="submit"
                disabled={submitting}
                className="w-full h-9 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black gap-1.5"
              >
                {submitting ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                Agregar a Hoja {areaLabel}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Filtros de Estado Vivo */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {([
            { id: 'ACTIVOS', label: 'Activos (Pendientes / En Trámite)' },
            { id: 'PENDIENTE', label: `Solo Pendientes (${pendingCount})` },
            { id: 'TODOS', label: `Historial Completo (${items.length})` },
          ] as const).map((f) => (
            <Button
              key={f.id}
              type="button"
              size="sm"
              variant={statusFilter === f.id ? 'default' : 'outline'}
              onClick={() => setStatusFilter(f.id)}
              className="h-8 text-[11px] font-bold rounded-xl"
            >
              {f.label}
            </Button>
          ))}
        </div>
        <span className="text-[11px] text-muted-foreground">
          Agrupado automáticamente en <strong>{groupedBySupplier.length}</strong> proveedor(es)
        </span>
      </div>

      {/* LISTADO AGRUPADO OBLIGATORIAMENTE POR PROVEEDOR */}
      {loading ? (
        <div className="py-12 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
          <Loader2 size={16} className="animate-spin text-indigo-500" /> Cargando Hoja de Pedido ({areaLabel})...
        </div>
      ) : groupedBySupplier.length === 0 ? (
        <div className="py-12 text-center rounded-2xl border border-dashed border-border bg-card/40 space-y-1.5">
          <Package size={28} className="mx-auto text-muted-foreground/40" />
          <p className="text-xs font-bold text-foreground">Tu Hoja de Pedido ({areaLabel}) está vacía</p>
          <p className="text-[11px] text-muted-foreground">
            Agrega productos arriba o usa <strong>Jalar Faltantes BMS</strong> para cargar el stock mínimo en 1 clic.
          </p>
        </div>
      ) : (
        <div className={`grid grid-cols-1 ${compact ? '' : 'lg:grid-cols-2'} gap-4`}>
          {groupedBySupplier.map(([supName, supLines]) => {
            const urgentCnt = supLines.filter((l) => l.priority === 'URGENTE' && l.status === 'PENDIENTE').length;
            return (
              <Card key={supName} className="rounded-2xl border-border bg-card shadow-sm overflow-hidden">
                <CardHeader className="p-3.5 bg-muted/40 border-b border-border flex flex-row items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Building2 size={15} className="text-indigo-500 shrink-0" />
                    <div className="min-w-0">
                      <CardTitle className="text-xs font-black uppercase truncate">{supName}</CardTitle>
                      <CardDescription className="text-[10px]">
                        {supLines.length} línea(s) en Hoja {areaLabel}
                      </CardDescription>
                    </div>
                  </div>
                  {urgentCnt > 0 && (
                    <Badge className="bg-rose-600 text-white text-[9.5px] font-black gap-1 shrink-0">
                      <AlertTriangle size={10} /> {urgentCnt} Urgente
                    </Badge>
                  )}
                </CardHeader>
                <CardContent className="p-0 divide-y divide-border/60">
                  {supLines.map((line) => {
                    const stMeta = STATUS_META[line.status] || STATUS_META.PENDIENTE;
                    return (
                      <div key={line.id} className="p-3 flex items-start justify-between gap-3 hover:bg-muted/20">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono font-black text-[11px] text-indigo-600 dark:text-indigo-400">
                              {line.product_sku}
                            </span>
                            <Badge variant="outline" className={`text-[9px] font-black h-4 px-1.5 ${stMeta.cls}`}>
                              {line.status === 'EN_OC' && line.linked_po_number
                                ? `EN ${line.linked_po_number}`
                                : stMeta.label}
                            </Badge>
                            {line.priority === 'URGENTE' && (
                              <Badge className="bg-rose-500/15 text-rose-600 border border-rose-500/30 text-[9px] font-black h-4 px-1.5">
                                URGENTE
                              </Badge>
                            )}
                          </div>
                          <div className="text-xs font-bold text-foreground truncate">{line.product_name}</div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10.5px] text-muted-foreground">
                            <span>Pres: <strong className="text-foreground">{line.presentation}</strong></span>
                            <span>Stock actual: <strong className="font-mono">{Math.floor(Number(line.current_stock || 0))}</strong></span>
                            <span>Solicitado: <strong className="font-mono text-indigo-600 dark:text-indigo-400">{Math.max(1, Math.ceil(Number(line.requested_qty || 1)))}</strong></span>
                          </div>
                          {line.note && (
                            <p className="text-[10px] italic text-muted-foreground">Nota: {line.note}</p>
                          )}
                          {line.status === 'PENDIENTE' && supName === 'SIN PROVEEDOR ASIGNADO' && suppliers.length > 0 && (
                            <div className="pt-1 max-w-[220px]">
                              <Select onValueChange={(v) => handleChangeLineSupplier(line, v)}>
                                <SelectTrigger className="h-7 text-[10px] rounded-lg border-amber-500/40">
                                  <SelectValue placeholder="Asignar proveedor habitual..." />
                                </SelectTrigger>
                                <SelectContent>
                                  {suppliers.map((s) => (
                                    <SelectItem key={s.id} value={s.id} className="text-xs">
                                      {s.name}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          )}
                        </div>

                        <div className="shrink-0 flex items-center gap-1">
                          {line.status === 'PENDIENTE' ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                if (typeof window === 'undefined' || window.confirm(`¿Borrar [${line.product_sku}] ${line.product_name} de esta hoja?`)) {
                                  void handleRemoveLine(line);
                                }
                              }}
                              className="h-7 px-2 text-[11px] font-bold text-rose-600 hover:bg-rose-500/10 rounded-lg gap-1"
                              title="Borrar línea de esta hoja"
                            >
                              <Trash2 size={12} /> Borrar
                            </Button>
                          ) : (
                            <CheckCircle2 size={14} className="text-emerald-500 mt-1" />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
