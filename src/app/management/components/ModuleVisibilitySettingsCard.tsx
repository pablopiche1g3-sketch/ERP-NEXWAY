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
  OptionalTabKey,
  applySingleStorePreset,
  saveCompanyVisibilityToSupabase,
} from '@/lib/company-visibility';
import { Store, Building2, Sliders, Lock, Save, Loader2, CheckCircle2 } from 'lucide-react';

const MODULE_OPTIONS: Array<{ key: OptionalModuleKey; label: string; desc: string }> = [
  { key: 'directorio', label: 'Directorio Comercial', desc: 'Clientes, proveedores y expedientes' },
  { key: 'logistica', label: 'Logística de Stock', desc: 'Inventario, bodegas, producción y traslados' },
  { key: 'compras', label: 'Abastecimiento y Compras', desc: 'Registro de compras, órdenes y correo DTE' },
  { key: 'finanzas', label: 'Finanzas y Créditos', desc: 'CXC, CXP, Quedan, bancos y nómina' },
  { key: 'institutional', label: 'Ventas Institucionales', desc: 'Licitaciones y proyectos gubernamentales' },
  { key: 'crm', label: 'CRM Comercial', desc: 'Agenda, embudo, retención y mapa de rutas' },
  { key: 'accounting', label: 'Contabilidad', desc: 'Libro diario, balance y centro fiscal MH' },
];

const TAB_OPTIONS: Array<{ key: OptionalTabKey; module: string; label: string; desc: string }> = [
  { key: 'traslados', module: 'Logística', label: 'Traslados entre Bodegas', desc: 'Ocultar si solo operas 1 tienda' },
  { key: 'bodegas', module: 'Logística', label: 'Bodegas, Sucursales y Cajas', desc: 'Gestión multi-bodega y estaciones' },
  { key: 'fraccionamiento', module: 'Logística', label: 'Fraccionamiento y Envasado', desc: 'División de galones y envases' },
  { key: 'produccion', module: 'Logística', label: 'Producción y Fórmulas BOM', desc: 'Recetas y manufactura interna' },
  { key: 'kardex_valued', module: 'Logística', label: 'Kardex Valorizado FIFO', desc: 'Control valorizado de existencias' },
  { key: 'quedan', module: 'Finanzas', label: 'Gestión de Quedan', desc: 'Programación de cobros/pagos con Quedan' },
  { key: 'bancos', module: 'Finanzas', label: 'Bancos y Pagos TXT', desc: 'Conciliación bancaria y lotes TXT' },
  { key: 'nomina', module: 'Finanzas', label: 'Nómina, Bonos y Anticipos', desc: 'Planilla salarial e ISR' },
  { key: 'rutas_moto', module: 'CRM', label: 'Mapa de Rutas / Motociclistas', desc: 'Rutas GPS de vendedores y entregas' },
  { key: 'promociones_ia', module: 'CRM', label: 'Promociones IA', desc: 'Campañas automáticas desde Word/Excel' },
];

export default function ModuleVisibilitySettingsCard() {
  const { toast } = useToast();
  const { companyVisibility, isModuleAllowedByPlanOnly, refreshVisibility } = useTenantPlan();
  const [draft, setDraft] = useState<CompanyVisibilityConfig>(companyVisibility);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(companyVisibility);
  }, [companyVisibility]);

  const handleToggleSingleStore = (enabled: boolean) => {
    setDraft((prev) => applySingleStorePreset(prev, enabled));
  };

  const handleToggleModule = (key: OptionalModuleKey, checked: boolean) => {
    setDraft((prev) => ({
      ...prev,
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
        title: 'Módulos y pestañas actualizados',
        description: draft.singleStoreMode
          ? 'Modo 1 Tienda activo: se ocultaron traslados y controles multi-sucursal.'
          : 'La visibilidad de módulos y pestañas se aplicó en tiempo real.',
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
              Modo de Operación, Módulos y Pestañas Visibles
            </CardTitle>
            <CardDescription className="text-slate-400 text-xs mt-1">
              Oculta módulos o pestañas que tu empresa no utiliza (por ejemplo, si solo operas una tienda y no necesitas traslados).
            </CardDescription>
          </div>
          <Badge
            variant="outline"
            className={
              draft.singleStoreMode
                ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300 font-bold'
                : 'border-indigo-400/50 bg-indigo-500/15 text-indigo-300 font-bold'
            }
          >
            {draft.singleStoreMode ? 'Modo 1 Tienda' : 'Modo Multi-Sucursal'}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="p-6 space-y-6">
        {/* Selector rápido de perfil de operación */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => handleToggleSingleStore(true)}
            className={`p-4 rounded-xl border text-left transition-all flex items-start gap-3 ${
              draft.singleStoreMode
                ? 'border-emerald-500 bg-emerald-500/10 ring-1 ring-emerald-500/40'
                : 'border-border bg-muted/30 hover:bg-muted/60'
            }`}
          >
            <Store size={20} className={draft.singleStoreMode ? 'text-emerald-500 shrink-0 mt-0.5' : 'text-muted-foreground shrink-0 mt-0.5'} />
            <div className="min-w-0">
              <div className="text-xs font-black uppercase tracking-wide text-foreground flex items-center gap-1.5">
                Modo 1 Tienda (Sucursal Única)
                {draft.singleStoreMode && <CheckCircle2 size={14} className="text-emerald-500" />}
              </div>
              <p className="text-[11px] text-muted-foreground mt-1 leading-relaxed">
                Oculta automáticamente Traslados entre Bodegas, selector de sucursal en el menú y alertas multi-tienda del BMS.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleToggleSingleStore(false)}
            className={`p-4 rounded-xl border text-left transition-all flex items-start gap-3 ${
              !draft.singleStoreMode
                ? 'border-indigo-500 bg-indigo-500/10 ring-1 ring-indigo-500/40'
                : 'border-border bg-muted/30 hover:bg-muted/60'
            }`}
          >
            <Building2 size={20} className={!draft.singleStoreMode ? 'text-indigo-500 shrink-0 mt-0.5' : 'text-muted-foreground shrink-0 mt-0.5'} />
            <div className="min-w-0">
              <div className="text-xs font-black uppercase tracking-wide text-foreground flex items-center gap-1.5">
                Modo Multi-Sucursal Completo
                {!draft.singleStoreMode && <CheckCircle2 size={14} className="text-indigo-500" />}
              </div>
              <p className="text-[11px] text-muted-foreground mt-1 leading-relaxed">
                Muestra selector de sucursales, traslados entre bodegas y monitoreo multi-tienda en todo el ERP.
              </p>
            </div>
          </button>
        </div>

        {/* Módulos del menú lateral */}
        <div className="space-y-3">
          <h4 className="text-[11px] font-black uppercase tracking-widest text-muted-foreground">
            Módulos Visibles en el Menú (Facturación y Gerencia siempre activos)
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {MODULE_OPTIONS.map((mod) => {
              const allowedByPlan = isModuleAllowedByPlanOnly(mod.key);
              const checked = allowedByPlan && draft.modules[mod.key] !== false;
              return (
                <div
                  key={mod.key}
                  className={`flex items-center justify-between gap-3 p-3 rounded-xl border ${
                    !allowedByPlan
                      ? 'border-border/50 bg-muted/20 opacity-60'
                      : checked
                      ? 'border-border bg-card'
                      : 'border-dashed border-border bg-muted/30'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-foreground flex items-center gap-1.5">
                      {mod.label}
                      {!allowedByPlan && (
                        <Badge variant="outline" className="text-[9px] h-4 px-1.5 gap-0.5">
                          <Lock size={9} /> Plan
                        </Badge>
                      )}
                    </div>
                    <p className="text-[10px] text-muted-foreground truncate">{mod.desc}</p>
                  </div>
                  <Switch
                    checked={checked}
                    disabled={!allowedByPlan}
                    onCheckedChange={(val) => handleToggleModule(mod.key, val)}
                  />
                </div>
              );
            })}
          </div>
        </div>

        {/* Pestañas internas opcionales */}
        <div className="space-y-3">
          <h4 className="text-[11px] font-black uppercase tracking-widest text-muted-foreground">
            Pestañas Opcionales por Área
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {TAB_OPTIONS.map((tab) => {
              const checked =
                tab.key === 'traslados'
                  ? !draft.singleStoreMode && draft.tabs.traslados !== false
                  : draft.tabs[tab.key] !== false;
              return (
                <div
                  key={tab.key}
                  className={`flex items-center justify-between gap-3 p-3 rounded-xl border ${
                    checked ? 'border-border bg-card' : 'border-dashed border-border bg-muted/30'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-foreground flex items-center gap-1.5">
                      <Badge variant="secondary" className="text-[9px] h-4 px-1.5 font-bold">
                        {tab.module}
                      </Badge>
                      <span className="truncate">{tab.label}</span>
                    </div>
                    <p className="text-[10px] text-muted-foreground truncate mt-0.5">{tab.desc}</p>
                  </div>
                  <Switch
                    checked={checked}
                    onCheckedChange={(val) => handleToggleTab(tab.key, val)}
                  />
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
          {saving ? <Loader2 size={16} className="animate-spin mr-2" /> : <Save size={16} className="mr-2" />}
          Guardar Visibilidad de Módulos y Pestañas
        </Button>
      </CardContent>
    </Card>
  );
}
