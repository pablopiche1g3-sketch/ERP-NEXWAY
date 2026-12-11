'use client';

import React, { useMemo, useState, useEffect } from 'react';
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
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
  const [suggestedQty, setSuggestedQty] = useState<string>('10');
  const [urgency, setUrgency] = useState<'NORMAL' | 'URGENTE'>('NORMAL');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [existingRequests, setExistingRequests] = useState<WarehouseRestockRequestItem[]>([]);
  const [loadingList, setLoadingList] = useState(false);

  const loadPendingRequests = async () => {
    setLoadingList(true);
    try {
      const { data } = await supabase
        .from('system_config')
        .select('value')
        .eq('key', 'bms_restock_requests')
        .maybeSingle();
      const list = Array.isArray(data?.value)
        ? (data.value as WarehouseRestockRequestItem[]).filter((r) => r && r.status !== 'completed')
        : [];
      setExistingRequests(list);
    } catch {
      setExistingRequests([]);
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    loadPendingRequests();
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
  }, [open, initialProduct, warehouses, warehouseId, lockedWarehouseId]);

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
    // Mostrar primero los que tienen menor existencia
    return [...list]
      .sort((a, b) => getStockInWarehouse(a.sku, warehouseId) - getStockInWarehouse(b.sku, warehouseId))
      .slice(0, 10);
  }, [inventoryList, search, stockMap, warehouseId]);

  const handleSubmit = async () => {
    const qtyNum = Math.max(1, parseInt(suggestedQty, 10) || 0);
    const chosenWh = warehouses.find((w) => w.id === warehouseId);
    const whId = chosenWh?.id || warehouseId || 'BODEGA-PRINCIPAL';
    const whName = chosenWh?.name || 'Bodega Principal';

    let finalSku = '';
    let finalName = '';
    let currentStock = 0;
    let estimatedTotal = 0;
    let supplierName = 'SOLICITUD DE BODEGA';

    if (mode === 'existing') {
      if (!selectedProduct) {
        toast({
          variant: 'destructive',
          title: 'Selecciona un producto',
          description: 'Elige un producto del inventario o cambia a "Producto Nuevo / Agregar".',
        });
        return;
      }
      finalSku = String(selectedProduct.sku || '').trim();
      finalName = String(selectedProduct.name || selectedProduct.sku || '').trim();
      currentStock = getStockInWarehouse(finalSku, whId);
      const unitCost = Number(selectedProduct.cost || 0) || Number(selectedProduct.price || 0) * 0.65;
      estimatedTotal = Number((qtyNum * unitCost).toFixed(2));
      supplierName = String(selectedProduct.brand || selectedProduct.category || 'PROVEEDOR PRINCIPAL');
    } else {
      if (!customProductName.trim()) {
        toast({
          variant: 'destructive',
          title: 'Escribe el nombre del producto',
          description: 'Indica qué producto o material necesitas solicitar.',
        });
        return;
      }
      finalSku = customSku.trim().toUpperCase() || `NUEVO-${Date.now().toString().slice(-5)}`;
      finalName = customProductName.trim();
      currentStock = 0;
      estimatedTotal = 0;
      supplierName = 'NUEVO PRODUCTO SUGERIDO POR BODEGA';
    }

    setSaving(true);
    try {
      const { data: cfgRes } = await supabase
        .from('system_config')
        .select('value')
        .eq('key', 'bms_restock_requests')
        .maybeSingle();

      const prevList: WarehouseRestockRequestItem[] = Array.isArray(cfgRes?.value)
        ? (cfgRes.value as WarehouseRestockRequestItem[]).filter((r) => r && r.status !== 'completed')
        : [];

      const nowIso = new Date().toISOString();
      const newReq: WarehouseRestockRequestItem = {
        id: `BOD-REQ-${Date.now()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
        sku: finalSku,
        producto_nombre: finalName,
        sucursal_id: whId,
        sucursal_nombre: whName,
        stock_actual: currentStock,
        cantidad_sugerida: qtyNum,
        total_estimado: estimatedTotal,
        proveedor_nombre: supplierName,
        urgencia: urgency,
        nota: note.trim() || (mode === 'new' ? 'Producto sugerido para agregar/comprar desde bodega' : 'Existencia baja reportada por bodega'),
        origen_solicitud: 'BODEGUERO',
        es_producto_nuevo: mode === 'new',
        status: 'pending',
        created_at: nowIso,
        requested_by: operatorLabel || 'Bodeguero',
      };

      const nextList = [newReq, ...prevList].slice(0, 150);

      const { error } = await supabase
        .from('system_config')
        .upsert({ key: 'bms_restock_requests', value: nextList }, { onConflict: 'key' });

      if (error) throw error;

      await logNexbotEvent(
        'logistica',
        'warehouse_restock_suggestion',
        {
          sku: finalSku,
          product: finalName,
          qty: qtyNum,
          warehouse: whName,
          urgency,
          isNewProduct: mode === 'new',
        },
        `Bodega (${operatorLabel}) sugirió pedir +${qtyNum} uds de "${finalName}" [${finalSku}] para ${whName}${urgency === 'URGENTE' ? ' (URGENTE)' : ''}.`
      ).catch(() => {});

      await auditSystem().catch(() => {});

      setExistingRequests(nextList);
      setSelectedProduct(null);
      setSearch('');
      setCustomProductName('');
      setCustomSku('');
      setSuggestedQty('10');
      setUrgency('NORMAL');
      setNote('');

      onSaved?.();
      toast({
        title: urgency === 'URGENTE' ? '🚨 Solicitud URGENTE enviada a Compras/BMS' : 'Sugerencia enviada a Compras y BMS ✓',
        description: `Se reportó "${finalName}" (+${qtyNum} uds) para ${whName}.`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'No se pudo enviar la sugerencia',
        description: err?.message || 'Intenta nuevamente.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveRequest = async (reqId: string) => {
    try {
      const nextList = existingRequests.filter((r) => r.id !== reqId);
      const { error } = await supabase
        .from('system_config')
        .upsert({ key: 'bms_restock_requests', value: nextList }, { onConflict: 'key' });
      if (error) throw error;
      setExistingRequests(nextList);
      await auditSystem().catch(() => {});
      onSaved?.();
      toast({ title: 'Solicitud retirada', description: 'Se quitó la sugerencia de la lista pendiente.' });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message || 'No se pudo retirar.' });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl w-[95vw] max-h-[90vh] overflow-hidden flex flex-col rounded-3xl p-0 bg-card border shadow-2xl">
        <DialogHeader className="p-5 border-b border-border bg-muted/20 shrink-0">
          <DialogTitle className="text-base sm:text-lg font-black flex items-center gap-2 text-foreground">
            <ClipboardPlus className="text-amber-500" size={20} />
            Sugerir Pedido / Reportar Existencia Baja
          </DialogTitle>
          <DialogDescription className="text-xs">
            Reporta productos con pocas existencias en bodega o sugiere agregar un producto nuevo para que Compras y el BMS lo atiendan.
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
              <Boxes size={14} /> Producto con Stock Bajo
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
              <PackagePlus size={14} /> Sugerir Producto Nuevo
            </button>
          </div>

          {mode === 'existing' ? (
            <div className="space-y-2.5">
              <Label className="text-[11px] font-black uppercase text-muted-foreground">
                Buscar Producto en Inventario (sin costos visibles)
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
                        SKU: {selectedProduct.sku} · En bodega elegida:{' '}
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
                  {warehouses.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-amber-500/20">
                      <span className="text-[10px] font-bold uppercase text-muted-foreground">Existencias:</span>
                      {warehouses.map((w) => {
                        const qty = Number((stockMap[selectedProduct.sku] || {})[w.id] || 0);
                        return (
                          <span
                            key={w.id}
                            className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-md border ${
                              qty <= 0
                                ? 'bg-rose-500/10 text-rose-500 border-rose-500/30'
                                : 'bg-background text-foreground border-border'
                            }`}
                          >
                            {w.name}: {qty}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <div className="max-h-40 overflow-y-auto rounded-xl border border-border divide-y divide-border/50 bg-background">
                  {filteredProducts.length === 0 ? (
                    <div className="p-4 text-center text-xs text-muted-foreground">
                      No se encontraron coincidencias. Puedes cambiar a <strong>&quot;Sugerir Producto Nuevo&quot;</strong>.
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
                  Nombre del Producto / Material a Agregar *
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

          {/* Detalles de la solicitud */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <Label className="text-[11px] font-black uppercase text-muted-foreground">
                Bodega / Sucursal {lockedWarehouseId ? '🔒' : ''}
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

            <div className="space-y-1">
              <Label className="text-[11px] font-black uppercase text-muted-foreground">Cantidad Sugerida</Label>
              <Input
                type="number"
                min={1}
                value={suggestedQty}
                onChange={(e) => setSuggestedQty(e.target.value)}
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

          <div className="space-y-1">
            <Label className="text-[11px] font-black uppercase text-muted-foreground">
              Observación / Motivo de Bodega
            </Label>
            <Input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ej. Solo quedan 2 unidades en estantería y se está pidiendo seguido..."
              className="h-10 text-xs rounded-xl"
            />
          </div>

          <Button
            type="button"
            disabled={saving}
            onClick={handleSubmit}
            className={`w-full h-11 rounded-xl text-xs font-black text-white shadow-md gap-2 ${
              urgency === 'URGENTE'
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'bg-amber-600 hover:bg-amber-700'
            }`}
          >
            {saving ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
            {urgency === 'URGENTE' ? 'Enviar Reporte URGENTE a Compras y BMS' : 'Enviar Sugerencia de Pedido a Compras / BMS'}
          </Button>

          {/* Listado rápido de solicitudes activas ya reportadas */}
          <div className="pt-3 border-t border-border space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black uppercase tracking-wider text-muted-foreground">
                Solicitudes de Reposición Pendientes ({existingRequests.length})
              </span>
              {loadingList && <Loader2 size={13} className="animate-spin text-muted-foreground" />}
            </div>

            {existingRequests.length === 0 ? (
              <div className="p-4 rounded-xl border border-dashed border-border text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
                <CheckCircle2 size={14} className="text-emerald-500" />
                No hay solicitudes de stock bajo pendientes en este momento.
              </div>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {existingRequests.slice(0, 15).map((req) => (
                  <div
                    key={req.id}
                    className={`p-3 rounded-xl border flex items-center justify-between gap-3 text-xs ${
                      req.urgencia === 'URGENTE'
                        ? 'bg-rose-500/10 border-rose-500/40'
                        : 'bg-muted/30 border-border'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {req.urgencia === 'URGENTE' && (
                          <Badge className="bg-rose-600 text-white text-[9px] px-1.5 h-4 font-black">
                            🚨 URGENTE
                          </Badge>
                        )}
                        {req.es_producto_nuevo && (
                          <Badge className="bg-indigo-600 text-white text-[9px] px-1.5 h-4 font-black">
                            NUEVO
                          </Badge>
                        )}
                        <span className="font-bold text-foreground truncate">{req.producto_nombre}</span>
                        <span className="font-mono text-[10px] text-muted-foreground">[{req.sku}]</span>
                      </div>
                      <p className="text-[10px] text-muted-foreground mt-0.5 truncate">
                        {req.sucursal_nombre} · Pedir <strong>+{req.cantidad_sugerida} uds</strong> · Reportó: {req.requested_by}
                        {req.nota ? ` — "${req.nota}"` : ''}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      onClick={() => handleRemoveRequest(req.id)}
                      title="Retirar solicitud"
                      className="h-7 w-7 text-muted-foreground hover:text-rose-500 shrink-0"
                    >
                      <Trash2 size={13} />
                    </Button>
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
