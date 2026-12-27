'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { supabase } from '@/supabase/client';
import { fetchAllSupabaseRows } from '@/lib/supabase-pagination';
import { Award, Loader2, RefreshCw, TrendingUp } from 'lucide-react';

interface SupplierScoreRow {
  supplierName: string;
  purchasesCount: number;
  totalSpent: number;
  discrepanciesCount: number;
  onTimePct: number;
  grade: 'A' | 'B' | 'C';
  lastPurchaseDate: string | null;
}

interface CostVariationRow {
  sku: string;
  prevCost: number;
  lastCost: number;
  changePct: number;
  supplierName: string;
}

export default function SupplierEvaluationPanel() {
  const [loading, setLoading] = useState(true);
  const [supplierRows, setSupplierRows] = useState<SupplierScoreRow[]>([]);
  const [costVariations, setCostVariations] = useState<CostVariationRow[]>([]);

  const loadEval = async () => {
    setLoading(true);
    try {
      const [purchasesRows, purchaseItemsRows, poRes] = await Promise.all([
        fetchAllSupabaseRows<any>('purchases', 'id, supplier_name, total, created_at, status'),
        fetchAllSupabaseRows<any>('purchase_items', 'purchase_id, sku, cost, quantity, subtotal, id', { pageSize: 1000, maxPages: 8 }),
        supabase.from('purchase_order_items').select('discrepancy_flag, purchase_order_id').limit(1000),
      ]);

      const purchById = new Map<string, any>();
      const supMap = new Map<string, { count: number; total: number; lastDate: string | null }>();

      (purchasesRows || []).forEach((p: any) => {
        purchById.set(p.id, p);
        const name = String(p.supplier_name || 'Proveedor General').trim();
        const prev = supMap.get(name) || { count: 0, total: 0, lastDate: null };
        prev.count += 1;
        prev.total += Number(p.total || 0);
        if (!prev.lastDate || (p.created_at && p.created_at > prev.lastDate)) {
          prev.lastDate = p.created_at || prev.lastDate;
        }
        supMap.set(name, prev);
      });

      const totalDiscrepancies = (poRes.data || []).filter((r: any) => Boolean(r.discrepancy_flag)).length;
      const evaluated: SupplierScoreRow[] = Array.from(supMap.entries())
        .map(([supplierName, info]) => {
          const disc = totalDiscrepancies > 0 && info.count > 0 ? Math.min(info.count, Math.round(totalDiscrepancies / Math.max(1, supMap.size))) : 0;
          const okRate = info.count > 0 ? Math.max(0, Math.round(((info.count - disc) / info.count) * 100)) : 100;
          const grade: 'A' | 'B' | 'C' = okRate >= 95 ? 'A' : okRate >= 80 ? 'B' : 'C';
          return {
            supplierName,
            purchasesCount: info.count,
            totalSpent: Number(info.total.toFixed(2)),
            discrepanciesCount: disc,
            onTimePct: okRate,
            grade,
            lastPurchaseDate: info.lastDate ? new Date(info.lastDate).toLocaleDateString('es-SV') : null,
          };
        })
        .sort((a, b) => b.totalSpent - a.totalSpent);

      setSupplierRows(evaluated);

      // Historial de costos de compra por SKU (última vs penúltima compra)
      const costHistoryBySku = new Map<string, Array<{ cost: number; date: string; supplier: string }>>();
      (purchaseItemsRows || []).forEach((pi: any) => {
        const sku = String(pi.sku || '').trim().toUpperCase();
        if (!sku) return;
        const qty = Number(pi.quantity || 0);
        const unitCost = Number(pi.cost || 0) || (qty > 0 ? Number(pi.subtotal || 0) / qty : 0);
        if (unitCost <= 0) return;
        const pObj = purchById.get(pi.purchase_id);
        const arr = costHistoryBySku.get(sku) || [];
        arr.push({
          cost: Number(unitCost.toFixed(4)),
          date: pObj?.created_at || '',
          supplier: pObj?.supplier_name || 'Proveedor',
        });
        costHistoryBySku.set(sku, arr);
      });

      const variations: CostVariationRow[] = [];
      costHistoryBySku.forEach((entries, sku) => {
        if (entries.length < 2) return;
        entries.sort((a, b) => a.date.localeCompare(b.date));
        const prev = entries[entries.length - 2];
        const last = entries[entries.length - 1];
        if (prev.cost <= 0 || Math.abs(last.cost - prev.cost) < 0.01) return;
        const changePct = ((last.cost - prev.cost) / prev.cost) * 100;
        variations.push({
          sku,
          prevCost: prev.cost,
          lastCost: last.cost,
          changePct: Number(changePct.toFixed(1)),
          supplierName: last.supplier,
        });
      });

      variations.sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct));
      setCostVariations(variations.slice(0, 40));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadEval();
  }, []);

  const topIncreased = useMemo(() => costVariations.filter((v) => v.changePct > 0).length, [costVariations]);

  return (
    <div className="space-y-5">
      <Card className="bg-card border-border rounded-2xl shadow-sm overflow-hidden">
        <CardHeader className="p-4 border-b border-border flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle className="text-sm font-black flex items-center gap-2">
              <Award size={16} className="text-amber-500" /> Evaluación y Clasificación de Proveedores
            </CardTitle>
            <CardDescription className="text-xs">
              Clasificación A / B / C según volumen de compra real y cumplimiento en recepciones.
            </CardDescription>
          </div>
          <Button type="button" size="sm" variant="outline" onClick={loadEval} className="h-8 rounded-xl text-xs font-bold gap-1.5">
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Actualizar
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="py-10 flex justify-center"><Loader2 size={22} className="animate-spin text-indigo-500" /></div>
          ) : supplierRows.length === 0 ? (
            <div className="py-10 text-center text-xs text-muted-foreground">Aún no hay compras registradas para evaluar proveedores.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted/40 border-b border-border text-muted-foreground">
                  <tr className="text-left">
                    <th className="p-3 text-[10px] font-black uppercase">Proveedor</th>
                    <th className="p-3 text-[10px] font-black uppercase text-center">Compras</th>
                    <th className="p-3 text-[10px] font-black uppercase text-right">Total Comprado ($)</th>
                    <th className="p-3 text-[10px] font-black uppercase text-center">Cumplimiento</th>
                    <th className="p-3 text-[10px] font-black uppercase text-center">Categoría</th>
                    <th className="p-3 text-[10px] font-black uppercase text-right">Última Compra</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {supplierRows.map((s) => (
                    <tr key={s.supplierName} className="hover:bg-muted/20">
                      <td className="p-3 font-bold text-foreground">{s.supplierName}</td>
                      <td className="p-3 text-center font-mono">{s.purchasesCount}</td>
                      <td className="p-3 text-right font-mono font-bold">${s.totalSpent.toFixed(2)}</td>
                      <td className="p-3 text-center font-mono font-bold text-emerald-600 dark:text-emerald-400">{s.onTimePct}%</td>
                      <td className="p-3 text-center">
                        <Badge className={`text-[10px] font-black ${s.grade === 'A' ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/35' : s.grade === 'B' ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35' : 'bg-rose-500/15 text-rose-600 border-rose-500/35'}`}>
                          Clase {s.grade}
                        </Badge>
                      </td>
                      <td className="p-3 text-right font-mono text-[11px] text-muted-foreground">{s.lastPurchaseDate || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="bg-card border-border rounded-2xl shadow-sm overflow-hidden">
        <CardHeader className="p-4 border-b border-border flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle className="text-sm font-black flex items-center gap-2">
              <TrendingUp size={16} className="text-rose-500" /> Historial de Variaciones de Costo de Compra
            </CardTitle>
            <CardDescription className="text-xs">
              Compara la penúltima y última compra por SKU para detectar alzas de precios de proveedores ({topIncreased} alza(s) detectadas).
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {costVariations.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground">
              Sin variaciones de costo registradas aún (se requieren al menos 2 compras del mismo SKU).
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted/40 border-b border-border text-muted-foreground">
                  <tr className="text-left">
                    <th className="p-2.5 text-[10px] font-black uppercase">SKU</th>
                    <th className="p-2.5 text-[10px] font-black uppercase">Último Proveedor</th>
                    <th className="p-2.5 text-[10px] font-black uppercase text-right">Costo Anterior</th>
                    <th className="p-2.5 text-[10px] font-black uppercase text-right">Costo Actual</th>
                    <th className="p-2.5 text-[10px] font-black uppercase text-right">Variación %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {costVariations.map((v) => (
                    <tr key={v.sku} className="hover:bg-muted/20">
                      <td className="p-2.5 font-mono font-bold text-indigo-600 dark:text-indigo-400">{v.sku}</td>
                      <td className="p-2.5 font-medium">{v.supplierName}</td>
                      <td className="p-2.5 text-right font-mono">${v.prevCost.toFixed(2)}</td>
                      <td className="p-2.5 text-right font-mono font-bold">${v.lastCost.toFixed(2)}</td>
                      <td className="p-2.5 text-right">
                        <Badge className={`font-mono text-[10px] font-black ${v.changePct > 0 ? 'bg-rose-500/15 text-rose-600 border-rose-500/35' : 'bg-emerald-500/15 text-emerald-700 border-emerald-500/35'}`}>
                          {v.changePct > 0 ? `+${v.changePct}%` : `${v.changePct}%`}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
