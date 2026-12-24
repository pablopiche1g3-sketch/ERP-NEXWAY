'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowRightLeft,
  Building2,
  Download,
  FileSpreadsheet,
  Loader2,
  ShoppingBag,
  Sparkles,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { useUser } from '@/supabase/use-user';
import { addRequisitionItem } from '@/lib/procurement-flow';
import { exportFlatTableToCsv, exportFlatTableToExcel } from '@/lib/quotes-crm-unified';

interface MultiStoreDistributionCardProps {
  warehouses: Array<{ id: string; name: string }>;
  inventory: any[];
  rawStockRows: Array<{ sku: string; warehouse_id?: string; quantity: number }>;
  sales: any[];
  saleItems: any[];
}

export function MultiStoreDistributionCard({
  warehouses,
  inventory,
  rawStockRows,
  sales,
  saleItems,
}: MultiStoreDistributionCardProps) {
  const router = useRouter();
  const { toast } = useToast();
  const { user } = useUser();
  const [busySku, setBusySku] = useState<string | null>(null);
  const [onlyActionable, setOnlyActionable] = useState(true);
  const [lastCountsByWh, setLastCountsByWh] = useState<Record<string, string>>({});

  useEffect(() => {
    supabase
      .from('system_config')
      .select('value')
      .eq('key', 'physical_counts_history')
      .maybeSingle()
      .then(({ data }) => {
        const list: any[] = Array.isArray(data?.value) ? data.value : [];
        const map: Record<string, string> = {};
        list.forEach((rec: any) => {
          const whKey = String(rec?.warehouseId || rec?.warehouseName || '');
          const dt = String(rec?.date || rec?.createdAt || '').slice(0, 10);
          if (whKey && dt && (!map[whKey] || dt > map[whKey])) {
            map[whKey] = dt;
          }
        });
        setLastCountsByWh(map);
      }, () => {});
  }, []);

  const visibleWarehouses = useMemo(() => (warehouses || []).slice(0, 4), [warehouses]);

  const summaryByWh = useMemo(() => {
    const invCost = new Map<string, number>();
    (inventory || []).forEach((p: any) => {
      if (p?.sku) invCost.set(String(p.sku).toUpperCase(), Number(p.cost || p.price || 0));
    });

    const stats: Record<string, { units: number; value: number; skus: number }> = {};
    visibleWarehouses.forEach((w) => {
      stats[w.id] = { units: 0, value: 0, skus: 0 };
    });

    (rawStockRows || []).forEach((r) => {
      const whId = String(r.warehouse_id || '');
      if (!stats[whId]) return;
      const qty = Number(r.quantity || 0);
      if (qty <= 0) return;
      const cost = invCost.get(String(r.sku || '').toUpperCase()) || 0;
      stats[whId].units += qty;
      stats[whId].value += qty * cost;
      stats[whId].skus += 1;
    });

    return stats;
  }, [visibleWarehouses, inventory, rawStockRows]);

  const distributionRows = useMemo(() => {
    // 1. Stock por SKU y Bodega
    const stockBySkuWh = new Map<string, Record<string, number>>();
    (rawStockRows || []).forEach((r) => {
      const sku = String(r.sku || '').toUpperCase();
      const whId = String(r.warehouse_id || '');
      if (!sku || !whId) return;
      const entry = stockBySkuWh.get(sku) || {};
      entry[whId] = (entry[whId] || 0) + Number(r.quantity || 0);
      stockBySkuWh.set(sku, entry);
    });

    // 2. Velocidad diaria de venta global (30d)
    const soldBySku = new Map<string, number>();
    const activeSaleIds = new Set(
      (sales || [])
        .filter((s: any) => !String(s.status || '').toUpperCase().includes('ANUL'))
        .map((s: any) => s.id)
    );
    (saleItems || []).forEach((it: any) => {
      if (activeSaleIds.size > 0 && it.sale_id && !activeSaleIds.has(it.sale_id)) return;
      const sku = String(it.sku || '').toUpperCase();
      if (!sku) return;
      soldBySku.set(sku, (soldBySku.get(sku) || 0) + Number(it.quantity || 0));
    });

    const rows = (inventory || [])
      .filter((p: any) => p?.sku && !p.is_service)
      .map((p: any) => {
        const sku = String(p.sku).toUpperCase();
        const perWh = stockBySkuWh.get(sku) || {};
        const totalStock = visibleWarehouses.reduce((sum, w) => sum + Number(perWh[w.id] || 0), 0);
        const sold30 = soldBySku.get(sku) || 0;
        const dailyVel = sold30 / 30;
        const daysCover = dailyVel > 0 ? totalStock / dailyVel : totalStock > 0 ? 999 : 0;

        // Identificar bodega con mayor sobrestock vs. bodega más baja
        let maxWh: { id: string; name: string; qty: number } | null = null;
        let minWh: { id: string; name: string; qty: number } | null = null;
        visibleWarehouses.forEach((w) => {
          const qty = Number(perWh[w.id] || 0);
          if (!maxWh || qty > maxWh.qty) maxWh = { id: w.id, name: w.name, qty };
          if (!minWh || qty < minWh.qty) minWh = { id: w.id, name: w.name, qty };
        });

        let recommendation: 'TRASLADO' | 'COMPRAR' | 'OK' = 'OK';
        let recommendationLabel = 'Balanceado';
        let suggestedQty = 0;

        if (totalStock <= Math.max(3, Number(p.min_stock || 5)) || (dailyVel > 0 && daysCover < 10)) {
          recommendation = 'COMPRAR';
          suggestedQty = Math.max(5, Math.ceil(Math.max(dailyVel * 21, Number(p.min_stock || 5) * 2) - totalStock));
          recommendationLabel = `Pedir ${suggestedQty} u. (cobertura ${daysCover < 999 ? `${Math.round(daysCover)}d` : '0d'})`;
        } else if (
          maxWh &&
          minWh &&
          (maxWh as any).id !== (minWh as any).id &&
          (minWh as any).qty <= 2 &&
          (maxWh as any).qty >= 6
        ) {
          recommendation = 'TRASLADO';
          suggestedQty = Math.max(1, Math.min(Math.floor((maxWh as any).qty / 2), Math.ceil((maxWh as any).qty - (minWh as any).qty) / 2));
          recommendationLabel = `Mover ${suggestedQty} u.: ${(maxWh as any).name} → ${(minWh as any).name}`;
        }

        return {
          sku,
          name: String(p.name || sku),
          perWh,
          totalStock,
          sold30,
          dailyVel: Number(dailyVel.toFixed(2)),
          daysCover: daysCover < 999 ? Math.round(daysCover) : null,
          recommendation,
          recommendationLabel,
          suggestedQty,
        };
      })
      .filter((r) => (onlyActionable ? r.recommendation !== 'OK' : r.totalStock > 0 || r.sold30 > 0))
      .sort((a, b) => {
        const rank = { COMPRAR: 0, TRASLADO: 1, OK: 2 };
        if (rank[a.recommendation] !== rank[b.recommendation]) return rank[a.recommendation] - rank[b.recommendation];
        return b.sold30 - a.sold30;
      });

    return rows.slice(0, 60);
  }, [inventory, rawStockRows, sales, saleItems, visibleWarehouses, onlyActionable]);

  const handleSendToSupply = async (row: any) => {
    setBusySku(row.sku);
    try {
      const res = await addRequisitionItem({
        originArea: 'BODEGA',
        supplierName: 'SIN PROVEEDOR ASIGNADO',
        productSku: row.sku,
        productName: row.name,
        currentStock: row.totalStock,
        requestedQty: Math.max(1, row.suggestedQty || 5),
        priority: row.daysCover !== null && row.daysCover <= 5 ? 'URGENTE' : 'NORMAL',
        note: `Sugerencia Red Neuronal / Distribución (${visibleWarehouses.length} ubicaciones)`,
        requestedBy: user?.email || 'Gerencia / IA',
      });
      if (!res.ok) throw new Error(res.error || 'Error enviando solicitud');
      toast({
        title: 'Enviado a Abastecimiento / OC ✓',
        description: `${row.name} (${row.suggestedQty || 5} u.) agregado a Hoja Bodega.`,
      });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message });
    } finally {
      setBusySku(null);
    }
  };

  const buildExportRows = () =>
    distributionRows.map((r) => {
      const base: Record<string, any> = {
        SKU: r.sku,
        Producto: r.name,
      };
      visibleWarehouses.forEach((w) => {
        base[w.name] = Number(r.perWh[w.id] || 0);
      });
      base.StockTotal = r.totalStock;
      base.Ventas30d = r.sold30;
      base.RotacionDiaria = r.dailyVel;
      base.DiasCobertura = r.daysCover ?? '';
      base.Accion = r.recommendation;
      base.DetalleAccion = r.recommendationLabel;
      return base;
    });

  if (visibleWarehouses.length === 0) return null;

  return (
    <Card className="rounded-2xl border-indigo-500/30 bg-card shadow-sm overflow-hidden">
      <CardHeader className="p-4 border-b border-border flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <CardTitle className="text-sm font-black flex items-center gap-2">
            <Sparkles size={16} className="text-indigo-500" />
            Distribución Inteligente ({visibleWarehouses.length} Ubicaciones: Matriz y Tiendas)
          </CardTitle>
          <CardDescription className="text-xs">
            Compara existencias por tienda, rotación real, días de cobertura y último conteo físico para decidir traslados o compras en 1 clic.
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setOnlyActionable((v) => !v)}
            className={`h-8 px-2.5 rounded-xl border text-[11px] font-bold transition-all ${
              onlyActionable
                ? 'border-indigo-500 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                : 'border-border bg-background text-muted-foreground'
            }`}
          >
            {onlyActionable ? 'Solo con acción' : 'Ver todos'}
          </button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => exportFlatTableToExcel(buildExportRows(), 'Distribucion_Tiendas', 'Distribucion_Inventario')}
            className="h-8 px-2.5 rounded-xl text-[11px] font-bold gap-1 border-emerald-500/40 text-emerald-600 dark:text-emerald-400"
          >
            <FileSpreadsheet size={12} /> .xlsx
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => exportFlatTableToCsv(buildExportRows(), 'Distribucion_Inventario')}
            className="h-8 px-2.5 rounded-xl text-[11px] font-bold gap-1"
          >
            <Download size={12} /> .csv
          </Button>
        </div>
      </CardHeader>

      {/* Resumen por ubicación (Capital / SKUs / Último conteo) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 p-4 bg-muted/15 border-b border-border/60">
        {visibleWarehouses.map((w) => {
          const st = summaryByWh[w.id] || { units: 0, value: 0, skus: 0 };
          const lastCount = lastCountsByWh[w.id] || lastCountsByWh[w.name] || 'Sin conteo aún';
          return (
            <div key={w.id} className="p-3 rounded-xl border border-border bg-card space-y-0.5">
              <div className="text-[11px] font-black text-foreground flex items-center gap-1.5 truncate">
                <Building2 size={12} className="text-indigo-500 shrink-0" /> {w.name}
              </div>
              <div className="text-base font-mono font-black text-indigo-600 dark:text-indigo-400">
                ${st.value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
              <div className="text-[10px] text-muted-foreground">
                {st.units.toFixed(0)} u. · {st.skus} SKUs · Conteo: <strong>{lastCount}</strong>
              </div>
            </div>
          );
        })}
      </div>

      <CardContent className="p-0 overflow-x-auto max-h-[420px]">
        <Table>
          <TableHeader className="bg-muted/30">
            <TableRow>
              <TableHead className="text-[10px] font-black uppercase">SKU / Producto</TableHead>
              {visibleWarehouses.map((w) => (
                <TableHead key={w.id} className="text-center text-[10px] font-black uppercase whitespace-nowrap">
                  {w.name}
                </TableHead>
              ))}
              <TableHead className="text-center text-[10px] font-black uppercase">Rot./día</TableHead>
              <TableHead className="text-center text-[10px] font-black uppercase">Cobertura</TableHead>
              <TableHead className="text-[10px] font-black uppercase">Acción Sugerida</TableHead>
              <TableHead className="text-right text-[10px] font-black uppercase">Ejecutar</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {distributionRows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={visibleWarehouses.length + 5} className="text-center py-8 text-xs text-muted-foreground">
                  No hay desbalances ni faltantes detectados entre las ubicaciones.
                </TableCell>
              </TableRow>
            ) : (
              distributionRows.map((row) => (
                <TableRow key={row.sku} className="text-xs">
                  <TableCell className="min-w-[200px]">
                    <div className="font-bold text-foreground truncate max-w-[250px]">{row.name}</div>
                    <div className="text-[10px] font-mono text-muted-foreground">{row.sku}</div>
                  </TableCell>
                  {visibleWarehouses.map((w) => {
                    const q = Number(row.perWh[w.id] || 0);
                    return (
                      <TableCell
                        key={w.id}
                        className={`text-center font-mono font-bold ${
                          q <= 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : q <= 2
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-foreground'
                        }`}
                      >
                        {q}
                      </TableCell>
                    );
                  })}
                  <TableCell className="text-center font-mono">{row.dailyVel}</TableCell>
                  <TableCell className="text-center font-mono">
                    {row.daysCover !== null ? `${row.daysCover}d` : '—'}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant="outline"
                      className={`text-[10px] font-bold ${
                        row.recommendation === 'COMPRAR'
                          ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                          : row.recommendation === 'TRASLADO'
                          ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                          : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {row.recommendationLabel}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    {row.recommendation === 'COMPRAR' ? (
                      <Button
                        type="button"
                        size="sm"
                        disabled={busySku === row.sku}
                        onClick={() => handleSendToSupply(row)}
                        className="h-7 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[10.5px] font-bold gap-1"
                      >
                        {busySku === row.sku ? <Loader2 size={11} className="animate-spin" /> : <ShoppingBag size={11} />}
                        Pedir OC
                      </Button>
                    ) : row.recommendation === 'TRASLADO' ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => router.push('/logistica?tab=traslados')}
                        className="h-7 px-2.5 rounded-lg text-[10.5px] font-bold gap-1 border-amber-500/40 text-amber-700 dark:text-amber-300"
                      >
                        <ArrowRightLeft size={11} /> Trasladar
                      </Button>
                    ) : (
                      <span className="text-[10px] text-muted-foreground">OK</span>
                    )}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
