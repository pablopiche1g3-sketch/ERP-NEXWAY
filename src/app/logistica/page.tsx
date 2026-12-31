'use client';

import React, { useState, useEffect, useMemo, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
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
import { Package, Factory, Scissors, ArrowLeftRight, BarChart3, Warehouse, Gift, Shield, ClipboardList, FileJson, TrendingDown, ChevronDown, SlidersHorizontal } from 'lucide-react';
import { ModeToggle } from '@/components/mode-toggle';
import { ModuleManualButton } from '@/components/ModuleManualButton';

type LogisticsTabId = 'inventario' | 'bodegas' | 'fraccionamiento' | 'produccion' | 'traslados' | 'kardex-valued' | 'hoja-pedido' | 'descargos-dte' | 'analisis-stock';

const LOGISTICS_TABS: Array<{ id: LogisticsTabId; label: string }> = [
  { id: 'inventario', label: 'Inventario & Catálogo' },
  { id: 'bodegas', label: 'Bodegas, Sucursales y Cajas' },
  { id: 'fraccionamiento', label: 'Fraccionamiento & Envasado' },
  { id: 'produccion', label: 'Producción & Fórmulas' },
  { id: 'traslados', label: 'Traslados entre Bodegas' },
  { id: 'kardex-valued', label: 'Kardex' },
  { id: 'hoja-pedido', label: 'Hoja de Pedido (Bodega)' },
  { id: 'descargos-dte', label: 'Descargos DTE Externos' },
  { id: 'analisis-stock', label: 'Análisis y Rotación' },
];

function LogisticaContent() {
  const searchParams = useSearchParams();
  const { role, isAdmin, permissions } = useUser();
  const { isTabVisible, isSubTabVisible, companyVisibility } = useTenantPlan();

  const isProductionEnabled = Boolean(companyVisibility?.tabs?.produccion === true);

  const canTab = (tabId: string) => {
    if (tabId === 'produccion') {
      return isProductionEnabled && (isAdmin || hasTabPermission(role, 'logistica', 'produccion', permissions));
    }
    return tabId === 'hoja-pedido' || tabId === 'descargos-dte' || tabId === 'analisis-stock'
      ? isTabVisible(tabId) && (isAdmin || hasTabPermission(role, 'logistica', 'inventario', permissions))
      : isTabVisible(tabId) && (isAdmin || hasTabPermission(role, 'logistica', tabId, permissions));
  };

  const canSeeCostsAndPrices = isAdmin || hasTabPermission(role, 'logistica', 'ver_costos_precios', permissions);
  const canApproveAdjustments = isAdmin || hasTabPermission(role, 'logistica', 'aprobar_ajustes', permissions);

  const allowedTabs = useMemo(
    () => LOGISTICS_TABS.filter((t) => canTab(t.id)),
    [role, isAdmin, permissions, isTabVisible, isProductionEnabled]
  );

  const tabNum = (id: LogisticsTabId) => {
    const idx = allowedTabs.findIndex((t) => t.id === id);
    return idx >= 0 ? `${idx + 1}. ` : '';
  };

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
    <div className="flex-1 space-y-5 p-3 sm:p-5 md:p-7 animate-in fade-in duration-300">
      <div className="exec-glass-shell rounded-3xl p-4 sm:px-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-indigo-500/15 border border-indigo-400/30 rounded-2xl text-indigo-600 dark:text-indigo-300 shadow-sm">
            <Package className="h-6 w-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-2xl font-black tracking-tight text-foreground">
                {isProductionEnabled ? 'Logística & Producción' : 'Logística e Inventario'}
              </h2>
              {!isAdmin && !canSeeCostsAndPrices && (
                <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-[10px] font-black gap-1">
                  <Shield size={11} /> Modo Operativo de Bodega (Costos Protegidos)
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground font-medium">
              {canSeeCostsAndPrices
                ? isProductionEnabled
                  ? 'Control de existencias por bodega, fraccionamiento de galones, fórmulas, traslados y Kardex valorizado.'
                  : 'Control de existencias por bodega, fraccionamiento y envasado, traslados, Kardex valorizado y análisis de rotación.'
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
        <div className="exec-glass-shell rounded-3xl p-8 text-center space-y-2">
          <Shield className="h-8 w-8 mx-auto text-muted-foreground/50" />
          <p className="text-sm font-black text-foreground">Sin pestañas asignadas en Logística</p>
          <p className="text-xs text-muted-foreground">
            Solicita a un administrador habilitar tus pestañas de bodega en Gerencia → Control de Usuarios.
          </p>
        </div>
      ) : (
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-5 w-full">
          {(() => {
            const SECONDARY_IDS: LogisticsTabId[] = ['bodegas', 'fraccionamiento', 'produccion', 'descargos-dte', 'analisis-stock'];
            const visibleSecondary = allowedTabs.filter((t) => SECONDARY_IDS.includes(t.id));
            const activeSecondary = visibleSecondary.find((t) => t.id === activeTab);

            return (
              <div className="flex flex-wrap items-center gap-2">
                <TabsList className="exec-glass-card p-1.5 h-auto rounded-full flex flex-wrap w-fit max-w-full justify-start gap-1">
                  {canTab('inventario') && (
                    <TabsTrigger
                      value="inventario"
                      className="rounded-full px-4 py-1.5 font-bold text-xs text-muted-foreground hover:text-foreground data-[state=active]:bg-indigo-600 data-[state=active]:text-white data-[state=active]:shadow-sm transition-all flex items-center gap-1.5"
                    >
                      <Package size={14} /> Inventario & Catálogo
                    </TabsTrigger>
                  )}
                  {canTab('hoja-pedido') && (
                    <TabsTrigger
                      value="hoja-pedido"
                      className="rounded-full px-4 py-1.5 font-bold text-xs text-muted-foreground hover:text-foreground data-[state=active]:bg-teal-600 data-[state=active]:text-white data-[state=active]:shadow-sm transition-all flex items-center gap-1.5"
                    >
                      <ClipboardList size={14} /> Hoja de Pedido
                    </TabsTrigger>
                  )}
                  {canTab('traslados') && (
                    <TabsTrigger
                      value="traslados"
                      className="rounded-full px-4 py-1.5 font-bold text-xs text-muted-foreground hover:text-foreground data-[state=active]:bg-indigo-600 data-[state=active]:text-white data-[state=active]:shadow-sm transition-all flex items-center gap-1.5"
                    >
                      <ArrowLeftRight size={14} /> Traslados
                    </TabsTrigger>
                  )}
                  {canTab('kardex-valued') && (
                    <TabsTrigger
                      value="kardex-valued"
                      className="rounded-full px-4 py-1.5 font-bold text-xs text-muted-foreground hover:text-foreground data-[state=active]:bg-indigo-600 data-[state=active]:text-white data-[state=active]:shadow-sm transition-all flex items-center gap-1.5"
                    >
                      <BarChart3 size={14} /> {canSeeCostsAndPrices ? 'Kardex Valorizado' : 'Kardex'}
                    </TabsTrigger>
                  )}
                </TabsList>

                {visibleSecondary.length > 0 && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        type="button"
                        size="sm"
                        variant={activeSecondary ? 'default' : 'outline'}
                        className={`h-9 rounded-full px-4 text-xs font-bold gap-1.5 shadow-sm ${
                          activeSecondary ? 'bg-indigo-600 hover:bg-indigo-700 text-white' : 'exec-glass-card'
                        }`}
                      >
                        <SlidersHorizontal size={13} />
                        {activeSecondary ? activeSecondary.label : `Más herramientas (${visibleSecondary.length})`}
                        <ChevronDown size={13} />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="w-64 rounded-xl p-1.5">
                      <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">
                        Herramientas y Configuración de Bodega
                      </DropdownMenuLabel>
                      <DropdownMenuSeparator />
                      {canTab('bodegas') && (
                        <DropdownMenuItem onClick={() => setActiveTab('bodegas')} className="gap-2 text-xs font-semibold cursor-pointer rounded-lg">
                          <Warehouse size={14} className="text-indigo-500" /> Bodegas, Sucursales y Cajas
                        </DropdownMenuItem>
                      )}
                      {canTab('fraccionamiento') && (
                        <DropdownMenuItem onClick={() => setActiveTab('fraccionamiento')} className="gap-2 text-xs font-semibold cursor-pointer rounded-lg">
                          <Scissors size={14} className="text-violet-500" /> Fraccionamiento & Envasado
                        </DropdownMenuItem>
                      )}
                      {canTab('produccion') && (
                        <DropdownMenuItem onClick={() => setActiveTab('produccion')} className="gap-2 text-xs font-semibold cursor-pointer rounded-lg">
                          <Factory size={14} className="text-emerald-500" /> Producción & Fórmulas
                        </DropdownMenuItem>
                      )}
                      {canTab('descargos-dte') && (
                        <DropdownMenuItem onClick={() => setActiveTab('descargos-dte')} className="gap-2 text-xs font-semibold cursor-pointer rounded-lg">
                          <FileJson size={14} className="text-amber-500" /> Descargos DTE Externos
                        </DropdownMenuItem>
                      )}
                      {canTab('analisis-stock') && (
                        <DropdownMenuItem onClick={() => setActiveTab('analisis-stock')} className="gap-2 text-xs font-semibold cursor-pointer rounded-lg">
                          <TrendingDown size={14} className="text-sky-500" /> Análisis y Rotación
                        </DropdownMenuItem>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </div>
            );
          })()}

          {canTab('inventario') && (
            <TabsContent value="inventario" className="space-y-4 outline-none">
              <div className="exec-glass-card flex flex-wrap items-center gap-1.5 p-1.5 rounded-full w-fit">
                <Button
                  type="button"
                  size="sm"
                  variant={invSubView === 'catalogo' ? 'default' : 'ghost'}
                  onClick={() => setInvSubView('catalogo')}
                  className="rounded-full text-xs h-8 font-bold gap-1.5"
                >
                  <Package size={14} /> Inventario y Catálogo
                </Button>
                {canSeeCostsAndPrices && isSubTabVisible('logistica_combos') && (
                  <Button
                    type="button"
                    size="sm"
                    variant={invSubView === 'combos' ? 'default' : 'ghost'}
                    onClick={() => setInvSubView('combos')}
                    className="rounded-full text-xs h-8 font-bold gap-1.5"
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
