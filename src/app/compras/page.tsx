'use client';

import React, { useState, useEffect, Suspense } from 'react';
import dynamic from 'next/dynamic';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import PurchasesTab from './components/PurchasesTab';
import type { PurchaseOrderRecord } from './components/OrdersTab';
import type { FormalPurchaseOrder } from '@/lib/procurement-flow';
import { Truck, Loader2 } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { ModeToggle } from '@/components/mode-toggle';
import { ModuleManualButton } from '@/components/ModuleManualButton';
import { useTenantPlan } from '@/contexts/TenantPlanContext';

const ProcurementHubTab = dynamic(() => import('./components/ProcurementHubTab'), {
  ssr: false,
  loading: () => (
    <div className="py-16 flex items-center justify-center gap-2 text-xs text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin text-teal-500" /> Cargando Circuito Oficial de Pedidos y OC...
    </div>
  ),
});

const OrdersTab = dynamic(() => import('./components/OrdersTab'), {
  ssr: false,
  loading: () => (
    <div className="py-16 flex items-center justify-center gap-2 text-xs text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin text-indigo-500" /> Cargando Órdenes de Compra...
    </div>
  ),
});

const UnifiedMailHub = dynamic(() => import('@/components/shared/UnifiedMailHub'), {
  ssr: false,
  loading: () => (
    <div className="py-16 flex items-center justify-center gap-2 text-xs text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin text-indigo-500" /> Cargando Bandeja DTE...
    </div>
  ),
});

const FiscalSpecialDocsTab = dynamic(() => import('./components/FiscalSpecialDocsTab'), {
  ssr: false,
  loading: () => (
    <div className="py-16 flex items-center justify-center gap-2 text-xs text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin text-amber-500" /> Cargando DTE Especiales...
    </div>
  ),
});

const SupplierEvaluationPanel = dynamic(() => import('./components/SupplierEvaluationPanel'), {
  ssr: false,
  loading: () => (
    <div className="py-16 flex items-center justify-center gap-2 text-xs text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin text-indigo-500" /> Cargando Evaluación de Proveedores...
    </div>
  ),
});

function ComprasContent() {
  const searchParams = useSearchParams();
  const { isTabVisible } = useTenantPlan();
  const showOrdenes = isTabVisible('compras_ordenes');
  const showRegistro = isTabVisible('compras_registro');
  const showBandeja = isTabVisible('compras_bandeja_dte');

  const queryTab = searchParams.get('tab');
  const firstAllowedTab = showOrdenes
    ? 'circuito'
    : showRegistro
    ? 'registro'
    : showBandeja
    ? 'gmail'
    : 'especiales';
  const [activeTab, setActiveTab] = useState(queryTab || firstAllowedTab);
  const [pendingImportedDte, setPendingImportedDte] = useState<any | null>(null);
  const [pendingPurchaseOrder, setPendingPurchaseOrder] = useState<PurchaseOrderRecord | null>(null);
  const [pendingFormalPo, setPendingFormalPo] = useState<FormalPurchaseOrder | null>(null);

  useEffect(() => {
    if (queryTab) {
      setActiveTab(queryTab === 'ordenes' ? 'circuito' : queryTab);
    }
  }, [queryTab]);

  useEffect(() => {
    const allowedMap: Record<string, boolean> = {
      circuito: showOrdenes,
      registro: showRegistro,
      gmail: showBandeja,
      especiales: true,
      evaluacion: true,
    };
    if (!allowedMap[activeTab]) {
      setActiveTab(firstAllowedTab);
    }
  }, [activeTab, showOrdenes, showRegistro, showBandeja, firstAllowedTab]);

  const handleImportDteFromGmail = (dte: any) => {
    setPendingImportedDte(dte);
    setActiveTab('registro');
  };

  const handleReceiveOrderToPurchase = (order: PurchaseOrderRecord) => {
    setPendingPurchaseOrder(order);
    setActiveTab('registro');
  };

  const handleReceiveFormalPoToPurchase = (po: FormalPurchaseOrder) => {
    setPendingFormalPo(po);
    setActiveTab('registro');
  };

  return (
    <div className="flex-1 w-full space-y-3 p-3 md:p-5 animate-in fade-in duration-200">
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-3 w-full">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-2.5 border-b border-slate-200 dark:border-white/10">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-500/10 border border-indigo-500/20 rounded-xl text-indigo-600 dark:text-indigo-400 shadow-sm">
              <Truck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg md:text-xl font-black tracking-tight text-foreground leading-none">Abastecimiento</h2>
              <p className="text-[11px] text-muted-foreground font-medium mt-0.5">
                Ingreso de facturas DTE, órdenes a proveedores y recepción electrónica.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <TabsList className="bg-muted/50 dark:bg-white/5 border border-border dark:border-white/10 p-1 h-9 rounded-xl gap-1">
              {showOrdenes && (
                <TabsTrigger
                  value="circuito"
                  className="rounded-lg px-3.5 py-1.5 font-bold text-xs data-[state=active]:bg-teal-600 data-[state=active]:text-white transition-all"
                >
                  Circuito Pedidos & OC
                </TabsTrigger>
              )}
              {showRegistro && (
                <TabsTrigger
                  value="registro"
                  className="rounded-lg px-3.5 py-1.5 font-bold text-xs data-[state=active]:bg-indigo-600 data-[state=active]:text-white transition-all"
                >
                  Recepción / Compra
                </TabsTrigger>
              )}
              {showBandeja && (
                <TabsTrigger
                  value="gmail"
                  className="rounded-lg px-3.5 py-1.5 font-bold text-xs data-[state=active]:bg-indigo-600 data-[state=active]:text-white transition-all"
                >
                  Bandeja DTE
                </TabsTrigger>
              )}
              <TabsTrigger
                value="especiales"
                className="rounded-lg px-3.5 py-1.5 font-bold text-xs data-[state=active]:bg-amber-600 data-[state=active]:text-white transition-all"
              >
                Otros DTE (FSE / Ret.)
              </TabsTrigger>
              <TabsTrigger
                value="evaluacion"
                className="rounded-lg px-3.5 py-1.5 font-bold text-xs data-[state=active]:bg-indigo-600 data-[state=active]:text-white transition-all"
              >
                Evaluación Proveedores
              </TabsTrigger>
            </TabsList>
            <ModuleManualButton moduleKey="compras" />
            <ModeToggle />
          </div>
        </div>

        {showOrdenes && (
          <TabsContent value="circuito" className="m-0 outline-none w-full">
            <ProcurementHubTab
              onReceiveFormalPo={handleReceiveFormalPoToPurchase}
              onSwitchTab={(tab) => setActiveTab(tab)}
            />
          </TabsContent>
        )}
        {showRegistro && (
          <TabsContent value="registro" className="m-0 outline-none w-full">
            <PurchasesTab
              initialImportedDte={pendingImportedDte}
              onConsumeImportedDte={() => setPendingImportedDte(null)}
              initialPurchaseOrder={pendingPurchaseOrder}
              onConsumePurchaseOrder={() => setPendingPurchaseOrder(null)}
              initialFormalPo={pendingFormalPo}
              onConsumeFormalPo={() => setPendingFormalPo(null)}
            />
          </TabsContent>
        )}
        {showOrdenes && (
          <TabsContent value="ordenes" className="m-0 outline-none w-full">
            <OrdersTab
              onReceiveToPurchase={handleReceiveOrderToPurchase}
              onImportDteToPurchase={handleImportDteFromGmail}
            />
          </TabsContent>
        )}
        {showBandeja && (
          <TabsContent value="gmail" className="m-0 p-0 outline-none w-full">
            <UnifiedMailHub context="compras" onImportDteToPurchase={handleImportDteFromGmail} />
          </TabsContent>
        )}
        <TabsContent value="especiales" className="m-0 outline-none w-full">
          <FiscalSpecialDocsTab />
        </TabsContent>
        <TabsContent value="evaluacion" className="m-0 outline-none w-full">
          <SupplierEvaluationPanel />
        </TabsContent>
      </Tabs>
    </div>
  );
}

export default function ComprasPage() {
  return (
    <Suspense fallback={<div className="p-8 flex justify-center"><Loader2 className="animate-spin text-indigo-500" /></div>}>
      <ComprasContent />
    </Suspense>
  );
}
