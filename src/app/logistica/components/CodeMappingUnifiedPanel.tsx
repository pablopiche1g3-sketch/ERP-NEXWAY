'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Check,
  Edit3,
  Hash,
  Link2,
  Loader2,
  Package,
  Search,
  Sparkles,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ScrollArea } from '@/components/ui/scroll-area';
import { supabase } from '@/supabase/client';
import { useToast } from '@/hooks/use-toast';

export interface SupplierMappingItem {
  id: string;
  supplierCode: string;
  internalSku: string;
  updatedAt?: string;
}

export interface CompanyMappingItem {
  id: string;
  masterSku: string;
  productName: string;
  companyName: string;
  companySku: string;
  createdAt?: string;
}

interface CodeMappingUnifiedPanelProps {
  inventory: any[];
  suppliers?: any[];
  savedMappings: SupplierMappingItem[];
  companyMappings: CompanyMappingItem[];
  loading: boolean;
  onRefresh: () => Promise<void>;
}

const SUPPLIER_MAPPING_META_KEY = 'supplier_mapping_meta';

export function CodeMappingUnifiedPanel({
  inventory,
  suppliers = [],
  savedMappings,
  companyMappings,
  loading,
  onRefresh,
}: CodeMappingUnifiedPanelProps) {
  const { toast } = useToast();

  const [mode, setMode] = useState<'proveedores' | 'empresas' | 'sin_vincular'>('proveedores');
  const [listSearch, setListSearch] = useState('');

  // Buscador predictivo de Producto Interno (SKU / Nombre)
  const [selectedSku, setSelectedSku] = useState('');
  const [skuQuery, setSkuQuery] = useState('');
  const [skuDropdownOpen, setSkuDropdownOpen] = useState(false);

  // Campos modo Proveedores
  const [supplierCodeInput, setSupplierCodeInput] = useState('');
  const [supplierNameInput, setSupplierNameInput] = useState('');
  const [editingOldSupplierCode, setEditingOldSupplierCode] = useState<string | null>(null);

  // Campos modo Empresas / Clientes
  const [companyNameInput, setCompanyNameInput] = useState('');
  const [companySkuInput, setCompanySkuInput] = useState('');
  const [editingCompanyId, setEditingCompanyId] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [customersList, setCustomersList] = useState<Array<{ id: string; name: string }>>([]);
  const [supplierMetaMap, setSupplierMetaMap] = useState<Record<string, { supplierName?: string }>>({});

  useEffect(() => {
    Promise.all([
      supabase
        .from('customers')
        .select('id, name')
        .order('name')
        .limit(200)
        .then((r) => (r.error ? [] : r.data || [])),
      supabase
        .from('system_config')
        .select('value')
        .eq('key', SUPPLIER_MAPPING_META_KEY)
        .maybeSingle()
        .then((r) => (r.error ? null : r.data?.value)),
    ]).then(([custs, meta]) => {
      setCustomersList(custs as any[]);
      if (meta && typeof meta === 'object') {
        setSupplierMetaMap(meta as Record<string, { supplierName?: string }>);
      }
    });
  }, []);

  const inventoryBySku = useMemo(() => {
    const map: Record<string, any> = {};
    (inventory || []).forEach((p) => {
      if (p?.sku) map[String(p.sku).trim().toUpperCase()] = p;
    });
    return map;
  }, [inventory]);

  const selectedProduct = useMemo(() => {
    if (!selectedSku) return null;
    return inventoryBySku[selectedSku.trim().toUpperCase()] || null;
  }, [selectedSku, inventoryBySku]);

  const skuSuggestions = useMemo(() => {
    const q = skuQuery.trim().toLowerCase();
    if (!q) return (inventory || []).slice(0, 12);
    return (inventory || [])
      .filter(
        (p) =>
          String(p.sku || '').toLowerCase().includes(q) ||
          String(p.name || '').toLowerCase().includes(q)
      )
      .slice(0, 14);
  }, [inventory, skuQuery]);

  const linkedSupplierSkuSet = useMemo(() => {
    const set = new Set<string>();
    (savedMappings || []).forEach((m) => {
      if (m.internalSku) set.add(String(m.internalSku).trim().toUpperCase());
    });
    return set;
  }, [savedMappings]);

  const unlinkedInventory = useMemo(() => {
    const q = listSearch.trim().toLowerCase();
    return (inventory || []).filter((p) => {
      const skuUp = String(p.sku || '').trim().toUpperCase();
      if (!skuUp || linkedSupplierSkuSet.has(skuUp)) return false;
      if (!q) return true;
      return skuUp.toLowerCase().includes(q) || String(p.name || '').toLowerCase().includes(q);
    });
  }, [inventory, linkedSupplierSkuSet, listSearch]);

  const filteredSupplierMappings = useMemo(() => {
    const q = listSearch.trim().toLowerCase();
    return (savedMappings || []).filter((m) => {
      if (!q) return true;
      const prodName = inventoryBySku[String(m.internalSku || '').trim().toUpperCase()]?.name || '';
      const supName = supplierMetaMap[m.supplierCode]?.supplierName || '';
      return (
        m.internalSku.toLowerCase().includes(q) ||
        m.supplierCode.toLowerCase().includes(q) ||
        prodName.toLowerCase().includes(q) ||
        supName.toLowerCase().includes(q)
      );
    });
  }, [savedMappings, listSearch, inventoryBySku, supplierMetaMap]);

  const filteredCompanyMappings = useMemo(() => {
    const q = listSearch.trim().toLowerCase();
    return (companyMappings || []).filter((m) => {
      if (!q) return true;
      return (
        String(m.masterSku || '').toLowerCase().includes(q) ||
        String(m.productName || '').toLowerCase().includes(q) ||
        String(m.companyName || '').toLowerCase().includes(q) ||
        String(m.companySku || '').toLowerCase().includes(q)
      );
    });
  }, [companyMappings, listSearch]);

  const resetForm = () => {
    setSelectedSku('');
    setSkuQuery('');
    setSupplierCodeInput('');
    setSupplierNameInput('');
    setEditingOldSupplierCode(null);
    setCompanyNameInput('');
    setCompanySkuInput('');
    setEditingCompanyId(null);
  };

  const pickProductForMapping = (prod: any, targetMode?: 'proveedores' | 'empresas') => {
    if (targetMode) setMode(targetMode);
    setSelectedSku(String(prod.sku || ''));
    setSkuQuery(`${prod.sku} — ${prod.name}`);
    setSkuDropdownOpen(false);
  };

  const saveSupplierMeta = async (code: string, supName: string) => {
    const next = { ...supplierMetaMap };
    if (supName.trim()) {
      next[code] = { supplierName: supName.trim() };
    } else {
      delete next[code];
    }
    setSupplierMetaMap(next);
    try {
      await supabase
        .from('system_config')
        .upsert({ key: SUPPLIER_MAPPING_META_KEY, value: next }, { onConflict: 'key' });
    } catch {}
  };

  const handleSaveSupplierMapping = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = supplierCodeInput.trim().toUpperCase();
    const cleanSku = selectedSku.trim().toUpperCase();
    if (!cleanSku || !cleanCode) {
      toast({
        variant: 'destructive',
        title: 'Campos incompletos',
        description: 'Selecciona el producto interno e ingresa el código del proveedor.',
      });
      return;
    }

    setSaving(true);
    try {
      // Si se editó cambiando el supplier_code, eliminar el anterior
      if (editingOldSupplierCode && editingOldSupplierCode !== cleanCode) {
        await supabase.from('supplier_mappings').delete().eq('supplier_code', editingOldSupplierCode);
      }

      const { error } = await supabase.from('supplier_mappings').upsert(
        {
          supplier_code: cleanCode,
          internal_sku: cleanSku,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'supplier_code' }
      );
      if (error) throw error;

      await saveSupplierMeta(cleanCode, supplierNameInput);

      toast({
        title: editingOldSupplierCode ? 'Código de proveedor actualizado ✓' : 'Código de proveedor vinculado ✓',
        description: `${cleanCode} ➔ SKU ${cleanSku}`,
      });
      resetForm();
      await onRefresh();
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'No se pudo vincular el código',
        description: err?.message || 'Verifica los datos e intenta nuevamente.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCompanyMapping = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSku = selectedSku.trim().toUpperCase();
    const cleanCompany = companyNameInput.trim();
    const cleanCompanyCode = companySkuInput.trim().toUpperCase();

    if (!cleanSku || !cleanCompany || !cleanCompanyCode) {
      toast({
        variant: 'destructive',
        title: 'Campos incompletos',
        description: 'Selecciona producto interno, nombre de empresa y código externo.',
      });
      return;
    }

    setSaving(true);
    try {
      const prodName = selectedProduct?.name || inventoryBySku[cleanSku]?.name || 'Producto';

      if (editingCompanyId) {
        const { error } = await supabase
          .from('company_mappings')
          .update({
            master_sku: cleanSku,
            product_name: prodName,
            company_name: cleanCompany,
            company_sku: cleanCompanyCode,
          })
          .eq('id', editingCompanyId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('company_mappings').insert({
          master_sku: cleanSku,
          product_name: prodName,
          company_name: cleanCompany,
          company_sku: cleanCompanyCode,
        });
        if (error) throw error;
      }

      toast({
        title: editingCompanyId ? 'Código de empresa actualizado ✓' : 'Código de empresa vinculado ✓',
        description: `${cleanCompany}: ${cleanCompanyCode} ➔ SKU ${cleanSku}`,
      });
      resetForm();
      await onRefresh();
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'No se pudo guardar el código de empresa',
        description: err?.message || 'Intenta nuevamente.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSupplier = async (code: string) => {
    if (!confirm(`¿Eliminar el vínculo del código de proveedor "${code}"?`)) return;
    try {
      const { error } = await supabase.from('supplier_mappings').delete().eq('supplier_code', code);
      if (error) throw error;
      toast({ title: 'Vínculo eliminado' });
      await onRefresh();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message });
    }
  };

  const handleDeleteCompany = async (id: string) => {
    if (!confirm('¿Eliminar esta vinculación de código de empresa?')) return;
    try {
      const { error } = await supabase.from('company_mappings').delete().eq('id', id);
      if (error) throw error;
      toast({ title: 'Vínculo de empresa eliminado' });
      await onRefresh();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message });
    }
  };

  const startEditSupplier = (item: SupplierMappingItem) => {
    setMode('proveedores');
    setEditingOldSupplierCode(item.supplierCode);
    setSupplierCodeInput(item.supplierCode);
    setSupplierNameInput(supplierMetaMap[item.supplierCode]?.supplierName || '');
    const prod = inventoryBySku[String(item.internalSku || '').trim().toUpperCase()];
    setSelectedSku(item.internalSku);
    setSkuQuery(prod ? `${prod.sku} — ${prod.name}` : item.internalSku);
  };

  const startEditCompany = (item: CompanyMappingItem) => {
    setMode('empresas');
    setEditingCompanyId(item.id);
    setCompanyNameInput(item.companyName);
    setCompanySkuInput(item.companySku);
    const prod = inventoryBySku[String(item.masterSku || '').trim().toUpperCase()];
    setSelectedSku(item.masterSku);
    setSkuQuery(prod ? `${prod.sku} — ${prod.name}` : `${item.masterSku} — ${item.productName}`);
  };

  const totalUnlinked = useMemo(
    () => (inventory || []).filter((p) => p?.sku && !linkedSupplierSkuSet.has(String(p.sku).trim().toUpperCase())).length,
    [inventory, linkedSupplierSkuSet]
  );

  return (
    <div className="space-y-4 animate-in fade-in duration-200">
      {/* KPIs Compactos */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
        <button
          type="button"
          onClick={() => setMode('proveedores')}
          className={`text-left p-3 sm:p-4 rounded-2xl border transition-all ${
            mode === 'proveedores'
              ? 'bg-amber-500/10 border-amber-500/50 shadow-sm'
              : 'bg-card border-border hover:border-amber-500/30'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[9.5px] font-black uppercase tracking-wider text-amber-600 dark:text-amber-400">
              Proveedores
            </span>
            <Truck size={14} className="text-amber-500 hidden sm:block" />
          </div>
          <p className="text-xl sm:text-2xl font-black text-foreground mt-1 font-mono">
            {savedMappings.length}
          </p>
          <p className="text-[10px] text-muted-foreground truncate">Códigos DTE / Compras</p>
        </button>

        <button
          type="button"
          onClick={() => setMode('empresas')}
          className={`text-left p-3 sm:p-4 rounded-2xl border transition-all ${
            mode === 'empresas'
              ? 'bg-blue-500/10 border-blue-500/50 shadow-sm'
              : 'bg-card border-border hover:border-blue-500/30'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[9.5px] font-black uppercase tracking-wider text-blue-600 dark:text-blue-400">
              Empresas
            </span>
            <Building2 size={14} className="text-blue-500 hidden sm:block" />
          </div>
          <p className="text-xl sm:text-2xl font-black text-foreground mt-1 font-mono">
            {companyMappings.length}
          </p>
          <p className="text-[10px] text-muted-foreground truncate">Códigos Clientes / CCF</p>
        </button>

        <button
          type="button"
          onClick={() => setMode('sin_vincular')}
          className={`text-left p-3 sm:p-4 rounded-2xl border transition-all ${
            mode === 'sin_vincular'
              ? 'bg-indigo-500/10 border-indigo-500/50 shadow-sm'
              : 'bg-card border-border hover:border-indigo-500/30'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[9.5px] font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              Sin Vincular
            </span>
            <Package size={14} className="text-indigo-500 hidden sm:block" />
          </div>
          <p className="text-xl sm:text-2xl font-black text-foreground mt-1 font-mono">
            {totalUnlinked}
          </p>
          <p className="text-[10px] text-muted-foreground truncate">SKUs sin cód. proveedor</p>
        </button>
      </div>

      {/* Selector de modo + contenido unificado */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Columna Izquierda: Formulario Inteligente */}
        <div className="lg:col-span-4 space-y-4">
          <Card className="bg-card border-border shadow-sm rounded-2xl overflow-hidden">
            <CardHeader className="p-4 border-b border-border bg-muted/30 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-sm font-black flex items-center gap-2 text-foreground">
                  <Link2
                    size={16}
                    className={mode === 'empresas' ? 'text-blue-500' : 'text-amber-500'}
                  />
                  {editingOldSupplierCode || editingCompanyId
                    ? 'Editar Vinculación'
                    : mode === 'empresas'
                    ? 'Vincular Código de Empresa'
                    : 'Vincular Código de Proveedor'}
                </CardTitle>
                {(editingOldSupplierCode || editingCompanyId) && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={resetForm}
                    className="h-6 px-2 text-[10px] text-muted-foreground"
                  >
                    Cancelar
                  </Button>
                )}
              </div>

              {/* Switch rápido Proveedor vs Empresa */}
              <div className="grid grid-cols-2 gap-1 bg-background/80 border border-border p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setMode('proveedores');
                    setEditingCompanyId(null);
                  }}
                  className={`py-1.5 rounded-lg text-[11px] font-black transition-all flex items-center justify-center gap-1 ${
                    mode !== 'empresas'
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Truck size={12} /> Proveedor (DTE)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('empresas');
                    setEditingOldSupplierCode(null);
                  }}
                  className={`py-1.5 rounded-lg text-[11px] font-black transition-all flex items-center justify-center gap-1 ${
                    mode === 'empresas'
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Building2 size={12} /> Empresa / Cliente
                </button>
              </div>
              <CardDescription className="text-[11px]">
                {mode === 'empresas'
                  ? 'Asocia el código interno que usa un cliente corporativo para cotizaciones y CCF.'
                  : 'Asocia el código que aparece en las facturas DTE/JSON de tu proveedor con tu SKU interno.'}
              </CardDescription>
            </CardHeader>

            <CardContent className="p-4">
              <form
                onSubmit={mode === 'empresas' ? handleSaveCompanyMapping : handleSaveSupplierMapping}
                className="space-y-3.5"
              >
                {/* Buscador Predictivo de Producto Interno */}
                <div className="space-y-1.5 relative">
                  <Label className="text-[10px] font-black uppercase text-muted-foreground tracking-wider">
                    1. Producto Interno (SKU Maestro) *
                  </Label>
                  <div className="relative">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      placeholder="Escribe SKU o nombre del producto..."
                      value={skuQuery}
                      onFocus={() => setSkuDropdownOpen(true)}
                      onChange={(e) => {
                        setSkuQuery(e.target.value);
                        setSelectedSku('');
                        setSkuDropdownOpen(true);
                      }}
                      className="pl-9 pr-8 h-10 rounded-xl text-xs font-semibold"
                    />
                    {skuQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setSkuQuery('');
                          setSelectedSku('');
                        }}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>

                  {selectedProduct && (
                    <div className="flex items-center gap-1.5 text-[10.5px] px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-bold">
                      <Check size={12} />
                      <span className="font-mono">{selectedProduct.sku}</span>
                      <span className="truncate">· {selectedProduct.name}</span>
                    </div>
                  )}

                  {skuDropdownOpen && !selectedProduct && (
                    <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-card border border-border rounded-xl shadow-xl max-h-52 overflow-y-auto divide-y divide-border/50">
                      {skuSuggestions.length === 0 ? (
                        <div className="p-3 text-center text-[11px] text-muted-foreground italic">
                          Sin productos coincidentes
                        </div>
                      ) : (
                        skuSuggestions.map((p) => (
                          <button
                            key={p.id || p.sku}
                            type="button"
                            onClick={() => pickProductForMapping(p)}
                            className="w-full text-left px-3 py-2 hover:bg-muted/60 transition-colors flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <span className="font-mono text-[11px] font-black text-primary mr-1.5">
                                {p.sku}
                              </span>
                              <span className="text-xs font-semibold text-foreground truncate">
                                {p.name}
                              </span>
                            </div>
                            {linkedSupplierSkuSet.has(String(p.sku).trim().toUpperCase()) && (
                              <Badge variant="outline" className="text-[8.5px] h-4 px-1 shrink-0 border-amber-500/40 text-amber-600">
                                Vinculado
                              </Badge>
                            )}
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>

                {mode === 'empresas' ? (
                  <>
                    <div className="space-y-1.5">
                      <Label className="text-[10px] font-black uppercase text-muted-foreground tracking-wider">
                        2. Empresa / Cliente Corporativo *
                      </Label>
                      <Input
                        list="nexway-company-customers-list"
                        placeholder="Ej. Constructora El Valle S.A. de C.V."
                        value={companyNameInput}
                        onChange={(e) => setCompanyNameInput(e.target.value)}
                        className="h-10 rounded-xl text-xs font-semibold"
                      />
                      <datalist id="nexway-company-customers-list">
                        {customersList.map((c) => (
                          <option key={c.id} value={c.name} />
                        ))}
                      </datalist>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-[10px] font-black uppercase text-muted-foreground tracking-wider">
                        3. Código Interno de esa Empresa *
                      </Label>
                      <div className="relative">
                        <Hash size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                        <Input
                          placeholder="Ej. COD-EMP-409"
                          value={companySkuInput}
                          onChange={(e) => setCompanySkuInput(e.target.value.toUpperCase())}
                          className="pl-9 h-10 rounded-xl text-xs font-mono font-bold uppercase"
                        />
                      </div>
                    </div>

                    <Button
                      type="submit"
                      disabled={saving || !selectedSku || !companyNameInput.trim() || !companySkuInput.trim()}
                      className="w-full h-10 bg-blue-600 hover:bg-blue-700 text-white font-black rounded-xl text-xs gap-1.5"
                    >
                      {saving ? <Loader2 size={14} className="animate-spin" /> : <Link2 size={14} />}
                      {editingCompanyId ? 'Guardar Cambios' : 'Vincular Código de Empresa'}
                    </Button>
                  </>
                ) : (
                  <>
                    <div className="space-y-1.5">
                      <Label className="text-[10px] font-black uppercase text-muted-foreground tracking-wider">
                        2. Código del Proveedor (Factura / DTE) *
                      </Label>
                      <div className="relative">
                        <Hash size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                        <Input
                          placeholder="Ej. PRV-90812-A"
                          value={supplierCodeInput}
                          onChange={(e) => setSupplierCodeInput(e.target.value.toUpperCase())}
                          className="pl-9 h-10 rounded-xl text-xs font-mono font-bold uppercase"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-[10px] font-black uppercase text-muted-foreground tracking-wider">
                        3. Proveedor Asociado (Opcional)
                      </Label>
                      <Input
                        list="nexway-suppliers-list"
                        placeholder="Ej. Sherwin / Distribuidora..."
                        value={supplierNameInput}
                        onChange={(e) => setSupplierNameInput(e.target.value)}
                        className="h-10 rounded-xl text-xs"
                      />
                      <datalist id="nexway-suppliers-list">
                        {(suppliers || []).map((s: any) => (
                          <option key={s.id || s.name} value={s.name} />
                        ))}
                      </datalist>
                    </div>

                    <Button
                      type="submit"
                      disabled={saving || !selectedSku || !supplierCodeInput.trim()}
                      className="w-full h-10 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black rounded-xl text-xs gap-1.5"
                    >
                      {saving ? <Loader2 size={14} className="animate-spin" /> : <Link2 size={14} />}
                      {editingOldSupplierCode ? 'Guardar Cambios' : 'Vincular Código de Proveedor'}
                    </Button>
                  </>
                )}
              </form>
            </CardContent>
          </Card>
        </div>

        {/* Columna Derecha: Buscador independiente + Tarjetas Móvil / Tabla Desktop */}
        <div className="lg:col-span-8 space-y-3">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder={
                  mode === 'empresas'
                    ? 'Buscar por empresa, código cliente o SKU interno...'
                    : mode === 'sin_vincular'
                    ? 'Buscar SKU o producto pendiente de vincular...'
                    : 'Buscar por SKU interno, código proveedor o producto...'
                }
                value={listSearch}
                onChange={(e) => setListSearch(e.target.value)}
                className="pl-10 h-10 bg-card border-border rounded-xl text-xs"
              />
              {listSearch && (
                <button
                  type="button"
                  onClick={() => setListSearch('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X size={14} />
                </button>
              )}
            </div>
            <div className="inline-flex items-center bg-card border border-border p-1 rounded-xl shrink-0">
              <button
                type="button"
                onClick={() => setMode('proveedores')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                  mode === 'proveedores' ? 'bg-amber-500 text-slate-950' : 'text-muted-foreground'
                }`}
              >
                Proveedores ({savedMappings.length})
              </button>
              <button
                type="button"
                onClick={() => setMode('empresas')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                  mode === 'empresas' ? 'bg-blue-600 text-white' : 'text-muted-foreground'
                }`}
              >
                Empresas ({companyMappings.length})
              </button>
              <button
                type="button"
                onClick={() => setMode('sin_vincular')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                  mode === 'sin_vincular' ? 'bg-indigo-600 text-white' : 'text-muted-foreground'
                }`}
              >
                Pendientes ({totalUnlinked})
              </button>
            </div>
          </div>

          <Card className="bg-card border-border shadow-sm rounded-2xl overflow-hidden">
            {loading ? (
              <div className="py-16 text-center text-xs text-muted-foreground">
                <Loader2 className="animate-spin mx-auto mb-2" size={20} />
                Cargando vinculaciones...
              </div>
            ) : mode === 'sin_vincular' ? (
              <ScrollArea className="h-[460px]">
                <div className="divide-y divide-border/60">
                  {unlinkedInventory.length === 0 ? (
                    <div className="py-16 text-center text-xs text-muted-foreground">
                      <Sparkles className="mx-auto mb-2 text-emerald-500" size={20} />
                      Todos los productos del catálogo ya tienen código de proveedor vinculado.
                    </div>
                  ) : (
                    unlinkedInventory.slice(0, 80).map((p) => (
                      <div
                        key={p.id || p.sku}
                        className="p-3.5 hover:bg-muted/30 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <Badge variant="outline" className="font-mono text-[10px] font-black">
                              {p.sku}
                            </Badge>
                            <span className="text-xs font-bold text-foreground truncate">{p.name}</span>
                          </div>
                          {p.category && (
                            <span className="text-[10px] text-muted-foreground">{p.category}</span>
                          )}
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => pickProductForMapping(p, 'proveedores')}
                          className="h-7 px-2.5 rounded-lg text-[10px] font-black bg-amber-500 hover:bg-amber-600 text-slate-950 shrink-0"
                        >
                          + Vincular
                        </Button>
                      </div>
                    ))
                  )}
                </div>
              </ScrollArea>
            ) : mode === 'empresas' ? (
              <ScrollArea className="h-[460px]">
                {filteredCompanyMappings.length === 0 ? (
                  <div className="py-16 text-center text-xs text-muted-foreground italic px-4">
                    {companyMappings.length === 0
                      ? 'Aún no hay códigos de empresas/clientes registrados. Crea el primero desde el formulario.'
                      : 'No hay coincidencias con tu búsqueda.'}
                  </div>
                ) : (
                  <>
                    {/* Tarjetas Móvil */}
                    <div className="md:hidden divide-y divide-border/60">
                      {filteredCompanyMappings.map((map) => (
                        <div key={map.id} className="p-3.5 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <Badge className="bg-blue-600/15 text-blue-700 dark:text-blue-300 border border-blue-500/30 font-mono text-[10px] font-black">
                              {map.companySku}
                            </Badge>
                            <div className="flex items-center gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-muted-foreground hover:text-blue-500"
                                onClick={() => startEditCompany(map)}
                              >
                                <Edit3 size={13} />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-muted-foreground hover:text-rose-500"
                                onClick={() => handleDeleteCompany(map.id)}
                              >
                                <Trash2 size={13} />
                              </Button>
                            </div>
                          </div>
                          <p className="text-xs font-bold text-foreground">{map.companyName}</p>
                          <p className="text-[11px] text-muted-foreground">
                            SKU Interno: <strong className="font-mono text-foreground">{map.masterSku}</strong> · {map.productName}
                          </p>
                        </div>
                      ))}
                    </div>

                    {/* Tabla Escritorio */}
                    <div className="hidden md:block">
                      <Table>
                        <TableHeader className="bg-muted/40 sticky top-0 z-10">
                          <TableRow>
                            <TableHead className="px-4 text-[10px] font-black uppercase">SKU Interno</TableHead>
                            <TableHead className="text-[10px] font-black uppercase">Producto</TableHead>
                            <TableHead className="text-[10px] font-black uppercase">Empresa / Cliente</TableHead>
                            <TableHead className="text-[10px] font-black uppercase">Código Empresa</TableHead>
                            <TableHead className="w-20 text-right px-4"></TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {filteredCompanyMappings.map((map) => (
                            <TableRow key={map.id} className="hover:bg-muted/30">
                              <TableCell className="px-4 py-3 font-mono font-bold text-xs">{map.masterSku}</TableCell>
                              <TableCell className="text-xs font-semibold text-foreground">{map.productName}</TableCell>
                              <TableCell className="text-xs font-semibold">{map.companyName}</TableCell>
                              <TableCell>
                                <Badge className="bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30 font-mono font-black text-[10px]">
                                  {map.companySku}
                                </Badge>
                              </TableCell>
                              <TableCell className="px-4 text-right">
                                <div className="inline-flex items-center gap-1">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="h-7 w-7 text-muted-foreground hover:text-blue-500"
                                    onClick={() => startEditCompany(map)}
                                  >
                                    <Edit3 size={13} />
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="h-7 w-7 text-muted-foreground hover:text-rose-500"
                                    onClick={() => handleDeleteCompany(map.id)}
                                  >
                                    <Trash2 size={13} />
                                  </Button>
                                </div>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </>
                )}
              </ScrollArea>
            ) : (
              <ScrollArea className="h-[460px]">
                {filteredSupplierMappings.length === 0 ? (
                  <div className="py-16 text-center text-xs text-muted-foreground italic px-4">
                    {savedMappings.length === 0
                      ? 'No hay códigos de proveedor vinculados aún. Selecciona un producto y vincula su código DTE.'
                      : 'No hay coincidencias con tu búsqueda.'}
                  </div>
                ) : (
                  <>
                    {/* Tarjetas Móvil */}
                    <div className="md:hidden divide-y divide-border/60">
                      {filteredSupplierMappings.map((map) => {
                        const prodName =
                          inventoryBySku[String(map.internalSku || '').trim().toUpperCase()]?.name || 'Producto';
                        const supName = supplierMetaMap[map.supplierCode]?.supplierName;
                        return (
                          <div key={map.id} className="p-3.5 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 font-mono text-[10px] font-black">
                                {map.supplierCode}
                              </Badge>
                              <div className="flex items-center gap-1">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 text-muted-foreground hover:text-amber-500"
                                  onClick={() => startEditSupplier(map)}
                                >
                                  <Edit3 size={13} />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 text-muted-foreground hover:text-rose-500"
                                  onClick={() => handleDeleteSupplier(map.supplierCode)}
                                >
                                  <Trash2 size={13} />
                                </Button>
                              </div>
                            </div>
                            <p className="text-xs font-bold text-foreground">{prodName}</p>
                            <p className="text-[11px] text-muted-foreground">
                              SKU Interno: <strong className="font-mono text-foreground">{map.internalSku}</strong>
                              {supName ? ` · Prov: ${supName}` : ''}
                            </p>
                          </div>
                        );
                      })}
                    </div>

                    {/* Tabla Escritorio */}
                    <div className="hidden md:block">
                      <Table>
                        <TableHeader className="bg-muted/40 sticky top-0 z-10">
                          <TableRow>
                            <TableHead className="px-4 text-[10px] font-black uppercase">SKU Interno</TableHead>
                            <TableHead className="text-[10px] font-black uppercase">Producto</TableHead>
                            <TableHead className="text-[10px] font-black uppercase">Código Proveedor</TableHead>
                            <TableHead className="text-[10px] font-black uppercase">Proveedor</TableHead>
                            <TableHead className="w-20 text-right px-4"></TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {filteredSupplierMappings.map((map) => {
                            const prodName =
                              inventoryBySku[String(map.internalSku || '').trim().toUpperCase()]?.name || 'Desconocido';
                            const supName = supplierMetaMap[map.supplierCode]?.supplierName || '—';
                            return (
                              <TableRow key={map.id} className="hover:bg-muted/30">
                                <TableCell className="px-4 py-3 font-mono font-bold text-xs">{map.internalSku}</TableCell>
                                <TableCell className="text-xs font-semibold text-foreground">{prodName}</TableCell>
                                <TableCell>
                                  <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 font-mono font-black text-[10px]">
                                    {map.supplierCode}
                                  </Badge>
                                </TableCell>
                                <TableCell className="text-xs text-muted-foreground">{supName}</TableCell>
                                <TableCell className="px-4 text-right">
                                  <div className="inline-flex items-center gap-1">
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon"
                                      className="h-7 w-7 text-muted-foreground hover:text-amber-500"
                                      onClick={() => startEditSupplier(map)}
                                    >
                                      <Edit3 size={13} />
                                    </Button>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon"
                                      className="h-7 w-7 text-muted-foreground hover:text-rose-500"
                                      onClick={() => handleDeleteSupplier(map.supplierCode)}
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
                    </div>
                  </>
                )}
              </ScrollArea>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
