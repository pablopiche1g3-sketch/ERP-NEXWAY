'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import {
  Banknote,
  BarChart3,
  Calculator,
  Clock,
  Gift,
  Landmark,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ModeToggle } from '@/components/mode-toggle';
import { supabase } from '@/supabase/client';
import {
  HR_UPDATED_EVENT,
  SV_2026_LEGAL_PARAMS,
  loadUnifiedHrEmployees,
  type HrEmployeeRecord,
} from '@/lib/hr-sv-2026';
import EmployeesDirectoryTab from './components/EmployeesDirectoryTab';
import OrgAndBenefitsSvTab from './components/OrgAndBenefitsSvTab';
import AttendanceAndOvertimeTab from './components/AttendanceAndOvertimeTab';
import SeveranceCalculatorTab from './components/SeveranceCalculatorTab';
import HrExecutiveAnalyticsTab from './components/HrExecutiveAnalyticsTab';

const PayrollTab = dynamic(() => import('@/app/finanzas/components/PayrollTab'), {
  ssr: false,
  loading: () => (
    <div className="py-16 flex items-center justify-center gap-2 text-xs text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin text-indigo-500" /> Cargando Planilla SV 2026...
    </div>
  ),
});

const AdvancesTab = dynamic(() => import('@/app/finanzas/components/AdvancesTab'), {
  ssr: false,
  loading: () => (
    <div className="py-16 flex items-center justify-center gap-2 text-xs text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin text-amber-500" /> Cargando Anticipos y Préstamos...
    </div>
  ),
});

function RrhhContent() {
  const searchParams = useSearchParams();
  const queryTab = searchParams?.get('tab');
  const [activeTab, setActiveTab] = useState(queryTab || 'expedientes');

  const [loading, setLoading] = useState(true);
  const [employees, setEmployees] = useState<HrEmployeeRecord[]>([]);
  const [branches, setBranches] = useState<Array<{ id: string; name: string }>>([]);
  const [jobPositions, setJobPositions] = useState<string[]>([]);
  const [monthlySalesTotal, setMonthlySalesTotal] = useState<number>(0);

  useEffect(() => {
    if (queryTab) setActiveTab(queryTab);
  }, [queryTab]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const monthStart = new Date();
      monthStart.setDate(1);
      monthStart.setHours(0, 0, 0, 0);

      const [empList, brRes, posRow, salesRes] = await Promise.all([
        loadUnifiedHrEmployees(),
        supabase.from('branches').select('id, name').order('name'),
        supabase.from('system_config').select('value').eq('key', 'job_positions').maybeSingle(),
        supabase
          .from('sales')
          .select('total, status')
          .gte('created_at', monthStart.toISOString()),
      ]);

      setEmployees(empList);
      setBranches((brRes.data || []).map((b: any) => ({ id: b.id, name: b.name || 'Sucursal' })));

      const rawPositions = posRow.data?.value;
      const parsedPositions: string[] = Array.isArray(rawPositions)
        ? rawPositions
            .map((p: any) => (typeof p === 'string' ? p : p?.name || p?.title || ''))
            .filter(Boolean)
        : [];
      setJobPositions(Array.from(new Set(parsedPositions)));

      const validMonthlySales = (salesRes.data || [])
        .filter((s: any) => !String(s.status || '').toUpperCase().includes('ANUL'))
        .reduce((acc: number, s: any) => acc + (Number(s.total) || 0), 0);
      setMonthlySalesTotal(Number(validMonthlySales.toFixed(2)));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
    const onUpd = () => {
      void loadAll();
    };
    window.addEventListener(HR_UPDATED_EVENT, onUpd);
    window.addEventListener('nexway:global-refresh', onUpd);
    return () => {
      window.removeEventListener(HR_UPDATED_EVENT, onUpd);
      window.removeEventListener('nexway:global-refresh', onUpd);
    };
  }, [loadAll]);

  const activeCount = useMemo(
    () => employees.filter((e) => e.status === 'ACTIVO').length,
    [employees]
  );

  return (
    <div className="flex-1 w-full space-y-4 p-3 md:p-5 animate-in fade-in duration-200">
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4 w-full">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-border">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/25 rounded-xl text-emerald-600 dark:text-emerald-400 shadow-sm">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg md:text-xl font-black tracking-tight text-foreground leading-none">
                  Recursos Humanos y Planilla SV
                </h2>
                <Badge variant="outline" className="text-[10px] font-black border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                  MTPS / MH 2026 · Mín. ${SV_2026_LEGAL_PARAMS.minimumWages.COMERCIO_SERVICIOS.monthly.toFixed(2)}
                </Badge>
              </div>
              <p className="text-[11px] text-muted-foreground font-medium mt-1">
                Expediente 360°, Planilla SV (Decreto 10), Costo Patronal (ISSS/AFP/INCAF), Anticipos y Prestaciones (Decreto 669).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <TabsList className="bg-muted/50 border border-border p-1 h-auto rounded-xl flex flex-wrap gap-1">
              <TabsTrigger
                value="expedientes"
                className="rounded-lg px-3 py-1.5 font-bold text-xs gap-1.5 data-[state=active]:bg-indigo-600 data-[state=active]:text-white"
              >
                <Users size={13} /> Expedientes ({activeCount})
              </TabsTrigger>
              <TabsTrigger
                value="planilla"
                className="rounded-lg px-3 py-1.5 font-bold text-xs gap-1.5 data-[state=active]:bg-emerald-600 data-[state=active]:text-white"
              >
                <Banknote size={13} /> Planilla SV
              </TabsTrigger>
              <TabsTrigger
                value="anticipos"
                className="rounded-lg px-3 py-1.5 font-bold text-xs gap-1.5 data-[state=active]:bg-amber-600 data-[state=active]:text-white"
              >
                <Landmark size={13} /> Anticipos y Préstamos
              </TabsTrigger>
              <TabsTrigger
                value="prestaciones"
                className="rounded-lg px-3 py-1.5 font-bold text-xs gap-1.5 data-[state=active]:bg-violet-600 data-[state=active]:text-white"
              >
                <Gift size={13} /> Organigrama y Prestaciones
              </TabsTrigger>
              <TabsTrigger
                value="asistencia"
                className="rounded-lg px-3 py-1.5 font-bold text-xs gap-1.5 data-[state=active]:bg-teal-600 data-[state=active]:text-white"
              >
                <Clock size={13} /> Asistencia y Extras
              </TabsTrigger>
              <TabsTrigger
                value="liquidaciones"
                className="rounded-lg px-3 py-1.5 font-bold text-xs gap-1.5 data-[state=active]:bg-rose-600 data-[state=active]:text-white"
              >
                <Calculator size={13} /> Liquidaciones SV
              </TabsTrigger>
              <TabsTrigger
                value="ejecutivo"
                className="rounded-lg px-3 py-1.5 font-bold text-xs gap-1.5 data-[state=active]:bg-sky-600 data-[state=active]:text-white"
              >
                <BarChart3 size={13} /> Tablero Ejecutivo
              </TabsTrigger>
            </TabsList>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={loadAll}
              disabled={loading}
              className="h-9 rounded-xl text-xs font-bold gap-1.5"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Actualizar
            </Button>
            <ModeToggle />
          </div>
        </div>

        <TabsContent value="expedientes" className="m-0 outline-none">
          <EmployeesDirectoryTab
            employees={employees}
            branches={branches}
            jobPositions={jobPositions}
            loading={loading}
            onRefresh={loadAll}
          />
        </TabsContent>

        <TabsContent value="planilla" className="m-0 outline-none">
          <PayrollTab />
        </TabsContent>

        <TabsContent value="anticipos" className="m-0 outline-none">
          <AdvancesTab />
        </TabsContent>

        <TabsContent value="prestaciones" className="m-0 outline-none">
          <OrgAndBenefitsSvTab
            employees={employees}
            branches={branches}
            monthlySalesTotal={monthlySalesTotal}
          />
        </TabsContent>

        <TabsContent value="asistencia" className="m-0 outline-none">
          <AttendanceAndOvertimeTab employees={employees} />
        </TabsContent>

        <TabsContent value="liquidaciones" className="m-0 outline-none">
          <SeveranceCalculatorTab employees={employees} />
        </TabsContent>

        <TabsContent value="ejecutivo" className="m-0 outline-none">
          <HrExecutiveAnalyticsTab employees={employees} branches={branches} />
        </TabsContent>
      </Tabs>

      <div className="pt-2 text-[10.5px] text-muted-foreground flex flex-wrap items-center gap-2">
        <ShieldCheck size={12} className="text-emerald-600" />
        <span>
          Parámetros 2026 aplicados: Salario Mín. Comercio/Servicios $408.80 · ISR Decreto 10 (exento ≤ $550) · ISSS 3%/7.5% (tope $1,000) · AFP 7.25%/8.75% · INCAF 1% (≥10 emp.) · Aguinaldo Decreto 669 (1 oct – 20 dic, exento ISR ≤ $1,500).
        </span>
      </div>
    </div>
  );
}

export default function RrhhPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 flex justify-center">
          <Loader2 className="animate-spin text-emerald-500" />
        </div>
      }
    >
      <RrhhContent />
    </Suspense>
  );
}
