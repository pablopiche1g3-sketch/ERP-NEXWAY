'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { supabase } from '@/supabase/client';
import { useToast } from '@/hooks/use-toast';
import {
  FileSpreadsheet,
  Search,
  Layers,
  Loader2,
  RefreshCw,
  Pencil,
  Save,
  Printer,
  Landmark,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { printHtmlDocument } from '@/lib/print-engine';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';

interface ValuedRow {
  sku: string;
  description: string;
  category: string;
  unit: string;
  quantity: number;
  warehouseStock: Record<string, number>;
  avg_cost: number;
  last_purchase_cost: number | null;
  purchase_count: number;
  sale_price: number;
  warehouse: string;
}

async function fetchAllPaginated<T = any>(
  table: string,
  selectStr: string,
  orderCol?: string
): Promise<T[]> {
  const PAGE = 1000;
  const out: T[] = [];
  let from = 0;
  while (true) {
    let q = supabase.from(table).select(selectStr).range(from, from + PAGE - 1);
    if (orderCol) q = q.order(orderCol, { ascending: true });
    const { data, error } = await q;
    if (error || !data || data.length === 0) break;
    out.push(...(data as T[]));
    if (data.length < PAGE) break;
    from += PAGE;
    if (from >= 25000) break;
  }
  return out;
}

export default function KardexValuedTab({
  canViewCostsAndPrices = true,
}: {
  canViewCostsAndPrices?: boolean;
} = {}) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [stockValued, setStockValued] = useState<ValuedRow[]>([]);
  const [companyProfile, setCompanyProfile] = useState<any>({});
  const [selectedWarehouse, setSelectedWarehouse] = useState<string>('ALL');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [onlyWithStock, setOnlyWithStock] = useState<boolean>(true);
  const [kardexViewMode, setKardexViewMode] = useState<'existencias' | 'valorizado'>(
    canViewCostsAndPrices ? 'valorizado' : 'existencias'
  );
  const showValued = canViewCostsAndPrices && kardexViewMode === 'valorizado';
  const [valuationMethod, setValuationMethod] = useState<'avg' | 'last'>('avg');
  const [valuationLocked, setValuationLocked] = useState<boolean>(false);
  const [cutoffDate, setCutoffDate] = useState<string>(() => new Date().toISOString().slice(0, 10));

  useEffect(() => {
    Promise.all([
      supabase.from('system_config').select('value').eq('key', 'kardex_valuation_method').maybeSingle(),
      supabase.from('kardex').select('id', { count: 'exact', head: true }),
    ])
      .then(([cfgRes, countRes]) => {
        const saved = cfgRes.data?.value;
        if (saved === 'avg' || saved === 'last') {
          setValuationMethod(saved);
        }
        setValuationLocked((countRes.count || 0) > 0);
      })
      .catch(() => {});
  }, []);

  const handleChangeValuationMethod = async (next: 'avg' | 'last') => {
    if (valuationLocked) {
      toast({
        variant: 'destructive',
        title: 'Método de Valuación Bloqueado',
        description: 'Ya existen movimientos registrados en Kárdex. Según normativa tributaria (Art. 143 CT) no puede cambiarse el método durante el ejercicio.',
      });
      return;
    }
    setValuationMethod(next);
    await supabase
      .from('system_config')
      .upsert({ key: 'kardex_valuation_method', value: next }, { onConflict: 'key' });
  };

  // Modal de Seguimiento de Movimientos por SKU (Solo Existencias — Sin Precios)
  const [trackingRow, setTrackingRow] = useState<ValuedRow | null>(null);
  const [trackingMovements, setTrackingMovements] = useState<any[]>([]);
  const [loadingTracking, setLoadingTracking] = useState(false);

  const handleOpenSkuMovements = async (row: ValuedRow) => {
    setTrackingRow(row);
    setLoadingTracking(true);
    setTrackingMovements([]);
    try {
      const { data } = await supabase
        .from('kardex')
        .select('id, created_at, movement_type, location, document_ref, qty_in, qty_out, balance')
        .eq('sku', row.sku)
        .order('created_at', { ascending: false })
        .limit(80);
      setTrackingMovements(data || []);
    } catch {
      setTrackingMovements([]);
    } finally {
      setLoadingTracking(false);
    }
  };

  // Modal de Edición Rápida de Producto directo desde Kardex
  const [editingProd, setEditingProd] = useState<ValuedRow | null>(null);
  const [editName, setEditName] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const loadValuedKardex = async () => {
    setLoading(true);
    try {
      const [invData, stockRows, purchItemsRes, purchasesRes, kardexRes, costCfgRes, compCfgRes] = await Promise.all([
        fetchAllPaginated('inventory', '*', 'sku'),
        fetchAllPaginated('inventory_stock', 'sku, quantity, warehouses(name)'),
        supabase
          .from('purchase_items')
          .select('id, purchase_id, sku, quantity, cost, subtotal')
          .order('id', { ascending: false })
          .limit(5000),
        supabase
          .from('purchases')
          .select('id, created_at, status')
          .order('created_at', { ascending: false })
          .limit(1500),
        supabase
          .from('kardex')
          .select('sku, movement_type, qty_in, unit_cost, created_at')
          .gt('qty_in', 0)
          .order('created_at', { ascending: false })
          .limit(4000),
        supabase
          .from('system_config')
          .select('value')
          .eq('key', 'product_costs_registry')
          .maybeSingle(),
        supabase
          .from('system_config')
          .select('value')
          .eq('key', 'company_profile')
          .maybeSingle(),
      ]);

      if (compCfgRes?.data?.value && typeof compCfgRes.data.value === 'object') {
        setCompanyProfile(compCfgRes.data.value);
      }

      const purchRows = purchItemsRes.data || [];
      const purchasesList = purchasesRes.data || [];
      const kardexRows = kardexRes.data || [];
      const costsRegistry: Record<string, any> =
        costCfgRes?.data?.value && typeof costCfgRes.data.value === 'object' ? (costCfgRes.data.value as any) : {};

      const purchaseMetaById: Record<string, { createdAt: number; status: string }> = {};
      purchasesList.forEach((p: any) => {
        purchaseMetaById[String(p.id)] = {
          createdAt: p.created_at ? new Date(p.created_at).getTime() : 0,
          status: String(p.status || '').toUpperCase(),
        };
      });

      // 1. Agrupar existencias reales por SKU (normalizado) y por cada bodega
      const stockBySku: Record<string, { totalQty: number; warehouses: Set<string>; byWh: Record<string, number> }> = {};
      stockRows.forEach((sr: any) => {
        const skuKey = String(sr.sku || '').trim().toUpperCase();
        if (!skuKey) return;
        const qty = Number(sr.quantity || 0);
        if (!stockBySku[skuKey]) stockBySku[skuKey] = { totalQty: 0, warehouses: new Set(), byWh: {} };
        stockBySku[skuKey].totalQty += qty;
        const whName = sr.warehouses?.name || 'Bodega Principal';
        stockBySku[skuKey].byWh[whName] = (stockBySku[skuKey].byWh[whName] || 0) + qty;
        if (whName && qty > 0) stockBySku[skuKey].warehouses.add(whName);
      });

      // 2. Calcular costo promedio ponderado real + último costo de compra desde purchase_items (sin join frágil)
      const costBySku: Record<
        string,
        { weightedSum: number; qtySum: number; lastCost: number | null; lastTime: number; count: number }
      > = {};

      purchRows.forEach((pi: any) => {
        const pMeta = purchaseMetaById[String(pi.purchase_id || '')];
        if (pMeta && pMeta.status === 'ANULADA') return;

        const skuKey = String(pi.sku || '').trim().toUpperCase();
        const qty = Number(pi.quantity || 0);
        const unitCost = Number(pi.cost || 0) || (qty > 0 ? Number(pi.subtotal || 0) / qty : 0);
        if (!skuKey || unitCost <= 0) return;

        if (!costBySku[skuKey]) {
          costBySku[skuKey] = { weightedSum: 0, qtySum: 0, lastCost: null, lastTime: 0, count: 0 };
        }
        costBySku[skuKey].weightedSum += unitCost * (qty > 0 ? qty : 1);
        costBySku[skuKey].qtySum += qty > 0 ? qty : 1;
        costBySku[skuKey].count += 1;

        const ts = pMeta?.createdAt || 0;
        if (costBySku[skuKey].lastCost === null || ts >= costBySku[skuKey].lastTime) {
          costBySku[skuKey].lastCost = unitCost;
          costBySku[skuKey].lastTime = ts;
        }
      });

      // 2.1 Fallback a kardex (entradas con costo unitario) si un SKU no tenía purchase_items
      kardexRows.forEach((kr: any) => {
        const skuKey = String(kr.sku || '').trim().toUpperCase();
        const unitCost = Number(kr.unit_cost || 0);
        const qtyIn = Number(kr.qty_in || 0);
        if (!skuKey || unitCost <= 0 || costBySku[skuKey]) return;
        const ts = kr.created_at ? new Date(kr.created_at).getTime() : 0;
        costBySku[skuKey] = {
          weightedSum: unitCost * (qtyIn > 0 ? qtyIn : 1),
          qtySum: qtyIn > 0 ? qtyIn : 1,
          lastCost: unitCost,
          lastTime: ts,
          count: 1,
        };
      });

      const formatted: ValuedRow[] = invData.map((item: any) => {
        const skuKey = String(item.sku || '').trim().toUpperCase();
        const stInfo = stockBySku[skuKey];
        const qty = stInfo ? Number(stInfo.totalQty.toFixed(2)) : Number(item.quantity ?? item.stock ?? 0);
        const price = Number(item.price ?? 0);
        const cInfo = costBySku[skuKey];
        const regEntry = costsRegistry[skuKey];
        const regCost = Number(regEntry?.cost ?? regEntry ?? 0);
        const dbCost = Number(item.cost ?? 0);

        const avgCost =
          cInfo && cInfo.qtySum > 0
            ? Number((cInfo.weightedSum / cInfo.qtySum).toFixed(4))
            : regCost > 0
            ? regCost
            : dbCost;

        const lastPurchaseCost =
          cInfo?.lastCost ?? (regCost > 0 ? regCost : dbCost > 0 ? dbCost : null);

        const whLabel =
          stInfo && stInfo.warehouses.size > 0
            ? Array.from(stInfo.warehouses).join(', ')
            : item.location || 'Sin stock asignado';

        return {
          sku: item.sku,
          description: item.name || item.description || item.sku,
          category: item.category || 'General',
          unit: item.unit || item.unidad_medida || 'Unidad',
          quantity: qty,
          warehouseStock: stInfo?.byWh || {},
          avg_cost: avgCost,
          last_purchase_cost: lastPurchaseCost,
          purchase_count: cInfo?.count ?? 0,
          sale_price: price,
          warehouse: whLabel,
        };
      });

      setStockValued(formatted);
    } catch (e) {
      console.error('Error al obtener datos de Kardex Valorizado:', e);
      toast({ variant: 'destructive', title: 'Error', description: 'No se pudo cargar el Kardex valorizado.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadValuedKardex();
  }, []);

  const handleOpenQuickEdit = (row: ValuedRow) => {
    setEditingProd(row);
    setEditName(row.description);
    setEditPrice(String(row.sale_price || 0));
    setEditCategory(row.category || 'General');
  };

  const handleSaveQuickEdit = async () => {
    if (!editingProd) return;
    setSavingEdit(true);
    try {
      const { error } = await supabase
        .from('inventory')
        .update({
          name: editName.trim() || editingProd.description,
          price: parseFloat(editPrice) || 0,
          category: editCategory.trim() || 'General',
        })
        .eq('sku', editingProd.sku);
      if (error) throw error;
      toast({
        title: 'Producto Actualizado ✓',
        description: `${editingProd.sku} actualizado en catálogo.`,
      });
      setEditingProd(null);
      await loadValuedKardex();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message || 'No se pudo actualizar el producto.' });
    } finally {
      setSavingEdit(false);
    }
  };

  const availableWarehouses = useMemo(() => {
    const s = new Set<string>();
    stockValued.forEach(r => Object.keys(r.warehouseStock || {}).forEach(w => s.add(w)));
    return Array.from(s).sort();
  }, [stockValued]);

  const availableCategories = useMemo(() => {
    const s = new Set<string>();
    stockValued.forEach(r => { if (r.category) s.add(r.category); });
    return Array.from(s).sort();
  }, [stockValued]);

  const getEffectiveQty = (row: ValuedRow) => {
    if (selectedWarehouse === 'ALL') return row.quantity;
    return Number((row.warehouseStock?.[selectedWarehouse] || 0).toFixed(2));
  };

  const getEffectiveCost = (row: ValuedRow) => {
    if (valuationMethod === 'last' && row.last_purchase_cost !== null && row.last_purchase_cost > 0) {
      return row.last_purchase_cost;
    }
    return row.avg_cost;
  };

  const filteredStock = useMemo(
    () =>
      stockValued.filter(s => {
        const qty = selectedWarehouse === 'ALL' ? s.quantity : Number(s.warehouseStock?.[selectedWarehouse] || 0);
        if (onlyWithStock && qty <= 0) return false;
        if (selectedCategory !== 'ALL' && s.category !== selectedCategory) return false;
        const q = searchTerm.trim().toLowerCase();
        if (!q) return true;
        return (
          s.sku.toLowerCase().includes(q) ||
          s.description.toLowerCase().includes(q) ||
          s.category.toLowerCase().includes(q) ||
          s.warehouse.toLowerCase().includes(q)
        );
      }),
    [stockValued, searchTerm, selectedWarehouse, selectedCategory, onlyWithStock]
  );

  const handleExportExcel = () => {
    const dataRows = filteredStock.map((s, idx) => {
      const qty = getEffectiveQty(s);
      const unitCost = getEffectiveCost(s);
      const totalCost = qty * unitCost;
      if (!showValued) {
        return {
          'N°': idx + 1,
          'Código / SKU': s.sku,
          'Descripción': s.description,
          'Categoría': s.category,
          'Unidad': s.unit,
          'Bodega': selectedWarehouse === 'ALL' ? s.warehouse : selectedWarehouse,
          'Existencia': Number(qty.toFixed(2)),
        };
      }
      return {
        'N°': idx + 1,
        'Código / SKU': s.sku,
        'Descripción': s.description,
        'Categoría': s.category,
        'Unidad': s.unit,
        'Bodega': selectedWarehouse === 'ALL' ? s.warehouse : selectedWarehouse,
        'Existencia': Number(qty.toFixed(2)),
        'Costo Unitario ($)': Number(unitCost.toFixed(4)),
        'Costo Total ($)': Number(totalCost.toFixed(2)),
        'Última Compra ($)': Number((s.last_purchase_cost || 0).toFixed(4)),
        'PVP ($)': Number(s.sale_price.toFixed(2)),
      };
    });

    if (showValued) {
      const totQty = filteredStock.reduce((a, r) => a + getEffectiveQty(r), 0);
      const totCost = filteredStock.reduce((a, r) => a + getEffectiveQty(r) * getEffectiveCost(r), 0);
      dataRows.push({
        'N°': '' as any,
        'Código / SKU': 'TOTAL GLOBAL',
        'Descripción': `Corte al ${cutoffDate} · ${valuationMethod === 'avg' ? 'Costo Promedio Ponderado' : 'Último Costo'}`,
        'Categoría': '',
        'Unidad': '',
        'Bodega': selectedWarehouse === 'ALL' ? 'TODAS LAS BODEGAS' : selectedWarehouse,
        'Existencia': Number(totQty.toFixed(2)),
        'Costo Unitario ($)': '' as any,
        'Costo Total ($)': Number(totCost.toFixed(2)),
        'Última Compra ($)': '' as any,
        'PVP ($)': '' as any,
      });
    }

    const ws = XLSX.utils.json_to_sheet(dataRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, showValued ? 'Inventario_Hacienda_F983' : 'Kardex_Solo_Existencias');
    XLSX.writeFile(
      wb,
      `${showValued ? 'Inventario_Global_Hacienda_F983' : 'Kardex_Existencias_Sin_Precios'}_${cutoffDate}.xlsx`
    );
    toast({
      title: showValued ? 'Excel F-983 Exportado 📊' : 'Kárdex Solo Existencias Exportado 📊',
      description: `Se exportaron ${filteredStock.length} SKUs al ${cutoffDate}.`,
    });
  };

  const handlePrintHaciendaArt142 = () => {
    const companyName = String(companyProfile.legalName || companyProfile.razonSocial || companyProfile.commercialName || 'ERP NEXWAY').replace(/TECNICOLOR/gi, 'ERP NEXWAY');
    const nit = companyProfile.nit || '—';
    const nrc = companyProfile.nrc || '—';
    const methodLabel = valuationMethod === 'avg' ? 'Costo Promedio Ponderado' : 'Último Costo de Adquisición';
    const scopeLabel = selectedWarehouse === 'ALL' ? 'GLOBAL CONSOLIDADO (TODAS LAS BODEGAS)' : selectedWarehouse;

    const byCat: Record<string, { skus: number; units: number; cost: number }> = {};
    let grandUnits = 0;
    let grandCost = 0;

    const rowsHtml = filteredStock
      .map((r, i) => {
        const qty = getEffectiveQty(r);
        const unitCost = getEffectiveCost(r);
        const totalCost = qty * unitCost;
        grandUnits += qty;
        grandCost += totalCost;
        const cat = r.category || 'General';
        if (!byCat[cat]) byCat[cat] = { skus: 0, units: 0, cost: 0 };
        byCat[cat].skus += 1;
        byCat[cat].units += qty;
        byCat[cat].cost += totalCost;
        return `
          <tr>
            <td style="text-align:center;">${i + 1}</td>
            <td style="font-family:monospace;font-weight:700;">${r.sku}</td>
            <td>${r.description}</td>
            <td>${cat}</td>
            <td style="text-align:center;">${r.unit}</td>
            <td style="text-align:right;font-family:monospace;">${qty.toFixed(2)}</td>
            <td style="text-align:right;font-family:monospace;">$${unitCost.toFixed(4)}</td>
            <td style="text-align:right;font-family:monospace;font-weight:700;">$${totalCost.toFixed(2)}</td>
          </tr>
        `;
      })
      .join('');

    const catSummaryHtml = Object.entries(byCat)
      .sort((a, b) => b[1].cost - a[1].cost)
      .map(
        ([cat, st]) => `
        <tr>
          <td><strong>${cat}</strong></td>
          <td style="text-align:right;">${st.skus}</td>
          <td style="text-align:right;font-family:monospace;">${st.units.toFixed(2)}</td>
          <td style="text-align:right;font-family:monospace;font-weight:700;">$${st.cost.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
        </tr>
      `
      )
      .join('');

    const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>Inventario Físico Valuado Art. 142 CT - ${cutoffDate}</title>
<style>
  @page { size: letter; margin: 12mm; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 10px; color: #0f172a; margin: 0; }
  .header { border: 1.5px solid #1e293b; border-radius: 8px; padding: 12px 14px; margin-bottom: 12px; display: flex; justify-content: space-between; align-items: flex-start; }
  .title { font-size: 14px; font-weight: 900; text-transform: uppercase; margin: 0 0 4px 0; color: #0f172a; }
  .sub { font-size: 10px; color: #475569; margin: 2px 0; }
  .kpi-row { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 12px; }
  .kpi { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; background: #f8fafc; }
  .kpi-l { font-size: 8.5px; text-transform: uppercase; font-weight: 700; color: #64748b; }
  .kpi-v { font-size: 14px; font-weight: 900; font-family: monospace; margin-top: 2px; color: #0f172a; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
  th { background: #1e293b; color: #fff; font-size: 9px; text-transform: uppercase; padding: 5px 6px; border: 1px solid #1e293b; text-align: left; }
  td { padding: 4px 6px; border: 1px solid #cbd5e1; font-size: 9.5px; }
  tr:nth-child(even) td { background: #f8fafc; }
  tfoot td { background: #e2e8f0 !important; font-weight: 900; border-top: 2px solid #0f172a; }
  .sigs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px; margin-top: 34px; text-align: center; }
  .sig-line { border-top: 1px solid #0f172a; padding-top: 5px; font-size: 9.5px; font-weight: 700; }
</style>
</head>
<body>
  <div class="header">
    <div>
      <div class="title">${companyName}</div>
      <div class="sub"><strong>INVENTARIO FÍSICO VALUADO GLOBAL — DECLARACIÓN HACIENDA (ART. 142 C.T. / F-983)</strong></div>
      <div class="sub">NIT: <strong>${nit}</strong> &nbsp;|&nbsp; NRC: <strong>${nrc}</strong> &nbsp;|&nbsp; Alcance: <strong>${scopeLabel}</strong></div>
    </div>
    <div style="text-align:right;">
      <div class="sub">Fecha de Corte: <strong>${cutoffDate}</strong></div>
      <div class="sub">Método Valuación: <strong>${methodLabel}</strong></div>
      <div class="sub">Generado: ${new Date().toLocaleString('es-SV')}</div>
    </div>
  </div>
  <div class="kpi-row">
    <div class="kpi"><div class="kpi-l">Total SKUs Declarados</div><div class="kpi-v">${filteredStock.length}</div></div>
    <div class="kpi"><div class="kpi-l">Existencia Total Global</div><div class="kpi-v">${grandUnits.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} uds</div></div>
    <div class="kpi"><div class="kpi-l">Costo Total Global del Inventario</div><div class="kpi-v">$${grandCost.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div></div>
  </div>
  <table>
    <thead>
      <tr>
        <th style="width:30px;text-align:center;">N°</th>
        <th style="width:95px;">SKU</th>
        <th>Descripción del Bien</th>
        <th style="width:95px;">Categoría</th>
        <th style="width:55px;text-align:center;">Unidad</th>
        <th style="width:65px;text-align:right;">Existencia</th>
        <th style="width:75px;text-align:right;">Costo Unit.</th>
        <th style="width:85px;text-align:right;">Costo Total</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
    <tfoot>
      <tr>
        <td colspan="5" style="text-align:right;">TOTAL GLOBAL DE INVENTARIO AL ${cutoffDate}:</td>
        <td style="text-align:right;font-family:monospace;">${grandUnits.toFixed(2)}</td>
        <td></td>
        <td style="text-align:right;font-family:monospace;">$${grandCost.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
      </tr>
    </tfoot>
  </table>
  <h4 style="margin:10px 0 6px 0;font-size:10px;text-transform:uppercase;">Resumen Agrupado por Categoría</h4>
  <table style="width:65%;">
    <thead>
      <tr><th>Categoría</th><th style="text-align:right;">SKUs</th><th style="text-align:right;">Existencia</th><th style="text-align:right;">Costo Total ($)</th></tr>
    </thead>
    <tbody>${catSummaryHtml}</tbody>
  </table>
  <div class="sigs">
    <div><div class="sig-line">Representante Legal / Propietario</div></div>
    <div><div class="sig-line">Contador General</div></div>
    <div><div class="sig-line">Auditor / Revisado por</div></div>
  </div>
</body>
</html>`;

    printHtmlDocument(html, `Inventario_Global_Hacienda_${cutoffDate}`);
  };

  const totalInventoryValue = filteredStock.reduce((sum, s) => sum + getEffectiveQty(s) * getEffectiveCost(s), 0);
  const totalUnits = filteredStock.reduce((sum, s) => sum + getEffectiveQty(s), 0);
  const totalSaleValue = filteredStock.reduce((sum, s) => sum + getEffectiveQty(s) * s.sale_price, 0);
  const withPurchaseCostCount = filteredStock.filter(s => s.purchase_count > 0).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-black text-foreground flex items-center gap-2">
            <Layers size={18} className="text-indigo-500" />
            {showValued
              ? 'Kárdex Valorizado FIFO (Sincronizado con Compras)'
              : 'Kárdex de Existencias por Bodega (Sin Precios)'}
          </h3>
          <p className="text-xs text-muted-foreground">
            {showValued
              ? 'Costos calculados directamente desde facturas de compra y existencias por bodega.'
              : 'Seguimiento rápido de existencias y movimientos de cada producto sin mostrar costos ni precios.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canViewCostsAndPrices && (
            <div className="inline-flex rounded-xl border border-border bg-muted/40 p-0.5">
              <button
                type="button"
                onClick={() => setKardexViewMode('existencias')}
                className={`px-2.5 h-8 rounded-lg text-[11px] font-bold transition-all ${
                  !showValued
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Solo Existencias (Sin Precios)
              </button>
              <button
                type="button"
                onClick={() => setKardexViewMode('valorizado')}
                className={`px-2.5 h-8 rounded-lg text-[11px] font-bold transition-all ${
                  showValued
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Valorizado (Costos)
              </button>
            </div>
          )}
          <Button variant="outline" size="sm" onClick={loadValuedKardex} disabled={loading} className="h-9 rounded-xl text-xs font-bold gap-1.5">
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Actualizar
          </Button>
          {showValued && (
            <Button size="sm" onClick={handlePrintHaciendaArt142} disabled={loading} className="h-9 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold gap-1.5">
              <Landmark size={14} /> Reporte Hacienda (Art. 142 / PDF)
            </Button>
          )}
          <Button size="sm" onClick={handleExportExcel} disabled={loading} className="h-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold gap-1.5">
            <FileSpreadsheet size={14} /> {showValued ? 'Excel F-983 (.xlsx)' : 'Excel Solo Existencias'}
          </Button>
        </div>
      </div>

      {/* KPIs */}
      <div className={`grid grid-cols-1 sm:grid-cols-2 ${showValued ? 'lg:grid-cols-4' : 'lg:grid-cols-2'} gap-4`}>
        {showValued && (
          <>
            <Card className="bg-card border-border rounded-2xl p-4 shadow-sm">
              <p className="text-[10px] font-black uppercase text-muted-foreground">Valor Inventario (Costo Compra)</p>
              <p className="text-2xl font-black font-mono text-foreground mt-1">
                ${totalInventoryValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
            </Card>
            <Card className="bg-card border-border rounded-2xl p-4 shadow-sm">
              <p className="text-[10px] font-black uppercase text-muted-foreground">Valor Potencial Venta (PVP)</p>
              <p className="text-2xl font-black font-mono text-emerald-600 dark:text-emerald-400 mt-1">
                ${totalSaleValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
            </Card>
          </>
        )}
        <Card className="bg-card border-border rounded-2xl p-4 shadow-sm">
          <p className="text-[10px] font-black uppercase text-muted-foreground">Unidades en Bodegas</p>
          <p className="text-2xl font-black font-mono text-indigo-600 dark:text-indigo-400 mt-1">
            {totalUnits.toLocaleString(undefined, { maximumFractionDigits: 2 })}
          </p>
        </Card>
        <Card className="bg-card border-border rounded-2xl p-4 shadow-sm">
          <p className="text-[10px] font-black uppercase text-muted-foreground">
            {showValued ? 'SKUs con Costo de Compra' : 'SKUs Activos en Seguimiento'}
          </p>
          <p className="text-2xl font-black font-mono text-foreground mt-1">
            {showValued ? (
              <>
                {withPurchaseCostCount} <span className="text-xs font-normal text-muted-foreground">/ {filteredStock.length}</span>
              </>
            ) : (
              filteredStock.length
            )}
          </p>
        </Card>
      </div>

      <Card className="bg-card border-border rounded-2xl shadow-sm overflow-hidden">
        <CardHeader className="p-4 border-b border-border space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                placeholder="Buscar por SKU, producto, categoría o bodega..."
                className="pl-9 h-9 text-xs rounded-xl"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={selectedWarehouse} onValueChange={setSelectedWarehouse}>
                <SelectTrigger className="h-9 w-[170px] text-xs rounded-xl">
                  <SelectValue placeholder="Bodega" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Global (Todas Bodegas)</SelectItem>
                  {availableWarehouses.map(w => (
                    <SelectItem key={w} value={w}>{w}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={selectedCategory} onValueChange={setSelectedCategory}>
                <SelectTrigger className="h-9 w-[150px] text-xs rounded-xl">
                  <SelectValue placeholder="Categoría" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Todas Categorías</SelectItem>
                  {availableCategories.map(c => (
                    <SelectItem key={c} value={c}>{c}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {showValued && (
                <>
                  <Select value={valuationMethod} onValueChange={(v: any) => handleChangeValuationMethod(v)} disabled={valuationLocked}>
                    <SelectTrigger className="h-9 w-[180px] text-xs rounded-xl" title={valuationLocked ? 'Bloqueado por movimientos existentes (Art. 143 CT)' : 'Seleccionar método de valuación'}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="avg">Costo Prom. Ponderado</SelectItem>
                      <SelectItem value="last">Último Costo Compra</SelectItem>
                    </SelectContent>
                  </Select>
                  <Input
                    type="date"
                    value={cutoffDate}
                    onChange={e => setCutoffDate(e.target.value)}
                    title="Fecha de corte para declaración a Hacienda"
                    className="h-9 w-[135px] text-xs rounded-xl"
                  />
                </>
              )}
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground bg-muted/50 px-2.5 h-9 rounded-xl border border-border cursor-pointer">
                <Switch checked={onlyWithStock} onCheckedChange={setOnlyWithStock} />
                <span>Solo stock &gt; 0</span>
              </label>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          {loading ? (
            <div className="flex items-center justify-center py-16 text-xs text-muted-foreground gap-2">
              <Loader2 size={16} className="animate-spin text-indigo-600" /> Cargando existencias...
            </div>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-muted/40 border-b border-border text-[10px] font-black uppercase text-muted-foreground">
                  <th className="text-left px-4 py-3">SKU / Producto</th>
                  <th className="text-left px-3 py-3">Bodega / Ubicación</th>
                  <th className="text-right px-3 py-3">Stock</th>
                  <th className="text-center px-3 py-3">Seguimiento</th>
                  {showValued && (
                    <>
                      <th className="text-right px-3 py-3">Últ. Compra</th>
                      <th className="text-right px-3 py-3">{valuationMethod === 'avg' ? 'Costo Prom.' : 'Últ. Costo'}</th>
                      <th className="text-right px-3 py-3">Valor Inv.</th>
                      <th className="text-right px-3 py-3">PVP</th>
                      <th className="text-right px-3 py-3">Margen</th>
                      <th className="text-right px-4 py-3">Editar</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {filteredStock.map(row => {
                  const rowQty = getEffectiveQty(row);
                  const rowCost = getEffectiveCost(row);
                  const invVal = rowQty * rowCost;
                  const margin = row.sale_price > 0 && rowCost > 0 ? ((row.sale_price - rowCost) / row.sale_price) * 100 : 0;
                  return (
                    <tr key={row.sku} className="border-b border-border/50 hover:bg-muted/30">
                      <td className="px-4 py-2.5">
                        <div className="font-mono font-bold text-indigo-600 dark:text-indigo-400">{row.sku}</div>
                        <div className="font-semibold text-foreground truncate max-w-[240px]">{row.description}</div>
                      </td>
                      <td className="px-3 py-2.5 text-muted-foreground">{selectedWarehouse === 'ALL' ? row.warehouse : selectedWarehouse}</td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold">{rowQty.toFixed(2)}</td>
                      <td className="px-3 py-2.5 text-center">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handleOpenSkuMovements(row)}
                          className="h-7 px-2.5 text-[11px] rounded-lg font-bold"
                        >
                          Movimientos
                        </Button>
                      </td>
                      {showValued && (
                        <>
                          <td className="px-3 py-2.5 text-right font-mono">
                            {row.last_purchase_cost !== null ? (
                              <span className="text-emerald-600 dark:text-emerald-400 font-bold">${row.last_purchase_cost.toFixed(2)}</span>
                            ) : (
                              <span className="text-muted-foreground">Sin compra</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-bold">${rowCost.toFixed(2)}</td>
                          <td className="px-3 py-2.5 text-right font-mono font-black">${invVal.toFixed(2)}</td>
                          <td className="px-3 py-2.5 text-right font-mono font-bold">${row.sale_price.toFixed(2)}</td>
                          <td className="px-3 py-2.5 text-right">
                            <Badge
                              variant="outline"
                              className={`text-[10px] font-mono ${
                                margin >= 25
                                  ? 'text-emerald-600 border-emerald-300'
                                  : margin > 0
                                  ? 'text-amber-600 border-amber-300'
                                  : 'text-muted-foreground'
                              }`}
                            >
                              {margin > 0 ? `${margin.toFixed(1)}%` : '—'}
                            </Badge>
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handleOpenQuickEdit(row)}
                              className="h-7 px-2 text-[11px] rounded-lg gap-1"
                            >
                              <Pencil size={11} /> Editar
                            </Button>
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-muted/70 border-t-2 border-border font-black text-xs">
                  <td colSpan={2} className="px-4 py-3 uppercase text-foreground">
                    TOTAL GLOBAL ({filteredStock.length} SKUs · Corte {cutoffDate})
                  </td>
                  <td className="px-3 py-3 text-right font-mono text-indigo-600 dark:text-indigo-400">
                    {totalUnits.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                  <td className="px-3 py-3"></td>
                  {showValued && (
                    <>
                      <td className="px-3 py-3"></td>
                      <td className="px-3 py-3 text-right text-[10px] uppercase text-muted-foreground">Costo Total:</td>
                      <td className="px-3 py-3 text-right font-mono text-sm text-foreground">
                        ${totalInventoryValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-emerald-600 dark:text-emerald-400">
                        ${totalSaleValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td colSpan={2} className="px-4 py-3"></td>
                    </>
                  )}
                </tr>
              </tfoot>
            </table>
          )}
        </CardContent>
      </Card>

      {/* Modal Edición Rápida de Producto */}
      <Dialog open={!!editingProd} onOpenChange={open => !open && setEditingProd(null)}>
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-sm font-black">Editar Producto · {editingProd?.sku}</DialogTitle>
            <DialogDescription className="text-xs">
              Modifica el nombre, categoría o precio de venta (PVP) directamente en el catálogo maestro.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label className="text-[11px] font-bold">Nombre del Producto</Label>
              <Input value={editName} onChange={e => setEditName(e.target.value)} className="h-9 text-xs mt-1" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-[11px] font-bold">Categoría</Label>
                <Input value={editCategory} onChange={e => setEditCategory(e.target.value)} className="h-9 text-xs mt-1" />
              </div>
              <div>
                <Label className="text-[11px] font-bold">Precio de Venta PVP ($)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={editPrice}
                  onChange={e => setEditPrice(e.target.value)}
                  className="h-9 text-xs font-mono font-bold mt-1"
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setEditingProd(null)} className="h-9 rounded-xl text-xs">
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={savingEdit}
              onClick={handleSaveQuickEdit}
              className="h-9 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold gap-1.5"
            >
              {savingEdit ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
              Guardar Cambios
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Seguimiento de Existencias por SKU (Kárdex Sin Precios) */}
      <Dialog open={!!trackingRow} onOpenChange={open => !open && setTrackingRow(null)}>
        <DialogContent className="max-w-3xl max-h-[85vh] flex flex-col overflow-hidden rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-sm font-black flex items-center gap-2">
              <Layers size={16} className="text-indigo-500" />
              Kárdex de Existencias (Sin Precios) — {trackingRow?.sku}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {trackingRow?.description} · Existencia actual:{' '}
              <strong className="font-mono text-foreground">{trackingRow ? getEffectiveQty(trackingRow).toFixed(2) : '0.00'} uds</strong>
            </DialogDescription>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto border border-border rounded-xl">
            {loadingTracking ? (
              <div className="py-12 flex items-center justify-center gap-2 text-xs text-muted-foreground">
                <Loader2 size={15} className="animate-spin text-indigo-500" /> Cargando movimientos...
              </div>
            ) : trackingMovements.length === 0 ? (
              <div className="py-12 text-center text-xs text-muted-foreground">
                No hay movimientos registrados en Kárdex para este SKU todavía.
              </div>
            ) : (
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-muted/50 border-b border-border text-[10px] font-black uppercase text-muted-foreground">
                    <th className="text-left px-3 py-2">Fecha</th>
                    <th className="text-left px-3 py-2">Movimiento</th>
                    <th className="text-left px-3 py-2">Bodega</th>
                    <th className="text-left px-3 py-2">Referencia</th>
                    <th className="text-right px-3 py-2 text-emerald-600">Entrada</th>
                    <th className="text-right px-3 py-2 text-rose-600">Salida</th>
                    <th className="text-right px-3 py-2">Saldo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {trackingMovements.map((m: any) => (
                    <tr key={m.id} className="hover:bg-muted/30">
                      <td className="px-3 py-2 font-mono text-[11px] whitespace-nowrap">
                        {m.created_at ? new Date(m.created_at).toLocaleString('es-SV', { dateStyle: 'short', timeStyle: 'short' }) : '—'}
                      </td>
                      <td className="px-3 py-2 font-bold">{m.movement_type || 'MOVIMIENTO'}</td>
                      <td className="px-3 py-2 text-muted-foreground">{m.location || '—'}</td>
                      <td className="px-3 py-2 font-mono text-[11px]">{m.document_ref || '—'}</td>
                      <td className="px-3 py-2 text-right font-mono font-bold text-emerald-600">
                        {Number(m.qty_in || 0) > 0 ? `+${Number(m.qty_in).toFixed(2)}` : '—'}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-bold text-rose-600">
                        {Number(m.qty_out || 0) > 0 ? `-${Number(m.qty_out).toFixed(2)}` : '—'}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-black">
                        {Number(m.balance ?? 0).toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setTrackingRow(null)} className="h-9 rounded-xl text-xs">
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
