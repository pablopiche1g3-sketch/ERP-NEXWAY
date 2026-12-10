'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  ShoppingCart,
  Trash2,
  Upload,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import {
  deleteStandbyItem,
  deleteStandbyItemsBySupplier,
  loadStandbyCatalog,
  normalizeStandbySku,
  StandbyCatalogItem,
  upsertStandbyItems,
} from '@/lib/standby-catalog';

interface StandbyCatalogPanelProps {
  mode: 'orders' | 'quotations';
  suppliers?: Array<{ id?: string; name: string }>;
  onSelectForOrder?: (items: StandbyCatalogItem[]) => void;
  onSelectForQuotation?: (items: StandbyCatalogItem[]) => void;
}

export default function StandbyCatalogPanel({
  mode,
  suppliers = [],
  onSelectForOrder,
  onSelectForQuotation,
}: StandbyCatalogPanelProps) {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [catalog, setCatalog] = useState<StandbyCatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Filtros
  const [searchTerm, setSearchTerm] = useState('');
  const [supplierFilter, setSupplierFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'EN_ESPERA' | 'ACTIVADO_ROTACION'>('ALL');
  const [selectedSkus, setSelectedSkus] = useState<Record<string, boolean>>({});

  // Alta individual + configuración de importación
  const [showAddForm, setShowAddForm] = useState(false);
  const [newSku, setNewSku] = useState('');
  const [newName, setNewName] = useState('');
  const [newSupplier, setNewSupplier] = useState('');
  const [newCategory, setNewCategory] = useState('Catálogo Bajo Pedido');
  const [newUnit, setNewUnit] = useState('Unidad');
  const [newCost, setNewCost] = useState('');
  const [newPrice, setNewPrice] = useState('');
  const [defaultMarginPct, setDefaultMarginPct] = useState('35');
  const [importSupplier, setImportSupplier] = useState('');

  const refreshCatalog = async () => {
    setLoading(true);
    try {
      const list = await loadStandbyCatalog();
      setCatalog(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshCatalog();
    const onUpdated = () => {
      loadStandbyCatalog().then(setCatalog).catch(() => {});
    };
    window.addEventListener('nexway:standby-catalog-updated', onUpdated);
    return () => window.removeEventListener('nexway:standby-catalog-updated', onUpdated);
  }, []);

  const supplierOptions = useMemo(() => {
    const set = new Set<string>();
    suppliers.forEach((s) => {
      if (s?.name) set.add(s.name.trim().toUpperCase());
    });
    catalog.forEach((c) => {
      if (c.supplierName) set.add(c.supplierName.trim().toUpperCase());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [suppliers, catalog]);

  const stats = useMemo(() => {
    const standby = catalog.filter((c) => c.status === 'EN_ESPERA').length;
    const activated = catalog.filter((c) => c.status === 'ACTIVADO_ROTACION').length;
    return { total: catalog.length, standby, activated };
  }, [catalog]);

  const filteredCatalog = useMemo(() => {
    const q = searchTerm.trim().toUpperCase();
    return catalog.filter((item) => {
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (supplierFilter !== 'ALL' && item.supplierName.toUpperCase() !== supplierFilter) return false;
      if (!q) return true;
      return (
        item.sku.toUpperCase().includes(q) ||
        item.name.toUpperCase().includes(q) ||
        item.supplierName.toUpperCase().includes(q) ||
        String(item.category || '').toUpperCase().includes(q)
      );
    });
  }, [catalog, searchTerm, supplierFilter, statusFilter]);

  const selectedItems = useMemo(
    () => catalog.filter((it) => selectedSkus[normalizeStandbySku(it.sku)]),
    [catalog, selectedSkus]
  );

  const toggleSelectSku = (sku: string) => {
    const norm = normalizeStandbySku(sku);
    setSelectedSkus((prev) => ({ ...prev, [norm]: !prev[norm] }));
  };

  const toggleSelectAllFiltered = () => {
    if (filteredCatalog.length === 0) return;
    const allSelected = filteredCatalog.every((it) => selectedSkus[normalizeStandbySku(it.sku)]);
    const next = { ...selectedSkus };
    filteredCatalog.forEach((it) => {
      next[normalizeStandbySku(it.sku)] = !allSelected;
    });
    setSelectedSkus(next);
  };

  const handleAddSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    const sku = normalizeStandbySku(newSku);
    const name = newName.trim();
    if (!sku || !name) {
      toast({
        variant: 'destructive',
        title: 'Campos requeridos',
        description: 'Ingresa al menos el Código (SKU) y la Descripción del producto.',
      });
      return;
    }

    const costNum = Math.max(0, parseFloat(newCost) || 0);
    const marginNum = Math.max(0, parseFloat(defaultMarginPct) || 35);
    const priceNum =
      parseFloat(newPrice) > 0
        ? parseFloat(newPrice)
        : Number((costNum * (1 + marginNum / 100)).toFixed(2));

    setSaving(true);
    try {
      const res = await upsertStandbyItems([
        {
          sku,
          name,
          supplierName: (newSupplier || importSupplier || 'PROVEEDOR GENERAL').trim().toUpperCase(),
          category: newCategory.trim() || 'Catálogo Bajo Pedido',
          unit: newUnit.trim() || 'Unidad',
          cost: costNum,
          suggestedPrice: priceNum,
        },
      ]);
      setCatalog(res.catalog);
      setNewSku('');
      setNewName('');
      setNewCost('');
      setNewPrice('');
      toast({
        title: res.added > 0 ? 'Producto agregado al Catálogo Bajo Pedido' : 'Producto actualizado',
        description: `${sku} queda en estado EN ESPERA (no afecta rotación hasta que se pida).`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error guardando producto',
        description: err?.message || 'Intenta nuevamente.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadTemplate = async () => {
    const XLSX = await import('xlsx');
    const sample = [
      {
        SKU: 'CAT-001',
        DESCRIPCION: 'SELLADOR ELASTOMÉRICO PREMIUM GALÓN',
        PROVEEDOR: importSupplier || supplierOptions[0] || 'PROVEEDOR EJEMPLO',
        UNIDAD: 'Galón',
        CATEGORIA: 'Catálogo Bajo Pedido',
        COSTO: 18.5,
        PRECIO_SUGERIDO: 25.0,
      },
      {
        SKU: 'CAT-002',
        DESCRIPCION: 'BROCHA INDUSTRIAL CERDA FINA 3 PULGADAS',
        PROVEEDOR: importSupplier || supplierOptions[0] || 'PROVEEDOR EJEMPLO',
        UNIDAD: 'Unidad',
        CATEGORIA: 'Catálogo Bajo Pedido',
        COSTO: 3.25,
        PRECIO_SUGERIDO: 4.5,
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sample);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Catalogo_Bajo_Pedido');
    XLSX.writeFile(wb, 'Plantilla_Catalogo_Bajo_Pedido_ERP_NEXWAY.xlsx');
  };

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSaving(true);
    try {
      const XLSX = await import('xlsx');
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows: any[] = XLSX.utils.sheet_to_json(firstSheet, { defval: '' });

      const marginNum = Math.max(0, parseFloat(defaultMarginPct) || 35);
      const fallbackSup = (importSupplier || 'PROVEEDOR GENERAL').trim().toUpperCase();

      const pickCol = (row: any, candidates: string[]) => {
        const keys = Object.keys(row || {});
        for (const cand of candidates) {
          const hit = keys.find(
            (k) =>
              k
                .toLowerCase()
                .normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '')
                .replace(/[^a-z0-9]/g, '') === cand
          );
          if (hit && String(row[hit] ?? '').trim() !== '') return row[hit];
        }
        return '';
      };

      const parsed = rows
        .map((r, idx) => {
          const rawSku = String(
            pickCol(r, ['sku', 'codigo', 'code', 'cod', 'item', 'referencia']) || `CAT-${Date.now().toString().slice(-4)}-${idx + 1}`
          ).trim();
          const rawName = String(
            pickCol(r, ['descripcion', 'nombre', 'producto', 'name', 'description', 'detalle'])
          ).trim();
          if (!rawName) return null;
          const rawCost = parseFloat(
            String(pickCol(r, ['costo', 'cost', 'costounitario', 'preciocompra', 'preciocosto']) || '0').replace(/[^0-9.-]/g, '')
          ) || 0;
          const rawPrice = parseFloat(
            String(pickCol(r, ['preciosugerido', 'precio', 'pvp', 'price', 'precioventa']) || '0').replace(/[^0-9.-]/g, '')
          ) || 0;
          const rawSup = String(pickCol(r, ['proveedor', 'supplier', 'marca']) || fallbackSup).trim().toUpperCase();
          const rawUnit = String(pickCol(r, ['unidad', 'unit', 'medida', 'presentacion']) || 'Unidad').trim();
          const rawCat = String(pickCol(r, ['categoria', 'category', 'linea']) || 'Catálogo Bajo Pedido').trim();

          return {
            sku: rawSku,
            name: rawName,
            supplierName: rawSup || fallbackSup,
            unit: rawUnit,
            category: rawCat,
            cost: rawCost,
            suggestedPrice:
              rawPrice > 0 ? rawPrice : Number((rawCost * (1 + marginNum / 100)).toFixed(2)),
          };
        })
        .filter(Boolean) as Array<{
        sku: string;
        name: string;
        supplierName: string;
        unit: string;
        category: string;
        cost: number;
        suggestedPrice: number;
      }>;

      if (parsed.length === 0) {
        toast({
          variant: 'destructive',
          title: 'Archivo sin productos válidos',
          description: 'Asegúrate de tener columnas como SKU / Código, Descripción y Costo.',
        });
        return;
      }

      const res = await upsertStandbyItems(parsed);
      setCatalog(res.catalog);
      toast({
        title: `Listado cargado (${res.added} nuevos · ${res.updated} actualizados)`,
        description: 'Todos los nuevos quedan EN ESPERA (no afectarán rotación hasta que los pidas).',
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error importando listado',
        description: err?.message || 'Verifica que sea un archivo Excel (.xlsx) o CSV válido.',
      });
    } finally {
      setSaving(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDeleteRow = async (item: StandbyCatalogItem) => {
    if (!window.confirm(`¿Quitar ${item.sku} (${item.name}) del catálogo pre-cargado?`)) return;
    try {
      const next = await deleteStandbyItem(item.sku);
      setCatalog(next);
      setSelectedSkus((prev) => {
        const copy = { ...prev };
        delete copy[normalizeStandbySku(item.sku)];
        return copy;
      });
      toast({ title: 'Producto removido del listado', description: item.sku });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error al eliminar', description: err?.message });
    }
  };

  const handleClearSupplierStandby = async () => {
    if (supplierFilter === 'ALL') return;
    if (
      !window.confirm(
        `¿Limpiar los productos EN ESPERA (nunca pedidos) del proveedor ${supplierFilter}? Los que ya fueron activados en rotación se conservarán.`
      )
    ) {
      return;
    }
    try {
      const next = await deleteStandbyItemsBySupplier(supplierFilter, true);
      setCatalog(next);
      setSelectedSkus({});
      toast({
        title: 'Lista en espera limpiada',
        description: `Se retiraron los productos no pedidos de ${supplierFilter}.`,
      });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error al limpiar lista', description: err?.message });
    }
  };

  const handleDispatchSelected = () => {
    if (selectedItems.length === 0) return;
    if (mode === 'orders' && onSelectForOrder) {
      onSelectForOrder(selectedItems);
      setSelectedSkus({});
    } else if (mode === 'quotations' && onSelectForQuotation) {
      onSelectForQuotation(selectedItems);
      setSelectedSkus({});
    }
  };

  return (
    <div className="space-y-4">
      {/* BANNER EXPLICATIVO */}
      <div className="rounded-2xl border border-indigo-500/25 bg-indigo-500/5 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 shrink-0">
            <Layers size={18} />
          </div>
          <div className="space-y-0.5">
            <p className="text-xs font-black text-foreground">
              Catálogo Pre-cargado / Bajo Pedido (Sin ensuciar Rotación de Inventario)
            </p>
            <p className="text-[11px] text-muted-foreground leading-snug">
              Carga aquí listados completos de proveedores por si llegas a cotizarlos o pedirlos. Mientras estén{' '}
              <strong className="text-amber-600 dark:text-amber-400">En Espera</strong> no generan alertas de agotados ni cuentan en rotación;
              en cuanto pidas un producto por primera vez en una Orden de Compra, pasa automáticamente a{' '}
              <strong className="text-emerald-600 dark:text-emerald-400">Rotación Activa</strong>.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Badge variant="outline" className="bg-background text-xs font-bold gap-1.5 py-1 px-2.5">
            Total: {stats.total}
          </Badge>
          <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-xs font-bold gap-1 py-1 px-2.5">
            <Clock size={12} /> En Espera: {stats.standby}
          </Badge>
          <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-xs font-bold gap-1 py-1 px-2.5">
            <CheckCircle2 size={12} /> En Rotación: {stats.activated}
          </Badge>
        </div>
      </div>

      {/* BARRA DE CARGA MASIVA Y ALTA INDIVIDUAL */}
      <Card className="bg-card border-border rounded-2xl shadow-sm">
        <CardHeader className="p-4 border-b border-border flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-sm font-black">Cargar Listado de Proveedor o Producto Puntual</CardTitle>
            <CardDescription className="text-xs">
              Importa un archivo Excel/CSV con códigos, descripciones y costos para tenerlos listos en Cotizaciones y Órdenes.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleImportExcel}
              className="hidden"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleDownloadTemplate}
              className="h-8 text-xs font-bold rounded-xl gap-1.5"
            >
              <Download size={13} /> Plantilla Excel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={saving}
              onClick={() => fileInputRef.current?.click()}
              className="h-8 text-xs font-bold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
            >
              {saving ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
              Importar Excel / CSV
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setShowAddForm((v) => !v)}
              className="h-8 text-xs font-bold rounded-xl gap-1.5"
            >
              <Plus size={13} /> {showAddForm ? 'Ocultar Alta' : 'Agregar 1 Producto'}
            </Button>
          </div>
        </CardHeader>

        <CardContent className="p-4 space-y-3">
          {/* Parámetros por defecto para importación rápida */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
            <div className="md:col-span-5 space-y-1">
              <Label className="text-[10px] font-bold uppercase text-muted-foreground">
                Proveedor por defecto al importar
              </Label>
              <Input
                value={importSupplier}
                onChange={(e) => setImportSupplier(e.target.value.toUpperCase())}
                placeholder="Ej: DISTRIBUIDORA CENTRO S.A. (opcional si viene en Excel)"
                className="h-8 text-xs uppercase font-semibold"
              />
            </div>
            <div className="md:col-span-3 space-y-1">
              <Label className="text-[10px] font-bold uppercase text-muted-foreground">
                Margen % sugerido (si falta PVP)
              </Label>
              <Input
                type="number"
                min="0"
                step="1"
                value={defaultMarginPct}
                onChange={(e) => setDefaultMarginPct(e.target.value)}
                className="h-8 text-xs font-mono font-bold"
              />
            </div>
            <div className="md:col-span-4 flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={refreshCatalog}
                className="h-8 text-xs gap-1"
              >
                <RefreshCw size={12} className={loading ? 'animate-spin' : ''} /> Actualizar
              </Button>
            </div>
          </div>

          {showAddForm && (
            <form
              onSubmit={handleAddSingle}
              className="p-3.5 rounded-xl bg-muted/40 border border-border grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
            >
              <div className="sm:col-span-2 space-y-1">
                <Label className="text-[10px] font-bold uppercase text-muted-foreground">Código / SKU *</Label>
                <Input
                  value={newSku}
                  onChange={(e) => setNewSku(e.target.value.toUpperCase())}
                  placeholder="CAT-010"
                  className="h-8 text-xs font-mono uppercase"
                />
              </div>
              <div className="sm:col-span-4 space-y-1">
                <Label className="text-[10px] font-bold uppercase text-muted-foreground">Descripción *</Label>
                <Input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Nombre del producto..."
                  className="h-8 text-xs"
                />
              </div>
              <div className="sm:col-span-2 space-y-1">
                <Label className="text-[10px] font-bold uppercase text-muted-foreground">Proveedor</Label>
                <Input
                  value={newSupplier}
                  onChange={(e) => setNewSupplier(e.target.value.toUpperCase())}
                  placeholder={importSupplier || 'PROVEEDOR'}
                  className="h-8 text-xs uppercase"
                />
              </div>
              <div className="sm:col-span-1 space-y-1">
                <Label className="text-[10px] font-bold uppercase text-muted-foreground">Costo $</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={newCost}
                  onChange={(e) => setNewCost(e.target.value)}
                  placeholder="0.00"
                  className="h-8 text-xs font-mono"
                />
              </div>
              <div className="sm:col-span-1 space-y-1">
                <Label className="text-[10px] font-bold uppercase text-muted-foreground">PVP $</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={newPrice}
                  onChange={(e) => setNewPrice(e.target.value)}
                  placeholder="Auto"
                  className="h-8 text-xs font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <Button
                  type="submit"
                  size="sm"
                  disabled={saving}
                  className="w-full h-8 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white"
                >
                  + Guardar
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>

      {/* TABLA DE PRODUCTOS PRE-CARGADOS */}
      <Card className="bg-card border-border rounded-2xl shadow-sm overflow-hidden">
        <div className="p-3.5 border-b border-border flex flex-wrap items-center justify-between gap-2.5 bg-muted/20">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
            <div className="relative flex-1 min-w-[180px] max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={14} />
              <Input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value.toUpperCase())}
                placeholder="Buscar SKU, producto o proveedor..."
                className="pl-9 h-8 text-xs uppercase"
              />
            </div>

            <Select value={supplierFilter} onValueChange={setSupplierFilter}>
              <SelectTrigger className="h-8 w-44 text-xs bg-background">
                <SelectValue placeholder="Proveedor" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL" className="text-xs">Todos los proveedores</SelectItem>
                {supplierOptions.map((sup) => (
                  <SelectItem key={sup} value={sup} className="text-xs">
                    {sup}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={statusFilter} onValueChange={(v: any) => setStatusFilter(v)}>
              <SelectTrigger className="h-8 w-44 text-xs bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL" className="text-xs">Todos los estados</SelectItem>
                <SelectItem value="EN_ESPERA" className="text-xs">En Espera (Sin Rotación)</SelectItem>
                <SelectItem value="ACTIVADO_ROTACION" className="text-xs">Activados en Rotación</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {supplierFilter !== 'ALL' && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleClearSupplierStandby}
                className="h-8 text-[11px] text-rose-600 border-rose-500/30 hover:bg-rose-500/10"
              >
                Limpiar En Espera ({supplierFilter.slice(0, 14)})
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              disabled={selectedItems.length === 0}
              onClick={handleDispatchSelected}
              className="h-8 text-xs font-bold rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5"
            >
              <ShoppingCart size={13} />
              {mode === 'orders'
                ? `Enviar a Orden de Compra (${selectedItems.length})`
                : `Agregar a Cotización (${selectedItems.length})`}
            </Button>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-500" /> Cargando catálogo bajo pedido...
            </div>
          ) : filteredCatalog.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-2">
              <FileSpreadsheet className="h-8 w-8 mx-auto text-muted-foreground/40" />
              <p className="text-xs font-bold text-foreground">No hay productos en el catálogo pre-cargado</p>
              <p className="text-[11px] text-muted-foreground max-w-md mx-auto">
                Descarga la plantilla Excel o sube la lista de tu proveedor para tener los productos listos para cotizar y pedir sin activar rotación hasta su primer pedido.
              </p>
            </div>
          ) : (
            <Table>
              <TableHeader className="bg-muted/30 sticky top-0 z-10">
                <TableRow>
                  <TableHead className="w-10 text-center">
                    <input
                      type="checkbox"
                      checked={
                        filteredCatalog.length > 0 &&
                        filteredCatalog.every((it) => selectedSkus[normalizeStandbySku(it.sku)])
                      }
                      onChange={toggleSelectAllFiltered}
                      className="rounded border-border cursor-pointer"
                    />
                  </TableHead>
                  <TableHead className="text-[10px] font-black uppercase">SKU / Producto</TableHead>
                  <TableHead className="text-[10px] font-black uppercase">Proveedor</TableHead>
                  <TableHead className="text-[10px] font-black uppercase text-right">Costo Lista</TableHead>
                  <TableHead className="text-[10px] font-black uppercase text-right">PVP Sugerido</TableHead>
                  <TableHead className="text-[10px] font-black uppercase">Rotación</TableHead>
                  <TableHead className="text-[10px] font-black uppercase text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredCatalog.map((item) => {
                  const isChecked = !!selectedSkus[normalizeStandbySku(item.sku)];
                  const isActive = item.status === 'ACTIVADO_ROTACION';
                  return (
                    <TableRow key={item.sku} className="hover:bg-muted/30">
                      <TableCell className="text-center">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleSelectSku(item.sku)}
                          className="rounded border-border cursor-pointer"
                        />
                      </TableCell>
                      <TableCell>
                        <div className="font-bold text-xs text-foreground">{item.name}</div>
                        <div className="text-[10px] font-mono text-muted-foreground">
                          {item.sku} · {item.unit || 'Unidad'}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs font-semibold text-muted-foreground">
                        {item.supplierName}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs font-bold">
                        ${Number(item.cost || 0).toFixed(2)}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400">
                        ${Number(item.suggestedPrice || 0).toFixed(2)}
                      </TableCell>
                      <TableCell>
                        {isActive ? (
                          <div className="space-y-0.5">
                            <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-[10px] font-bold">
                              ✓ En Rotación ({item.orderedCount}x)
                            </Badge>
                            {item.firstOrderCode && (
                              <div className="text-[9px] font-mono text-muted-foreground">
                                Activado: {item.firstOrderCode}
                              </div>
                            )}
                          </div>
                        ) : (
                          <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-[10px] font-bold">
                            En Espera · Sin Rotación
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              if (mode === 'orders' && onSelectForOrder) {
                                onSelectForOrder([item]);
                              } else if (mode === 'quotations' && onSelectForQuotation) {
                                onSelectForQuotation([item]);
                              }
                            }}
                            className="h-7 text-[11px] font-bold px-2.5 rounded-lg"
                          >
                            {mode === 'orders' ? '+ Pedir' : '+ Cotizar'}
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            onClick={() => handleDeleteRow(item)}
                            className="h-7 w-7 text-rose-500 hover:text-rose-600"
                            title="Quitar del listado"
                          >
                            <Trash2 size={13} />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </div>
      </Card>
    </div>
  );
}
