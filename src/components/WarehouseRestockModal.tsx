'use client';

import React, { useMemo, useState, useEffect, useCallback } from 'react';
import {
  Boxes,
  Building2,
  CheckCircle2,
  ClipboardList,
  ClipboardPlus,
  Loader2,
  PackagePlus,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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
import { useBms, logNexbotEvent } from '@/contexts/BmsContext';
import {
  addRequisitionItem,
  deleteRequisitionItem,
  loadRequisitionItems,
  loadSkuDefaultSuppliers,
  type RequisitionItemRecord,
  type SkuSupplierBinding,
} from '@/lib/procurement-flow';

export interface WarehouseRestockRequestItem {
  id: string;
  sku: string;
  producto_nombre: string;
  sucursal_id: string;
  sucursal_nombre: string;
  stock_actual: number;
  cantidad_sugerida: number;
  total_estimado?: number;
  proveedor_nombre?: string;
  urgencia?: 'NORMAL' | 'URGENTE';
  nota?: string;
  origen_solicitud?: string;
  es_producto_nuevo?: boolean;
  status: string;
  created_at: string;
  requested_by: string;
}

interface SupplierOption {
  id: string;
  name: string;
}

interface WarehouseRestockModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  inventoryList: any[];
  stockMap: Record<string, Record<string, number>>;
  warehouses: any[];
  lockedWarehouseId?: string | null;
  operatorLabel: string;
  initialProduct?: any | null;
  onSaved?: () => void;
  toast: any;
}

export function WarehouseRestockModal({
  open,
  onOpenChange,
  inventoryList,
  stockMap,
  warehouses,
  lockedWarehouseId,
  operatorLabel,
  initialProduct,
  onSaved,
  toast,
}: WarehouseRestockModalProps) {
  const { auditSystem } = useBms();

  const [mode, setMode] = useState<'existing' | 'new'>('existing');
  const [search, setSearch] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<any | null>(null);
  const [customProductName, setCustomProductName] = useState('');
  const [customSku, setCustomSku] = useState('');
  const [warehouseId, setWarehouseId] = useState<string>('');
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>('__unassigned');
  const [suppliers, setSuppliers] = useState<SupplierOption[]>([]);
  const [skuSupplierMap, setSkuSupplierMap] = useState<Record<string, SkuSupplierBinding>>({});
  const [requestedQty, setRequestedQty] = useState<string>('10');
  const [urgency, setUrgency] = useState<'NORMAL' | 'URGENTE'>('NORMAL');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [sheetItems, setSheetItems] = useState<RequisitionItemRecord[]>([]);
  const [loadingList, setLoadingList] = useState(false);

  const loadModalData = useCallback(async () => {
    setLoadingList(true);
    try {
      const [bodegaReqs, supRes, skuMap] = await Promise.all([
        loadRequisitionItems('BODEGA'),
        supabase.from('suppliers').select('id, name').order('name').limit(300),
        loadSkuDefaultSuppliers(),
      ]);
      setSheetItems(bodegaReqs.filter((r) => r.status === 'PENDIENTE'));
      setSuppliers((supRes.data || []) as SupplierOption[]);
      setSkuSupplierMap(skuMap || {});
    } catch {
      setSheetItems([]);
    } finally {
      setLoadingList(false);
    }
  }, []);

  const autoPickSupplierForProduct = useCallback(
    (prod: any | null, supList: SupplierOption[], skuMap: Record<string, SkuSupplierBinding>) => {
      if (!prod) return;
      const skuKey = String(prod.sku || '').trim().toUpperCase();
      const binding = skuMap[skuKey];
      if (binding) {
        if (binding.supplier_id && supList.some((s) => s.id === binding.supplier_id)) {
          setSelectedSupplierId(binding.supplier_id);
          return;
        }
        const byName = supList.find(
          (s) => s.name.trim().toLowerCase() === binding.supplier_name.trim().toLowerCase()
        );
        if (byName) {
          setSelectedSupplierId(byName.id);
          return;
        }
      }
      const brandLower = String(prod.brand || '').trim().toLowerCase();
      if (brandLower) {
        const byBrand = supList.find((s) => s.name.toLowerCase().includes(brandLower));
        if (byBrand) {
          setSelectedSupplierId(byBrand.id);
        }
      }
    },
    []
  );

  useEffect(() => {
    if (!open) return;
    loadModalData();
    if (lockedWarehouseId) {
      setWarehouseId(lockedWarehouseId);
    } else if (!warehouseId && warehouses.length > 0) {
      setWarehouseId(warehouses[0].id);
    }
    if (initialProduct) {
      setMode('existing');
      setSelectedProduct(initialProduct);
      setSearch(String(initialProduct.name || initialProduct.sku || '').toUpperCase());
    }
  }, [open, initialProduct, warehouses, warehouseId, lockedWarehouseId, loadModalData]);

  useEffect(() => {
    if (selectedProduct && suppliers.length > 0) {
      autoPickSupplierForProduct(selectedProduct, suppliers, skuSupplierMap);
    }
  }, [selectedProduct, suppliers, skuSupplierMap, autoPickSupplierForProduct]);

  const getStockInWarehouse = (sku: string, whId: string) => {
    const byWh = stockMap[sku] || {};
    if (whId && byWh[whId] !== undefined) return Number(byWh[whId]) || 0;
    return Object.values(byWh).reduce((a, b) => a + b, 0);
  };

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = inventoryList.filter((p) => {
      if (!q) return true;
      return (
        String(p.name || '').toLowerCase().includes(q) ||
        String(p.sku || '').toLowerCase().includes(q) ||
        String(p.barcode || '').toLowerCase().includes(q) ||
        String(p.location || '').toLowerCase().includes(q)
      );
    });
    return [...list]
      .sort((a, b) => getStockInWarehouse(a.sku, warehouseId) - getStockInWarehouse(b.sku, warehouseId))
      .slice(0, 12);
  }, [inventoryList, search, stockMap, warehouseId]);

  // Agrupar pre-vista de la Hoja de Pedido del Bodeguero por Proveedor
  const previewBySupplier = useMemo(() => {
    const map = new Map<string, RequisitionItemRecord[]>();
    sheetItems.forEach((it) => {
      const key = (it.supplier_name || 'SIN PROVEEDOR ASIGNADO').trim().toUpperCase();
      const arr = map.get(key) || [];
      arr.push(it);
      map.set(key, arr);
    });
    return Array.from(map.entries()).map(([supplierName, items]) => ({
      supplierName,
      items,
      totalUnits: items.reduce((s, x) => s + Number(x.requested_qty || 0), 0),
    }));
  }, [sheetItems]);

  const handleSubmit = async () => {
    const qtyNum = Math.max(1, parseInt(requestedQty, 10) || 0);
    const chosenWh = warehouses.find((w) => w.id === warehouseId);
    const whId = chosenWh?.id || warehouseId || 'BODEGA-PRINCIPAL';
    const whName = chosenWh?.name || 'Bodega Principal';

    const chosenSupplier = suppliers.find((s) => s.id === selectedSupplierId) || null;
    const supplierId = chosenSupplier?.id || null;
    const supplierName = chosenSupplier?.name || 'SIN PROVEEDOR ASIGNADO';

    let finalSku = '';
    let finalName = '';
    let currentStock = 0;
    let unitCost = 0;

    if (mode === 'existing') {
      if (!selectedProduct) {
        toast({
          variant: 'destructive',
          title: 'Selecciona un producto',
          description: 'Elige un producto del inventario o cambia a "Pedir Producto Nuevo".',
        });
        return;
      }
      finalSku = String(selectedProduct.sku || '').trim().toUpperCase();
      finalName = String(selectedProduct.name || selectedProduct.sku || '').trim();
      currentStock = getStockInWarehouse(finalSku, whId);
      unitCost = Number(selectedProduct.cost || 0) || Number(selectedProduct.price || 0) * 0.65;
    } else {
      if (!customProductName.trim()) {
        toast({
          variant: 'destructive',
          title: 'Escribe el nombre del producto',
          description: 'Indica qué producto o material necesitas pedir.',
        });
        return;
      }
      finalSku = customSku.trim().toUpperCase() || `NUEVO-${Date.now().toString().slice(-5)}`;
      finalName = customProductName.trim();
      currentStock = 0;
      unitCost = 0;
    }

    setSaving(true);
    try {
      const addRes = await addRequisitionItem({
        originArea: 'BODEGA',
        warehouseId: whId,
        supplierId,
        supplierName,
        productSku: finalSku,
        productName: finalName,
        presentation: selectedProduct?.unit || 'Unidad',
        currentStock,
        requestedQty: qtyNum,
        estimatedUnitCost: unitCost,
        priority: urgency,
        note: note.trim() || (mode === 'new' ? `Producto nuevo pedido por ${whName}` : `Pedido desde ${whName}`),
        requestedBy: operatorLabel || 'Bodeguero',
      });

      if (!addRes.ok) {
        toast({
          variant: 'destructive',
          title: 'No se pudo agregar a la Hoja de Pedido',
          description: addRes.error || 'Verifica si el producto ya está pendiente en tu hoja.',
        });
        return;
      }

      await logNexbotEvent(
        'logistica',
        'warehouse_requisition_added',
        {
          sku: finalSku,
          product: finalName,
          qty: qtyNum,
          warehouse: whName,
          supplier: supplierName,
          urgency,
          isNewProduct: mode === 'new',
        },
        `Bodega (${operatorLabel}) agregó +${qtyNum} uds de "${finalName}" [${finalSku}] a la Hoja de Pedido de ${supplierName}${urgency === 'URGENTE' ? ' (URGENTE)' : ''}.`
      ).catch(() => {});

      await auditSystem().catch(() => {});
      await loadModalData();

      setSelectedProduct(null);
      setSearch('');
      setCustomProductName('');
      setCustomSku('');
      setRequestedQty('10');
      setUrgency('NORMAL');
      setNote('');

      onSaved?.();
      toast({
        title:
          urgency === 'URGENTE'
            ? `🚨 Agregado URGENTE a Hoja de ${supplierName}`
            : `Agregado a Hoja de Pedido (${supplierName}) ✓`,
        description: `"${finalName}" (+${qtyNum} uds) ya aparece en Abastecimiento → Circuito Pedidos & OC.`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'No se pudo agregar el pedido',
        description: err?.message || 'Intenta nuevamente.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveItem = async (item: RequisitionItemRecord) => {
    try {
      const res = await deleteRequisitionItem(item.id, 'BODEGA');
      if (!res.ok) throw new Error(res.error || 'No se pudo quitar la línea.');
      setSheetItems((prev) => prev.filter((r) => r.id !== item.id));
      await auditSystem().catch(() => {});
      onSaved?.();
      toast({
        title: 'Producto retirado de la Hoja de Pedido',
        description: `Se quitó "${item.product_name}" de ${item.supplier_name}.`,
      });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message || 'No se pudo retirar.' });
    }
  };

  const totalUnitsAll = sheetItems.reduce((s, r) => s + Number(r.requested_qty || 0), 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl w-[95vw] max-h-[92vh] overflow-hidden flex flex-col rounded-3xl p-0 bg-card border shadow-2xl">
        <DialogHeader className="p-5 border-b border-border bg-muted/20 shrink-0">
          <DialogTitle className="text-base sm:text-lg font-black flex items-center gap-2 text-foreground">
            <ClipboardPlus className="text-amber-500" size={20} />
            Pedir Producto — Hoja de Pedido del Bodeguero
          </DialogTitle>
          <DialogDescription className="text-xs">
            Selecciona el producto y el proveedor para llenar directamente tu Hoja de Pedido. Todo lo que agregues aparece en vivo en <strong>Abastecimiento → Circuito Pedidos &amp; OC</strong>.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Selector de Tipo: Existente en Bodega vs Producto Nuevo */}
          <div className="grid grid-cols-2 gap-2 p-1 bg-muted/50 rounded-xl border border-border">
            <button
              type="button"
              onClick={() => setMode('existing')}
              className={`h-9 rounded-lg text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                mode === 'existing'
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Boxes size={14} /> Pedir del Catálogo
            </button>
            <button
              type="button"
              onClick={() => setMode('new')}
              className={`h-9 rounded-lg text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                mode === 'new'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <PackagePlus size={14} /> Pedir Producto Nuevo
            </button>
          </div>

          {mode === 'existing' ? (
            <div className="space-y-2.5">
              <Label className="text-[11px] font-black uppercase text-muted-foreground">
                Buscar Producto en Inventario
              </Label>
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value.toUpperCase());
                    if (selectedProduct) setSelectedProduct(null);
                  }}
                  placeholder="Escribe SKU, nombre, pasillo o código de barras..."
                  className="h-10 pl-9 pr-8 text-xs font-bold uppercase rounded-xl"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('');
                      setSelectedProduct(null);
                    }}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              {selectedProduct ? (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/40 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-black text-foreground truncate">{selectedProduct.name}</p>
                      <p className="text-[11px] text-muted-foreground font-mono mt-0.5">
                        SKU: {selectedProduct.sku} · Existencia en bodega:{' '}
                        <strong className="text-rose-500">
                          {getStockInWarehouse(selectedProduct.sku, warehouseId)} uds
                        </strong>
                        {selectedProduct.location ? ` · 📍 ${selectedProduct.location}` : ''}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setSelectedProduct(null);
                        setSearch('');
                      }}
                      className="h-7 text-[11px] font-bold"
                    >
                      Cambiar
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="max-h-40 overflow-y-auto rounded-xl border border-border divide-y divide-border/50 bg-background">
                  {filteredProducts.length === 0 ? (
                    <div className="p-4 text-center text-xs text-muted-foreground">
                      No se encontraron coincidencias. Puedes cambiar a <strong>&quot;Pedir Producto Nuevo&quot;</strong>.
                    </div>
                  ) : (
                    filteredProducts.map((p) => {
                      const stk = getStockInWarehouse(p.sku, warehouseId);
                      return (
                        <button
                          key={p.sku}
                          type="button"
                          onClick={() => {
                            setSelectedProduct(p);
                            setSearch(String(p.name || p.sku).toUpperCase());
                            autoPickSupplierForProduct(p, suppliers, skuSupplierMap);
                          }}
                          className="w-full px-3 py-2 text-left hover:bg-muted/60 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-foreground truncate">{p.name}</p>
                            <p className="text-[10px] text-muted-foreground font-mono">
                              {p.sku} {p.location ? `· 📍 ${p.location}` : ''}
                            </p>
                          </div>
                          <Badge
                            variant="outline"
                            className={`text-[10px] font-mono font-black shrink-0 ${
                              stk <= 0
                                ? 'bg-rose-500/15 text-rose-500 border-rose-500/30'
                                : stk <= Number(p.min_stock || 5)
                                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30'
                                : 'bg-muted text-foreground'
                            }`}
                          >
                            {stk} uds
                          </Badge>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2 space-y-1">
                <Label className="text-[11px] font-black uppercase text-muted-foreground">
                  Nombre del Producto / Material a Pedir *
                </Label>
                <Input
                  value={customProductName}
                  onChange={(e) => setCustomProductName(e.target.value.toUpperCase())}
                  placeholder="Ej. Cinta adhesiva industrial 2 pulgadas..."
                  className="h-10 text-xs font-bold uppercase rounded-xl"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] font-black uppercase text-muted-foreground">
                  Código / Ref (Opcional)
                </Label>
                <Input
                  value={customSku}
                  onChange={(e) => setCustomSku(e.target.value.toUpperCase())}
                  placeholder="Opcional"
                  className="h-10 text-xs font-mono uppercase rounded-xl"
                />
              </div>
            </div>
          )}

          {/* Proveedor + Bodega + Cantidad + Prioridad */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2 space-y-1">
              <Label className="text-[11px] font-black uppercase text-muted-foreground flex items-center gap-1">
                <Building2 size={12} className="text-indigo-500" /> Proveedor de la Hoja de Pedido
              </Label>
              <Select value={selectedSupplierId} onValueChange={setSelectedSupplierId}>
                <SelectTrigger className="h-10 rounded-xl text-xs font-bold">
                  <SelectValue placeholder="Elegir proveedor..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__unassigned" className="text-xs font-semibold text-muted-foreground">
                    Sin proveedor asignado (definir en Compras)
                  </SelectItem>
                  {suppliers.map((s) => (
                    <SelectItem key={s.id} value={s.id} className="text-xs font-bold">
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-[11px] font-black uppercase text-muted-foreground">
                Cantidad a Pedir
              </Label>
              <Input
                type="number"
                min={1}
                value={requestedQty}
                onChange={(e) => setRequestedQty(e.target.value)}
                className="h-10 rounded-xl text-sm font-black text-center"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-[11px] font-black uppercase text-muted-foreground">Prioridad</Label>
              <Select value={urgency} onValueChange={(v) => setUrgency(v as 'NORMAL' | 'URGENTE')}>
                <SelectTrigger className="h-10 rounded-xl text-xs font-bold">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NORMAL" className="text-xs font-semibold">Normal</SelectItem>
                  <SelectItem value="URGENTE" className="text-xs font-bold text-rose-600">🚨 Urgente</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <Label className="text-[11px] font-black uppercase text-muted-foreground">
                Bodega Solicitante {lockedWarehouseId ? '🔒' : ''}
              </Label>
              <Select
                value={lockedWarehouseId || warehouseId}
                onValueChange={(v) => !lockedWarehouseId && setWarehouseId(v)}
                disabled={Boolean(lockedWarehouseId)}
              >
                <SelectTrigger className="h-10 rounded-xl text-xs font-bold">
                  <SelectValue placeholder="Elegir bodega" />
                </SelectTrigger>
                <SelectContent>
                  {warehouses.map((w) => (
                    <SelectItem key={w.id} value={w.id} className="text-xs font-semibold">
                      {w.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="sm:col-span-2 space-y-1">
              <Label className="text-[11px] font-black uppercase text-muted-foreground">
                Observación / Nota para Abastecimiento
              </Label>
              <Input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ej. Quedan 2 unidades en estantería, cliente pide caja completa..."
                className="h-10 text-xs rounded-xl"
              />
            </div>
          </div>

          <Button
            type="button"
            disabled={saving}
            onClick={handleSubmit}
            className={`w-full h-11 rounded-xl text-xs font-black text-white shadow-md gap-2 ${
              urgency === 'URGENTE'
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'bg-indigo-600 hover:bg-indigo-700'
            }`}
          >
            {saving ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
            {urgency === 'URGENTE'
              ? 'Agregar URGENTE a la Hoja de Pedido del Proveedor'
              : 'Agregar a la Hoja de Pedido del Proveedor'}
          </Button>

          {/* PRE-VISTA EN VIVO DE LA HOJA DE PEDIDO DEL BODEGUERO (AGRUPADA POR PROVEEDOR) */}
          <div className="pt-3 border-t border-border space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-black uppercase tracking-wider text-foreground flex items-center gap-1.5">
                <ClipboardList size={14} className="text-teal-500" />
                Pre-vista de tu Hoja de Pedido ({sheetItems.length} ítem(s) · {totalUnitsAll} uds)
              </span>
              <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                ✓ Sincronizada en vivo con Abastecimiento
              </span>
            </div>

            {loadingList ? (
              <div className="p-4 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
                <Loader2 size={14} className="animate-spin" /> Cargando tu hoja de pedido...
              </div>
            ) : previewBySupplier.length === 0 ? (
              <div className="p-4 rounded-xl border border-dashed border-border text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
                <CheckCircle2 size={14} className="text-emerald-500" />
                Tu Hoja de Pedido está vacía. Agrega productos arriba eligiendo su proveedor.
              </div>
            ) : (
              <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
                {previewBySupplier.map((grp) => (
                  <div
                    key={grp.supplierName}
                    className="rounded-xl border border-teal-500/30 bg-teal-500/[0.03] overflow-hidden"
                  >
                    <div className="px-3 py-2 bg-teal-500/10 border-b border-teal-500/20 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-black uppercase text-teal-800 dark:text-teal-300 flex items-center gap-1.5 truncate">
                        <Building2 size={12} /> {grp.supplierName}
                      </span>
                      <Badge variant="outline" className="text-[10px] font-mono font-black border-teal-500/40 text-teal-700 dark:text-teal-300">
                        {grp.items.length} SKU · +{grp.totalUnits} uds
                      </Badge>
                    </div>
                    <div className="divide-y divide-border/50">
                      {grp.items.map((item) => (
                        <div key={item.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {item.priority === 'URGENTE' && (
                                <Badge className="bg-rose-600 text-white text-[9px] px-1.5 h-4 font-black">
                                  🚨 URGENTE
                                </Badge>
                              )}
                              <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400 text-[10.5px]">
                                {item.product_sku}
                              </span>
                              <span className="font-bold text-foreground truncate">{item.product_name}</span>
                            </div>
                            <p className="text-[10px] text-muted-foreground mt-0.5 truncate">
                              Stock actual: <strong>{item.current_stock}</strong> · Pidió: {item.requested_by || 'Bodega'}
                              {item.note ? ` · "${item.note}"` : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <Badge variant="secondary" className="font-mono font-black text-[11px]">
                              +{item.requested_qty}
                            </Badge>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              onClick={() => handleRemoveItem(item)}
                              title="Quitar de la Hoja de Pedido"
                              className="h-7 w-7 text-muted-foreground hover:text-rose-500"
                            >
                              <Trash2 size={13} />
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
