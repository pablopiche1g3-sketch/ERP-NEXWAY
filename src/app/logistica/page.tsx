'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import InventoryTab from './components/InventoryTab';
import ProductCombosTab from './components/ProductCombosTab';
import WarehousesAndRegistersTab from './components/WarehousesAndRegistersTab';
import TransfersTab from './components/TransfersTab';
import KardexValuedTab from './components/KardexValuedTab';
import ProductionTab from './components/ProductionTab';
import FractionAndDischargesTab from './components/FractionAndDischargesTab';
import { Package, Factory, Scissors, ArrowLeftRight, BarChart3, Warehouse, Gift } from 'lucide-react';
import { ModeToggle } from '@/components/mode-toggle';

function LogisticaContent() {
  const searchParams = useSearchParams();
  const initialTab = searchParams?.get('tab') || 'inventario';
  const [activeTab, setActiveTab] = useState(initialTab);
  const [invSubView, setInvSubView] = useState<'catalogo' | 'combos'>('catalogo');

  useEffect(() => {
    const paramTab = searchParams?.get('tab');
    if (paramTab) {
      setActiveTab(paramTab === 'kardex' ? 'kardex-valued' : paramTab);
    }
  }, [searchParams]);

  return (
    <div className="flex-1 space-y-5 p-4 md:p-8 pt-6 animate-in fade-in duration-300">
      <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-white/10">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-indigo-500/10 border border-indigo-500/20 rounded-xl text-indigo-600 dark:text-indigo-400 shadow-sm">
            <Package className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-2xl font-black tracking-tight text-foreground">Logística & Producción</h2>
            <p className="text-xs text-muted-foreground font-medium">
              Control de existencias por bodega, fraccionamiento de galones, fórmulas BOM, traslados y Kardex valorizado.
            </p>
          </div>
        </div>
        <ModeToggle />
      </div>
      
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-5 w-full">
        <TabsList className="bg-muted/50 dark:bg-white/5 border border-border dark:border-white/10 p-1 h-auto rounded-[22px] flex flex-wrap w-fit max-w-full justify-start gap-1">
          <TabsTrigger 
            value="inventario" 
            className="rounded-full px-4 py-1.5 font-bold text-xs text-muted-foreground hover:text-foreground data-[state=active]:bg-indigo-600 data-[state=active]:text-white data-[state=active]:shadow-sm transition-all flex items-center gap-1.5"
          >
            <Package size={14} /> 1. Inventario & Catálogo
          </TabsTrigger>
          <TabsTrigger 
            value="bodegas" 
            className="rounded-full px-4 py-1.5 font-bold text-xs text-muted-foreground hover:text-foreground data-[state=active]:bg-indigo-600 data-[state=active]:text-white data-[state=active]:shadow-sm transition-all flex items-center gap-1.5"
          >
            <Warehouse size={14} /> 2. Bodegas, Sucursales y Cajas
          </TabsTrigger>
          <TabsTrigger 
            value="fraccionamiento" 
            className="rounded-full px-4 py-1.5 font-bold text-xs text-muted-foreground hover:text-foreground data-[state=active]:bg-indigo-600 data-[state=active]:text-white data-[state=active]:shadow-sm transition-all flex items-center gap-1.5"
          >
            <Scissors size={14} /> 3. Fraccionamiento & Envasado
          </TabsTrigger>
          <TabsTrigger 
            value="produccion" 
            className="rounded-full px-4 py-1.5 font-bold text-xs text-muted-foreground hover:text-foreground data-[state=active]:bg-indigo-600 data-[state=active]:text-white data-[state=active]:shadow-sm transition-all flex items-center gap-1.5"
          >
            <Factory size={14} /> 4. Producción & Fórmulas
          </TabsTrigger>
          <TabsTrigger 
            value="traslados" 
            className="rounded-full px-4 py-1.5 font-bold text-xs text-muted-foreground hover:text-foreground data-[state=active]:bg-indigo-600 data-[state=active]:text-white data-[state=active]:shadow-sm transition-all flex items-center gap-1.5"
          >
            <ArrowLeftRight size={14} /> 5. Traslados entre Bodegas
          </TabsTrigger>
          <TabsTrigger 
            value="kardex-valued" 
            className="rounded-full px-4 py-1.5 font-bold text-xs text-muted-foreground hover:text-foreground data-[state=active]:bg-indigo-600 data-[state=active]:text-white data-[state=active]:shadow-sm transition-all flex items-center gap-1.5"
          >
            <BarChart3 size={14} /> 6. Kardex Valorizado FIFO
          </TabsTrigger>
        </TabsList>
        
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
            <Button
              type="button"
              size="sm"
              variant={invSubView === 'combos' ? 'default' : 'ghost'}
              onClick={() => setInvSubView('combos')}
              className="rounded-xl text-xs h-8 font-bold gap-1.5"
            >
              <Gift size={14} /> Complementos / Kits
            </Button>
          </div>
          {invSubView === 'catalogo' ? <InventoryTab /> : <ProductCombosTab />}
        </TabsContent>
        <TabsContent value="bodegas" className="outline-none">
          <WarehousesAndRegistersTab />
        </TabsContent>
        <TabsContent value="fraccionamiento" className="outline-none">
          <FractionAndDischargesTab />
        </TabsContent>
        <TabsContent value="produccion" className="outline-none">
          <ProductionTab />
        </TabsContent>
        <TabsContent value="traslados" className="outline-none">
          <TransfersTab />
        </TabsContent>
        <TabsContent value="kardex-valued" className="outline-none">
          <KardexValuedTab />
        </TabsContent>
      </Tabs>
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
