'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Barcode,
  Box,
  Check,
  CheckSquare,
  Edit3,
  FolderKanban,
  Hash,
  LayoutGrid,
  LayoutList,
  Loader2,
  MapPin,
  Package,
  Plus,
  Printer,
  Search,
  Sparkles,
  Square,
  Tag,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ScrollArea } from '@/components/ui/scroll-area';
import { supabase } from '@/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { printHtmlDocument } from '@/lib/print-engine';
import { scoreSmartMatch } from '@/lib/smart-search';

const UNIT_OPTIONS = [
  'Unidad',
  'Galón',
  'Cuarto',
  '1/8 Galón',
  'Cubeta (5 Gal)',
  'Litro',
  'Caja',
  'Paquete',
  'Juego',
  'Metro',
  'Rollo',
  'Kilogramo',
  'Libra',
  'Servicio',
];

const PRODUCT_TYPES = [
  { value: 'Terminado', label: 'Producto Terminado' },
  { value: 'Insumo', label: 'Insumo / Envase' },
  { value: 'Servicio', label: 'Servicio (Sin Stock)' },
];

function BarcodeGraphic({ sku, compact = false }: { sku: string; compact?: boolean }) {
  if (!sku) return null;
  const code = sku.toUpperCase();
  const bars = Array.from(code).flatMap((char) => {
    const val = char.charCodeAt(0);
    return [(val % 3) + 1, ((val >> 1) % 2) === 0 ? 0 : 1, ((val >> 2) % 3) + 1, 0];
  });

  return (
    <div
      className={`rounded-xl border border-border bg-white text-slate-900 flex flex-col items-center justify-center ${
        compact ? 'px-2.5 py-1.5' : 'px-4 py-2.5 mt-2'
      }`}
    >
      <div className={`flex items-end justify-center gap-[1.5px] w-full ${compact ? 'h-7' : 'h-10'}`}>
        {bars.map((bar, idx) => (
          <div
            key={idx}
            className="bg-slate-950 h-full"
            style={{ width: bar === 0 ? '1px' : `${bar * 1.4}px`, opacity: bar === 0 ? 0 : 1 }}
          />
        ))}
      </div>
      <span className="font-mono font-black tracking-[0.22em] text-[10px] mt-1">{code}</span>
    </div>
  );
}

function buildPrintableShelfLabelHtml(item: {
  sku: string;
  name: string;
  category?: string;
  brand?: string;
  unit?: string;
  location?: string;
  price?: number;
  showPrice?: boolean;
}) {
  const code = String(item.sku || '').toUpperCase();
  const barsHtml = Array.from(code)
    .flatMap((char) => {
      const val = char.charCodeAt(0);
      return [(val % 3) + 1, ((val >> 1) % 2) === 0 ? 0 : 1, ((val >> 2) % 3) + 1, 0];
    })
    .map(
      (bar) =>
        `<span style="display:inline-block;height:44px;width:${bar === 0 ? 2 : bar * 2.2}px;background:${
          bar === 0 ? 'transparent' : '#0f172a'
        };margin-right:1.5px;"></span>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<title>Etiqueta ${code}</title>
<style>
  @page { size: 90mm 50mm; margin: 4mm; }
  body { margin: 0; font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; background: #fff; }
  .lbl { border: 2px solid #0f172a; border-radius: 8px; padding: 10px 12px; max-width: 340px; margin: 10px auto; }
  .top { display: flex; justify-content: space-between; align-items: center; font-size: 10px; font-weight: 800; text-transform: uppercase; color: #475569; margin-bottom: 4px; }
  .name { font-size: 14px; font-weight: 900; line-height: 1.2; margin-bottom: 6px; }
  .meta { display: flex; justify-content: space-between; align-items: center; font-size: 11px; margin-bottom: 8px; color: #334155; }
  .price { font-size: 18px; font-weight: 900; font-family: Consolas, monospace; color: #0f172a; }
  .bars { text-align: center; padding-top: 6px; border-top: 1px dashed #cbd5e1; }
  .sku { font-family: Consolas, monospace; font-size: 12px; font-weight: 900; letter-spacing: 3px; margin-top: 3px; }
</style>
</head>
<body>
  <div class="lbl">
    <div class="top">
      <span>${item.category || 'CATÁLOGO'} ${item.brand ? `· ${item.brand}` : ''}</span>
      <span>${item.location || 'SIN PASILLO'}</span>
    </div>
    <div class="name">${item.name || code}</div>
    <div class="meta">
      <span>Unidad: <strong>${item.unit || 'Unidad'}</strong></span>
      ${item.showPrice && Number(item.price || 0) > 0 ? `<span class="price">$${Number(item.price).toFixed(2)}</span>` : ''}
    </div>
    <div class="bars">
      <div>${barsHtml}</div>
      <div class="sku">${code}</div>
    </div>
  </div>
</body>
</html>`;
}

interface CatalogAndCategoriesPanelProps {
  inventory: any[];
  dynamicCategories: string[];
  suppliers?: any[];
  loading: boolean;
  canSeeCosts: boolean;
  canDelete: boolean;
  onOpenCategoriesModal: () => void;
  onRefresh: () => Promise<void>;
  onDeleteProduct: (skuOrId: string) => Promise<void>;
}

export function CatalogAndCategoriesPanel({
  inventory,
  dynamicCategories,
  suppliers = [],
  loading,
  canSeeCosts,
  canDelete,
  onOpenCategoriesModal,
  onRefresh,
  onDeleteProduct,
}: CatalogAndCategoriesPanelProps) {
  const { toast } = useToast();

  // Filtros propios independientes de Existencias
  const [catalogSearch, setCatalogSearch] = useState('');
  const [showAllCatalog, setShowAllCatalog] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [onlyMissingLocation, setOnlyMissingLocation] = useState(false);
  const [sortBy, setSortBy] = useState<'name' | 'sku' | 'recent' | 'category'>('name');
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');

  // Selección masiva para recategorizar en 1 clic
  const [selectedSkus, setSelectedSkus] = useState<string[]>([]);
  const [bulkTargetCategory, setBulkTargetCategory] = useState<string>('');
  const [applyingBulk, setApplyingBulk] = useState(false);

  // Ficha Maestra (Crear / Editar)
  const [editingSku, setEditingSku] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('General');
  const [brand, setBrand] = useState('');
  const [unit, setUnit] = useState('Unidad');
  const [location, setLocation] = useState('');
  const [minStock, setMinStock] = useState('5');
  const [productType, setProductType] = useState<'Terminado' | 'Insumo' | 'Servicio'>('Terminado');
  const [supplierName, setSupplierName] = useState('');
  const [cost, setCost] = useState('');
  const [margin, setMargin] = useState('');
  const [price, setPrice] = useState('');

  // KPIs y conteo real por categoría
  const stats = useMemo(() => {
    const catCounts: Record<string, number> = {};
    let missingLocation = 0;
    let generalCount = 0;
    (inventory || []).forEach((item) => {
      const cat = String(item.category || 'General').trim() || 'General';
      catCounts[cat] = (catCounts[cat] || 0) + 1;
      if (cat.toLowerCase() === 'general') generalCount++;
      if (!String(item.location || '').trim()) missingLocation++;
    });
    return {
      total: (inventory || []).length,
      catCounts,
      generalCount,
      missingLocation,
    };
  }, [inventory]);

  const isCatalogSearchActive =
    catalogSearch.trim().length > 0 ||
    selectedCategory !== 'ALL' ||
    onlyMissingLocation ||
    showAllCatalog;

  const filteredCatalog = useMemo(() => {
    if (!isCatalogSearchActive) return [];
    const q = catalogSearch.trim();
    const list = (inventory || []).filter((item) => {
      const itemCat = String(item.category || 'General').trim() || 'General';
      if (selectedCategory !== 'ALL' && itemCat.toLowerCase() !== selectedCategory.toLowerCase()) {
        return false;
      }
      if (onlyMissingLocation && String(item.location || '').trim() !== '') {
        return false;
      }
      if (q) {
        const sc = scoreSmartMatch(q, item.sku, item.name, [
          item.brand,
          itemCat,
          item.location,
          item.default_supplier_name,
        ]);
        if (sc <= 0) return false;
      }
      return true;
    });

    if (q) {
      return [...list].sort(
        (a, b) =>
          scoreSmartMatch(q, b.sku, b.name, [b.brand, b.category, b.location]) -
          scoreSmartMatch(q, a.sku, a.name, [a.brand, a.category, a.location])
      );
    }

    return [...list].sort((a, b) => {
      if (sortBy === 'sku') return String(a.sku || '').localeCompare(String(b.sku || ''));
      if (sortBy === 'category') {
        const cmp = String(a.category || 'General').localeCompare(String(b.category || 'General'));
        return cmp !== 0 ? cmp : String(a.name || '').localeCompare(String(b.name || ''));
      }
      if (sortBy === 'recent') {
        return String(b.createdAt || b.created_at || '').localeCompare(String(a.createdAt || a.created_at || ''));
      }
      return String(a.name || '').localeCompare(String(b.name || ''));
    });
  }, [inventory, catalogSearch, selectedCategory, onlyMissingLocation, sortBy, isCatalogSearchActive]);

  const resetForm = () => {
    setEditingSku(null);
    setSku('');
    setName('');
    setCategory(selectedCategory !== 'ALL' ? selectedCategory : 'General');
    setBrand('');
    setUnit('Unidad');
    setLocation('');
    setMinStock('5');
    setProductType('Terminado');
    setSupplierName('');
    setCost('');
    setMargin('');
    setPrice('');
  };

  const startEditProduct = (item: any) => {
    setEditingSku(String(item.sku));
    setSku(String(item.sku || ''));
    setName(String(item.name || ''));
    setCategory(String(item.category || 'General'));
    setBrand(String(item.brand || ''));
    setUnit(String(item.unit || 'Unidad'));
    setLocation(String(item.location || ''));
    setMinStock(String(item.min_stock ?? item.reorder_point ?? 5));
    const pType = item.is_service
      ? 'Servicio'
      : String(item.product_type || '').toLowerCase().includes('insumo')
      ? 'Insumo'
      : 'Terminado';
    setProductType(pType);
    setSupplierName(String(item.default_supplier_name || ''));

    const cNum = Number(item.cost || 0);
    const pNum = Number(item.price || 0);
    setCost(cNum > 0 ? cNum.toFixed(2) : '');
    setPrice(pNum > 0 ? pNum.toFixed(2) : '');
    if (cNum > 0 && pNum > 0) {
      setMargin((((pNum - cNum) / cNum) * 100).toFixed(1));
    } else {
      setMargin('');
    }
  };

  const generateAutoSku = () => {
    const prefix = (category || 'PRD')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z]/g, '')
      .slice(0, 3)
      .toUpperCase() || 'PRD';
    const rand = Math.floor(1000 + Math.random() * 9000);
    setSku(`${prefix}-${rand}`);
  };

  const handlePricingFieldChange = (field: 'cost' | 'margin' | 'price', val: string) => {
    if (field === 'cost') {
      setCost(val);
      const c = parseFloat(val);
      const m = parseFloat(margin);
      if (!isNaN(c) && c > 0 && !isNaN(m)) {
        setPrice((c * (1 + m / 100)).toFixed(2));
      }
    } else if (field === 'margin') {
      setMargin(val);
      const c = parseFloat(cost);
      const m = parseFloat(val);
      if (!isNaN(c) && c > 0 && !isNaN(m)) {
        setPrice((c * (1 + m / 100)).toFixed(2));
      }
    } else {
      setPrice(val);
      const c = parseFloat(cost);
      const p = parseFloat(val);
      if (!isNaN(c) && c > 0 && !isNaN(p)) {
        setMargin((((p - c) / c) * 100).toFixed(1));
      }
    }
  };

  const handleSubmitProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSku = sku.trim().toUpperCase();
    const cleanName = name.trim();

    if (!cleanSku || !cleanName) {
      toast({
        variant: 'destructive',
        title: 'Datos requeridos',
        description: 'Ingresa el código SKU y el nombre del producto.',
      });
      return;
    }

    if (!editingSku && inventory.some((p) => String(p.sku || '').trim().toUpperCase() === cleanSku)) {
      toast({
        variant: 'destructive',
        title: 'SKU duplicado',
        description: `El código ${cleanSku} ya existe. Puedes buscarlo y editarlo desde la lista.`,
      });
      return;
    }

    setSaving(true);
    try {
      const parsedCost = Math.max(0, parseFloat(cost) || 0);
      const parsedPrice = Math.max(0, parseFloat(price) || 0);
      const parsedMin = Math.max(0, parseFloat(minStock) || 0);
      const isService = productType === 'Servicio';

      const fullPayload: Record<string, any> = {
        sku: cleanSku,
        name: cleanName,
        category: category || 'General',
        brand: brand.trim() || null,
        unit: unit || 'Unidad',
        location: location.trim() || null,
        min_stock: parsedMin,
        reorder_point: parsedMin,
        product_type: productType,
        is_service: isService,
        default_supplier_name: supplierName.trim() || null,
      };
      if (canSeeCosts) {
        fullPayload.cost = parsedCost;
        fullPayload.price = parsedPrice;
      }

      if (editingSku) {
        const { sku: _omit, ...updatePayload } = fullPayload;
        let { error } = await supabase.from('inventory').update(updatePayload).eq('sku', editingSku);
        if (error) {
          // Fallback a columnas mínimas garantizadas
          const retry = await supabase
            .from('inventory')
            .update({
              name: cleanName,
              category: category || 'General',
              ...(canSeeCosts ? { cost: parsedCost, price: parsedPrice } : {}),
            })
            .eq('sku', editingSku);
          error = retry.error;
        }
        if (error) throw error;

        toast({
          title: 'Producto Actualizado ✓',
          description: `[${editingSku}] ${cleanName} guardado en el Catálogo Maestro.`,
        });
      } else {
        let { error } = await supabase.from('inventory').insert(fullPayload);
        if (error) {
          const retry = await supabase.from('inventory').insert({
            sku: cleanSku,
            name: cleanName,
            category: category || 'General',
            ...(canSeeCosts ? { cost: parsedCost, price: parsedPrice } : {}),
          });
          error = retry.error;
        }
        if (error) throw error;

        toast({
          title: 'Código Autorizado ✓',
          description: `[${cleanSku}] ${cleanName} registrado y disponible en todo el ERP.`,
        });
      }

      resetForm();
      await onRefresh();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('nexway:inventory-updated'));
      }
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'No se pudo guardar el producto',
        description: err?.message || 'Verifica los datos e intenta nuevamente.',
      });
    } finally {
      setSaving(false);
    }
  };

  const toggleSelectSku = (skuVal: string) => {
    setSelectedSkus((prev) =>
      prev.includes(skuVal) ? prev.filter((s) => s !== skuVal) : [...prev, skuVal]
    );
  };

  const toggleSelectAllVisible = () => {
    const visibleIds = filteredCatalog.map((i) => String(i.sku));
    const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedSkus.includes(id));
    if (allSelected) {
      setSelectedSkus((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedSkus(Array.from(new Set([...selectedSkus, ...visibleIds])));
    }
  };

  const handleBulkRecategorize = async () => {
    if (selectedSkus.length === 0 || !bulkTargetCategory) return;
    setApplyingBulk(true);
    try {
      const { error } = await supabase
        .from('inventory')
        .update({ category: bulkTargetCategory })
        .in('sku', selectedSkus);
      if (error) throw error;

      toast({
        title: `${selectedSkus.length} producto(s) movidos ✓`,
        description: `Reasignados a la categoría "${bulkTargetCategory}".`,
      });
      setSelectedSkus([]);
      setBulkTargetCategory('');
      await onRefresh();
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error en cambio masivo',
        description: err?.message || 'No se pudieron recategorizar los productos.',
      });
    } finally {
      setApplyingBulk(false);
    }
  };

  const handlePrintLabel = (item: any) => {
    const html = buildPrintableShelfLabelHtml({
      sku: item.sku,
      name: item.name,
      category: item.category,
      brand: item.brand,
      unit: item.unit,
      location: item.location,
      price: item.price,
      showPrice: canSeeCosts,
    });
    printHtmlDocument(html, `Etiqueta_${item.sku}`);
  };

  return (
    <div className="space-y-4 animate-in fade-in duration-200">
      {/* 1. KPIs COMPACTOS DEL CATÁLOGO MAESTRO */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => {
            setSelectedCategory('ALL');
            setOnlyMissingLocation(false);
          }}
          className={`text-left p-3.5 rounded-2xl border transition-all ${
            selectedCategory === 'ALL' && !onlyMissingLocation
              ? 'bg-indigo-500/10 border-indigo-500/45 shadow-sm'
              : 'bg-card border-border hover:border-indigo-500/30'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              Total Catálogo
            </span>
            <Package size={15} className="text-indigo-500" />
          </div>
          <p className="text-2xl font-black text-foreground mt-1 font-mono">{stats.total}</p>
          <p className="text-[10.5px] text-muted-foreground">SKUs maestros autorizados</p>
        </button>

        <button
          type="button"
          onClick={onOpenCategoriesModal}
          className="text-left p-3.5 rounded-2xl border bg-card border-border hover:border-primary/40 transition-all"
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              Categorías Activas
            </span>
            <FolderKanban size={15} className="text-emerald-500" />
          </div>
          <p className="text-2xl font-black text-foreground mt-1 font-mono">
            {dynamicCategories.length}
          </p>
          <p className="text-[10.5px] text-muted-foreground">Clic para crear o renombrar</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setOnlyMissingLocation(false);
            setSelectedCategory(selectedCategory === 'General' ? 'ALL' : 'General');
          }}
          className={`text-left p-3.5 rounded-2xl border transition-all ${
            selectedCategory === 'General'
              ? 'bg-amber-500/15 border-amber-500/50 shadow-sm'
              : 'bg-card border-border hover:border-amber-500/35'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-amber-600 dark:text-amber-400">
              En &quot;General&quot;
            </span>
            <Tag size={15} className="text-amber-500" />
          </div>
          <p className="text-2xl font-black text-foreground mt-1 font-mono">{stats.generalCount}</p>
          <p className="text-[10.5px] text-muted-foreground">Clic para clasificarlos</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setSelectedCategory('ALL');
            setOnlyMissingLocation((v) => !v);
          }}
          className={`text-left p-3.5 rounded-2xl border transition-all ${
            onlyMissingLocation
              ? 'bg-rose-500/10 border-rose-500/45 shadow-sm'
              : 'bg-card border-border hover:border-rose-500/35'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-rose-600 dark:text-rose-400">
              Sin Ubicación
            </span>
            <MapPin size={15} className="text-rose-500" />
          </div>
          <p className="text-2xl font-black text-foreground mt-1 font-mono">
            {stats.missingLocation}
          </p>
          <p className="text-[10.5px] text-muted-foreground">Sin pasillo/estante asignado</p>
        </button>
      </div>

      {/* 2. EXPLORADOR VISUAL DE CATEGORÍAS (Cinta de chips interactivos) */}
      <div className="p-3 rounded-2xl bg-card border border-border shadow-sm flex flex-wrap items-center gap-2">
        <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground mr-1 flex items-center gap-1">
          <FolderKanban size={12} className="text-primary" /> Categorías:
        </span>
        <button
          type="button"
          onClick={() => {
            setSelectedCategory('ALL');
            setOnlyMissingLocation(false);
          }}
          className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all ${
            selectedCategory === 'ALL' && !onlyMissingLocation
              ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
              : 'bg-muted/40 border-border text-muted-foreground hover:text-foreground'
          }`}
        >
          Todas ({stats.total})
        </button>
        {dynamicCategories.map((cat) => {
          const count = stats.catCounts[cat] || 0;
          const active = selectedCategory.toLowerCase() === cat.toLowerCase();
          return (
            <button
              key={cat}
              type="button"
              onClick={() => {
                setOnlyMissingLocation(false);
                setSelectedCategory(active ? 'ALL' : cat);
              }}
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all ${
                active
                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                  : 'bg-muted/40 border-border text-muted-foreground hover:text-foreground'
              }`}
            >
              {cat} <span className="opacity-75 font-mono">({count})</span>
            </button>
          );
        })}
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={onOpenCategoriesModal}
          className="h-7 px-2.5 rounded-full text-[11px] font-bold gap-1 ml-auto border-dashed"
        >
          <Plus size={12} /> Nueva / Gestionar
        </Button>
      </div>

      {/* 3. FICHA MAESTRA (IZQ) + DIRECTORIO CATÁLOGO (DER) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Panel Izquierdo: Ficha Maestra Completa (Crear y Editar) */}
        <div className="xl:col-span-4 space-y-4">
          <Card
            className={`bg-card shadow-sm rounded-2xl overflow-hidden border ${
              editingSku ? 'border-amber-500/60 ring-1 ring-amber-500/20' : 'border-border'
            }`}
          >
            <CardHeader className="p-4 border-b border-border bg-muted/30">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-sm font-black flex items-center gap-2 text-foreground">
                    {editingSku ? (
                      <>
                        <Edit3 size={16} className="text-amber-500" />
                        Editando [{editingSku}]
                      </>
                    ) : (
                      <>
                        <Plus size={16} className="text-indigo-500" />
                        Ficha Maestra de Producto
                      </>
                    )}
                  </CardTitle>
                  <CardDescription className="text-[11px] mt-0.5">
                    {editingSku
                      ? 'Actualiza datos del catálogo, categoría, pasillo o stock mínimo BMS.'
                      : 'Registra un nuevo código autorizado para Ventas, Compras y Logística.'}
                  </CardDescription>
                </div>
                {editingSku && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={resetForm}
                    className="h-7 px-2 text-[11px] font-bold"
                  >
                    Cancelar
                  </Button>
                )}
              </div>
            </CardHeader>

            <CardContent className="p-4">
              <form onSubmit={handleSubmitProduct} className="space-y-3.5">
                {/* Bloque 1: Identificación */}
                <div className="space-y-2">
                  <Label className="text-[10px] font-black uppercase text-muted-foreground tracking-wider">
                    Código Interno (SKU) *
                  </Label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Hash size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        required
                        disabled={Boolean(editingSku)}
                        placeholder="Ej. PNT-1042"
                        value={sku}
                        onChange={(e) => setSku(e.target.value.toUpperCase())}
                        className="pl-8 h-9 rounded-xl font-mono font-bold text-xs uppercase"
                      />
                    </div>
                    {!editingSku ? (
                      <Button
                        type="button"
                        onClick={generateAutoSku}
                        className="h-9 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold px-3 shrink-0 gap-1"
                      >
                        <Zap size={12} className="text-amber-400" /> Generar
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() =>
                          handlePrintLabel({
                            sku,
                            name,
                            category,
                            brand,
                            unit,
                            location,
                            price: parseFloat(price) || 0,
                          })
                        }
                        className="h-9 rounded-xl text-xs font-bold px-3 shrink-0 gap-1"
                        title="Imprimir etiqueta de código de barras"
                      >
                        <Printer size={12} /> Etiqueta
                      </Button>
                    )}
                  </div>
                  {sku.trim().length > 0 && <BarcodeGraphic sku={sku.trim()} compact />}
                </div>

                <div className="space-y-1.5">
                  <Label className="text-[10px] font-black uppercase text-muted-foreground tracking-wider">
                    Nombre / Descripción del Producto *
                  </Label>
                  <Input
                    required
                    placeholder="Ej. Pintura Látex Blanco Mate Galón"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="h-9 rounded-xl text-xs font-semibold"
                  />
                </div>

                {/* Bloque 2: Clasificación */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-[10px] font-black uppercase text-muted-foreground tracking-wider">
                        Categoría
                      </Label>
                      <button
                        type="button"
                        onClick={onOpenCategoriesModal}
                        className="text-[10px] font-bold text-primary hover:underline"
                      >
                        + Nueva
                      </button>
                    </div>
                    <Select value={category} onValueChange={setCategory}>
                      <SelectTrigger className="h-9 rounded-xl text-xs font-semibold">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {dynamicCategories.map((cat) => (
                          <SelectItem key={cat} value={cat} className="text-xs">
                            {cat}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-[10px] font-black uppercase text-muted-foreground tracking-wider">
                      Marca / Línea
                    </Label>
                    <Input
                      placeholder="Ej. Sherwin, Sur..."
                      value={brand}
                      onChange={(e) => setBrand(e.target.value)}
                      className="h-9 rounded-xl text-xs"
                    />
                  </div>
                </div>

                {/* Bloque 3: Logística Física */}
                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <Label className="text-[10px] font-black uppercase text-muted-foreground tracking-wider">
                      Unidad
                    </Label>
                    <Select value={unit} onValueChange={setUnit}>
                      <SelectTrigger className="h-9 rounded-xl text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {UNIT_OPTIONS.map((u) => (
                          <SelectItem key={u} value={u} className="text-xs">
                            {u}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[10px] font-black uppercase text-muted-foreground tracking-wider">
                      Tipo Ítem
                    </Label>
                    <Select value={productType} onValueChange={(v: any) => setProductType(v)}>
                      <SelectTrigger className="h-9 rounded-xl text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PRODUCT_TYPES.map((t) => (
                          <SelectItem key={t.value} value={t.value} className="text-xs">
                            {t.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[10px] font-black uppercase text-amber-600 dark:text-amber-400 tracking-wider">
                      Mín. BMS
                    </Label>
                    <Input
                      type="number"
                      min="0"
                      step="1"
                      value={minStock}
                      onChange={(e) => setMinStock(e.target.value)}
                      className="h-9 rounded-xl text-xs font-mono font-bold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <Label className="text-[10px] font-black uppercase text-muted-foreground tracking-wider flex items-center gap-1">
                      <MapPin size={10} className="text-indigo-500" /> Pasillo / Ubicación
                    </Label>
                    <Input
                      placeholder="Ej. Pasillo A · Est. 3"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      className="h-9 rounded-xl text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[10px] font-black uppercase text-muted-foreground tracking-wider">
                      Proveedor Habitual
                    </Label>
                    <Input
                      list="catalog-suppliers-datalist"
                      placeholder="Opcional..."
                      value={supplierName}
                      onChange={(e) => setSupplierName(e.target.value)}
                      className="h-9 rounded-xl text-xs"
                    />
                    <datalist id="catalog-suppliers-datalist">
                      {suppliers.map((s: any) => (
                        <option key={s.id || s.name} value={s.name} />
                      ))}
                    </datalist>
                  </div>
                </div>

                {/* Bloque 4: Referencia Comercial (solo roles con permiso de costos) */}
                {canSeeCosts && (
                  <div className="grid grid-cols-3 gap-2 pt-1 border-t border-border/70">
                    <div className="space-y-1">
                      <Label className="text-[10px] font-black uppercase text-muted-foreground">Costo ($)</Label>
                      <Input
                        type="number"
                        step="0.01"
                        placeholder="0.00"
                        value={cost}
                        onChange={(e) => handlePricingFieldChange('cost', e.target.value)}
                        className="h-9 rounded-xl text-xs font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px] font-black uppercase text-amber-600 dark:text-amber-400">% Margen</Label>
                      <Input
                        type="number"
                        step="0.1"
                        placeholder="30"
                        value={margin}
                        onChange={(e) => handlePricingFieldChange('margin', e.target.value)}
                        className="h-9 rounded-xl text-xs font-mono border-amber-500/30"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px] font-black uppercase text-emerald-600 dark:text-emerald-400">PVP ($)</Label>
                      <Input
                        type="number"
                        step="0.01"
                        placeholder="0.00"
                        value={price}
                        onChange={(e) => handlePricingFieldChange('price', e.target.value)}
                        className="h-9 rounded-xl text-xs font-mono font-black border-emerald-500/40"
                      />
                    </div>
                  </div>
                )}

                <Button
                  type="submit"
                  disabled={saving}
                  className={`w-full h-10 rounded-xl font-black text-xs gap-1.5 shadow-sm ${
                    editingSku
                      ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                      : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                  }`}
                >
                  {saving ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : editingSku ? (
                    <Check size={14} />
                  ) : (
                    <Tag size={14} />
                  )}
                  {saving
                    ? 'Guardando...'
                    : editingSku
                    ? 'Guardar Cambios del Producto'
                    : 'Autorizar Nuevo Código'}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>

        {/* Panel Derecho: Directorio Moderno + Recategorización Masiva */}
        <div className="xl:col-span-8 space-y-3">
          {/* Barra de búsqueda independiente + Orden + Vista */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Buscar por SKU, nombre, marca, pasillo o proveedor..."
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                className="pl-10 pr-8 h-10 bg-card border-border rounded-xl text-xs"
              />
              {catalogSearch && (
                <button
                  type="button"
                  onClick={() => setCatalogSearch('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <Select value={sortBy} onValueChange={(v: any) => setSortBy(v)}>
              <SelectTrigger className="h-10 w-36 rounded-xl bg-card text-xs font-bold">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="name" className="text-xs">Orden: A–Z</SelectItem>
                <SelectItem value="sku" className="text-xs">Orden: SKU</SelectItem>
                <SelectItem value="category" className="text-xs">Orden: Categoría</SelectItem>
                <SelectItem value="recent" className="text-xs">Más recientes</SelectItem>
              </SelectContent>
            </Select>

            <div className="inline-flex items-center bg-card border border-border p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`p-1.5 rounded-lg transition-all ${
                  viewMode === 'table' ? 'bg-indigo-600 text-white' : 'text-muted-foreground hover:text-foreground'
                }`}
                title="Vista en Tabla"
              >
                <LayoutList size={15} />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`p-1.5 rounded-lg transition-all ${
                  viewMode === 'cards' ? 'bg-indigo-600 text-white' : 'text-muted-foreground hover:text-foreground'
                }`}
                title="Vista en Tarjetas"
              >
                <LayoutGrid size={15} />
              </button>
            </div>
          </div>

          {/* Barra Flotante de Recategorización Masiva */}
          {selectedSkus.length > 0 && (
            <div className="p-2.5 px-3.5 rounded-xl bg-indigo-600 text-white flex flex-wrap items-center justify-between gap-2 shadow-md animate-in fade-in duration-150">
              <div className="flex items-center gap-2 text-xs font-black">
                <CheckSquare size={15} />
                <span>{selectedSkus.length} producto(s) seleccionado(s)</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Select value={bulkTargetCategory} onValueChange={setBulkTargetCategory}>
                  <SelectTrigger className="h-8 w-44 rounded-lg bg-white text-slate-900 border-0 text-xs font-bold">
                    <SelectValue placeholder="Mover a categoría..." />
                  </SelectTrigger>
                  <SelectContent>
                    {dynamicCategories.map((cat) => (
                      <SelectItem key={cat} value={cat} className="text-xs font-semibold">
                        {cat}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  size="sm"
                  disabled={!bulkTargetCategory || applyingBulk}
                  onClick={handleBulkRecategorize}
                  className="h-8 px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs gap-1"
                >
                  {applyingBulk ? <Loader2 size={12} className="animate-spin" /> : <ArrowRight size={12} />}
                  Aplicar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setSelectedSkus([])}
                  className="h-8 px-2 text-white/80 hover:text-white hover:bg-white/10 text-xs"
                >
                  Limpiar
                </Button>
              </div>
            </div>
          )}

          {/* Listado Principal (Tabla o Tarjetas) */}
          <Card className="bg-card border-border shadow-sm rounded-2xl overflow-hidden">
            <div className="px-4 py-2.5 border-b border-border bg-muted/25 flex items-center justify-between text-[11px] text-muted-foreground">
              <span>
                Mostrando <strong className="text-foreground">{filteredCatalog.length}</strong> de{' '}
                <strong className="text-foreground">{stats.total}</strong> productos
                {selectedCategory !== 'ALL' && (
                  <>
                    {' '}en <strong className="text-indigo-600 dark:text-indigo-400">{selectedCategory}</strong>
                  </>
                )}
                {onlyMissingLocation && (
                  <span className="text-rose-500 font-bold"> · Sin ubicación asignada</span>
                )}
              </span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowAllCatalog((v) => !v)}
                  className="font-bold text-muted-foreground hover:text-foreground hover:underline"
                >
                  {showAllCatalog ? 'Ocultar listado completo' : `Ver todos (${stats.total})`}
                </button>
                <button
                  type="button"
                  onClick={toggleSelectAllVisible}
                  className="font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                {filteredCatalog.length > 0 &&
                filteredCatalog.every((i) => selectedSkus.includes(String(i.sku)))
                  ? 'Deseleccionar visibles'
                  : 'Seleccionar visibles'}
                </button>
              </div>
            </div>

            {loading ? (
              <div className="py-20 text-center text-xs text-muted-foreground">
                <Loader2 className="animate-spin mx-auto mb-2" size={20} />
                Sincronizando Catálogo Maestro...
              </div>
            ) : !isCatalogSearchActive ? (
              <div className="py-14 text-center px-4 space-y-2.5">
                <Search size={26} className="mx-auto text-indigo-500/60" />
                <p className="text-xs font-black text-foreground">
                  Escribe el nombre o código del producto para ver coincidencias
                </p>
                <p className="text-[11px] text-muted-foreground max-w-md mx-auto">
                  Por ejemplo: escribe <strong>&ldquo;aceite&rdquo;</strong> o el <strong>código SKU</strong>. Así evitas tablas saturadas innecesarias.
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setShowAllCatalog(true)}
                  className="h-8 rounded-xl text-[11px] font-bold"
                >
                  Ver todos ({stats.total} productos)
                </Button>
              </div>
            ) : filteredCatalog.length === 0 ? (
              <div className="py-20 text-center text-xs text-muted-foreground italic px-4">
                No se encontraron productos en este filtro.
              </div>
            ) : viewMode === 'cards' ? (
              <ScrollArea className="h-[540px] p-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {filteredCatalog.map((item) => {
                    const isChecked = selectedSkus.includes(String(item.sku));
                    const isEditingThis = editingSku === String(item.sku);
                    return (
                      <div
                        key={item.sku}
                        className={`p-3.5 rounded-xl border transition-all flex flex-col justify-between gap-2.5 ${
                          isEditingThis
                            ? 'border-amber-500 bg-amber-500/5'
                            : isChecked
                            ? 'border-indigo-500 bg-indigo-500/5'
                            : 'border-border bg-background/40 hover:border-indigo-500/40'
                        }`}
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <button
                                type="button"
                                onClick={() => toggleSelectSku(String(item.sku))}
                                className="text-muted-foreground hover:text-indigo-500 shrink-0"
                              >
                                {isChecked ? (
                                  <CheckSquare size={15} className="text-indigo-500" />
                                ) : (
                                  <Square size={15} />
                                )}
                              </button>
                              <Badge variant="outline" className="font-mono font-black text-[10px]">
                                {item.sku}
                              </Badge>
                              <Badge variant="secondary" className="text-[9px] font-bold truncate">
                                {item.category || 'General'}
                              </Badge>
                            </div>
                            {canSeeCosts && Number(item.price || 0) > 0 && (
                              <span className="font-mono font-black text-xs text-emerald-600 dark:text-emerald-400 shrink-0">
                                ${Number(item.price).toFixed(2)}
                              </span>
                            )}
                          </div>

                          <p className="text-xs font-black text-foreground leading-snug">{item.name}</p>

                          <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                            {item.brand && (
                              <span className="px-1.5 py-0.5 rounded bg-muted font-semibold text-foreground">
                                {item.brand}
                              </span>
                            )}
                            <span>{item.unit || 'Unidad'}</span>
                            <span>• Mín. BMS: <strong>{item.min_stock ?? item.reorder_point ?? 0}</strong></span>
                            {item.location ? (
                              <span className="inline-flex items-center gap-0.5 text-indigo-600 dark:text-indigo-400 font-bold">
                                <MapPin size={9} /> {item.location}
                              </span>
                            ) : (
                              <span className="text-rose-500/80">Sin pasillo</span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-end gap-1 pt-2 border-t border-border/60">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => startEditProduct(item)}
                            className="h-7 px-2.5 rounded-lg text-[10px] font-bold gap-1"
                          >
                            <Edit3 size={11} /> Editar
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => handlePrintLabel(item)}
                            className="h-7 px-2 rounded-lg text-[10px] font-bold gap-1"
                            title="Imprimir etiqueta de código de barras"
                          >
                            <Barcode size={12} /> Etiqueta
                          </Button>
                          {canDelete && (
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              onClick={() => onDeleteProduct(item.sku || item.id)}
                              className="h-7 w-7 text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10"
                              title="Eliminar producto"
                            >
                              <Trash2 size={12} />
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </ScrollArea>
            ) : (
              <ScrollArea className="h-[540px]">
                <Table>
                  <TableHeader className="bg-muted/40 sticky top-0 z-10">
                    <TableRow>
                      <TableHead className="w-10 px-3">
                        <button
                          type="button"
                          onClick={toggleSelectAllVisible}
                          className="text-muted-foreground hover:text-indigo-500"
                        >
                          {filteredCatalog.length > 0 &&
                          filteredCatalog.every((i) => selectedSkus.includes(String(i.sku))) ? (
                            <CheckSquare size={15} className="text-indigo-500" />
                          ) : (
                            <Square size={15} />
                          )}
                        </button>
                      </TableHead>
                      <TableHead className="text-[10px] font-black uppercase">SKU</TableHead>
                      <TableHead className="text-[10px] font-black uppercase">Producto / Marca</TableHead>
                      <TableHead className="text-[10px] font-black uppercase">Categoría</TableHead>
                      <TableHead className="text-[10px] font-black uppercase">Unidad / Ubicación / Mín.</TableHead>
                      {canSeeCosts && (
                        <TableHead className="text-right text-[10px] font-black uppercase">PVP</TableHead>
                      )}
                      <TableHead className="w-28 text-right px-3 text-[10px] font-black uppercase">Acciones</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredCatalog.map((item) => {
                      const isChecked = selectedSkus.includes(String(item.sku));
                      const isEditingThis = editingSku === String(item.sku);
                      return (
                        <TableRow
                          key={item.sku}
                          className={`transition-colors ${
                            isEditingThis
                              ? 'bg-amber-500/10'
                              : isChecked
                              ? 'bg-indigo-500/5'
                              : 'hover:bg-muted/30'
                          }`}
                        >
                          <TableCell className="px-3">
                            <button
                              type="button"
                              onClick={() => toggleSelectSku(String(item.sku))}
                              className="text-muted-foreground hover:text-indigo-500"
                            >
                              {isChecked ? (
                                <CheckSquare size={15} className="text-indigo-500" />
                              ) : (
                                <Square size={15} />
                              )}
                            </button>
                          </TableCell>
                          <TableCell className="py-2.5">
                            <Badge variant="outline" className="font-mono font-black text-[10px]">
                              {item.sku}
                            </Badge>
                          </TableCell>
                          <TableCell className="py-2.5">
                            <div className="text-xs font-bold text-foreground leading-tight">{item.name}</div>
                            <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[10px] text-muted-foreground">
                              {item.brand && <span className="font-semibold text-foreground/80">{item.brand}</span>}
                              {item.is_service && (
                                <Badge variant="outline" className="text-[8.5px] h-4 px-1 border-sky-500/40 text-sky-600">
                                  Servicio
                                </Badge>
                              )}
                              {String(item.product_type || '').toLowerCase().includes('insumo') && (
                                <Badge variant="outline" className="text-[8.5px] h-4 px-1 border-amber-500/40 text-amber-600">
                                  Insumo
                                </Badge>
                              )}
                              {item.default_supplier_name && (
                                <span className="truncate max-w-[160px]">· {item.default_supplier_name}</span>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="py-2.5">
                            <button
                              type="button"
                              onClick={() => setSelectedCategory(String(item.category || 'General'))}
                              className="inline-flex"
                            >
                              <Badge
                                variant="secondary"
                                className={`text-[9.5px] font-bold hover:bg-indigo-500/20 ${
                                  String(item.category || 'General').toLowerCase() === 'general'
                                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                    : ''
                                }`}
                              >
                                {item.category || 'General'}
                              </Badge>
                            </button>
                          </TableCell>
                          <TableCell className="py-2.5 text-[11px]">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-foreground">{item.unit || 'Unidad'}</span>
                              <span className="text-muted-foreground">· Mín: <strong>{item.min_stock ?? item.reorder_point ?? 0}</strong></span>
                            </div>
                            {item.location ? (
                              <span className="inline-flex items-center gap-1 mt-0.5 px-1.5 py-0.2 rounded bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 text-[9.5px] font-bold">
                                <MapPin size={9} /> {item.location}
                              </span>
                            ) : (
                              <span className="text-[9.5px] text-muted-foreground/70">Sin pasillo</span>
                            )}
                          </TableCell>
                          {canSeeCosts && (
                            <TableCell className="py-2.5 text-right font-mono text-xs font-black text-emerald-600 dark:text-emerald-400">
                              ${Number(item.price || 0).toFixed(2)}
                            </TableCell>
                          )}
                          <TableCell className="py-2.5 px-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() => startEditProduct(item)}
                                className="h-7 w-7 text-muted-foreground hover:text-amber-500"
                                title="Editar producto"
                              >
                                <Edit3 size={13} />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() => handlePrintLabel(item)}
                                className="h-7 w-7 text-muted-foreground hover:text-indigo-500"
                                title="Imprimir etiqueta / código de barras"
                              >
                                <Printer size={13} />
                              </Button>
                              {canDelete && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => onDeleteProduct(item.sku || item.id)}
                                  className="h-7 w-7 text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10"
                                  title="Eliminar producto"
                                >
                                  <Trash2 size={13} />
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </ScrollArea>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
