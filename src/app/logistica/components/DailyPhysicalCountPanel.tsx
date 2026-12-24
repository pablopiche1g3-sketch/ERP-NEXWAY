'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  Barcode,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardList,
  FileSpreadsheet,
  History,
  Loader2,
  Lock,
  MapPin,
  Package,
  Printer,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { supabase } from '@/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { verifySecurityPin } from '@/lib/credit-authorization';
import { logAuditEvent } from '@/lib/audit-trail';
import { addRequisitionItem } from '@/lib/procurement-flow';
import {
  loadPhysicalCountHistory,
  loadTodayMovedSkus,
  savePhysicalCountSession,
  type PhysicalCountRecord,
  type PhysicalCountScope,
} from '@/lib/physical-count';
import { loadPrintBranding, printHtmlDocument } from '@/lib/print-engine';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface CountRow {
  sku: string;
  name: string;
  category: string;
  location: string;
  systemStock: number;
  counted: string;
  difference: number;
  movedToday: boolean;
}

interface DailyPhysicalCountPanelProps {
  warehouses: any[];
  restrictedWarehouseId?: string | null;
  defaultWarehouseName?: string;
  categories: string[];
  isBlindCountMode: boolean;
  userEmail?: string | null;
  onStockAdjusted?: () => void;
}

export default function DailyPhysicalCountPanel({
  warehouses,
  restrictedWarehouseId,
  defaultWarehouseName,
  categories,
  isBlindCountMode,
  userEmail,
  onStockAdjusted,
}: DailyPhysicalCountPanelProps) {
  const { toast } = useToast();
  const scannerInputRef = useRef<HTMLInputElement | null>(null);

  const [viewMode, setViewMode] = useState<'active' | 'history'>('active');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [selectedWhId, setSelectedWhId] = useState<string>(() => {
    if (restrictedWarehouseId) return restrictedWarehouseId;
    if (defaultWarehouseName && defaultWarehouseName !== 'Todas') {
      const match = (warehouses || []).find((w: any) => w.name === defaultWarehouseName);
      if (match?.id) return match.id;
    }
    return warehouses?.[0]?.id || 'ALL';
  });
  const [countDate, setCountDate] = useState<string>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const [scope, setScope] = useState<PhysicalCountScope>('WITH_STOCK');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [scannerSku, setScannerSku] = useState('');
  const [applyToStock, setApplyToStock] = useState<boolean>(!isBlindCountMode);
  const [sessionNotes, setSessionNotes] = useState('');

  const [rows, setRows] = useState<CountRow[]>([]);
  const [history, setHistory] = useState<PhysicalCountRecord[]>([]);
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);

  // PIN Supervisor para conteo ciego
  const [showPinDialog, setShowPinDialog] = useState(false);
  const [pinInput, setPinInput] = useState('');

  useEffect(() => {
    if (restrictedWarehouseId) {
      setSelectedWhId(restrictedWarehouseId);
    } else if (selectedWhId === 'ALL' && warehouses.length > 0) {
      const match = warehouses.find((w: any) => w.name === defaultWarehouseName);
      setSelectedWhId(match?.id || warehouses[0].id);
    }
  }, [restrictedWarehouseId, warehouses, defaultWarehouseName]);

  const loadCountSheet = async (overrideWhId?: string) => {
    setLoading(true);
    try {
      const whId = restrictedWarehouseId || overrideWhId || selectedWhId || 'ALL';

      const [invRes, stockRes, movedSet, hist] = await Promise.all([
        supabase.from('inventory').select('*').order('name'),
        whId && whId !== 'ALL'
          ? supabase.from('inventory_stock').select('sku, quantity, warehouse_id').eq('warehouse_id', whId)
          : supabase.from('inventory_stock').select('sku, quantity, warehouse_id'),
        loadTodayMovedSkus(countDate),
        loadPhysicalCountHistory(),
      ]);

      if (invRes.error) throw invRes.error;

      const stockMap: Record<string, number> = {};
      (stockRes.data || []).forEach((s: any) => {
        const sku = String(s.sku || '');
        if (!sku) return;
        stockMap[sku] = Number(((stockMap[sku] || 0) + (Number(s.quantity) || 0)).toFixed(2));
      });

      const mapped: CountRow[] = (invRes.data || []).map((item: any) => {
        const sku = String(item.sku || '');
        const sys = stockMap[sku] ?? 0;
        return {
          sku,
          name: String(item.name || sku),
          category: String(item.category || 'General'),
          location: String(item.location || ''),
          systemStock: sys,
          counted: '',
          difference: 0,
          movedToday: movedSet.has(sku),
        };
      });

      setRows(mapped);
      setHistory(hist);
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error al cargar Toma Física',
        description: err?.message || 'No se pudo cargar el inventario.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCountSheet();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedWhId, countDate, restrictedWarehouseId]);

  const updateCount = (sku: string, val: string) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.sku !== sku) return r;
        if (val === '') return { ...r, counted: '', difference: 0 };
        const num = Math.max(0, Number(val) || 0);
        return {
          ...r,
          counted: String(num),
          difference: Number((num - r.systemStock).toFixed(2)),
        };
      })
    );
  };

  const stepCount = (sku: string, delta: number) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.sku !== sku) return r;
        const base = r.counted === '' ? 0 : Number(r.counted) || 0;
        const next = Math.max(0, Number((base + delta).toFixed(2)));
        return {
          ...r,
          counted: String(next),
          difference: Number((next - r.systemStock).toFixed(2)),
        };
      })
    );
  };

  const handleScanSkuSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = scannerSku.trim().toLowerCase();
    if (!q) return;

    const match =
      rows.find((r) => r.sku.toLowerCase() === q) ||
      rows.find((r) => r.sku.toLowerCase().includes(q) || r.name.toLowerCase().includes(q));

    if (!match) {
      toast({
        variant: 'destructive',
        title: 'Producto no encontrado',
        description: `No se encontró ningún producto con "${scannerSku}".`,
      });
      return;
    }

    stepCount(match.sku, 1);
    const nextQty = (match.counted === '' ? 0 : Number(match.counted) || 0) + 1;
    setScannerSku('');
    toast({
      title: `+1 Contado · ${match.sku}`,
      description: `${match.name} → Conteo actual: ${nextQty}`,
    });
    scannerInputRef.current?.focus();
  };

  const filteredRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return rows.filter((r) => {
      if (scope === 'WITH_STOCK' && r.systemStock <= 0 && r.counted === '') return false;
      if (scope === 'MOVED_TODAY' && !r.movedToday && r.counted === '') return false;
      if (categoryFilter !== 'ALL' && r.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        r.sku.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        r.location.toLowerCase().includes(q)
      );
    });
  }, [rows, scope, categoryFilter, searchTerm]);

  const stats = useMemo(() => {
    const counted = rows.filter((r) => r.counted !== '');
    const exact = counted.filter((r) => Math.abs(r.difference) < 0.0001).length;
    const surplus = counted.filter((r) => r.difference > 0.0001).length;
    const shortage = counted.filter((r) => r.difference < -0.0001).length;
    const movedTodayCount = rows.filter((r) => r.movedToday).length;
    return {
      total: rows.length,
      visible: filteredRows.length,
      counted: counted.length,
      exact,
      surplus,
      shortage,
      movedTodayCount,
    };
  }, [rows, filteredRows]);

  const executeSave = async (meta: {
    approvalStatus: 'APROBADO' | 'APROBADO_CON_PIN' | 'PENDIENTE_APROBACION';
    approvedBy?: string | null;
    applyStock: boolean;
  }) => {
    const countedOnly = rows.filter((r) => r.counted !== '');
    if (countedOnly.length === 0) {
      toast({
        variant: 'destructive',
        title: 'Sin productos contados',
        description: 'Ingresa o escanea al menos un conteo físico antes de guardar.',
      });
      return;
    }

    const whId = restrictedWarehouseId || selectedWhId || 'ALL';
    const whName =
      whId === 'ALL'
        ? 'Todas las Bodegas (Consolidado)'
        : warehouses.find((w: any) => w.id === whId)?.name || whId;

    setSaving(true);
    try {
      const saved = await savePhysicalCountSession({
        date: countDate,
        warehouseId: whId,
        warehouseName: whName,
        scope,
        categoryFilter: categoryFilter === 'ALL' ? undefined : categoryFilter,
        mode: isBlindCountMode ? 'CONTEO_CIEGO_BODEGA' : 'SUPERVISOR',
        approvalStatus: meta.approvalStatus,
        countedBy: userEmail || 'Operador',
        approvedBy: meta.approvedBy || null,
        applyStockAdjustment: meta.applyStock,
        notes: sessionNotes,
        items: countedOnly.map((r) => ({
          sku: r.sku,
          name: r.name,
          category: r.category,
          location: r.location,
          systemStock: r.systemStock,
          countedQty: Number(r.counted),
          difference: r.difference,
        })),
      });

      setShowPinDialog(false);
      setPinInput('');
      setSessionNotes('');

      toast({
        title:
          saved.approvalStatus === 'PENDIENTE_APROBACION'
            ? `Conteo Ciego ${saved.code} Enviado`
            : `Toma Física ${saved.code} Guardada ✓`,
        description:
          saved.adjustedSkusCount > 0
            ? `${saved.countedItems} ítems contados. Stock actualizado automáticamente en ${saved.adjustedSkusCount} producto(s).`
            : `${saved.countedItems} ítems registrados en el historial diario (${saved.surplusCount} sobrantes, ${saved.shortageCount} faltantes).`,
      });

      await loadCountSheet(whId);
      if (saved.adjustedSkusCount > 0) {
        const diffSummary = countedOnly
          .filter((r) => Math.abs(r.difference) > 0.0001)
          .slice(0, 12)
          .map((r) => `${r.sku}: ${r.systemStock}→${Number(r.counted)} (${r.difference > 0 ? `+${r.difference}` : r.difference})`)
          .join(', ');
        const isSalaVentas = Boolean(restrictedWarehouseId) || /sala|tienda|venta|mostrador|sucursal/i.test(whName);
        await logAuditEvent({
          module: isSalaVentas ? 'FACTURACION' : 'INVENTARIO',
          action: 'AJUSTE_CONTEO_DIARIO',
          entity: `${saved.code} · ${whName}`,
          summary: `Ajuste físico en ${whName} (${saved.adjustedSkusCount} SKU(s) ajustados · ${saved.surplusCount} sobrantes, ${saved.shortageCount} faltantes).${diffSummary ? ` Detalle: ${diffSummary}` : ''}${meta.approvedBy ? ` · Autorizó: ${meta.approvedBy}` : ''}${sessionNotes ? ` · Nota: ${sessionNotes}` : ''}`,
          userEmail: userEmail || 'Operador',
          severity: saved.shortageCount > 0 ? 'WARNING' : 'INFO',
          warehouseId: whId === 'ALL' ? null : whId,
          warehouseName: whName,
          branchName: isSalaVentas ? whName : null,
          metadata: {
            code: saved.code,
            scope,
            surplusCount: saved.surplusCount,
            shortageCount: saved.shortageCount,
            adjustedSkusCount: saved.adjustedSkusCount,
            approvedBy: meta.approvedBy || null,
          },
        }).catch(() => {});
        onStockAdjusted?.();
      }
      setViewMode('history');
      setExpandedHistoryId(saved.id);
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error al guardar Toma Física',
        description: err?.message || 'Intenta nuevamente.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleFinishClick = () => {
    if (stats.counted === 0) {
      toast({
        variant: 'destructive',
        title: 'Sin productos contados',
        description: 'Escanea o ingresa la cantidad física de al menos un producto.',
      });
      return;
    }
    if (isBlindCountMode) {
      setPinInput('');
      setShowPinDialog(true);
      return;
    }
    void executeSave({
      approvalStatus: 'APROBADO',
      approvedBy: userEmail || 'Supervisor',
      applyStock: applyToStock && selectedWhId !== 'ALL',
    });
  };

  const handleApproveWithPin = async () => {
    const check = await verifySecurityPin(pinInput.trim(), userEmail);
    if (!check.valid || check.source === 'user_pin') {
      toast({
        variant: 'destructive',
        title: 'PIN de Supervisor Requerido',
        description: 'Ingresa un PIN de Administrador/Encargado autorizado o guarda como Pendiente.',
      });
      return;
    }
    await executeSave({
      approvalStatus: 'APROBADO_CON_PIN',
      approvedBy: `${check.authorizedByName} (${check.authorizedByEmail})`,
      applyStock: selectedWhId !== 'ALL',
    });
  };

  const handleExportExcel = () => {
    try {
      const exportRows = filteredRows.map((r) => ({
        SKU: r.sku,
        Producto: r.name,
        Categoría: r.category,
        Ubicación: r.location || '',
        ...(isBlindCountMode ? {} : { 'Stock Sistema': r.systemStock }),
        'Conteo Físico': r.counted === '' ? '' : Number(r.counted),
        ...(isBlindCountMode ? {} : { Diferencia: r.counted === '' ? '' : r.difference }),
      }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(exportRows), 'Toma_Fisica');
      XLSX.writeFile(wb, `Toma_Fisica_${countDate}.xlsx`);
      toast({ title: 'Excel exportado ✓', description: `Descargado Toma_Fisica_${countDate}.xlsx` });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message || 'No se pudo exportar.' });
    }
  };

  const handlePrintCountSheet = async (record?: PhysicalCountRecord) => {
    try {
      const branding = await loadPrintBranding('billing');
      const accent = branding.accentColor || '#1e3a8a';
      const whName = record
        ? record.warehouseName
        : selectedWhId === 'ALL'
        ? 'Todas las Bodegas'
        : warehouses.find((w: any) => w.id === selectedWhId)?.name || selectedWhId;
      const docTitle = record ? `Toma Física ${record.code}` : `Hoja de Conteo Diario (${countDate})`;
      const list = record
        ? record.items.map((it) => ({
            sku: it.sku,
            name: it.name,
            category: it.category,
            sys: it.systemStock,
            cnt: it.countedQty === null ? '____' : String(it.countedQty),
            diff: it.countedQty === null ? '—' : `${it.difference >= 0 ? '+' : ''}${it.difference}`,
          }))
        : filteredRows.map((r) => ({
            sku: r.sku,
            name: r.name,
            category: r.category,
            sys: r.systemStock,
            cnt: r.counted === '' ? '____' : r.counted,
            diff: r.counted === '' ? '—' : `${r.difference >= 0 ? '+' : ''}${r.difference}`,
          }));

      const hideSys = !record && isBlindCountMode;
      const html = `<!DOCTYPE html><html><head><meta charset="utf-8" /><title>${docTitle}</title>
      <style>
        @page { size: letter portrait; margin: 10mm; }
        body { font-family: Arial, sans-serif; color: #0f172a; font-size: 10px; margin: 0; }
        .head { display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid ${accent}; padding-bottom:8px; margin-bottom:10px; }
        .head img { max-height: 42px; max-width: 140px; object-fit: contain; }
        table { width:100%; border-collapse:collapse; font-size:9.5px; }
        th { background:${accent}; color:#fff; padding:5px 6px; text-align:left; font-size:8.5px; text-transform:uppercase; }
        td { padding:5px 6px; border-bottom:1px solid #e2e8f0; }
        .num { text-align:right; font-family:Consolas,monospace; }
        .sigs { display:grid; grid-template-columns:1fr 1fr; gap:36px; margin-top:28px; text-align:center; }
        .sigs div { border-top:1px solid #475569; padding-top:4px; font-weight:700; font-size:9px; }
      </style></head><body>
      <div class="head">
        <div style="display:flex;align-items:center;gap:10px;">
          ${branding.showLogo && branding.logoUrl ? `<img src="${branding.logoUrl}" />` : ''}
          <div>
            <div style="font-size:15px;font-weight:900;">${branding.companyName}</div>
            <div style="font-size:9px;color:#475569;">Bodega: <strong>${whName}</strong> · Fecha: ${record?.date || countDate}</div>
          </div>
        </div>
        <div style="text-align:right;">
          <div style="background:${accent};color:#fff;padding:4px 9px;border-radius:6px;font-weight:800;">${docTitle}</div>
          <div style="font-size:8.5px;color:#475569;margin-top:3px;">${list.length} producto(s)</div>
        </div>
      </div>
      <table><thead><tr>
        <th>SKU</th><th>Producto</th><th>Categoría</th>
        ${hideSys ? '' : '<th class="num">Sistema</th>'}
        <th class="num">Conteo Físico</th>
        ${hideSys ? '' : '<th class="num">Diferencia</th>'}
      </tr></thead><tbody>
        ${list
          .map(
            (r) => `<tr>
          <td style="font-family:Consolas,monospace;font-weight:700;">${r.sku}</td>
          <td>${r.name}</td>
          <td>${r.category}</td>
          ${hideSys ? '' : `<td class="num">${r.sys}</td>`}
          <td class="num" style="font-weight:800;">${r.cnt}</td>
          ${hideSys ? '' : `<td class="num">${r.diff}</td>`}
        </tr>`
          )
          .join('')}
      </tbody></table>
      <div class="sigs">
        <div>Contado por (${record?.countedBy || userEmail || 'Bodega'})</div>
        <div>Verificado / Supervisor (${record?.approvedBy || 'Firma'})</div>
      </div>
      </body></html>`;
      printHtmlDocument(html, docTitle);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error al imprimir', description: err?.message });
    }
  };

  return (
    <div className="rounded-2xl border border-border bg-card shadow-sm overflow-hidden">
      {/* FRANJA 1: MODO CONTEO DIARIO vs HISTORIAL + ACCIONES */}
      <div className="px-4 py-3 border-b border-border bg-muted/20 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex p-0.5 rounded-lg bg-muted/80 border border-border">
            <button
              type="button"
              onClick={() => setViewMode('active')}
              className={`px-3 py-1.5 rounded-md text-xs font-bold transition-all flex items-center gap-1.5 ${
                viewMode === 'active'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <ClipboardList size={13} /> Conteo Diario
            </button>
            <button
              type="button"
              onClick={() => setViewMode('history')}
              className={`px-3 py-1.5 rounded-md text-xs font-bold transition-all flex items-center gap-1.5 ${
                viewMode === 'history'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <History size={13} /> Historial ({history.length})
            </button>
          </div>

          {isBlindCountMode && (
            <Badge variant="outline" className="text-[10px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35 gap-1">
              <Lock size={10} /> Conteo Ciego Activo
            </Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => handlePrintCountSheet()} className="h-8 rounded-lg text-xs font-bold gap-1.5">
            <Printer size={13} /> Hoja Imprimible
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={handleExportExcel} className="h-8 rounded-lg text-xs font-bold gap-1.5">
            <FileSpreadsheet size={13} className="text-emerald-600" /> Excel
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => loadCountSheet()} disabled={loading} className="h-8 rounded-lg text-xs font-bold gap-1.5">
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} /> Recargar
          </Button>
          {viewMode === 'active' && (
            <Button
              type="button"
              size="sm"
              onClick={handleFinishClick}
              disabled={saving || loading || stats.counted === 0}
              className="h-8 rounded-lg text-xs font-black gap-1.5 px-4"
            >
              {saving ? <Loader2 size={13} className="animate-spin" /> : isBlindCountMode ? <Lock size={13} /> : <Save size={13} />}
              {saving ? 'Guardando...' : isBlindCountMode ? `Enviar Conteo (${stats.counted})` : `Finalizar Conteo (${stats.counted})`}
            </Button>
          )}
        </div>
      </div>

      {viewMode === 'history' ? (
        /* HISTORIAL DE CONTEOS DIARIOS */
        <div className="divide-y divide-border">
          {history.length === 0 ? (
            <div className="py-14 text-center text-xs text-muted-foreground">
              <History size={28} className="mx-auto mb-2 opacity-35" />
              No hay tomas físicas registradas todavía. Realiza tu primer conteo diario en la pestaña <strong>Conteo Diario</strong>.
            </div>
          ) : (
            history.map((rec) => {
              const expanded = expandedHistoryId === rec.id;
              return (
                <div key={rec.id} className="p-4 space-y-2.5 hover:bg-muted/20 transition-colors">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-black text-xs px-2 py-0.5 rounded bg-primary/10 text-primary border border-primary/25">
                          {rec.code}
                        </span>
                        <span className="font-bold text-xs text-foreground">{rec.warehouseName}</span>
                        <span className="text-[11px] font-mono text-muted-foreground flex items-center gap-1">
                          <Calendar size={11} /> {rec.date}
                        </span>
                        <Badge
                          variant="outline"
                          className={`text-[10px] font-bold ${
                            rec.approvalStatus === 'PENDIENTE_APROBACION'
                              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35'
                              : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35'
                          }`}
                        >
                          {rec.approvalStatus === 'PENDIENTE_APROBACION'
                            ? 'Pendiente Revisión'
                            : rec.appliedToStock
                            ? `✓ Stock Ajustado (${rec.adjustedSkusCount})`
                            : '✓ Aprobado (Solo Registro)'}
                        </Badge>
                      </div>
                      <div className="text-[11px] text-muted-foreground flex flex-wrap gap-x-3">
                        <span>Contados: <strong>{rec.countedItems}</strong></span>
                        <span className="text-emerald-600 dark:text-emerald-400">Exactos: <strong>{rec.exactCount}</strong></span>
                        <span className="text-blue-600 dark:text-blue-400">Sobrantes: <strong>{rec.surplusCount}</strong></span>
                        <span className="text-rose-600 dark:text-rose-400">Faltantes: <strong>{rec.shortageCount}</strong></span>
                        <span>Por: {rec.countedBy}</span>
                      </div>
                      {rec.notes && <p className="text-[11px] italic text-muted-foreground">Nota: {rec.notes}</p>}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handlePrintCountSheet(rec)}
                        className="h-8 rounded-lg text-xs font-semibold gap-1"
                      >
                        <Printer size={12} /> Imprimir
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => setExpandedHistoryId(expanded ? null : rec.id)}
                        className="h-8 rounded-lg text-xs font-bold"
                      >
                        {expanded ? 'Ocultar detalle' : `Ver ${rec.items.length} ítems`}
                      </Button>
                    </div>
                  </div>

                  {expanded && (
                    <div className="rounded-xl border border-border overflow-x-auto bg-background">
                      <Table>
                        <TableHeader className="bg-muted/25">
                          <TableRow>
                            <TableHead className="text-[10px] uppercase font-bold">SKU</TableHead>
                            <TableHead className="text-[10px] uppercase font-bold">Producto</TableHead>
                            <TableHead className="text-[10px] uppercase font-bold text-right">Sistema</TableHead>
                            <TableHead className="text-[10px] uppercase font-bold text-right">Contado</TableHead>
                            <TableHead className="text-[10px] uppercase font-bold text-right">Diferencia</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {rec.items.map((it) => (
                            <TableRow key={it.sku}>
                              <TableCell className="font-mono text-xs font-bold">{it.sku}</TableCell>
                              <TableCell className="text-xs font-medium">{it.name}</TableCell>
                              <TableCell className="text-right font-mono text-xs text-muted-foreground">{it.systemStock}</TableCell>
                              <TableCell className="text-right font-mono text-xs font-bold">{it.countedQty}</TableCell>
                              <TableCell className="text-right font-mono text-xs font-black">
                                <span
                                  className={
                                    Math.abs(it.difference) < 0.0001
                                      ? 'text-emerald-600'
                                      : it.difference > 0
                                      ? 'text-blue-600'
                                      : 'text-rose-600'
                                  }
                                >
                                  {it.difference > 0 ? '+' : ''}
                                  {it.difference}
                                </span>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      ) : (
        /* CONTEO DIARIO ACTIVO */
        <>
          {/* FRANJA 2: BODEGA, FECHA, ALCANCE DIARIO, CATEGORÍA Y ESCÁNER RÁPIDO */}
          <div className="p-4 border-b border-border bg-card space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
              {/* Bodega */}
              <div className="md:col-span-3 space-y-1">
                <Label className="text-[10px] font-bold uppercase text-muted-foreground">Bodega a Contar</Label>
                {restrictedWarehouseId ? (
                  <div className="h-9 px-3 rounded-lg border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center">
                    {warehouses.find((w: any) => w.id === restrictedWarehouseId)?.name || 'Mi Bodega Asignada'}
                  </div>
                ) : (
                  <Select value={selectedWhId} onValueChange={setSelectedWhId}>
                    <SelectTrigger className="h-9 rounded-lg text-xs font-semibold">
                      <SelectValue placeholder="Elegir bodega" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL" className="text-xs">Todas (Solo Consulta)</SelectItem>
                      {warehouses.map((w: any) => (
                        <SelectItem key={w.id} value={w.id} className="text-xs">
                          {w.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>

              {/* Fecha */}
              <div className="md:col-span-2 space-y-1">
                <Label className="text-[10px] font-bold uppercase text-muted-foreground">Fecha Conteo</Label>
                <Input
                  type="date"
                  value={countDate}
                  onChange={(e) => setCountDate(e.target.value)}
                  className="h-9 rounded-lg text-xs font-mono"
                />
              </div>

              {/* Categoría */}
              <div className="md:col-span-3 space-y-1">
                <Label className="text-[10px] font-bold uppercase text-muted-foreground">Categoría</Label>
                <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                  <SelectTrigger className="h-9 rounded-lg text-xs font-semibold">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL" className="text-xs">Todas las Categorías</SelectItem>
                    {categories.map((cat) => (
                      <SelectItem key={cat} value={cat} className="text-xs">
                        {cat}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Modo de alcance diario */}
              <div className="md:col-span-4 space-y-1">
                <Label className="text-[10px] font-bold uppercase text-muted-foreground flex items-center gap-1">
                  <SlidersHorizontal size={10} /> Alcance de Conteo Diario
                </Label>
                <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-muted/70 border border-border h-9 items-center">
                  {[
                    { id: 'WITH_STOCK', label: 'Con Stock' },
                    { id: 'MOVED_TODAY', label: `Mov. Hoy (${stats.movedTodayCount})` },
                    { id: 'ALL', label: 'Todo Catálogo' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setScope(opt.id as PhysicalCountScope)}
                      className={`h-7 rounded-md text-[10.5px] font-bold transition-all truncate px-1.5 ${
                        scope === opt.id
                          ? 'bg-primary text-primary-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Fila 2: Escáner Rápido +1 y Buscador de tabla */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center pt-1">
              <form onSubmit={handleScanSkuSubmit} className="md:col-span-6 flex gap-2">
                <div className="relative flex-1">
                  <Barcode size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-primary" />
                  <Input
                    ref={scannerInputRef}
                    placeholder="Escáner / Conteo rápido: escribe o escanea SKU y presiona Enter (+1)..."
                    value={scannerSku}
                    onChange={(e) => setScannerSku(e.target.value)}
                    className="pl-9 h-9 rounded-lg text-xs font-semibold border-primary/35 focus-visible:ring-primary"
                  />
                </div>
                <Button type="submit" size="sm" className="h-9 rounded-lg text-xs font-bold px-3 shrink-0">
                  +1 Contar
                </Button>
              </form>

              <div className="md:col-span-6 relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Filtrar lista por SKU, nombre o ubicación..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9 h-9 rounded-lg text-xs"
                />
              </div>
            </div>

            {/* KPIs rápidos + Opción de ajuste automático a stock */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="font-semibold text-muted-foreground">
                  Mostrando <strong className="text-foreground">{stats.visible}</strong> de {stats.total}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-primary/10 text-primary font-bold">
                  Contados: {stats.counted}
                </span>
                {!isBlindCountMode && (
                  <>
                    <span className="px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-bold">
                      Exactos: {stats.exact}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-blue-500/10 text-blue-700 dark:text-blue-300 font-bold">
                      Sobrantes (+): {stats.surplus}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-rose-500/10 text-rose-700 dark:text-rose-300 font-bold">
                      Faltantes (−): {stats.shortage}
                    </span>
                  </>
                )}
              </div>

              {!isBlindCountMode && selectedWhId !== 'ALL' && (
                <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer select-none">
                  <Checkbox
                    checked={applyToStock}
                    onCheckedChange={(v) => setApplyToStock(Boolean(v))}
                  />
                  <span>Aplicar diferencias al stock real de la bodega al finalizar</span>
                </label>
              )}
            </div>
          </div>

          {/* TABLA LIMPIA DE CONTEO DIARIO (COMPATIBLE DARK & LIGHT MODE) */}
          <div className="overflow-x-auto max-h-[56vh] overflow-y-auto">
            <Table>
              <TableHeader className="bg-muted/30 sticky top-0 z-10 border-b border-border">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-10 text-center text-[10px] uppercase font-bold">#</TableHead>
                  <TableHead className="w-32 text-[10px] uppercase font-bold">SKU</TableHead>
                  <TableHead className="text-[10px] uppercase font-bold">Producto / Categoría</TableHead>
                  {!isBlindCountMode && (
                    <TableHead className="w-24 text-right text-[10px] uppercase font-bold">Sistema</TableHead>
                  )}
                  <TableHead className="w-44 text-center text-[10px] uppercase font-bold text-primary">
                    Conteo Físico
                  </TableHead>
                  {!isBlindCountMode && (
                    <TableHead className="w-28 text-right text-[10px] uppercase font-bold">Diferencia</TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={isBlindCountMode ? 4 : 6} className="text-center py-16">
                      <Loader2 size={26} className="animate-spin mx-auto text-primary mb-2" />
                      <p className="text-xs text-muted-foreground font-medium">Cargando hoja de conteo diario...</p>
                    </TableCell>
                  </TableRow>
                ) : filteredRows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={isBlindCountMode ? 4 : 6} className="text-center py-14 text-xs text-muted-foreground">
                      <Package size={28} className="mx-auto mb-2 opacity-35" />
                      {scope === 'MOVED_TODAY'
                        ? 'No hay productos con ventas o traslados registrados hoy. Cambia el alcance a "Con Stock" o "Todo Catálogo".'
                        : 'No hay productos que coincidan con los filtros actuales.'}
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredRows.map((row, idx) => {
                    const hasCount = row.counted !== '';
                    return (
                      <TableRow
                        key={row.sku}
                        className={`border-b border-border/60 transition-colors ${
                          hasCount ? 'bg-primary/[0.04]' : 'hover:bg-muted/25'
                        }`}
                      >
                        <TableCell className="text-center font-mono text-[11px] text-muted-foreground py-2">
                          {idx + 1}
                        </TableCell>
                        <TableCell className="font-mono text-xs font-bold text-foreground py-2 whitespace-nowrap">
                          {row.sku}
                        </TableCell>
                        <TableCell className="py-2">
                          <div className="text-xs font-semibold text-foreground leading-snug">{row.name}</div>
                          <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                            <span className="text-[9.5px] px-1.5 py-0.2 rounded bg-muted text-muted-foreground font-semibold">
                              {row.category}
                            </span>
                            {row.location && (
                              <span className="inline-flex items-center gap-0.5 text-[9.5px] px-1.5 py-0.2 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 font-semibold">
                                <MapPin size={9} /> {row.location}
                              </span>
                            )}
                            {row.movedToday && (
                              <span className="text-[9.5px] px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold">
                                Movimiento hoy
                              </span>
                            )}
                          </div>
                        </TableCell>
                        {!isBlindCountMode && (
                          <TableCell className="text-right font-mono text-xs font-bold text-muted-foreground py-2">
                            {row.systemStock}
                          </TableCell>
                        )}
                        <TableCell className="py-2">
                          <div className="flex items-center justify-center gap-1">
                            <div className="inline-flex items-center rounded-lg border border-border bg-background overflow-hidden">
                              <button
                                type="button"
                                onClick={() => stepCount(row.sku, -1)}
                                className="w-7 h-7 text-xs font-bold hover:bg-muted transition-colors"
                              >
                                −
                              </button>
                              <input
                                type="number"
                                min="0"
                                step="any"
                                placeholder="—"
                                value={row.counted}
                                onFocus={(e) => e.target.select()}
                                onChange={(e) => updateCount(row.sku, e.target.value)}
                                className={`w-16 h-7 text-center text-xs font-mono font-black bg-transparent focus:outline-none ${
                                  hasCount ? 'text-primary' : 'text-muted-foreground'
                                }`}
                              />
                              <button
                                type="button"
                                onClick={() => stepCount(row.sku, 1)}
                                className="w-7 h-7 text-xs font-bold hover:bg-muted transition-colors"
                              >
                                +
                              </button>
                            </div>
                            {!isBlindCountMode && (
                              <button
                                type="button"
                                onClick={() => updateCount(row.sku, String(row.systemStock))}
                                title="Confirmar exacto igual al sistema"
                                className="h-7 px-1.5 rounded-lg border border-border text-[10px] font-bold text-muted-foreground hover:text-emerald-600 hover:border-emerald-500/40 hover:bg-emerald-500/10 transition-colors"
                              >
                                <Check size={12} />
                              </button>
                            )}
                          </div>
                        </TableCell>
                        {!isBlindCountMode && (
                          <TableCell className="text-right font-mono text-xs font-black py-2 whitespace-nowrap">
                            {!hasCount ? (
                              <span className="text-muted-foreground/40">—</span>
                            ) : Math.abs(row.difference) < 0.0001 ? (
                              <span className="text-emerald-600 dark:text-emerald-400">0</span>
                            ) : row.difference > 0 ? (
                              <span className="text-blue-600 dark:text-blue-400">+{row.difference}</span>
                            ) : (
                              <div className="inline-flex items-center gap-1.5">
                                <span className="text-rose-600 dark:text-rose-400">{row.difference}</span>
                                <button
                                  type="button"
                                  title="Mandar faltante a hoja de Abastecimiento / OC"
                                  onClick={async () => {
                                    const qtyReq = Math.max(1, Math.ceil(Math.abs(row.difference)));
                                    const whObj = warehouses.find((w: any) => w.id === (restrictedWarehouseId || selectedWhId));
                                    const isSalaArea =
                                      Boolean(restrictedWarehouseId) ||
                                      /sala|tienda|venta|mostrador|sucursal/i.test(whObj?.name || defaultWarehouseName || '');
                                    const res = await addRequisitionItem({
                                      originArea: isSalaArea ? 'SALA_VENTAS' : 'BODEGA',
                                      warehouseId: whObj?.id || null,
                                      supplierName: 'SIN PROVEEDOR ASIGNADO',
                                      productSku: row.sku,
                                      productName: row.name,
                                      currentStock: Number(row.counted || 0),
                                      requestedQty: qtyReq,
                                      priority: 'URGENTE',
                                      note: `Faltante detectado en Conteo Diario (${whObj?.name || 'Bodega'}): sistema ${row.systemStock} vs físico ${row.counted}`,
                                      requestedBy: userEmail || 'Operador',
                                    });
                                    if (res.ok) {
                                      toast({
                                        title: 'Enviado a Abastecimiento / OC ✓',
                                        description: `${row.name} (${qtyReq} u.) agregado a Hoja ${isSalaArea ? 'Sala de Ventas' : 'Bodega'}.`,
                                      });
                                    }
                                  }}
                                  className="px-1.5 py-0.5 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-800 dark:text-amber-300 text-[9.5px] font-bold"
                                >
                                  Pedir
                                </button>
                              </div>
                            )}
                          </TableCell>
                        )}
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>

          {/* PIE CON NOTA DE CONTEO */}
          <div className="px-4 py-3 border-t border-border bg-muted/15 flex flex-col sm:flex-row items-center gap-3">
            <Input
              placeholder="Nota del conteo diario (ej. Conteo de apertura turno mañana, pasillo A revisado)..."
              value={sessionNotes}
              onChange={(e) => setSessionNotes(e.target.value)}
              className="h-9 text-xs rounded-lg flex-1 bg-background"
            />
            {selectedWhId === 'ALL' && !isBlindCountMode && (
              <span className="text-[11px] text-amber-600 dark:text-amber-400 flex items-center gap-1 shrink-0 font-semibold">
                <AlertTriangle size={12} /> Selecciona una bodega específica para ajustar stock automáticamente.
              </span>
            )}
          </div>
        </>
      )}

      {/* MODAL PIN DE SUPERVISOR PARA CONTEO CIEGO */}
      <Dialog open={showPinDialog} onOpenChange={setShowPinDialog}>
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-sm font-black flex items-center gap-2">
              <ShieldCheck size={16} className="text-primary" />
              Confirmar Conteo Ciego ({stats.counted} ítems)
            </DialogTitle>
            <DialogDescription className="text-xs">
              Puedes aprobar y ajustar al instante con el PIN Interno de un Supervisor/Admin, o guardar el conteo como Pendiente de Revisión.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label className="text-xs font-bold">PIN Interno de Supervisor (opcional)</Label>
            <Input
              type="password"
              maxLength={8}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="••••"
              className="h-10 text-center font-mono text-base tracking-[6px]"
            />
          </div>
          <DialogFooter className="flex-col sm:flex-row gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() =>
                executeSave({
                  approvalStatus: 'PENDIENTE_APROBACION',
                  approvedBy: null,
                  applyStock: false,
                })
              }
              className="h-9 rounded-xl text-xs font-bold"
            >
              Guardar Pendiente
            </Button>
            <Button
              type="button"
              disabled={saving || pinInput.trim().length < 4}
              onClick={handleApproveWithPin}
              className="h-9 rounded-xl text-xs font-bold gap-1.5"
            >
              <Lock size={13} /> Aprobar con PIN
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
