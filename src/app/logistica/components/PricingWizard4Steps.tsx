'use client';

import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  DollarSign,
  Loader2,
  Percent,
  Search,
  Sparkles,
  Tag,
  TrendingUp,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { supabase } from '@/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { logAuditEvent } from '@/lib/audit-trail';

interface PricingWizard4StepsProps {
  products: any[];
  onPricesUpdated: () => Promise<void> | void;
  operatorEmail?: string;
}

type FilterMode = 'NO_PRICE' | 'LOW_MARGIN' | 'ALL';
type RoundingMode = 'EXACT' | 'WHOLE' | 'HALF' | '95';

const QUICK_MARGINS = [20, 25, 30, 35, 40, 50];

function applyCommercialRounding(raw: number, mode: RoundingMode): number {
  if (!(raw > 0) || !isFinite(raw)) return 0;
  if (mode === 'EXACT') return Number(raw.toFixed(2));
  if (mode === 'WHOLE') return Math.ceil(raw);
  if (mode === 'HALF') return Number((Math.ceil(raw * 2) / 2).toFixed(2));
  // '.95' commercial psychological pricing
  const base = Math.floor(raw);
  const candidate = base + 0.95;
  return Number((candidate >= raw ? candidate : base + 1.95).toFixed(2));
}

export default function PricingWizard4Steps({
  products,
  onPricesUpdated,
  operatorEmail,
}: PricingWizard4StepsProps) {
  const { toast } = useToast();

  // Paso 1: filtro y selección
  const [filterMode, setFilterMode] = useState<FilterMode>('NO_PRICE');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSkus, setSelectedSkus] = useState<string[]>([]);

  // Paso 2: margen o PVP directo
  const [pricingMode, setPricingMode] = useState<'MARGIN' | 'DIRECT'>('MARGIN');
  const [marginPct, setMarginPct] = useState<number>(35);
  const [includeIvaOnCost, setIncludeIvaOnCost] = useState<boolean>(true);
  const [directPriceInput, setDirectPriceInput] = useState<string>('');
  const [manualCostOverride, setManualCostOverride] = useState<string>('');

  // Paso 3: redondeo
  const [roundingMode, setRoundingMode] = useState<RoundingMode>('HALF');

  // Paso 4: publicación
  const [saving, setSaving] = useState(false);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (products || [])
      .filter((p) => {
        if (!p?.sku) return false;
        const price = Number(p.price || 0);
        const cost = Number(p.cost || 0);
        if (filterMode === 'NO_PRICE' && price > 0.01) return false;
        if (filterMode === 'LOW_MARGIN') {
          if (price <= 0) return true;
          if (cost <= 0) return false;
          const m = ((price - cost) / cost) * 100;
          if (m >= 15) return false;
        }
        if (!q) return true;
        return (
          String(p.sku).toLowerCase().includes(q) ||
          String(p.name || '').toLowerCase().includes(q) ||
          String(p.category || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 60);
  }, [products, filterMode, searchQuery]);

  const noPriceCount = useMemo(
    () => (products || []).filter((p) => p?.sku && Number(p.price || 0) <= 0.01).length,
    [products]
  );

  const selectedProducts = useMemo(
    () => (products || []).filter((p) => selectedSkus.includes(p.sku)),
    [products, selectedSkus]
  );

  const toggleSku = (sku: string) => {
    setSelectedSkus((prev) =>
      prev.includes(sku) ? prev.filter((s) => s !== sku) : [...prev, sku]
    );
  };

  const previewRows = useMemo(() => {
    return selectedProducts.map((p) => {
      const baseCost =
        selectedProducts.length === 1 && manualCostOverride.trim() !== '' && !isNaN(parseFloat(manualCostOverride))
          ? Math.max(0, parseFloat(manualCostOverride))
          : Number(p.cost || 0);
      const effectiveCost = includeIvaOnCost ? baseCost * 1.13 : baseCost;
      const currentPvp = Number(p.price || 0);

      let newPvp = currentPvp;
      if (pricingMode === 'DIRECT') {
        const directNum = parseFloat(directPriceInput);
        if (!isNaN(directNum) && directNum > 0) {
          newPvp = applyCommercialRounding(directNum, roundingMode);
        }
      } else {
        const raw = effectiveCost > 0 ? effectiveCost * (1 + marginPct / 100) : currentPvp;
        newPvp = applyCommercialRounding(raw, roundingMode);
      }

      const profitUnit = Number((newPvp - effectiveCost).toFixed(2));
      const realMarginPct = effectiveCost > 0 ? Number(((profitUnit / effectiveCost) * 100).toFixed(1)) : 0;

      return {
        sku: p.sku,
        name: p.name || p.sku,
        baseCost: Number(baseCost.toFixed(2)),
        effectiveCost: Number(effectiveCost.toFixed(2)),
        currentPvp: Number(currentPvp.toFixed(2)),
        newPvp: Number(newPvp.toFixed(2)),
        profitUnit,
        realMarginPct,
      };
    });
  }, [selectedProducts, manualCostOverride, includeIvaOnCost, pricingMode, directPriceInput, marginPct, roundingMode]);

  const handlePublishPrices = async () => {
    const validRows = previewRows.filter((r) => r.newPvp > 0);
    if (validRows.length === 0) {
      toast({
        variant: 'destructive',
        title: 'Sin precios válidos',
        description: 'Selecciona al menos 1 producto con costo o ingresa un PVP directo mayor a $0.',
      });
      return;
    }

    setSaving(true);
    try {
      let updatedCount = 0;
      for (const row of validRows) {
        const payload: Record<string, any> = { price: row.newPvp };
        if (selectedProducts.length === 1 && manualCostOverride.trim() !== '' && row.baseCost > 0) {
          payload.cost = row.baseCost;
        }
        const { error } = await supabase
          .from('inventory')
          .update(payload)
          .eq('sku', row.sku);
        if (!error) updatedCount++;
      }

      await logAuditEvent({
        module: 'INVENTARIO',
        action: 'ACTUALIZAR_PRECIOS_4_PASOS',
        entity: `${updatedCount} producto(s)`,
        summary: `Publicó PVP en ${updatedCount} producto(s) (${validRows.slice(0, 3).map((r) => `${r.sku}: $${r.newPvp.toFixed(2)}`).join(', ')}${validRows.length > 3 ? '...' : ''}).`,
        userEmail: operatorEmail,
        severity: 'INFO',
      });

      toast({
        title: `✅ ${updatedCount} Precio(s) Publicados en POS`,
        description: 'Los precios al público ya están activos para Facturación.',
      });
      setSelectedSkus([]);
      setDirectPriceInput('');
      setManualCostOverride('');
      await onPricesUpdated();
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error al publicar precios',
        description: err?.message || 'No se pudieron actualizar los precios.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-4 gap-4 items-stretch">
        {/* PASO 1 · SELECCIONAR PRODUCTOS */}
        <Card className="border-border/70 bg-card rounded-2xl shadow-sm flex flex-col overflow-hidden">
          <CardHeader className="p-3.5 border-b border-border/60 bg-indigo-500/5">
            <CardTitle className="text-xs font-black text-indigo-600 dark:text-indigo-400 uppercase tracking-wide">
              Paso 1 · Elegir Productos
            </CardTitle>
            <CardDescription className="text-[11px]">
              Filtra los que están sin PVP o busca uno o varios productos para fijar su precio.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-3 flex-1 flex flex-col gap-2.5">
            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={() => setFilterMode('NO_PRICE')}
                className={`py-1.5 px-1.5 rounded-lg text-[10px] font-bold border transition-all ${
                  filterMode === 'NO_PRICE'
                    ? 'bg-rose-600 text-white border-rose-600'
                    : 'bg-background border-border text-muted-foreground hover:text-foreground'
                }`}
              >
                Sin PVP ({noPriceCount})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('LOW_MARGIN')}
                className={`py-1.5 px-1.5 rounded-lg text-[10px] font-bold border transition-all ${
                  filterMode === 'LOW_MARGIN'
                    ? 'bg-amber-500 text-slate-950 border-amber-500'
                    : 'bg-background border-border text-muted-foreground hover:text-foreground'
                }`}
              >
                Margen &lt; 15%
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('ALL')}
                className={`py-1.5 px-1.5 rounded-lg text-[10px] font-bold border transition-all ${
                  filterMode === 'ALL'
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-background border-border text-muted-foreground hover:text-foreground'
                }`}
              >
                Todos
              </button>
            </div>

            <div className="relative">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar SKU, nombre o categoría..."
                className="pl-8 h-8 text-xs rounded-xl"
              />
            </div>

            <div className="flex items-center justify-between text-[10px] text-muted-foreground px-0.5">
              <span>{selectedSkus.length} seleccionado(s)</span>
              {filteredProducts.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setSelectedSkus(
                      selectedSkus.length === filteredProducts.length
                        ? []
                        : filteredProducts.map((p) => p.sku)
                    )
                  }
                  className="font-bold text-indigo-500 hover:underline"
                >
                  {selectedSkus.length === filteredProducts.length ? 'Limpiar' : 'Marcar visibles'}
                </button>
              )}
            </div>

            <ScrollArea className="h-[300px] pr-1">
              <div className="space-y-1.5">
                {filteredProducts.length === 0 ? (
                  <p className="py-12 text-center text-xs text-muted-foreground">
                    {filterMode === 'NO_PRICE'
                      ? '✓ Todos tus productos ya tienen Precio al Público.'
                      : 'Sin productos para este filtro.'}
                  </p>
                ) : (
                  filteredProducts.map((p) => {
                    const isSel = selectedSkus.includes(p.sku);
                    return (
                      <button
                        key={p.sku}
                        type="button"
                        onClick={() => toggleSku(p.sku)}
                        className={`w-full text-left p-2.5 rounded-xl border transition-all ${
                          isSel
                            ? 'border-indigo-500 bg-indigo-500/15 ring-1 ring-indigo-500/30'
                            : 'border-border/60 bg-background/60 hover:bg-muted/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold truncate">{p.name}</span>
                          <Badge
                            variant="outline"
                            className={`text-[9.5px] font-mono shrink-0 ${
                              Number(p.price || 0) <= 0
                                ? 'border-rose-500/40 text-rose-500'
                                : 'border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            PVP ${Number(p.price || 0).toFixed(2)}
                          </Badge>
                        </div>
                        <div className="text-[10px] font-mono text-muted-foreground flex justify-between mt-0.5">
                          <span>{p.sku}</span>
                          <span>Costo: ${Number(p.cost || 0).toFixed(2)}</span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </ScrollArea>
          </CardContent>
        </Card>

        {/* PASO 2 · COSTO Y MARGEN */}
        <Card className="border-border/70 bg-card rounded-2xl shadow-sm flex flex-col overflow-hidden">
          <CardHeader className="p-3.5 border-b border-border/60 bg-blue-500/5">
            <CardTitle className="text-xs font-black text-blue-600 dark:text-blue-400 uppercase tracking-wide">
              Paso 2 · Margen o Precio Directo
            </CardTitle>
            <CardDescription className="text-[11px]">
              Elige un porcentaje de ganancia rápido o escribe el PVP exacto al público.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-3.5 flex-1 flex flex-col gap-3">
            <div className="bg-muted/60 p-1 rounded-full grid grid-cols-2 gap-1 border border-border">
              <button
                type="button"
                onClick={() => setPricingMode('MARGIN')}
                className={`py-1.5 rounded-full text-xs font-bold transition-all ${
                  pricingMode === 'MARGIN' ? 'bg-indigo-600 text-white shadow-sm' : 'text-muted-foreground'
                }`}
              >
                Por Margen (%)
              </button>
              <button
                type="button"
                onClick={() => setPricingMode('DIRECT')}
                className={`py-1.5 rounded-full text-xs font-bold transition-all ${
                  pricingMode === 'DIRECT' ? 'bg-indigo-600 text-white shadow-sm' : 'text-muted-foreground'
                }`}
              >
                PVP Directo ($)
              </button>
            </div>

            {pricingMode === 'MARGIN' ? (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">Margen Rápido (%)</Label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {QUICK_MARGINS.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setMarginPct(m)}
                        className={`py-2 rounded-xl border text-xs font-black transition-all ${
                          marginPct === m
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                            : 'bg-background border-border hover:border-indigo-400'
                        }`}
                      >
                        +{m}%
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">Margen Personalizado (%)</Label>
                  <div className="relative">
                    <Percent size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      type="number"
                      step="1"
                      min="1"
                      value={marginPct}
                      onChange={(e) => setMarginPct(Math.max(0, parseFloat(e.target.value) || 0))}
                      className="pl-8 h-9 text-xs font-mono font-black rounded-xl"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 p-2.5 rounded-xl bg-muted/40 border border-border/60 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeIvaOnCost}
                    onChange={(e) => setIncludeIvaOnCost(e.target.checked)}
                    className="rounded accent-indigo-600"
                  />
                  <span>
                    <strong className="block text-[11px]">Calcular sobre Costo + IVA (13%)</strong>
                    <span className="text-[10px] text-muted-foreground">Recomendado para PVP final con IVA incluido</span>
                  </span>
                </label>
              </div>
            ) : (
              <div className="space-y-2">
                <Label className="text-[10px] font-bold uppercase text-muted-foreground">Precio Final al Público ($)</Label>
                <div className="relative">
                  <DollarSign size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-emerald-500" />
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={directPriceInput}
                    onChange={(e) => setDirectPriceInput(e.target.value)}
                    placeholder="Ej. 14.50"
                    className="pl-8 h-10 text-base font-mono font-black text-emerald-600 dark:text-emerald-400 rounded-xl"
                  />
                </div>
                <p className="text-[10px] text-muted-foreground">
                  Se aplicará este precio público exacto a los {selectedSkus.length || 0} producto(s) seleccionados.
                </p>
              </div>
            )}

            {selectedProducts.length === 1 && (
              <div className="space-y-1 pt-2 border-t border-border/60">
                <Label className="text-[10px] font-bold uppercase text-muted-foreground">
                  Ajustar Costo Base de {selectedProducts[0].sku} (opc.)
                </Label>
                <Input
                  type="number"
                  step="0.01"
                  value={manualCostOverride}
                  onChange={(e) => setManualCostOverride(e.target.value)}
                  placeholder={`Actual: $${Number(selectedProducts[0].cost || 0).toFixed(2)}`}
                  className="h-8 text-xs font-mono rounded-xl"
                />
              </div>
            )}
          </CardContent>
        </Card>

        {/* PASO 3 · REDONDEO Y VISTA PREVIA */}
        <Card className="border-border/70 bg-card rounded-2xl shadow-sm flex flex-col overflow-hidden">
          <CardHeader className="p-3.5 border-b border-border/60 bg-violet-500/5">
            <CardTitle className="text-xs font-black text-violet-600 dark:text-violet-400 uppercase tracking-wide">
              Paso 3 · Redondeo y Simulación
            </CardTitle>
            <CardDescription className="text-[11px]">
              Ajusta el redondeo comercial y verifica tu ganancia neta antes de guardar.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-3 flex-1 flex flex-col gap-3">
            <div className="grid grid-cols-4 gap-1">
              {(
                [
                  { id: 'EXACT', label: 'Exacto' },
                  { id: 'HALF', label: '.50 / .00' },
                  { id: 'WHOLE', label: 'Entero' },
                  { id: '95', label: '.95' },
                ] as { id: RoundingMode; label: string }[]
              ).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRoundingMode(r.id)}
                  className={`py-1.5 rounded-lg border text-[10px] font-bold transition-all ${
                    roundingMode === r.id
                      ? 'bg-violet-600 text-white border-violet-600'
                      : 'bg-background border-border text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>

            <ScrollArea className="h-[290px] pr-1">
              {previewRows.length === 0 ? (
                <div className="py-16 text-center text-xs text-muted-foreground">
                  <Tag size={26} className="mx-auto opacity-30 mb-2" />
                  Marca productos en el <strong>Paso 1</strong> para simular sus precios aquí.
                </div>
              ) : (
                <div className="space-y-2">
                  {previewRows.map((row) => (
                    <div key={row.sku} className="p-2.5 rounded-xl bg-muted/30 border border-border/60 text-xs space-y-1">
                      <div className="font-bold truncate">{row.name}</div>
                      <div className="flex items-center justify-between font-mono text-[10.5px]">
                        <span className="text-muted-foreground">
                          Costo: ${row.effectiveCost.toFixed(2)}
                        </span>
                        <span className="text-emerald-600 dark:text-emerald-400 font-black text-xs">
                          PVP: ${row.newPvp.toFixed(2)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                        <span>Antes: ${row.currentPvp.toFixed(2)}</span>
                        <span className={row.profitUnit > 0 ? 'text-indigo-500 font-bold' : 'text-rose-500 font-bold'}>
                          Ganancia: ${row.profitUnit.toFixed(2)} ({row.realMarginPct}%)
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </ScrollArea>
          </CardContent>
        </Card>

        {/* PASO 4 · PUBLICAR EN POS */}
        <Card className="border-border/70 bg-card rounded-2xl shadow-sm flex flex-col overflow-hidden">
          <CardHeader className="p-3.5 border-b border-border/60 bg-emerald-500/5">
            <CardTitle className="text-xs font-black text-emerald-600 dark:text-emerald-400 uppercase tracking-wide">
              Paso 4 · Publicar en POS
            </CardTitle>
            <CardDescription className="text-[11px]">
              Confirma el lote y los precios estarán disponibles al instante en Facturación.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-4 flex-1 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 space-y-2">
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">Productos listos:</span>
                  <strong className="font-mono">{previewRows.filter((r) => r.newPvp > 0).length}</strong>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">Regla aplicada:</span>
                  <strong className="font-mono">
                    {pricingMode === 'MARGIN' ? `+${marginPct}% (${includeIvaOnCost ? 'c/IVA' : 's/IVA'})` : 'PVP Directo'}
                  </strong>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">Redondeo:</span>
                  <strong className="font-mono">{roundingMode}</strong>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-muted/30 border border-border/60 text-[11px] text-muted-foreground space-y-1">
                <p className="font-bold text-foreground flex items-center gap-1.5">
                  <Sparkles size={13} className="text-indigo-500" /> Tip rápido
                </p>
                <p>
                  También puedes asignar el <strong>PVP al Público</strong> directamente en la tabla de{' '}
                  <strong>Compras → Registro de Compra</strong> al ingresar la factura del proveedor.
                </p>
              </div>
            </div>

            <Button
              type="button"
              onClick={handlePublishPrices}
              disabled={saving || previewRows.filter((r) => r.newPvp > 0).length === 0}
              className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs gap-1.5 shadow-md shadow-emerald-600/20"
            >
              {saving ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
              Publicar {previewRows.filter((r) => r.newPvp > 0).length || ''} Precio(s) en POS
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
