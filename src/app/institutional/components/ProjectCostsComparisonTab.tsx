'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownCircle,
  BarChart3,
  CheckCircle2,
  FileJson,
  Link2,
  Loader2,
  Plus,
  Receipt,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { supabase } from '@/supabase/client';
import {
  notifyInstitutionalUpdated,
  postInstitutionalPurchaseJournal,
  type InstitutionalProjectRecord,
} from '@/lib/institutional-flow';

interface ProjectCostsComparisonTabProps {
  projects: InstitutionalProjectRecord[];
  activeProject: InstitutionalProjectRecord | null;
  onSelectProject: (projectId: string) => void;
  allPurchases: any[];
  allSales: any[];
  onRefreshAll: () => Promise<void>;
  toast: any;
}

export default function ProjectCostsComparisonTab({
  projects,
  activeProject,
  onSelectProject,
  allPurchases,
  allSales,
  onRefreshAll,
  toast,
}: ProjectCostsComparisonTabProps) {
  const jsonInputRef = useRef<HTMLInputElement | null>(null);

  // Registro manual de factura de compra del proyecto
  const [supplier, setSupplier] = useState('');
  const [docNumber, setDocNumber] = useState('');
  const [draftItems, setDraftItems] = useState<Array<{ sku: string; name: string; quantity: number; price: number }>>([]);
  const [lineSku, setLineSku] = useState('');
  const [lineName, setLineName] = useState('');
  const [lineQty, setLineQty] = useState('1');
  const [lineCost, setLineCost] = useState('');
  const [saving, setSaving] = useState(false);

  // Modal para vincular compra existente de /compras (sin digitar doble)
  const [isLinkPurchaseOpen, setIsLinkPurchaseOpen] = useState(false);
  const [loadingGeneralPurchases, setLoadingGeneralPurchases] = useState(false);
  const [generalPurchases, setGeneralPurchases] = useState<any[]>([]);

  const isLocked = activeProject?.status === 'FINALIZADO';

  const projectPurchases = useMemo(
    () => (allPurchases || []).filter((p) => p.projectId === activeProject?.id),
    [allPurchases, activeProject?.id]
  );

  const projectSales = useMemo(
    () => (allSales || []).filter((s) => s.projectId === activeProject?.id && s.status !== 'CANCELADA'),
    [allSales, activeProject?.id]
  );

  // Comparativa ítem por ítem: Precio Adjudicado en Hoja vs Costo Real Comprado en Facturas del Proyecto
  const comparisonRows = useMemo(() => {
    if (!activeProject) return [];
    const costAccBySku = new Map<string, { qty: number; totalCost: number }>();

    projectPurchases.forEach((p) => {
      const items = Array.isArray(p.items) ? p.items : [];
      items.forEach((it: any) => {
        const skuKey = String(it.sku || it.name || '').trim().toUpperCase();
        if (!skuKey) return;
        const qty = Number(it.quantity || 1);
        const unit = Number(it.price ?? it.cost ?? 0);
        const prev = costAccBySku.get(skuKey) || { qty: 0, totalCost: 0 };
        prev.qty += qty;
        prev.totalCost += qty * unit;
        costAccBySku.set(skuKey, prev);
      });
    });

    return (activeProject.items || []).map((item) => {
      const skuKey = item.sku.trim().toUpperCase();
      const descKey = item.description.trim().toUpperCase();
      const matched =
        costAccBySku.get(skuKey) ||
        costAccBySku.get(descKey) ||
        Array.from(costAccBySku.entries()).find(
          ([k]) => k.includes(skuKey) || (descKey.length > 5 && k.includes(descKey.slice(0, 12)))
        )?.[1];

      const purchasedQty = matched ? matched.qty : 0;
      const avgUnitCost = matched && matched.qty > 0 ? matched.totalCost / matched.qty : 0;
      const unitProfit = avgUnitCost > 0 ? item.unitPrice - avgUnitCost : 0;
      const marginPct = avgUnitCost > 0 && item.unitPrice > 0 ? (unitProfit / item.unitPrice) * 100 : 0;
      const isOverCost = avgUnitCost > 0 && avgUnitCost > item.unitPrice;

      return {
        item,
        purchasedQty,
        avgUnitCost,
        totalCost: matched ? matched.totalCost : 0,
        unitProfit,
        marginPct,
        isOverCost,
      };
    });
  }, [activeProject, projectPurchases]);

  const summary = useMemo(() => {
    const budget =
      Number(activeProject?.totalBudget || 0) > 0
        ? Number(activeProject?.totalBudget)
        : (activeProject?.items || []).reduce((s, i) => s + i.awardedQty * i.unitPrice, 0);
    const billed = projectSales.reduce((s, x) => s + Number(x.total || 0), 0);
    const totalCosts = projectPurchases.reduce((s, x) => s + Number(x.total || 0), 0);
    const projectedProfit = budget - totalCosts;
    const realProfit = billed - totalCosts;
    return { budget, billed, totalCosts, projectedProfit, realProfit };
  }, [activeProject, projectSales, projectPurchases]);

  const handleAddDraftLine = () => {
    const qty = parseFloat(lineQty) || 0;
    const cost = parseFloat(lineCost) || 0;
    if ((!lineSku.trim() && !lineName.trim()) || qty <= 0 || cost <= 0) {
      toast({ variant: 'destructive', title: 'Datos incompletos', description: 'Indica producto, cantidad y costo unitario.' });
      return;
    }
    setDraftItems((prev) => [
      ...prev,
      {
        sku: lineSku.trim().toUpperCase() || `COMP-${prev.length + 1}`,
        name: lineName.trim() || lineSku.trim().toUpperCase(),
        quantity: qty,
        price: cost,
      },
    ]);
    setLineSku('');
    setLineName('');
    setLineQty('1');
    setLineCost('');
  };

  const handleSaveManualPurchase = async () => {
    if (!activeProject || draftItems.length === 0) return;
    setSaving(true);
    try {
      const total = Number(draftItems.reduce((s, i) => s + i.quantity * i.price, 0).toFixed(2));
      const { error } = await supabase.from('institutional_purchases').insert({
        project_id: activeProject.id,
        supplier: supplier.trim() || 'Proveedor del Proyecto',
        doc_number: docNumber.trim() || `COMP-${Date.now().toString().slice(-5)}`,
        items: draftItems,
        total,
        date: new Date().toISOString().split('T')[0],
      });
      if (error) throw error;

      // Contabilizar en Libro Diario para Contabilidad de Licitaciones
      try {
        await postInstitutionalPurchaseJournal({
          projectName: activeProject.name,
          supplierName: supplier.trim() || 'Proveedor del Proyecto',
          docNumber: docNumber.trim() || 'S/N',
          total,
        });
      } catch {}

      notifyInstitutionalUpdated();
      setSupplier('');
      setDocNumber('');
      setDraftItems([]);
      await onRefreshAll();
      toast({
        title: 'Factura de compra cargada al proyecto ✓',
        description: `Se actualizaron la comparativa de costos y Contabilidad de Licitaciones ($${total.toFixed(2)}).`,
      });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error guardando compra', description: err?.message });
    } finally {
      setSaving(false);
    }
  };

  // Cargar factura de compra directamente desde un DTE .json del proveedor
  const handleImportDteJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeProject) return;
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      const emisorNombre = json?.emisor?.nombre || json?.emisor?.nombreComercial || 'Proveedor DTE';
      const numCtrl = json?.identificacion?.numeroControl || json?.identificacion?.codigoGeneracion || file.name;
      const cuerpo = Array.isArray(json?.cuerpoDocumento) ? json.cuerpoDocumento : [];

      const parsedItems = cuerpo.map((it: any, idx: number) => ({
        sku: String(it.codigo || `DTE-${idx + 1}`).trim().toUpperCase(),
        name: String(it.descripcion || `Ítem ${idx + 1}`).trim(),
        quantity: Number(it.cantidad || 1),
        price: Number(it.precioUni || 0),
      }));

      setSupplier(emisorNombre);
      setDocNumber(numCtrl);
      setDraftItems(parsedItems);
      toast({
        title: '📄 Factura DTE .json leída',
        description: `${emisorNombre} · ${parsedItems.length} ítem(s) cargados. Revisa y pulsa "Guardar Factura en Proyecto".`,
      });
    } catch {
      toast({
        variant: 'destructive',
        title: 'JSON inválido',
        description: 'No se pudo leer el archivo DTE .json del proveedor.',
      });
    }
  };

  const openLinkGeneralPurchases = async () => {
    setIsLinkPurchaseOpen(true);
    setLoadingGeneralPurchases(true);
    try {
      const { data } = await supabase
        .from('purchases')
        .select('id, order_id, document_number, supplier_name, total, created_at, suppliers(name), purchase_items(sku, quantity, cost)')
        .eq('status', 'CERRADA')
        .order('created_at', { ascending: false })
        .limit(30);
      const rawPurchases = data || [];
      const allSkus = Array.from(
        new Set(
          rawPurchases.flatMap((p: any) =>
            (p.purchase_items || []).map((it: any) => String(it?.sku || '').trim()).filter(Boolean)
          )
        )
      );
      const invNameMap = new Map<string, string>();
      if (allSkus.length > 0) {
        const { data: invRows } = await supabase.from('inventory').select('sku, name').in('sku', allSkus);
        (invRows || []).forEach((r: any) => {
          if (r?.sku && r?.name) invNameMap.set(String(r.sku).trim().toUpperCase(), String(r.name).trim());
        });
      }
      setGeneralPurchases(
        rawPurchases.map((p: any) => ({
          ...p,
          purchase_items: (p.purchase_items || []).map((it: any) => ({
            ...it,
            resolved_name: invNameMap.get(String(it?.sku || '').trim().toUpperCase()) || it.sku,
          })),
        }))
      );
    } finally {
      setLoadingGeneralPurchases(false);
    }
  };

  const handleLinkGeneralPurchase = async (p: any) => {
    if (!activeProject) return;
    setSaving(true);
    try {
      const supName = p.suppliers?.name || p.supplier_name || 'Proveedor General';
      const items = (p.purchase_items || []).map((it: any) => ({
        sku: it.sku,
        name: it.resolved_name || it.name || it.sku,
        quantity: Number(it.quantity || 1),
        price: Number(it.cost || 0),
      }));
      const total = Number(p.total || 0);
      const { error } = await supabase.from('institutional_purchases').insert({
        project_id: activeProject.id,
        supplier: supName,
        doc_number: p.document_number || p.order_id || 'COMPRA',
        items,
        total,
        date: (p.created_at || new Date().toISOString()).slice(0, 10),
      });
      if (error) throw error;
      notifyInstitutionalUpdated();
      setIsLinkPurchaseOpen(false);
      await onRefreshAll();
      toast({
        title: 'Compra vinculada al proyecto ✓',
        description: `${supName} ($${total.toFixed(2)}) ahora suma en la comparativa de ${activeProject.name}.`,
      });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error vinculando compra', description: err?.message });
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePurchase = async (purchaseId: string) => {
    if (typeof window !== 'undefined' && !window.confirm('¿Eliminar esta factura de compra del proyecto?')) {
      return;
    }
    const { error } = await supabase.from('institutional_purchases').delete().eq('id', purchaseId);
    if (!error) {
      notifyInstitutionalUpdated();
      await onRefreshAll();
      toast({ title: 'Factura removida del proyecto' });
    }
  };

  return (
    <div className="space-y-4">
      <input ref={jsonInputRef} type="file" accept=".json" className="hidden" onChange={handleImportDteJson} />

      {/* Selector de proyecto + Resumen comparativo */}
      <div className="bg-card border border-border rounded-2xl p-4 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400">
              <BarChart3 size={18} />
            </div>
            <div>
              <h3 className="text-sm font-black text-foreground">Compras Individuales y Comparativa del Proyecto</h3>
              <p className="text-[11px] text-muted-foreground">
                Carga las facturas de compra exclusivas de esta licitación para comparar contra los precios adjudicados.
              </p>
            </div>
          </div>

          <Select value={activeProject?.id || ''} onValueChange={onSelectProject}>
            <SelectTrigger className="w-72 h-9 text-xs font-bold rounded-xl">
              <SelectValue placeholder="Seleccionar proyecto..." />
            </SelectTrigger>
            <SelectContent>
              {projects.map((p) => (
                <SelectItem key={p.id} value={p.id} className="text-xs font-semibold">
                  {p.purchaseOrder ? `[${p.purchaseOrder}] ` : ''}{p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {isLocked && (
          <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs font-bold">
            Proyecto cerrado con PIN de autorización. Las compras y comparativas están en modo solo lectura.
          </div>
        )}

        {activeProject && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3 rounded-xl bg-muted/40 border border-border">
              <span className="text-[10px] font-black uppercase text-muted-foreground">Presupuesto Adjudicado</span>
              <p className="text-lg font-black font-mono text-foreground mt-0.5">${summary.budget.toFixed(2)}</p>
            </div>
            <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/30">
              <span className="text-[10px] font-black uppercase text-indigo-600 dark:text-indigo-400">Facturado al Cliente</span>
              <p className="text-lg font-black font-mono text-foreground mt-0.5">${summary.billed.toFixed(2)}</p>
            </div>
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30">
              <span className="text-[10px] font-black uppercase text-rose-600 dark:text-rose-400">
                Facturas de Compra ({projectPurchases.length})
              </span>
              <p className="text-lg font-black font-mono text-rose-600 dark:text-rose-400 mt-0.5">
                -${summary.totalCosts.toFixed(2)}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
              <span className="text-[10px] font-black uppercase text-emerald-700 dark:text-emerald-400">
                Utilidad Proyectada
              </span>
              <p className={`text-lg font-black font-mono mt-0.5 ${summary.projectedProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600'}`}>
                ${summary.projectedProfit.toFixed(2)}
              </p>
            </div>
          </div>
        )}
      </div>

      {activeProject && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          {/* Izquierda: Cargar factura de compra a este proyecto */}
          <Card className={`xl:col-span-5 rounded-2xl border-border bg-card shadow-sm ${isLocked ? 'opacity-60 pointer-events-none' : ''}`}>
            <CardHeader className="p-4 border-b border-border flex flex-row items-center justify-between gap-2">
              <div>
                <CardTitle className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5">
                  <ArrowDownCircle size={14} className="text-rose-500" /> Cargar Factura de Compra
                </CardTitle>
                <CardDescription className="text-[10.5px]">Individual para {activeProject.name}</CardDescription>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => jsonInputRef.current?.click()}
                  className="h-7 px-2 rounded-lg text-[10px] font-bold gap-1"
                >
                  <FileJson size={11} className="text-indigo-500" /> DTE .json
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={openLinkGeneralPurchases}
                  className="h-7 px-2 rounded-lg text-[10px] font-bold gap-1"
                >
                  <Link2 size={11} className="text-emerald-500" /> De Compras
                </Button>
              </div>
            </CardHeader>

            <CardContent className="p-4 space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <Input
                  placeholder="Proveedor *"
                  value={supplier}
                  onChange={(e) => setSupplier(e.target.value)}
                  className="h-8 text-xs rounded-xl"
                />
                <Input
                  placeholder="N° Factura / CCF"
                  value={docNumber}
                  onChange={(e) => setDocNumber(e.target.value)}
                  className="h-8 text-xs font-mono rounded-xl"
                />
              </div>

              {/* Selector rápido de ítem de la hoja para empatar SKU en la comparativa */}
              {(activeProject.items || []).length > 0 && (
                <Select
                  value=""
                  onValueChange={(itemId) => {
                    const found = activeProject.items.find((x) => x.id === itemId);
                    if (found) {
                      setLineSku(found.sku);
                      setLineName(found.description);
                      setLineQty(String(found.awardedQty));
                    }
                  }}
                >
                  <SelectTrigger className="h-8 text-xs rounded-xl bg-muted/40">
                    <SelectValue placeholder="Elegir producto de la Hoja (para comparar costo)..." />
                  </SelectTrigger>
                  <SelectContent>
                    {activeProject.items.map((it) => (
                      <SelectItem key={it.id} value={it.id} className="text-xs">
                        [{it.sku}] {it.description} (Adj: ${it.unitPrice.toFixed(2)})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}

              <div className="grid grid-cols-12 gap-1.5">
                <Input
                  placeholder="SKU"
                  value={lineSku}
                  onChange={(e) => setLineSku(e.target.value.toUpperCase())}
                  className="col-span-3 h-8 text-xs font-mono rounded-lg"
                />
                <Input
                  placeholder="Descripción"
                  value={lineName}
                  onChange={(e) => setLineName(e.target.value)}
                  className="col-span-4 h-8 text-xs rounded-lg"
                />
                <Input
                  type="number"
                  placeholder="Cant"
                  value={lineQty}
                  onChange={(e) => setLineQty(e.target.value)}
                  className="col-span-2 h-8 text-xs font-mono rounded-lg"
                />
                <Input
                  type="number"
                  step="0.01"
                  placeholder="Costo $"
                  value={lineCost}
                  onChange={(e) => setLineCost(e.target.value)}
                  className="col-span-3 h-8 text-xs font-mono rounded-lg"
                />
              </div>

              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleAddDraftLine}
                className="w-full h-8 rounded-xl text-xs font-bold gap-1"
              >
                <Plus size={12} /> Agregar línea a factura de compra
              </Button>

              {draftItems.length > 0 && (
                <div className="rounded-xl border border-border divide-y divide-border/50 max-h-40 overflow-y-auto text-xs">
                  {draftItems.map((it, idx) => (
                    <div key={idx} className="px-2.5 py-1.5 flex items-center justify-between gap-2">
                      <span className="truncate font-semibold">
                        <span className="font-mono text-indigo-500 mr-1">{it.sku}</span>
                        {it.name} ({it.quantity} x ${it.price.toFixed(2)})
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="font-mono font-bold">${(it.quantity * it.price).toFixed(2)}</span>
                        <button
                          type="button"
                          onClick={() => setDraftItems((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-muted-foreground hover:text-rose-500"
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <Button
                type="button"
                onClick={handleSaveManualPurchase}
                disabled={saving || draftItems.length === 0}
                className="w-full h-9 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black gap-1.5"
              >
                {saving ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
                Guardar Factura en Proyecto ($
                {draftItems.reduce((s, i) => s + i.quantity * i.price, 0).toFixed(2)})
              </Button>
            </CardContent>
          </Card>

          {/* Derecha: Comparativa ítem por ítem + Facturas cargadas */}
          <div className="xl:col-span-7 space-y-4">
            <Card className="rounded-2xl border-border bg-card shadow-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-border bg-muted/25 flex items-center justify-between">
                <span className="text-xs font-black uppercase tracking-wider text-foreground">
                  Comparativa: Precio Adjudicado vs. Costo Real Comprado
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-muted/40 text-[10px] font-black uppercase text-muted-foreground border-b border-border">
                    <tr>
                      <th className="py-2 px-3 text-left">Producto</th>
                      <th className="py-2 px-2 text-right">P. Adjudicado</th>
                      <th className="py-2 px-2 text-right">Costo Real</th>
                      <th className="py-2 px-2 text-right">Margen</th>
                      <th className="py-2 px-3 text-center">Estado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {comparisonRows.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-muted-foreground">
                          Importa productos en la Hoja de Licitación para ver la comparativa automática.
                        </td>
                      </tr>
                    ) : (
                      comparisonRows.map((row) => (
                        <tr key={row.item.id} className={row.isOverCost ? 'bg-rose-500/[0.06]' : ''}>
                          <td className="py-2 px-3">
                            <span className="font-mono text-[10px] font-bold text-indigo-500 block">{row.item.sku}</span>
                            <span className="font-semibold text-foreground">{row.item.description}</span>
                          </td>
                          <td className="py-2 px-2 text-right font-mono font-bold">${row.item.unitPrice.toFixed(2)}</td>
                          <td className="py-2 px-2 text-right font-mono font-bold">
                            {row.avgUnitCost > 0 ? `$${row.avgUnitCost.toFixed(2)}` : '—'}
                          </td>
                          <td className="py-2 px-2 text-right font-mono font-black">
                            {row.avgUnitCost > 0 ? (
                              <span className={row.isOverCost ? 'text-rose-600' : 'text-emerald-600 dark:text-emerald-400'}>
                                {row.marginPct.toFixed(1)}%
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="py-2 px-3 text-center">
                            {row.avgUnitCost === 0 ? (
                              <Badge variant="outline" className="text-[9.5px]">Sin compra</Badge>
                            ) : row.isOverCost ? (
                              <Badge className="bg-rose-600 text-white text-[9.5px] font-black gap-1">
                                <AlertTriangle size={10} /> Sobrecosto
                              </Badge>
                            ) : (
                              <Badge className="bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-[9.5px] font-black">
                                Rentable ✓
                              </Badge>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </Card>

            {/* Listado de facturas de compra individuales cargadas a este proyecto */}
            <Card className="rounded-2xl border-border bg-card shadow-sm overflow-hidden">
              <div className="px-4 py-2.5 border-b border-border bg-muted/25">
                <span className="text-xs font-black uppercase tracking-wider text-foreground">
                  Facturas de Compra de este Proyecto ({projectPurchases.length})
                </span>
              </div>
              {projectPurchases.length === 0 ? (
                <div className="p-6 text-center text-xs text-muted-foreground">
                  Aún no hay facturas de compra vinculadas a este proyecto.
                </div>
              ) : (
                <div className="divide-y divide-border/50">
                  {projectPurchases.map((p) => (
                    <div key={p.id} className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-foreground truncate">{p.supplier || 'Proveedor'}</span>
                          <span className="font-mono text-[10.5px] text-muted-foreground">{p.docNumber || 'S/N'}</span>
                        </div>
                        <span className="text-[10px] text-muted-foreground">
                          {p.date} · {Array.isArray(p.items) ? p.items.length : 0} ítem(s)
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono font-black text-rose-600 dark:text-rose-400">
                          ${Number(p.total || 0).toFixed(2)}
                        </span>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          onClick={() => handleDeletePurchase(p.id)}
                          className="h-7 w-7 text-muted-foreground hover:text-rose-500"
                        >
                          <Trash2 size={12} />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}

      {/* Modal para vincular compras ya registradas en /compras */}
      <Dialog open={isLinkPurchaseOpen} onOpenChange={setIsLinkPurchaseOpen}>
        <DialogContent className="sm:max-w-lg rounded-2xl max-h-[80dvh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="text-sm font-black">Vincular Compra Existente desde /compras</DialogTitle>
            <DialogDescription className="text-xs">
              Selecciona una factura ya ingresada en Abastecimiento para asignarla a <strong>{activeProject?.name}</strong>.
            </DialogDescription>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto divide-y divide-border/50 border rounded-xl">
            {loadingGeneralPurchases ? (
              <div className="p-8 flex justify-center">
                <Loader2 className="animate-spin text-indigo-500" />
              </div>
            ) : generalPurchases.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground">No hay compras cerradas recientes.</div>
            ) : (
              generalPurchases.map((p) => (
                <div key={p.id} className="p-3 flex items-center justify-between gap-2 text-xs hover:bg-muted/40">
                  <div className="min-w-0">
                    <p className="font-bold truncate">{p.suppliers?.name || 'Proveedor'}</p>
                    <p className="text-[10px] font-mono text-muted-foreground">
                      {p.document_number || p.order_id} · {String(p.created_at || '').slice(0, 10)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono font-black">${Number(p.total || 0).toFixed(2)}</span>
                    <Button
                      type="button"
                      size="sm"
                      disabled={saving}
                      onClick={() => handleLinkGeneralPurchase(p)}
                      className="h-7 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[10.5px] font-bold"
                    >
                      Vincular
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
