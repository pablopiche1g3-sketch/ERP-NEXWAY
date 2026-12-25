'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ArrowRight, Banknote, Gift, Landmark, Loader2, Users } from 'lucide-react';
import {
  SV_2026_LEGAL_PARAMS,
  calculateAguinaldo2026,
  calculateSv2026FullCost,
  calculateVacationSv,
  loadUnifiedHrEmployees,
  type HrEmployeeRecord,
} from '@/lib/hr-sv-2026';

export default function HrPayrollTab() {
  const router = useRouter();
  const [employees, setEmployees] = useState<HrEmployeeRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    loadUnifiedHrEmployees()
      .then(setEmployees)
      .catch(() => setEmployees([]))
      .finally(() => setLoading(false));
  }, []);

  const summary = useMemo(() => {
    const active = employees.filter((e) => e.status === 'ACTIVO');
    const applyIncaf =
      active.filter((e) => e.fiscalRegime === 'PLANILLA').length >=
      SV_2026_LEGAL_PARAMS.incafMinEmployeesThreshold;

    let monthlyCompanyCost = 0;
    let totalPassive = 0;
    const yr = new Date().getFullYear();

    active.forEach((emp) => {
      const ag =
        emp.fiscalRegime === 'PLANILLA'
          ? calculateAguinaldo2026(emp.baseSalary, emp.hireDate, yr)
          : calculateAguinaldo2026(0, null, yr);
      const vac =
        emp.fiscalRegime === 'PLANILLA'
          ? calculateVacationSv(emp.baseSalary)
          : calculateVacationSv(0);
      const cost = calculateSv2026FullCost({
        grossSalary: emp.baseSalary,
        frequency: 'MENSUAL',
        fiscalRegime: emp.fiscalRegime,
        applyIncaf,
        yearsOfService: ag.yearsOfService,
      });
      monthlyCompanyCost += cost.totalCompanyCost;
      totalPassive += ag.grossAguinaldo + vac.totalVacationPay;
    });

    return {
      activeCount: active.length,
      monthlyCompanyCost,
      totalPassive,
    };
  }, [employees]);

  return (
    <div className="space-y-4 animate-in fade-in duration-300">
      <Card className="border-border shadow-sm rounded-2xl bg-card overflow-hidden">
        <CardHeader className="border-b border-border p-5 bg-muted/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base font-black text-foreground">
              <Users className="text-emerald-500" size={18} />
              Módulo Unificado de Recursos Humanos y Planilla SV (2026)
            </CardTitle>
            <CardDescription className="text-xs mt-0.5">
              Expedientes 360°, Planilla SV, Costo Patronal, Anticipos y Prestaciones de Ley ahora viven unificados en <strong>/rrhh</strong>.
            </CardDescription>
          </div>
          <Button
            type="button"
            onClick={() => router.push('/rrhh')}
            className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs gap-1.5"
          >
            Abrir Módulo RRHH <ArrowRight size={14} />
          </Button>
        </CardHeader>
        <CardContent className="p-5 space-y-4">
          {loading ? (
            <div className="py-10 flex justify-center">
              <Loader2 className="animate-spin text-emerald-500" />
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-4 rounded-2xl border border-border bg-muted/20">
                  <div className="text-[10px] font-black uppercase text-muted-foreground">Colaboradores Activos</div>
                  <div className="text-2xl font-black font-mono mt-1">{summary.activeCount}</div>
                  <Badge variant="outline" className="text-[9.5px] mt-1">
                    Datos reales (ERP + Solo RRHH)
                  </Badge>
                </div>
                <div className="p-4 rounded-2xl border border-border bg-muted/20">
                  <div className="text-[10px] font-black uppercase text-muted-foreground">Costo Real Mensual Empresa</div>
                  <div className="text-2xl font-black font-mono text-emerald-600 dark:text-emerald-400 mt-1">
                    ${summary.monthlyCompanyCost.toFixed(2)}
                  </div>
                  <div className="text-[10px] text-muted-foreground mt-1">Incluye ISSS 7.5%, AFP 8.75% y provisiones</div>
                </div>
                <div className="p-4 rounded-2xl border border-border bg-muted/20">
                  <div className="text-[10px] font-black uppercase text-muted-foreground">Pasivo Laboral Estimado</div>
                  <div className="text-2xl font-black font-mono text-amber-600 dark:text-amber-400 mt-1">
                    ${summary.totalPassive.toFixed(2)}
                  </div>
                  <div className="text-[10px] text-muted-foreground mt-1">Aguinaldo (Decreto 669) + Vacaciones +30%</div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => router.push('/rrhh?tab=expedientes')}
                  className="h-11 rounded-xl font-bold text-xs justify-between"
                >
                  <span className="flex items-center gap-2"><Users size={15} className="text-indigo-500" /> Expedientes 360°</span>
                  <ArrowRight size={13} />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => router.push('/rrhh?tab=planilla')}
                  className="h-11 rounded-xl font-bold text-xs justify-between"
                >
                  <span className="flex items-center gap-2"><Banknote size={15} className="text-emerald-500" /> Planilla SV y Boletas</span>
                  <ArrowRight size={13} />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => router.push('/rrhh?tab=prestaciones')}
                  className="h-11 rounded-xl font-bold text-xs justify-between"
                >
                  <span className="flex items-center gap-2"><Gift size={15} className="text-amber-500" /> Organigrama y Prestaciones</span>
                  <ArrowRight size={13} />
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
