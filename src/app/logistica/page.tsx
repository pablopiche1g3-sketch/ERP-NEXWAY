'use client';

import React, { useState, useEffect, useMemo, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import InventoryTab from './components/InventoryTab';
import ProductCombosTab from './components/ProductCombosTab';
import WarehousesAndRegistersTab from './components/WarehousesAndRegistersTab';
import TransfersTab from './components/TransfersTab';
import KardexValuedTab from './components/KardexValuedTab';
import ProductionTab from './components/ProductionTab';
import FractionAndDischargesTab from './components/FractionAndDischargesTab';
import ExternalSaleDteTab from './components/ExternalSaleDteTab';
import InventoryInsightsTab from './components/InventoryInsightsTab';
import ProcurementRequisitionSheet from '@/components/ProcurementRequisitionSheet';
import { useUser, hasTabPermission } from '@/supabase/use-user';
import { useTenantPlan } from '@/contexts/TenantPlanContext';
import { Package, Factory, Scissors, ArrowLeftRight, BarChart3, Warehouse, Gift, Shield, ClipboardList, FileJson, TrendingDown } from 'lucide-react';
import { ModeToggle } from '@/components/mode-toggle';
import { ModuleManualButton } from '@/components/ModuleManualButton';

type LogisticsTabId = 'inventario' | 'bodegas' | 'fraccionamiento' | 'produccion' | 'traslados' | 'kardex-valued' | 'hoja-pedido' | 'descargos-dte' | 'analisis-stock';

const LOGISTICS_TABS: Array<{ id: LogisticsTabId; label: string }> = [
  { id: 'inventario', label: '1. Inventario & Catálogo' },
  { id: 'bodegas', label: '2. Bodegas, Sucursales y Cajas' },
  { id: 'fraccionamiento', label: '3. Fraccionamiento & Envasado' },
  { id: 'produccion', label: '4. Producción & Fórmulas' },
  { id: 'traslados', label: '5. Traslados entre Bodegas' },
  { id: 'kardex-valued', label: '6. Kardex' },
  { id: 'hoja-pedido', label: '7. Hoja de Pedido (Bodega)' },
  { id: 'descargos-dte', label: '8. Descargos DTE Externos' },
  { id: 'analisis-stock', label: '9. Análisis y Rotación' },
];

function LogisticaContent() {
  const searchParams = useSearchParams();
  const { role, isAdmin, permissions } = useUser();
  const { isTabVisible, isSubTabVisible } = useTenantPlan();

  const canTab = (tabId: string) =>
    tabId === 'hoja-pedido' || tabId === 'descargos-dte' || tabId === 'analisis-stock'
      ? isTabVisible(tabId) && (isAdmin || hasTabPermission(role, 'logistica', 'inventario', permissions))
      : isTabVisible(tabId) && (isAdmin || hasTabPermission(role, 'logistica', tabId, permissions));

  const canSeeCostsAndPrices = isAdmin || hasTabPermission(role, 'logistica', 'ver_costos_precios', permissions);
  const canApproveAdjustments = isAdmin || hasTabPermission(role, 'logistica', 'aprobar_ajustes', permissions);

  const allowedTabs = useMemo(
    () => LOGISTICS_TABS.filter((t) => canTab(t.id)),
    [role, isAdmin, permissions, isTabVisible]
  );

  const initialTab = searchParams?.get('tab') || 'inventario';
  const [activeTab, setActiveTab] = useState<string>(initialTab);
  const [invSubView, setInvSubView] = useState<'catalogo' | 'combos'>('catalogo');

  useEffect(() => {
    const paramTab = searchParams?.get('tab');
    const normalized = paramTab === 'kardex' ? 'kardex-valued' : paramTab;
    if (normalized && allowedTabs.some((t) => t.id === normalized)) {
      setActiveTab(normalized);
      return;
    }
    if (allowedTabs.length > 0 && !allowedTabs.some((t) => t.id === activeTab)) {
      setActiveTab(allowedTabs[0].id);
    }
  }, [searchParams, allowedTabs, activeTab]);

  return (
    <div className="flex-1 space-y-5 p-4 md:p-8 pt-6 animate-in fade-in duration-300">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-white/10">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-indigo-500/10 border border-indigo-500/20 rounded-xl text-indigo-600 dark:text-indigo-400 shadow-sm">
            <Package className="h-6 w-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-2xl font-black tracking-tight text-foreground">Logística & Producción</h2>
              {!isAdmin && !canSeeCostsAndPrices && (
                <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-[10px] font-black gap-1">
                  <Shield size={11} /> Modo Operativo de Bodega (Costos Protegidos)
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground font-medium">
              {canSeeCostsAndPrices
                ? 'Control de existencias por bodega, fraccionamiento de galones, fórmulas BOM, traslados y Kardex valorizado.'
                : 'Control operativo de existencias por ubicación, fraccionamiento, traslados, picking y conteo físico ciego.'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <ModuleManualButton moduleKey="logistica" />
          <ModeToggle />
        </div>
      </div>

      {allowedTabs.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-8 text-center space-y-2">
          <Shield className="h-8 w-8 mx-auto text-muted-foreground/50" />
          <p className="text-sm font-black text-foreground">Sin pestañas asignadas en Logística</p>
          <p className="text-xs text-muted-foreground">
            Solicita a un administrador habilitar tus pestañas de bodega en Gerencia → Control de Usuarios.
          </p>
        </div>
      ) : (
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-5 w-full">
          <TabsList className="bg-muted/50 dark:bg-white/5 border border-border dark:border-white/10 p-1 h-auto rounded-[22px] flex flex-wrap w-fit max-w-full justify-start gap-1">
            {canTab('inventario') && (
              <TabsTrigger
                value="inventario"
                className="rounded-full px-4 py-1.5 font-bold text-xs text-muted-foreground hover:text-foreground data-[state=active]:bg-indigo-600 data-[state=active]:text-white data-[state=active]:shadow-sm transition-all flex items-center gap-1.5"
              >
                <Package size={14} /> 1. Inventario & Catálogo
              </TabsTrigger>
            )}
            {canTab('bodegas') && (
              <TabsTrigger
                value="bodegas"
                className="rounded-full px-4 py-1.5 font-bold text-xs text-muted-foreground hover:text-foreground data-[state=active]:bg-indigo-600 data-[state=active]:text-white data-[state=active]:shadow-sm transition-all flex items-center gap-1.5"
              >
                <Warehouse size={14} /> 2. Bodegas, Sucursales y Cajas
              </TabsTrigger>
            )}
            {canTab('fraccionamiento') && (
              <TabsTrigger
                value="fraccionamiento"
                className="rounded-full px-4 py-1.5 font-bold text-xs text-muted-foreground hover:text-foreground data-[state=active]:bg-indigo-600 data-[state=active]:text-white data-[state=active]:shadow-sm transition-all flex items-center gap-1.5"
              >
                <Scissors size={14} /> 3. Fraccionamiento & Envasado
              </TabsTrigger>
            )}
            {canTab('produccion') && (
              <TabsTrigger
                value="produccion"
                className="rounded-full px-4 py-1.5 font-bold text-xs text-muted-foreground hover:text-foreground data-[state=active]:bg-indigo-600 data-[state=active]:text-white data-[state=active]:shadow-sm transition-all flex items-center gap-1.5"
              >
                <Factory size={14} /> 4. Producción & Fórmulas
              </TabsTrigger>
            )}
            {canTab('traslados') && (
              <TabsTrigger
                value="traslados"
                className="rounded-full px-4 py-1.5 font-bold text-xs text-muted-foreground hover:text-foreground data-[state=active]:bg-indigo-600 data-[state=active]:text-white data-[state=active]:shadow-sm transition-all flex items-center gap-1.5"
              >
                <ArrowLeftRight size={14} /> 5. Traslados entre Bodegas
              </TabsTrigger>
            )}
            {canTab('kardex-valued') && (
              <TabsTrigger
                value="kardex-valued"
                className="rounded-full px-4 py-1.5 font-bold text-xs text-muted-foreground hover:text-foreground data-[state=active]:bg-indigo-600 data-[state=active]:text-white data-[state=active]:shadow-sm transition-all flex items-center gap-1.5"
              >
                <BarChart3 size={14} /> {canSeeCostsAndPrices ? '6. Kardex Valorizado FIFO' : '6. Kardex de Existencias'}
              </TabsTrigger>
            )}
            {canTab('hoja-pedido') && (
              <TabsTrigger
                value="hoja-pedido"
                className="rounded-full px-4 py-1.5 font-bold text-xs text-muted-foreground hover:text-foreground data-[state=active]:bg-teal-600 data-[state=active]:text-white data-[state=active]:shadow-sm transition-all flex items-center gap-1.5"
              >
                <ClipboardList size={14} /> 7. Hoja de Pedido (Bodega)
              </TabsTrigger>
            )}
            {canTab('descargos-dte') && (
              <TabsTrigger
                value="descargos-dte"
                className="rounded-full px-4 py-1.5 font-bold text-xs text-muted-foreground hover:text-foreground data-[state=active]:bg-amber-600 data-[state=active]:text-white data-[state=active]:shadow-sm transition-all flex items-center gap-1.5"
              >
                <FileJson size={14} /> 8. Descargos DTE Externos
              </TabsTrigger>
            )}
            {canTab('analisis-stock') && (
              <TabsTrigger
                value="analisis-stock"
                className="rounded-full px-4 py-1.5 font-bold text-xs text-muted-foreground hover:text-foreground data-[state=active]:bg-indigo-600 data-[state=active]:text-white data-[state=active]:shadow-sm transition-all flex items-center gap-1.5"
              >
                <TrendingDown size={14} /> 9. Análisis y Rotación
              </TabsTrigger>
            )}
          </TabsList>

          {canTab('inventario') && (
            <TabsContent value="inventario" className="space-y-4 outline-none">
              <div className="flex flex-wrap items-center gap-2 bg-card border border-border/70 p-1.5 rounded-2xl w-fit shadow-sm">
                <Button
                  type="button"
                  size="sm"
                  variant={invSubView === 'catalogo' ? 'default' : 'ghost'}
                  onClick={() => setInvSubView('catalogo')}
                  className="rounded-xl text-xs h-8 font-bold gap-1.5"
                >
                  <Package size={14} /> Inventario y Catálogo
                </Button>
                {canSeeCostsAndPrices && isSubTabVisible('logistica_combos') && (
                  <Button
                    type="button"
                    size="sm"
                    variant={invSubView === 'combos' ? 'default' : 'ghost'}
                    onClick={() => setInvSubView('combos')}
                    className="rounded-xl text-xs h-8 font-bold gap-1.5"
                  >
                    <Gift size={14} /> Complementos / Kits
                  </Button>
                )}
              </div>
              {invSubView === 'catalogo' || !canSeeCostsAndPrices || !isSubTabVisible('logistica_combos') ? (
                <InventoryTab
                  canViewCostsAndPrices={canSeeCostsAndPrices}
                  canApproveAdjustments={canApproveAdjustments}
                />
              ) : (
                <ProductCombosTab />
              )}
            </TabsContent>
          )}
          {canTab('bodegas') && (
            <TabsContent value="bodegas" className="outline-none">
              <WarehousesAndRegistersTab />
            </TabsContent>
          )}
          {canTab('fraccionamiento') && (
            <TabsContent value="fraccionamiento" className="outline-none">
              <FractionAndDischargesTab canViewCostsAndPrices={canSeeCostsAndPrices} />
            </TabsContent>
          )}
          {canTab('produccion') && (
            <TabsContent value="produccion" className="outline-none">
              <ProductionTab />
            </TabsContent>
          )}
          {canTab('traslados') && (
            <TabsContent value="traslados" className="outline-none">
              <TransfersTab />
            </TabsContent>
          )}
          {canTab('kardex-valued') && (
            <TabsContent value="kardex-valued" className="outline-none">
              <KardexValuedTab canViewCostsAndPrices={canSeeCostsAndPrices} />
            </TabsContent>
          )}
          {canTab('hoja-pedido') && (
            <TabsContent value="hoja-pedido" className="outline-none">
              <ProcurementRequisitionSheet originArea="BODEGA" />
            </TabsContent>
          )}
          {canTab('descargos-dte') && (
            <TabsContent value="descargos-dte" className="outline-none">
              <ExternalSaleDteTab />
            </TabsContent>
          )}
          {canTab('analisis-stock') && (
            <TabsContent value="analisis-stock" className="outline-none">
              <InventoryInsightsTab />
            </TabsContent>
          )}
        </Tabs>
      )}
    </div>
  );
}

export default function LogisticaPage() {
  return (
    <Suspense fallback={<div className="p-8 text-xs text-muted-foreground">Cargando Logística...</div>}>
      <LogisticaContent />
    </Suspense>
  );
}
