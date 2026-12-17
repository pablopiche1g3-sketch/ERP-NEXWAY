'use client';

import React, { useEffect, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { useTenantPlan } from '@/contexts/TenantPlanContext';
import {
  CompanyVisibilityConfig,
  OptionalModuleKey,
  OptionalSubTabKey,
  OptionalTabKey,
  VISIBILITY_TREE,
  applyInventoryOnlyPreset,
  applySingleStorePreset,
  saveCompanyVisibilityToSupabase,
} from '@/lib/company-visibility';
import {
  Store,
  Building2,
  Sliders,
  Lock,
  Save,
  Loader2,
  CheckCircle2,
  Package,
  ChevronDown,
  ChevronRight,
  Layers,
} from 'lucide-react';

export default function ModuleVisibilitySettingsCard() {
  const { toast } = useToast();
  const { companyVisibility, isModuleAllowedByPlanOnly, refreshVisibility } = useTenantPlan();
  const [draft, setDraft] = useState<CompanyVisibilityConfig>(companyVisibility);
  const [saving, setSaving] = useState(false);
  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>({
    billing: true,
    logistica: true,
  });

  useEffect(() => {
    setDraft(companyVisibility);
  }, [companyVisibility]);

  const toggleExpand = (modKey: string) => {
    setExpandedModules((prev) => ({ ...prev, [modKey]: !prev[modKey] }));
  };

  const handleToggleSingleStore = (enabled: boolean) => {
    setDraft((prev) => applySingleStorePreset(prev, enabled));
  };

  const handleApplyInventoryOnly = () => {
    setDraft((prev) => applyInventoryOnlyPreset(prev));
    setExpandedModules((prev) => ({ ...prev, billing: false, logistica: true }));
  };

  const handleToggleModule = (key: OptionalModuleKey, checked: boolean) => {
    setDraft((prev) => ({
      ...prev,
      inventoryOnlyMode: key === 'billing' && checked ? false : prev.inventoryOnlyMode,
      modules: { ...prev.modules, [key]: checked },
    }));
  };

  const handleToggleTab = (key: OptionalTabKey, checked: boolean) => {
    setDraft((prev) => ({
      ...prev,
      ...(key === 'traslados' && checked ? { singleStoreMode: false } : {}),
      tabs: { ...prev.tabs, [key]: checked },
    }));
  };

  const handleToggleSubTab = (key: OptionalSubTabKey, checked: boolean) => {
    setDraft((prev) => ({
      ...prev,
      subtabs: { ...prev.subtabs, [key]: checked },
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await saveCompanyVisibilityToSupabase(draft);
      if (!res.ok) {
        toast({
          variant: 'destructive',
          title: 'Error al guardar visibilidad',
          description: res.error || 'Intenta nuevamente.',
        });
        return;
      }
      await refreshVisibility();
      toast({
        title: 'Visibilidad actualizada en tiempo real',
        description:
          draft.modules.billing === false
            ? 'Modo Solo Inventario activo: Facturación/POS oculto y Descargos DTE Externos disponible.'
            : draft.singleStoreMode
            ? 'Modo 1 Tienda activo: configuración aplicada.'
            : 'Módulos, pestañas y subpestañas guardados correctamente.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="border shadow-md rounded-2xl bg-card overflow-hidden">
      <CardHeader className="bg-slate-900 text-white p-6 dark:bg-slate-950">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base font-black uppercase tracking-tight">
              <Sliders className="text-emerald-400" size={20} />
              Control Granular Admin: Módulos, Pestañas y Subpestañas
            </CardTitle>
            <CardDescription className="text-slate-400 text-xs mt-1">
              Activa o desactiva módulos completos (incluido Facturación POS), pestañas y subpestañas según lo contratado por cada empresa.
            </CardDescription>
          </div>
          <Badge
            variant="outline"
            className={
              draft.modules.billing === false
                ? 'border-amber-400/50 bg-amber-500/15 text-amber-300 font-bold'
                : draft.singleStoreMode
                ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300 font-bold'
                : 'border-indigo-400/50 bg-indigo-500/15 text-indigo-300 font-bold'
            }
          >
            {draft.modules.billing === false
              ? 'Solo Inventario (DTE Externo)'
              : draft.singleStoreMode
              ? 'Modo 1 Tienda'
              : 'Modo Multi-Sucursal'}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="p-6 space-y-6">
        {/* Perfiles rápidos 1-clic */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={handleApplyInventoryOnly}
            className={`p-4 rounded-xl border text-left transition-all flex items-start gap-3 ${
              draft.modules.billing === false
                ? 'border-amber-500 bg-amber-500/10 ring-1 ring-amber-500/40'
                : 'border-border bg-muted/30 hover:bg-muted/60'
            }`}
          >
            <Package size={20} className={draft.modules.billing === false ? 'text-amber-500 shrink-0 mt-0.5' : 'text-muted-foreground shrink-0 mt-0.5'} />
            <div className="min-w-0">
              <div className="text-xs font-black uppercase tracking-wide text-foreground flex items-center gap-1.5">
                Solo Inventario (Sin POS)
                {draft.modules.billing === false && <CheckCircle2 size={14} className="text-amber-500" />}
              </div>
              <p className="text-[11px] text-muted-foreground mt-1 leading-relaxed">
                Oculta Facturación/POS y Traslados (1 sucursal). Deja activo Inventario + Descargos por JSON externo.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleToggleSingleStore(true)}
            className={`p-4 rounded-xl border text-left transition-all flex items-start gap-3 ${
              draft.singleStoreMode && draft.modules.billing !== false
                ? 'border-emerald-500 bg-emerald-500/10 ring-1 ring-emerald-500/40'
                : 'border-border bg-muted/30 hover:bg-muted/60'
            }`}
          >
            <Store size={20} className={draft.singleStoreMode && draft.modules.billing !== false ? 'text-emerald-500 shrink-0 mt-0.5' : 'text-muted-foreground shrink-0 mt-0.5'} />
            <div className="min-w-0">
              <div className="text-xs font-black uppercase tracking-wide text-foreground flex items-center gap-1.5">
                Modo 1 Tienda (Con POS)
                {draft.singleStoreMode && draft.modules.billing !== false && <CheckCircle2 size={14} className="text-emerald-500" />}
              </div>
              <p className="text-[11px] text-muted-foreground mt-1 leading-relaxed">
                Oculta Traslados y funciones multi-sucursal manteniendo la facturación POS activa.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setDraft((prev) => ({
                ...applySingleStorePreset(prev, false),
                modules: { ...prev.modules, billing: true },
              }));
            }}
            className={`p-4 rounded-xl border text-left transition-all flex items-start gap-3 ${
              !draft.singleStoreMode && draft.modules.billing !== false
                ? 'border-indigo-500 bg-indigo-500/10 ring-1 ring-indigo-500/40'
                : 'border-border bg-muted/30 hover:bg-muted/60'
            }`}
          >
            <Building2 size={20} className={!draft.singleStoreMode && draft.modules.billing !== false ? 'text-indigo-500 shrink-0 mt-0.5' : 'text-muted-foreground shrink-0 mt-0.5'} />
            <div className="min-w-0">
              <div className="text-xs font-black uppercase tracking-wide text-foreground flex items-center gap-1.5">
                Multi-Sucursal Completo
                {!draft.singleStoreMode && draft.modules.billing !== false && <CheckCircle2 size={14} className="text-indigo-500" />}
              </div>
              <p className="text-[11px] text-muted-foreground mt-1 leading-relaxed">
                Muestra todos los módulos, traslados entre bodegas y monitoreo multi-tienda.
              </p>
            </div>
          </button>
        </div>

        {/* Árbol interactivo de 3 niveles: Módulo -> Pestaña -> Subpestaña */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-[11px] font-black uppercase tracking-widest text-muted-foreground flex items-center gap-1.5">
              <Layers size={13} /> Árbol de Visibilidad (Módulo → Pestaña → Subpestaña)
            </h4>
            <span className="text-[10px] text-muted-foreground">Gerencia e Inicio permanecen siempre visibles</span>
          </div>

          <div className="space-y-2.5">
            {VISIBILITY_TREE.map((mod) => {
              const allowedByPlan = isModuleAllowedByPlanOnly(mod.key);
              const modChecked = allowedByPlan && draft.modules[mod.key] !== false;
              const isExpanded = Boolean(expandedModules[mod.key]);
              const hasTabs = mod.tabs.length > 0;
              const activeTabsCount = mod.tabs.filter((t) =>
                t.key === 'traslados'
                  ? !draft.singleStoreMode && draft.tabs.traslados !== false
                  : draft.tabs[t.key] !== false
              ).length;

              return (
                <div
                  key={mod.key}
                  className={`rounded-xl border overflow-hidden transition-all ${
                    !allowedByPlan
                      ? 'border-border/50 bg-muted/20 opacity-60'
                      : modChecked
                      ? 'border-border bg-card'
                      : 'border-dashed border-border bg-muted/30'
                  }`}
                >
                  {/* Nivel 1: Módulo */}
                  <div className="p-3.5 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => hasTabs && toggleExpand(mod.key)}
                      className={`flex items-center gap-2.5 text-left min-w-0 flex-1 ${hasTabs ? 'cursor-pointer' : 'cursor-default'}`}
                    >
                      {hasTabs ? (
                        isExpanded ? (
                          <ChevronDown size={15} className="text-muted-foreground shrink-0" />
                        ) : (
                          <ChevronRight size={15} className="text-muted-foreground shrink-0" />
                        )
                      ) : (
                        <span className="w-[15px] shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-black text-foreground flex flex-wrap items-center gap-1.5">
                          <span>{mod.label}</span>
                          {!allowedByPlan && (
                            <Badge variant="outline" className="text-[9px] h-4 px-1.5 gap-0.5">
                              <Lock size={9} /> Plan
                            </Badge>
                          )}
                          {hasTabs && (
                            <Badge variant="secondary" className="text-[9px] h-4 px-1.5 font-mono">
                              {activeTabsCount}/{mod.tabs.length} pestañas
                            </Badge>
                          )}
                        </div>
                        <p className="text-[10.5px] text-muted-foreground truncate mt-0.5">{mod.desc}</p>
                      </div>
                    </button>

                    <Switch
                      checked={modChecked}
                      disabled={!allowedByPlan}
                      onCheckedChange={(val) => handleToggleModule(mod.key, val)}
                    />
                  </div>

                  {/* Nivel 2: Pestañas + Nivel 3: Subpestañas */}
                  {hasTabs && isExpanded && (
                    <div className="border-t border-border/70 bg-muted/20 px-4 py-3 space-y-2">
                      {mod.tabs.map((tab) => {
                        const tabChecked =
                          modChecked &&
                          (tab.key === 'traslados'
                            ? !draft.singleStoreMode && draft.tabs.traslados !== false
                            : draft.tabs[tab.key] !== false);
                        return (
                          <div
                            key={tab.key}
                            className={`rounded-lg border p-2.5 ${
                              tabChecked ? 'border-border bg-background' : 'border-dashed border-border/70 bg-muted/30 opacity-80'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-3">
                              <div className="min-w-0">
                                <div className="text-[11.5px] font-bold text-foreground">{tab.label}</div>
                                <p className="text-[10px] text-muted-foreground">{tab.desc}</p>
                              </div>
                              <Switch
                                checked={tabChecked}
                                disabled={!modChecked}
                                onCheckedChange={(val) => handleToggleTab(tab.key, val)}
                              />
                            </div>

                            {tab.subtabs && tab.subtabs.length > 0 && (
                              <div className="mt-2.5 pt-2 border-t border-border/50 pl-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {tab.subtabs.map((sub) => {
                                  const subChecked = tabChecked && draft.subtabs[sub.key] !== false;
                                  return (
                                    <div
                                      key={sub.key}
                                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-muted/40 border border-border/60"
                                    >
                                      <div className="min-w-0">
                                        <div className="text-[10.5px] font-bold text-foreground truncate">
                                          ↳ {sub.label}
                                        </div>
                                        <p className="text-[9.5px] text-muted-foreground truncate">{sub.desc}</p>
                                      </div>
                                      <Switch
                                        checked={subChecked}
                                        disabled={!tabChecked}
                                        onCheckedChange={(val) => handleToggleSubTab(sub.key, val)}
                                      />
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <Button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="w-full h-11 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-md"
        >
          {saving ? (
            <>
              <Loader2 size={16} className="mr-2 animate-spin" />
              Guardando configuración...
            </>
          ) : (
            <>
              <Save size={16} className="mr-2" />
              Guardar Módulos, Pestañas y Subpestañas
            </>
          )}
        </Button>
      </CardContent>
    </Card>
  );
}
