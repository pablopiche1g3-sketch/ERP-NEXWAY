'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  CalendarDays,
  Clock,
  Loader2,
  Package,
  ShoppingBag,
  TrendingUp,
} from 'lucide-react';
import { supabase } from '@/supabase/client';
import { fetchAllSupabaseRows } from '@/lib/supabase-pagination';
import { useToast } from '@/hooks/use-toast';
import { useUser } from '@/supabase/use-user';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { addRequisitionItem } from '@/lib/procurement-flow';

interface SalesDaysSummaryModalProps {
  warehouseId?: string | null;
  warehouseName?: string | null;
  branchId?: string | null;
}

interface SlowSkuRow {
  sku: string;
  name: string;
  stock: number;
  price: number;
  daysIdle: number | null; // null = sin ventas en últimos 90d
}

interface TopSoldRow {
  sku: string;
  name: string;
  qty: number;
  amount: number;
  stock: number;
}

export function SalesDaysSummaryModal({
  warehouseId,
  warehouseName,
  branchId,
}: SalesDaysSummaryModalProps) {
  const { toast } = useToast();
  const { user } = useUser();
  const [open, setOpen] = useState(false);
  const [rangeDays, setRangeDays] = useState<1 | 7 | 30>(1);
  const [loading, setLoading] = useState(false);

  const [salesTotal, setSalesTotal] = useState(0);
  const [ticketCount, setTicketCount] = useState(0);
  const [topSold, setTopSold] = useState<TopSoldRow[]>([]);
  const [slowItems, setSlowItems] = useState<SlowSkuRow[]>([]);
  const [sendingSku, setSendingSku] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    try {
      const now = Date.now();
      const since90Iso = new Date(now - 90 * 86400000).toISOString();
      const sinceRangeMs = (() => {
        if (rangeDays === 1) {
          const startOfToday = new Date();
          startOfToday.setHours(0, 0, 0, 0);
          return startOfToday.getTime();
        }
        return now - rangeDays * 86400000;
      })();

      const stockQuery = warehouseId
        ? supabase.from('inventory_stock').select('sku, quantity').eq('warehouse_id', warehouseId).gt('quantity', 0)
        : supabase.from('inventory_stock').select('sku, quantity').gt('quantity', 0);

      let salesQuery = supabase
        .from('sales')
        .select('id, total, status, branch_id, created_at')
        .gte('created_at', since90Iso)
        .order('created_at', { ascending: false });
      if (branchId) {
        salesQuery = salesQuery.eq('branch_id', branchId);
      }

      const [invRows, stockRes, salesRes] = await Promise.all([
        fetchAllSupabaseRows<any>('inventory', 'sku, name, price, is_service'),
        stockQuery.limit(5000),
        salesQuery.limit(1500),
      ]);

      const invMap = new Map<string, { name: string; price: number; isService: boolean }>();
      (invRows || []).forEach((p: any) => {
        if (!p?.sku) return;
        invMap.set(String(p.sku).toUpperCase(), {
          name: String(p.name || p.sku),
          price: Number(p.price || 0),
          isService: Boolean(p.is_service),
        });
      });

      const stockBySku = new Map<string, number>();
      (stockRes.data || []).forEach((r: any) => {
        const k = String(r.sku || '').toUpperCase();
        stockBySku.set(k, (stockBySku.get(k) || 0) + Number(r.quantity || 0));
      });

      const activeSales = (salesRes.data || []).filter((s: any) => {
        const st = String(s.status || '').toUpperCase();
        if (st === 'CANCELADA' || st.includes('ANUL') || st === 'PENDIENTE_COBRO') return false;
        if (branchId && s.branch_id && s.branch_id !== branchId) return false;
        return true;
      });

      const rangeSales = activeSales.filter((s: any) => new Date(s.created_at).getTime() >= sinceRangeMs);
      setTicketCount(rangeSales.length);
      setSalesTotal(rangeSales.reduce((acc: number, s: any) => acc + Number(s.total || 0), 0));

      const saleIds90 = activeSales.slice(0, 300).map((s: any) => s.id);
      const saleTimeMap = new Map<string, number>();
      activeSales.forEach((s: any) => saleTimeMap.set(s.id, new Date(s.created_at).getTime()));

      const lastSoldTs = new Map<string, number>();
      const topAgg = new Map<string, TopSoldRow>();

      if (saleIds90.length > 0) {
        const { data: sItems } = await supabase
          .from('sales_items')
          .select('sale_id, sku, quantity, price')
          .in('sale_id', saleIds90)
          .limit(3000);

        (sItems || []).forEach((it: any) => {
          const sku = String(it.sku || '').trim();
          if (!sku) return;
          const k = sku.toUpperCase();
          const ts = saleTimeMap.get(it.sale_id) || 0;
          if (ts > (lastSoldTs.get(k) || 0)) lastSoldTs.set(k, ts);

          if (ts >= sinceRangeMs) {
            const qty = Number(it.quantity || 0);
            const amt = qty * Number(it.price || 0);
            const prev = topAgg.get(k);
            if (!prev) {
              topAgg.set(k, {
                sku,
                name: invMap.get(k)?.name || sku,
                qty,
                amount: amt,
                stock: stockBySku.get(k) || 0,
              });
            } else {
              prev.qty += qty;
              prev.amount += amt;
            }
          }
        });
      }

      setTopSold(Array.from(topAgg.values()).sort((a, b) => b.amount - a.amount).slice(0, 5));

      const slowList: SlowSkuRow[] = [];
      stockBySku.forEach((qty, skuKey) => {
        if (qty <= 0) return;
        const meta = invMap.get(skuKey);
        if (!meta || meta.isService) return;
        const lastTs = lastSoldTs.get(skuKey);
        const daysIdle = lastTs ? Math.floor((now - lastTs) / 86400000) : null;
        if (daysIdle === null || daysIdle >= 7) {
          slowList.push({
            sku: skuKey,
            name: meta.name,
            stock: qty,
            price: meta.price,
            daysIdle,
          });
        }
      });

      slowList.sort((a, b) => (b.daysIdle ?? 999) - (a.daysIdle ?? 999));
      setSlowItems(slowList.slice(0, 15));
    } finally {
      setLoading(false);
    }
  }, [warehouseId, branchId, rangeDays]);

  useEffect(() => {
    if (open) void loadSummary();
  }, [open, loadSummary]);

  const handleSendToSupply = async (row: SlowSkuRow | TopSoldRow, suggestedQty: number) => {
    setSendingSku(row.sku);
    try {
      const stockVal = 'stock' in row ? Number(row.stock || 0) : 0;
      const res = await addRequisitionItem({
        originArea: 'SALA_VENTAS',
        sucursalId: branchId || null,
        warehouseId: warehouseId || null,
        supplierName: 'SIN PROVEEDOR ASIGNADO',
        productSku: row.sku,
        productName: row.name,
        currentStock: stockVal,
        requestedQty: Math.max(1, Math.round(suggestedQty)),
        priority: 'NORMAL',
        note: `Desde Resumen / Días (${warehouseName || 'Sala de Ventas'})`,
        requestedBy: user?.email || 'Caja POS',
      });
      if (!res.ok) throw new Error(res.error || 'No se pudo enviar el pedido.');
      toast({
        title: 'Enviado a Hoja Sala de Ventas ✓',
        description: `${row.name} (${suggestedQty} u.) listo en Compras → Abastecimiento.`,
      });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error enviando pedido', description: err?.message });
    } finally {
      setSendingSku(null);
    }
  };

  const avgTicket = ticketCount > 0 ? salesTotal / ticketCount : 0;

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        className="h-7 px-2.5 rounded-lg text-[10.5px] font-bold gap-1 border-sky-500/40 text-sky-700 dark:text-sky-300 bg-sky-500/10 hover:bg-sky-500/20"
        title="Ver resumen simple por días y productos que llevan días sin moverse"
      >
        <CalendarDays size={12} /> Resumen / Días
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl rounded-2xl max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center justify-between gap-2 pr-6">
              <span className="flex items-center gap-2">
                <CalendarDays size={17} className="text-sky-500" />
                Resumen Rápido por Días {warehouseName ? `· ${warehouseName}` : ''}
              </span>
              <div className="inline-flex bg-muted p-0.5 rounded-lg border border-border">
                {([1, 7, 30] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setRangeDays(d)}
                    className={`px-2.5 py-1 rounded-md text-[10.5px] font-black transition-all ${
                      rangeDays === d ? 'bg-sky-600 text-white' : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {d === 1 ? 'Hoy' : `${d}d`}
                  </button>
                ))}
              </div>
            </DialogTitle>
            <DialogDescription className="text-xs">
              Vista directa: ventas del periodo, top productos y artículos con días sin movimiento.
            </DialogDescription>
          </DialogHeader>

          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 size={16} className="animate-spin text-sky-500" /> Calculando resumen...
            </div>
          ) : (
            <div className="space-y-4 text-xs">
              {/* KPIs en 1 línea */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="p-3 rounded-xl border border-border bg-muted/20">
                  <span className="text-[10px] font-bold uppercase text-muted-foreground block">Ventas ({rangeDays === 1 ? 'Hoy' : `${rangeDays}d`})</span>
                  <span className="text-lg font-black font-mono text-emerald-600 dark:text-emerald-400">
                    ${salesTotal.toFixed(2)}
                  </span>
                </div>
                <div className="p-3 rounded-xl border border-border bg-muted/20">
                  <span className="text-[10px] font-bold uppercase text-muted-foreground block">Facturas</span>
                  <span className="text-lg font-black font-mono text-foreground">{ticketCount}</span>
                </div>
                <div className="p-3 rounded-xl border border-border bg-muted/20">
                  <span className="text-[10px] font-bold uppercase text-muted-foreground block">Ticket Prom.</span>
                  <span className="text-lg font-black font-mono text-indigo-600 dark:text-indigo-400">
                    ${avgTicket.toFixed(2)}
                  </span>
                </div>
              </div>

              {/* Top 5 más vendidos */}
              <div className="space-y-1.5">
                <div className="text-[10.5px] font-black uppercase text-muted-foreground flex items-center gap-1.5">
                  <TrendingUp size={13} className="text-emerald-500" /> Más vendidos ({rangeDays === 1 ? 'Hoy' : `Últimos ${rangeDays} días`})
                </div>
                {topSold.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground p-3 rounded-xl border border-dashed border-border text-center">
                    Sin ventas registradas en este rango.
                  </p>
                ) : (
                  <div className="space-y-1">
                    {topSold.map((item) => (
                      <div key={item.sku} className="p-2 rounded-xl border border-border bg-background flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-bold text-foreground truncate block">{item.name}</span>
                          <span className="text-[10px] font-mono text-muted-foreground">{item.sku} · {item.qty} u. · ${item.amount.toFixed(2)}</span>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={sendingSku === item.sku}
                          onClick={() => handleSendToSupply(item, Math.max(5, Math.ceil(item.qty)))}
                          className="h-7 px-2 rounded-lg text-[10px] font-bold gap-1 shrink-0"
                        >
                          <ShoppingBag size={11} /> Pedir
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Productos con días sin moverse */}
              <div className="space-y-1.5">
                <div className="text-[10.5px] font-black uppercase text-muted-foreground flex items-center gap-1.5">
                  <Clock size={13} className="text-amber-500" /> Llevan días sin venderse ({slowItems.length})
                </div>
                {slowItems.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground p-3 rounded-xl border border-dashed border-border text-center">
                    Todo tu inventario local se ha movido en los últimos 7 días.
                  </p>
                ) : (
                  <div className="space-y-1 max-h-[240px] overflow-y-auto pr-1">
                    {slowItems.map((row) => (
                      <div key={row.sku} className="p-2 rounded-xl border border-border bg-background flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-bold text-foreground truncate block">{row.name}</span>
                          <span className="text-[10px] font-mono text-muted-foreground">
                            {row.sku} · Stock: <strong>{row.stock} u.</strong> · ${row.price.toFixed(2)}
                          </span>
                        </div>
                        <Badge
                          variant="outline"
                          className={`text-[10px] font-black shrink-0 ${
                            row.daysIdle === null || row.daysIdle >= 30
                              ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                              : 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {row.daysIdle === null ? '+90 días sin venta' : `Hace ${row.daysIdle} días`}
                        </Badge>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
