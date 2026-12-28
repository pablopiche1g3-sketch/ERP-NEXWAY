'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import CustomersTab from './components/CustomersTab';
import CustomerCreditRegistryTab from './components/CustomerCreditRegistryTab';
import SuppliersTab from './components/SuppliersTab';
import { Building2, CreditCard, Loader2, Truck, Users } from 'lucide-react';
import { ModeToggle } from '@/components/mode-toggle';

function DirectorioContent() {
  const searchParams = useSearchParams();
  const queryTab = searchParams?.get('tab');
  const queryCustomerId = searchParams?.get('customerId');
  const [activeTab, setActiveTab] = useState(queryTab || 'clientes');
  const [creditCustomerId, setCreditCustomerId] = useState<string | null>(queryCustomerId || null);

  useEffect(() => {
    const paramTab = searchParams?.get('tab');
    const paramCust = searchParams?.get('customerId');
    if (paramTab) {
      setActiveTab(paramTab);
    }
    if (paramCust) {
      setCreditCustomerId(paramCust);
    }
  }, [searchParams]);

  const handleOpenCreditForCustomer = (customerId: string) => {
    setCreditCustomerId(customerId);
    setActiveTab('credito');
  };

  return (
    <div className="flex-1 space-y-5 p-3 sm:p-5 md:p-7 animate-in fade-in duration-300">
      <div className="exec-glass-shell rounded-3xl p-4 sm:px-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-indigo-500/15 border border-indigo-400/30 rounded-2xl text-indigo-600 dark:text-indigo-300 shadow-sm">
            <Building2 className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-2xl font-black tracking-tight text-foreground">Directorio Comercial</h2>
            <p className="text-xs text-muted-foreground font-medium">
              Cartera de clientes contribuyentes/consumidores, registro de expedientes de crédito y catálogo de proveedores.
            </p>
          </div>
        </div>
        <ModeToggle />
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6 w-full">
        <TabsList className="exec-glass-card p-1.5 h-auto rounded-full flex flex-wrap w-fit max-w-full justify-start gap-1">
          <TabsTrigger
            value="clientes"
            className="rounded-full px-4 py-1.5 font-bold text-xs text-muted-foreground hover:text-foreground data-[state=active]:bg-indigo-600 data-[state=active]:text-white data-[state=active]:shadow-sm transition-all flex items-center gap-1.5"
          >
            <Users size={13} /> Registro de Cliente
          </TabsTrigger>
          <TabsTrigger
            value="credito"
            className="rounded-full px-4 py-1.5 font-bold text-xs text-muted-foreground hover:text-foreground data-[state=active]:bg-emerald-600 data-[state=active]:text-white data-[state=active]:shadow-sm transition-all flex items-center gap-1.5"
          >
            <CreditCard size={13} /> Registro de Crédito
          </TabsTrigger>
          <TabsTrigger
            value="proveedores"
            className="rounded-full px-4 py-1.5 font-bold text-xs text-muted-foreground hover:text-foreground data-[state=active]:bg-indigo-600 data-[state=active]:text-white data-[state=active]:shadow-sm transition-all flex items-center gap-1.5"
          >
            <Truck size={13} /> Proveedores
          </TabsTrigger>
        </TabsList>

        <TabsContent value="clientes" className="outline-none">
          <CustomersTab onManageCredit={handleOpenCreditForCustomer} />
        </TabsContent>
        <TabsContent value="credito" className="outline-none">
          <CustomerCreditRegistryTab
            initialCustomerId={creditCustomerId}
            onConsumeInitialCustomer={() => setCreditCustomerId(null)}
          />
        </TabsContent>
        <TabsContent value="proveedores" className="outline-none">
          <SuppliersTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}

export default function DirectorioPage() {
  return (
    <Suspense fallback={<div className="p-8 flex justify-center"><Loader2 className="animate-spin text-indigo-500" /></div>}>
      <DirectorioContent />
    </Suspense>
  );
}
