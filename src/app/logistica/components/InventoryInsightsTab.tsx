'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { supabase } from '@/supabase/client';
import { fetchAllSupabaseRows } from '@/lib/supabase-pagination';
import { useToast } from '@/hooks/use-toast';
import { AlertTriangle, Download, Loader2, Package, RefreshCw, Search, TrendingDown } from 'lucide-react';

interface StockAvailabilityRow {
  sku: string;
  name: string;
  category: string;
  physicalQty: number;
  committedQty: number;
  availableQty: number;
  unitCost: number;
  immobilizedValue: number;
  daysSinceLastSale: number | null;
  lastSaleDate: string | null;
}

export default function InventoryInsightsTab() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<StockAvailabilityRow[]>([]);
  const [viewMode, setViewMode] = useState<'committed' | 'slow'>('committed');
  const [slowDaysThreshold, setSlowDaysThreshold] = useState<number>(60);
  const [search, setSearch] = useState('');

  const loadInsights = async () => {
    setLoading(true);
    try {
      const [invRows, stockRows, quoteRes, transferRes, salesItemsRows] = await Promise.all([
        fetchAllSupabaseRows<any>('inventory', 'sku, name, category, cost, price, is_service'),
        fetchAllSupabaseRows<any>('inventory_stock', 'sku, quantity'),
        supabase
          .from('quotations')
          .select('items, estado_comercial, status')
          .in('estado_comercial', ['ENVIADA', 'NEGOCIACION', 'LISTA_PARA_CAJA'])
          .limit(400),
        supabase
          .from('transfers')
          .select('sku, quantity, status')
          .in('status', ['PETICION', 'ENVIADO'])
          .limit(400),
        fetchAllSupabaseRows<any>('sales_items', 'sku, quantity, created_at', { pageSize: 1000, maxPages: 10 }),
      ]);

      const physicalBySku: Record<string, number> = {};
      (stockRows || []).forEach((s: any) => {
        const k = String(s.sku || '').trim().toUpperCase();
        if (!k) return;
        physicalBySku[k] = (physicalBySku[k] || 0) + (Number(s.quantity) || 0);
      });

      const committedBySku: Record<string, number> = {};
      (quoteRes.data || []).forEach((q: any) => {
        const items = Array.isArray(q.items) ? q.items : [];
        items.forEach((it: any) => {
          const k = String(it.sku || it.productSku || '').trim().toUpperCase();
          const qty = Number(it.quantity ?? it.qty ?? 0);
          if (k && qty > 0) committedBySku[k] = (committedBySku[k] || 0) + qty;
        });
      });
      (transferRes.data || []).forEach((t: any) => {
        const k = String(t.sku || '').trim().toUpperCase();
        const qty = Number(t.quantity || 0);
        if (k && qty > 0) committedBySku[k] = (committedBySku[k] || 0) + qty;
      });

      const lastSaleBySku: Record<string, number> = {};
      (salesItemsRows || []).forEach((si: any) => {
        const k = String(si.sku || '').trim().toUpperCase();
        if (!k || !si.created_at) return;
        const ts = new Date(si.created_at).getTime();
        if (!Number.isNaN(ts) && (!lastSaleBySku[k] || ts > lastSaleBySku[k])) {
          lastSaleBySku[k] = ts;
        }
      });

      const nowMs = Date.now();
      const mapped: StockAvailabilityRow[] = (invRows || [])
        .filter((p: any) => !p.is_service)
        .map((p: any) => {
          const sku = String(p.sku || '').trim().toUpperCase();
          const physicalQty = Number((physicalBySku[sku] || 0).toFixed(2));
          const committedQty = Number((committedBySku[sku] || 0).toFixed(2));
          const availableQty = Number(Math.max(0, physicalQty - committedQty).toFixed(2));
          const unitCost = Number(p.cost || 0) || Number(p.price || 0) * 0.65;
          const lastTs = lastSaleBySku[sku] || null;
          const daysSinceLastSale = lastTs ? Math.floor((nowMs - lastTs) / 86400000) : null;
          return {
            sku,
            name: String(p.name || sku),
            category: String(p.category || 'General'),
            physicalQty,
            committedQty,
            availableQty,
            unitCost: Number(unitCost.toFixed(2)),
            immobilizedValue: Number((physicalQty * unitCost).toFixed(2)),
            daysSinceLastSale,
            lastSaleDate: lastTs ? new Date(lastTs).toLocaleDateString('es-SV') : null,
          };
        });

      setRows(mapped);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message || 'No se pudo calcular análisis de inventario.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInsights();
  }, []);

  const kpis = useMemo(() => {
    const withCommitted = rows.filter((r) => r.committedQty > 0);
    const slowRows = rows.filter(
      (r) => r.physicalQty > 0 && (r.daysSinceLastSale === null || r.daysSinceLastSale >= slowDaysThreshold)
    );
    const immobilizedCapital = slowRows.reduce((s, r) => s + r.immobilizedValue, 0);
    const totalCommittedUnits = withCommitted.reduce((s, r) => s + r.committedQty, 0);
    return {
      committedSkus: withCommitted.length,
      totalCommittedUnits: Number(totalCommittedUnits.toFixed(2)),
      slowSkus: slowRows.length,
      immobilizedCapital: Number(immobilizedCapital.toFixed(2)),
    };
  }, [rows, slowDaysThreshold]);

  const displayed = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base =
      viewMode === 'committed'
        ? rows
            .filter((r) => r.committedQty > 0 || r.physicalQty > 0)
            .sort((a, b) => b.committedQty - a.committedQty || b.physicalQty - a.physicalQty)
        : rows
            .filter((r) => r.physicalQty > 0 && (r.daysSinceLastSale === null || r.daysSinceLastSale >= slowDaysThreshold))
            .sort((a, b) => b.immobilizedValue - a.immobilizedValue);

    return base
      .filter((r) => !q || r.sku.toLowerCase().includes(q) || r.name.toLowerCase().includes(q) || r.category.toLowerCase().includes(q))
      .slice(0, 150);
  }, [rows, viewMode, slowDaysThreshold, search]);

  const handleExportExcel = async () => {
    const XLSX = await import('xlsx');
    const ws = XLSX.utils.json_to_sheet(
      displayed.map((r) => ({
        SKU: r.sku,
        Producto: r.name,
        Categoría: r.category,
        'Stock Físico': r.physicalQty,
        'Stock Comprometido': r.committedQty,
        'Disponible Real': r.availableQty,
        'Costo Est. ($)': r.unitCost,
        'Capital en Stock ($)': r.immobilizedValue,
        'Última Venta': r.lastSaleDate || 'Sin ventas registradas',
        'Días Sin Rotación': r.daysSinceLastSale ?? 'N/A',
      }))
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, viewMode === 'committed' ? 'Stock_Disponible' : 'Baja_Rotacion');
    XLSX.writeFile(wb, `Analisis_Inventario_${viewMode}_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="bg-card border-border rounded-2xl p-4 shadow-sm">
          <div className="text-[10px] font-black uppercase text-muted-foreground">SKUs con Reserva / Comprometido</div>
          <div className="text-2xl font-black font-mono text-indigo-600 dark:text-indigo-400 mt-1">{kpis.committedSkus}</div>
          <div className="text-[10.5px] text-muted-foreground">{kpis.totalCommittedUnits.toLocaleString()} unidades reservadas</div>
        </Card>
        <Card className="bg-card border-border rounded-2xl p-4 shadow-sm">
          <div className="text-[10px] font-black uppercase text-muted-foreground">Baja Rotación (≥{slowDaysThreshold}d)</div>
          <div className="text-2xl font-black font-mono text-amber-600 dark:text-amber-400 mt-1">{kpis.slowSkus}</div>
          <div className="text-[10.5px] text-muted-foreground">Productos con existencia sin venta</div>
        </Card>
        <Card className="bg-card border-border rounded-2xl p-4 shadow-sm">
          <div className="text-[10px] font-black uppercase text-muted-foreground">Capital Inmovilizado</div>
          <div className="text-2xl font-black font-mono text-rose-600 dark:text-rose-400 mt-1">
            ${kpis.immobilizedCapital.toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </div>
          <div className="text-[10.5px] text-muted-foreground">Valorizado al costo en bodegas</div>
        </Card>
        <Card className="bg-card border-border rounded-2xl p-4 shadow-sm flex flex-col justify-between">
          <div className="text-[10px] font-black uppercase text-muted-foreground">Acciones Rápidas</div>
          <div className="flex items-center gap-2 mt-2">
            <Button type="button" size="sm" variant="outline" onClick={handleExportExcel} className="h-8 rounded-xl text-xs font-bold gap-1 flex-1">
              <Download size={12} /> Excel
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={loadInsights} className="h-8 rounded-xl text-xs font-bold gap-1">
              <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
            </Button>
          </div>
        </Card>
      </div>

      <Card className="bg-card border-border rounded-2xl shadow-sm overflow-hidden">
        <CardHeader className="p-4 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-sm font-black flex items-center gap-2">
              {viewMode === 'committed' ? <Package size={16} className="text-indigo-500" /> : <TrendingDown size={16} className="text-amber-500" />}
              {viewMode === 'committed' ? 'Existencias Comprometidas vs. Disponibles' : 'Inventario Inmovilizado y Baja Rotación'}
            </CardTitle>
            <CardDescription className="text-xs">
              {viewMode === 'committed'
                ? 'Descuenta reservas activas en Cotizaciones y Traslados pendientes para mostrar el stock realmente libre para vender.'
                : 'Identifica mercadería estancada sin movimiento de venta para liquidación, combos o promociones.'}
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 bg-muted/60 p-1 rounded-xl border border-border">
              <button
                type="button"
                onClick={() => setViewMode('committed')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${viewMode === 'committed' ? 'bg-indigo-600 text-white' : 'text-muted-foreground hover:text-foreground'}`}
              >
                Comprometido vs. Disponible
              </button>
              <button
                type="button"
                onClick={() => setViewMode('slow')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${viewMode === 'slow' ? 'bg-amber-600 text-white' : 'text-muted-foreground hover:text-foreground'}`}
              >
                Baja Rotación
              </button>
            </div>
            {viewMode === 'slow' && (
              <select
                value={slowDaysThreshold}
                onChange={(e) => setSlowDaysThreshold(Number(e.target.value))}
                className="h-8 rounded-xl border border-border bg-background px-2 text-xs font-bold"
              >
                <option value={30}>≥ 30 días</option>
                <option value={60}>≥ 60 días</option>
                <option value={90}>≥ 90 días</option>
              </select>
            )}
          </div>
        </CardHeader>

        <CardContent className="p-4 space-y-3">
          <div className="relative max-w-sm">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar SKU, producto o categoría..."
              className="pl-8 h-8 text-xs rounded-xl"
            />
          </div>

          {loading ? (
            <div className="py-12 flex justify-center"><Loader2 size={22} className="animate-spin text-indigo-500" /></div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-xs">
                <thead className="bg-muted/40 border-b border-border text-muted-foreground">
                  <tr className="text-left">
                    <th className="p-2.5 text-[10px] font-black uppercase">SKU / Producto</th>
                    <th className="p-2.5 text-[10px] font-black uppercase text-right">Físico</th>
                    <th className="p-2.5 text-[10px] font-black uppercase text-right">Comprometido</th>
                    <th className="p-2.5 text-[10px] font-black uppercase text-right">Disponible Real</th>
                    <th className="p-2.5 text-[10px] font-black uppercase text-right">Capital ($)</th>
                    <th className="p-2.5 text-[10px] font-black uppercase text-center">Rotación</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {displayed.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="text-center py-10 text-xs text-muted-foreground">
                        Sin productos para mostrar en este filtro.
                      </td>
                    </tr>
                  ) : (
                    displayed.map((r) => (
                      <tr key={r.sku} className="hover:bg-muted/20">
                        <td className="p-2.5">
                          <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400 mr-2">{r.sku}</span>
                          <span className="font-semibold text-foreground">{r.name}</span>
                        </td>
                        <td className="p-2.5 text-right font-mono">{r.physicalQty}</td>
                        <td className="p-2.5 text-right font-mono font-bold text-amber-600 dark:text-amber-400">
                          {r.committedQty > 0 ? r.committedQty : '0'}
                        </td>
                        <td className={`p-2.5 text-right font-mono font-black ${r.availableQty <= 0 && r.committedQty > 0 ? 'text-rose-600' : 'text-emerald-600 dark:text-emerald-400'}`}>
                          {r.availableQty}
                        </td>
                        <td className="p-2.5 text-right font-mono font-bold">${r.immobilizedValue.toFixed(2)}</td>
                        <td className="p-2.5 text-center">
                          {r.daysSinceLastSale === null ? (
                            <Badge variant="outline" className="text-[9.5px] border-rose-500/40 text-rose-600 dark:text-rose-400 gap-1">
                              <AlertTriangle size={10} /> Sin ventas
                            </Badge>
                          ) : r.daysSinceLastSale >= slowDaysThreshold ? (
                            <Badge variant="outline" className="text-[9.5px] border-amber-500/40 text-amber-700 dark:text-amber-300">
                              {r.daysSinceLastSale}d sin venta
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-[9.5px] border-emerald-500/40 text-emerald-700 dark:text-emerald-400">
                              Activa ({r.daysSinceLastSale}d)
                            </Badge>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
