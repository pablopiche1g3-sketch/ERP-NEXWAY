'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import {
  Award,
  Banknote,
  BarChart3,
  Calculator,
  Clock,
  Gift,
  Loader2,
  Shield,
  Users,
} from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ModeToggle } from '@/components/mode-toggle';
import { ModuleManualButton } from '@/components/ModuleManualButton';
import { supabase } from '@/supabase/client';
import { useUser, hasPermission } from '@/supabase/use-user';
import {
  HR_UPDATED_EVENT,
  loadEditableHrLegalParams,
  loadUnifiedHrEmployees,
  type HrEmployeeRecord,
} from '@/lib/hr-sv-2026';
import EmployeesDirectoryTab from './components/EmployeesDirectoryTab';
import OrgAndBenefitsSvTab from './components/OrgAndBenefitsSvTab';
import AttendanceAndOvertimeTab from './components/AttendanceAndOvertimeTab';
import SeveranceCalculatorTab from './components/SeveranceCalculatorTab';
import HrExecutiveAnalyticsTab from './components/HrExecutiveAnalyticsTab';
import HrTalentAndVacationsTab from './components/HrTalentAndVacationsTab';
import HrLegalParamsDialog from './components/HrLegalParamsDialog';

const PayrollTab = dynamic(() => import('@/app/finanzas/components/PayrollTab'), {
  ssr: false,
  loading: () => (
    <div className="py-16 flex items-center justify-center gap-2 text-xs text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin text-indigo-500" /> Cargando Planilla...
    </div>
  ),
});

function RrhhContent() {
  const { user, role, isAdmin, permissions, loading: authLoading } = useUser();
  const canAccessRrhh = isAdmin || hasPermission(role, 'rrhh', permissions) || hasPermission(role, 'finanzas', permissions);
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
        loadEditableHrLegalParams(),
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
    if (authLoading || !canAccessRrhh) return;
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
  }, [loadAll, authLoading, canAccessRrhh, user?.id]);

  const activeCount = useMemo(
    () => employees.filter((e) => e.status === 'ACTIVO').length,
    [employees]
  );

  if (authLoading) {
    return (
      <div className="p-10 flex items-center justify-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin text-emerald-500" /> Validando sesión y permisos de RRHH...
      </div>
    );
  }

  if (!canAccessRrhh) {
    return (
      <div className="flex-1 p-6 flex items-center justify-center">
        <div className="exec-glass-shell max-w-md w-full rounded-3xl p-8 text-center space-y-2">
          <Shield className="h-9 w-9 mx-auto text-rose-500/80" />
          <h2 className="text-base font-black text-foreground">Acceso Restringido a RRHH y Planilla</h2>
          <p className="text-xs text-muted-foreground">
            Tu rol actual no tiene permisos para consultar expedientes salariales ni nómina. Solicita autorización a Gerencia.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 w-full space-y-4 p-3 sm:p-5 md:p-6 animate-in fade-in duration-200">
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4 w-full">
        <div className="exec-glass-shell rounded-3xl p-4 sm:px-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-emerald-500/15 border border-emerald-400/30 rounded-2xl text-emerald-600 dark:text-emerald-300 shadow-sm">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg md:text-xl font-black tracking-tight text-foreground leading-none">
                Recursos Humanos y Planilla
              </h2>
              <p className="text-[11px] text-muted-foreground font-medium mt-1">
                Gestión integral de expedientes, planilla, préstamos, prestaciones de ley, novedades laborales y análisis ejecutivo.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <TabsList className="exec-glass-card p-1.5 h-auto rounded-full flex flex-wrap gap-1">
              <TabsTrigger
                value="expedientes"
                className="rounded-full px-3.5 py-1.5 font-bold text-xs gap-1.5 data-[state=active]:bg-indigo-600 data-[state=active]:text-white"
              >
                <Users size={13} /> Expedientes ({activeCount})
              </TabsTrigger>
              <TabsTrigger
                value="planilla"
                className="rounded-full px-3.5 py-1.5 font-bold text-xs gap-1.5 data-[state=active]:bg-emerald-600 data-[state=active]:text-white"
              >
                <Banknote size={13} /> Planilla
              </TabsTrigger>
              <TabsTrigger
                value="prestaciones"
                className="rounded-full px-3.5 py-1.5 font-bold text-xs gap-1.5 data-[state=active]:bg-violet-600 data-[state=active]:text-white"
              >
                <Gift size={13} /> Organigrama y Prestaciones
              </TabsTrigger>
              <TabsTrigger
                value="asistencia"
                className="rounded-full px-3.5 py-1.5 font-bold text-xs gap-1.5 data-[state=active]:bg-teal-600 data-[state=active]:text-white"
              >
                <Clock size={13} /> Horas Extras y Permisos
              </TabsTrigger>
              <TabsTrigger
                value="liquidaciones"
                className="rounded-full px-3.5 py-1.5 font-bold text-xs gap-1.5 data-[state=active]:bg-rose-600 data-[state=active]:text-white"
              >
                <Calculator size={13} /> Liquidaciones
              </TabsTrigger>
              <TabsTrigger
                value="talento"
                className="rounded-full px-3.5 py-1.5 font-bold text-xs gap-1.5 data-[state=active]:bg-amber-600 data-[state=active]:text-white"
              >
                <Award size={13} /> Talento y Vacaciones
              </TabsTrigger>
              <TabsTrigger
                value="ejecutivo"
                className="rounded-full px-3.5 py-1.5 font-bold text-xs gap-1.5 data-[state=active]:bg-sky-600 data-[state=active]:text-white"
              >
                <BarChart3 size={13} /> Tablero Ejecutivo
              </TabsTrigger>
            </TabsList>

            <HrLegalParamsDialog />
            <ModuleManualButton moduleKey="rrhh" />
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

        <TabsContent value="talento" className="m-0 outline-none">
          <HrTalentAndVacationsTab employees={employees} />
        </TabsContent>

        <TabsContent value="ejecutivo" className="m-0 outline-none">
          <HrExecutiveAnalyticsTab employees={employees} branches={branches} />
        </TabsContent>
      </Tabs>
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
