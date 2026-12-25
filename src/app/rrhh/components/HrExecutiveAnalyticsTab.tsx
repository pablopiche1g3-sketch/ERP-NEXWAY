'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Building2,
  Clock,
  Download,
  Loader2,
  Save,
  Target,
  TrendingUp,
  Users,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { supabase } from '@/supabase/client';
import { useToast } from '@/hooks/use-toast';
import {
  SV_2026_LEGAL_PARAMS,
  calculateAguinaldo2026,
  calculateSv2026FullCost,
  loadHrAttendanceLogs,
  loadHrOvertimeAndLeaves,
  type HrAttendanceRecord,
  type HrEmployeeRecord,
  type HrOvertimeOrLeaveRecord,
} from '@/lib/hr-sv-2026';

const HR_MONTHLY_GOALS_KEY = 'hr_monthly_goals';

interface HrExecutiveAnalyticsTabProps {
  employees: HrEmployeeRecord[];
  branches: Array<{ id: string; name: string }>;
}

export default function HrExecutiveAnalyticsTab({
  employees,
  branches,
}: HrExecutiveAnalyticsTabProps) {
  const { toast } = useToast();
  const [selectedMonth, setSelectedMonth] = useState(() => new Date().toISOString().slice(0, 7)); // YYYY-MM
  const [loading, setLoading] = useState(true);
  const [salesRows, setSalesRows] = useState<any[]>([]);
  const [attendanceLogs, setAttendanceLogs] = useState<HrAttendanceRecord[]>([]);
  const [overtimeLeaves, setOvertimeLeaves] = useState<HrOvertimeOrLeaveRecord[]>([]);
  const [monthlyGoals, setMonthlyGoals] = useState<Record<string, number>>({});
  const [goalDrafts, setGoalDrafts] = useState<Record<string, string>>({});
  const [savingGoals, setSavingGoals] = useState(false);

  useEffect(() => {
    let active = true;
    const loadPeriodData = async () => {
      setLoading(true);
      try {
        const [yrStr, moStr] = selectedMonth.split('-');
        const yr = parseInt(yrStr, 10) || new Date().getFullYear();
        const mo = parseInt(moStr, 10) || new Date().getMonth() + 1;
        const startIso = new Date(yr, mo - 1, 1).toISOString();
        const endIso = new Date(yr, mo, 1).toISOString();

        const [salesRes, att, ov, goalsRes] = await Promise.all([
          supabase
            .from('sales')
            .select('id, total, status, branch_id, created_at, seller_email, seller_name, cashier_email, created_by')
            .gte('created_at', startIso)
            .lt('created_at', endIso)
            .limit(2000),
          loadHrAttendanceLogs(),
          loadHrOvertimeAndLeaves(),
          supabase
            .from('system_config')
            .select('value')
            .eq('key', HR_MONTHLY_GOALS_KEY)
            .maybeSingle(),
        ]);

        if (!active) return;

        const validSales = (salesRes.data || []).filter(
          (s: any) => !String(s.status || '').toUpperCase().includes('ANUL')
        );
        setSalesRows(validSales);
        setAttendanceLogs(att.filter((a) => String(a.date || '').startsWith(selectedMonth)));
        setOvertimeLeaves(ov.filter((r) => String(r.date || '').startsWith(selectedMonth)));

        const goalsObj =
          goalsRes.data?.value && typeof goalsRes.data.value === 'object'
            ? (goalsRes.data.value as Record<string, number>)
            : {};
        setMonthlyGoals(goalsObj);
        const drafts: Record<string, string> = {};
        Object.entries(goalsObj).forEach(([k, v]) => {
          drafts[k] = String(v ?? '');
        });
        setGoalDrafts(drafts);
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadPeriodData();
    return () => {
      active = false;
    };
  }, [selectedMonth]);

  const activeEmployees = useMemo(
    () => employees.filter((e) => e.status === 'ACTIVO'),
    [employees]
  );
  const inactiveEmployeesCount = useMemo(
    () => employees.filter((e) => e.status !== 'ACTIVO').length,
    [employees]
  );

  const applyIncaf = useMemo(
    () =>
      activeEmployees.filter((e) => e.fiscalRegime === 'PLANILLA').length >=
      SV_2026_LEGAL_PARAMS.incafMinEmployeesThreshold,
    [activeEmployees]
  );

  const totalMonthSales = useMemo(
    () => Number(salesRows.reduce((acc, s) => acc + (Number(s.total) || 0), 0).toFixed(2)),
    [salesRows]
  );

  const employeeMetrics = useMemo(() => {
    const yr = parseInt(selectedMonth.split('-')[0], 10) || new Date().getFullYear();

    return activeEmployees.map((emp) => {
      const ag =
        emp.fiscalRegime === 'PLANILLA'
          ? calculateAguinaldo2026(emp.baseSalary, emp.hireDate, yr)
          : calculateAguinaldo2026(0, null, yr);
      const cost = calculateSv2026FullCost({
        grossSalary: emp.baseSalary,
        frequency: 'MENSUAL',
        fiscalRegime: emp.fiscalRegime,
        applyIncaf,
        yearsOfService: ag.yearsOfService,
      });

      const empOvertimes = overtimeLeaves.filter((r) => r.employeeId === emp.id && r.kind === 'OVERTIME');
      const overtimeUsd = Number(
        empOvertimes.reduce((s, r) => s + (Number(r.amountUsd) || 0), 0).toFixed(2)
      );
      const empLeaves = overtimeLeaves.filter((r) => r.employeeId === emp.id && r.kind === 'LEAVE');
      const leaveDays = empLeaves.reduce((s, r) => s + (Number(r.days) || 0), 0);

      const empAtt = attendanceLogs.filter((a) => a.employeeId === emp.id);
      const lateCount = empAtt.filter((a) => a.isLate).length;
      const lateMinutes = empAtt.reduce((s, a) => s + (Number(a.lateMinutes) || 0), 0);

      const empEmailLow = (emp.email || '').trim().toLowerCase();
      const empNameLow = emp.fullName.trim().toLowerCase();
      const attributedSales = Number(
        salesRows
          .filter((s) => {
            const se = String(s.seller_email || '').trim().toLowerCase();
            const ce = String(s.cashier_email || '').trim().toLowerCase();
            const cb = String(s.created_by || '').trim().toLowerCase();
            const sn = String(s.seller_name || '').trim().toLowerCase();
            if (empEmailLow && (se === empEmailLow || ce === empEmailLow || cb === empEmailLow)) return true;
            if (empNameLow && sn && sn === empNameLow) return true;
            return false;
          })
          .reduce((acc, s) => acc + (Number(s.total) || 0), 0)
          .toFixed(2)
      );

      const totalRealCost = Number((cost.totalCompanyCost + overtimeUsd).toFixed(2));
      const roiMultiple = totalRealCost > 0 ? Number((attributedSales / totalRealCost).toFixed(2)) : 0;
      const goal = Number(monthlyGoals[emp.id] || 0);
      const goalPct = goal > 0 ? Number(((attributedSales / goal) * 100).toFixed(1)) : null;

      return {
        emp,
        yearsOfService: ag.yearsOfService,
        baseCompanyCost: cost.totalCompanyCost,
        overtimeUsd,
        totalRealCost,
        attributedSales,
        roiMultiple,
        goal,
        goalPct,
        lateCount,
        lateMinutes,
        leaveDays,
      };
    });
  }, [activeEmployees, selectedMonth, applyIncaf, overtimeLeaves, attendanceLogs, salesRows, monthlyGoals]);

  const branchMetrics = useMemo(() => {
    const map = new Map<
      string,
      { branchId: string; branchName: string; headcount: number; totalCost: number; totalSales: number }
    >();

    branches.forEach((b) => {
      map.set(b.id, {
        branchId: b.id,
        branchName: b.name,
        headcount: 0,
        totalCost: 0,
        totalSales: 0,
      });
    });

    employeeMetrics.forEach((m) => {
      const key = m.emp.branchId || '__none';
      const label = m.emp.branchName || 'Sin Sucursal';
      const cur = map.get(key) || {
        branchId: key,
        branchName: label,
        headcount: 0,
        totalCost: 0,
        totalSales: 0,
      };
      cur.headcount += 1;
      cur.totalCost += m.totalRealCost;
      map.set(key, cur);
    });

    salesRows.forEach((s) => {
      const key = s.branch_id || '__none';
      const cur = map.get(key);
      if (cur) {
        cur.totalSales += Number(s.total) || 0;
      }
    });

    return Array.from(map.values())
      .filter((b) => b.headcount > 0 || b.totalSales > 0)
      .map((b) => ({
        ...b,
        totalCost: Number(b.totalCost.toFixed(2)),
        totalSales: Number(b.totalSales.toFixed(2)),
        payrollSalesPct: b.totalSales > 0 ? Number(((b.totalCost / b.totalSales) * 100).toFixed(1)) : null,
        salesPerHead: b.headcount > 0 ? Number((b.totalSales / b.headcount).toFixed(2)) : 0,
      }))
      .sort((a, b) => b.totalSales - a.totalSales);
  }, [branches, employeeMetrics, salesRows]);

  const globalKpis = useMemo(() => {
    const totalTalentCost = Number(
      employeeMetrics.reduce((s, m) => s + m.totalRealCost, 0).toFixed(2)
    );
    const totalOvertime = Number(
      employeeMetrics.reduce((s, m) => s + m.overtimeUsd, 0).toFixed(2)
    );
    const payrollPct =
      totalMonthSales > 0 ? Number(((totalTalentCost / totalMonthSales) * 100).toFixed(1)) : null;

    const totalMarks = attendanceLogs.length;
    const punctualMarks = attendanceLogs.filter((a) => !a.isLate).length;
    const punctualityPct = totalMarks > 0 ? Number(((punctualMarks / totalMarks) * 100).toFixed(1)) : null;
    const totalLateMinutes = attendanceLogs.reduce((s, a) => s + (Number(a.lateMinutes) || 0), 0);
    const totalLeaveDays = overtimeLeaves
      .filter((r) => r.kind === 'LEAVE')
      .reduce((s, r) => s + (Number(r.days) || 0), 0);

    const totalBase = activeEmployees.length + inactiveEmployeesCount;
    const turnoverPct = totalBase > 0 ? Number(((inactiveEmployeesCount / totalBase) * 100).toFixed(1)) : 0;
    const avgTenure =
      employeeMetrics.length > 0
        ? Number(
            (
              employeeMetrics.reduce((s, m) => s + m.yearsOfService, 0) / employeeMetrics.length
            ).toFixed(1)
          )
        : 0;

    return {
      totalTalentCost,
      totalOvertime,
      payrollPct,
      punctualityPct,
      totalMarks,
      totalLateMinutes,
      totalLeaveDays,
      turnoverPct,
      avgTenure,
    };
  }, [employeeMetrics, totalMonthSales, attendanceLogs, overtimeLeaves, activeEmployees.length, inactiveEmployeesCount]);

  const handleSaveGoals = async () => {
    setSavingGoals(true);
    try {
      const next: Record<string, number> = { ...monthlyGoals };
      Object.entries(goalDrafts).forEach(([empId, raw]) => {
        const val = parseFloat(raw);
        if (!Number.isNaN(val) && val >= 0) {
          next[empId] = Number(val.toFixed(2));
        }
      });
      const { error } = await supabase
        .from('system_config')
        .upsert({ key: HR_MONTHLY_GOALS_KEY, value: next }, { onConflict: 'key' });
      if (error) throw error;
      setMonthlyGoals(next);
      toast({ title: 'Metas mensuales guardadas ✓', description: 'El tablero actualizó los porcentajes de cumplimiento.' });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error guardando metas', description: err?.message });
    } finally {
      setSavingGoals(false);
    }
  };

  const handleExportPowerBiExcel = async () => {
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        branchMetrics.map((b) => ({
          Mes: selectedMonth,
          Sucursal: b.branchName,
          Colaboradores_Activos: b.headcount,
          Costo_Real_Nomina_USD: b.totalCost,
          Ventas_Mes_USD: b.totalSales,
          Pct_Nomina_Sobre_Ventas: b.payrollSalesPct ?? 0,
          Ventas_Por_Colaborador_USD: b.salesPerHead,
        }))
      ),
      `KPI_Sucursales_${selectedMonth}`.slice(0, 31)
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        employeeMetrics.map((m) => ({
          Mes: selectedMonth,
          Colaborador: m.emp.fullName,
          Sucursal: m.emp.branchName || 'Sin sucursal',
          Puesto: m.emp.position || '',
          Costo_Base_Empresa_USD: m.baseCompanyCost,
          Horas_Extras_USD: m.overtimeUsd,
          Costo_Total_Mes_USD: m.totalRealCost,
          Ventas_Atribuidas_USD: m.attributedSales,
          Meta_Mensual_USD: m.goal,
          Cumplimiento_Meta_Pct: m.goalPct ?? 0,
          ROI_Ventas_Sobre_Costo: m.roiMultiple,
          Tardanzas_Conteo: m.lateCount,
          Minutos_Tarde: m.lateMinutes,
          Dias_Incapacidad_Permiso: m.leaveDays,
        }))
      ),
      `ROI_Colaboradores_${selectedMonth}`.slice(0, 31)
    );
    XLSX.writeFile(wb, `Tablero_Ejecutivo_RRHH_${selectedMonth}.xlsx`);
  };

  return (
    <div className="space-y-4">
      {/* Barra superior del Tablero Ejecutivo */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl border border-border bg-card">
        <div>
          <h3 className="text-sm font-black text-foreground flex items-center gap-2">
            <BarChart3 size={16} className="text-indigo-500" />
            Tablero Ejecutivo de Recursos Humanos
          </h3>
          <p className="text-xs text-muted-foreground">
            Cruce en tiempo real de Costo Laboral SV 2026, Ventas por Sucursal, ROI por Colaborador y Asistencia.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="h-9 w-40 rounded-xl text-xs font-mono font-bold"
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={loading || (branchMetrics.length === 0 && employeeMetrics.length === 0)}
            onClick={handleExportPowerBiExcel}
            className="h-9 rounded-xl text-xs font-bold gap-1.5 border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
          >
            <Download size={13} /> Exportar Excel / Power BI
          </Button>
        </div>
      </div>

      {/* 4 KPIs EJECUTIVOS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <Card className="rounded-2xl border-border bg-card">
          <CardContent className="p-4">
            <div className="text-[10px] font-black uppercase text-muted-foreground">Costo Total de Talento ({selectedMonth})</div>
            <div className="text-xl font-black font-mono text-foreground mt-1">
              ${globalKpis.totalTalentCost.toFixed(2)}
            </div>
            <div className="text-[10.5px] text-muted-foreground mt-0.5">
              Incluye patrono SV + provisiones + extras (${globalKpis.totalOvertime.toFixed(2)})
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-border bg-card">
          <CardContent className="p-4">
            <div className="text-[10px] font-black uppercase text-muted-foreground flex items-center gap-1">
              <TrendingUp size={11} className="text-emerald-500" /> % Nómina sobre Ventas
            </div>
            <div className="text-xl font-black font-mono text-emerald-600 dark:text-emerald-400 mt-1">
              {globalKpis.payrollPct !== null ? `${globalKpis.payrollPct}%` : '—'}
            </div>
            <div className="text-[10.5px] text-muted-foreground mt-0.5">
              Ventas del mes: ${totalMonthSales.toFixed(2)}
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-border bg-card">
          <CardContent className="p-4">
            <div className="text-[10px] font-black uppercase text-muted-foreground flex items-center gap-1">
              <Clock size={11} className="text-indigo-500" /> Puntualidad y Ausentismo
            </div>
            <div className="text-xl font-black font-mono text-indigo-600 dark:text-indigo-400 mt-1">
              {globalKpis.punctualityPct !== null ? `${globalKpis.punctualityPct}%` : '—'}
            </div>
            <div className="text-[10.5px] text-muted-foreground mt-0.5">
              {globalKpis.totalMarks} marca(s) · {globalKpis.totalLateMinutes} min tarde · {globalKpis.totalLeaveDays}d incap./perm.
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-border bg-card">
          <CardContent className="p-4">
            <div className="text-[10px] font-black uppercase text-muted-foreground flex items-center gap-1">
              <Users size={11} className="text-amber-500" /> Rotación y Antigüedad
            </div>
            <div className="text-xl font-black font-mono text-foreground mt-1">
              {globalKpis.turnoverPct}% <span className="text-xs font-normal text-muted-foreground">inact.</span>
            </div>
            <div className="text-[10.5px] text-muted-foreground mt-0.5">
              {activeEmployees.length} activos · {inactiveEmployeesCount} inactivos · Prom. {globalKpis.avgTenure} años
            </div>
          </CardContent>
        </Card>
      </div>

      {/* COMPARATIVA POR SUCURSAL */}
      <Card className="rounded-2xl border-border bg-card shadow-sm">
        <CardHeader className="p-4 border-b border-border">
          <CardTitle className="text-sm font-black flex items-center gap-2">
            <Building2 size={16} className="text-indigo-500" />
            Comparativa de Eficiencia por Sucursal ({selectedMonth})
          </CardTitle>
          <CardDescription className="text-xs">
            Costo real mensual del equipo asignado a cada sucursal frente a las ventas facturadas en el mes.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          {loading ? (
            <div className="py-10 flex justify-center"><Loader2 className="animate-spin text-indigo-500" /></div>
          ) : branchMetrics.length === 0 ? (
            <div className="py-10 text-center text-xs text-muted-foreground">Sin datos de sucursales en este mes.</div>
          ) : (
            <Table>
              <TableHeader className="bg-muted/40">
                <TableRow className="text-[10px] font-black uppercase">
                  <TableHead className="px-4">Sucursal</TableHead>
                  <TableHead className="text-center">Equipo</TableHead>
                  <TableHead className="text-right">Costo Real Nómina</TableHead>
                  <TableHead className="text-right">Ventas del Mes</TableHead>
                  <TableHead className="text-center">% Nómina / Ventas</TableHead>
                  <TableHead className="text-right px-4">Ventas / Colaborador</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="text-xs">
                {branchMetrics.map((b) => (
                  <TableRow key={b.branchId}>
                    <TableCell className="px-4 font-bold">{b.branchName}</TableCell>
                    <TableCell className="text-center font-mono font-bold">{b.headcount}</TableCell>
                    <TableCell className="text-right font-mono">${b.totalCost.toFixed(2)}</TableCell>
                    <TableCell className="text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                      ${b.totalSales.toFixed(2)}
                    </TableCell>
                    <TableCell className="text-center">
                      {b.payrollSalesPct === null ? (
                        <span className="text-muted-foreground">—</span>
                      ) : (
                        <Badge
                          variant="outline"
                          className={`font-mono text-[10.5px] font-black ${
                            b.payrollSalesPct <= 15
                              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                              : b.payrollSalesPct <= 25
                              ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                              : 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                          }`}
                        >
                          {b.payrollSalesPct}%
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right font-mono font-bold px-4">${b.salesPerHead.toFixed(2)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* ROI Y METAS POR COLABORADOR */}
      <Card className="rounded-2xl border-border bg-card shadow-sm">
        <CardHeader className="p-4 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <CardTitle className="text-sm font-black flex items-center gap-2">
              <Target size={16} className="text-emerald-600" />
              ROI, Productividad y Metas Mensuales por Colaborador
            </CardTitle>
            <CardDescription className="text-xs">
              Define una meta mensual de ventas por colaborador y compara cuántas veces genera su costo real (ROI×).
            </CardDescription>
          </div>
          <Button
            type="button"
            size="sm"
            disabled={savingGoals || employeeMetrics.length === 0}
            onClick={handleSaveGoals}
            className="h-8 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black gap-1.5"
          >
            {savingGoals ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
            Guardar Metas
          </Button>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          {employeeMetrics.length === 0 ? (
            <div className="py-10 text-center text-xs text-muted-foreground">Sin colaboradores activos.</div>
          ) : (
            <Table>
              <TableHeader className="bg-muted/40">
                <TableRow className="text-[10px] font-black uppercase">
                  <TableHead className="px-4">Colaborador</TableHead>
                  <TableHead className="text-right">Costo Real Mes</TableHead>
                  <TableHead className="text-right">Ventas Mes</TableHead>
                  <TableHead className="text-right w-32">Meta Mensual ($)</TableHead>
                  <TableHead className="text-center">Cumplimiento</TableHead>
                  <TableHead className="text-right">ROI (Ventas/Costo)</TableHead>
                  <TableHead className="text-center px-4">Asistencia / Nov.</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="text-xs">
                {employeeMetrics.map((m) => (
                  <TableRow key={m.emp.id}>
                    <TableCell className="px-4">
                      <div className="font-bold">{m.emp.fullName}</div>
                      <div className="text-[10px] text-muted-foreground">
                        {m.emp.branchName || 'Sin sucursal'} · {m.emp.position || 'Sin puesto'}
                      </div>
                    </TableCell>
                    <TableCell className="text-right font-mono">
                      <div>${m.totalRealCost.toFixed(2)}</div>
                      {m.overtimeUsd > 0 && (
                        <div className="text-[9.5px] text-indigo-600">+${m.overtimeUsd.toFixed(2)} ext.</div>
                      )}
                    </TableCell>
                    <TableCell className="text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                      ${m.attributedSales.toFixed(2)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Input
                        type="number"
                        step="50"
                        min={0}
                        placeholder="0.00"
                        value={goalDrafts[m.emp.id] ?? ''}
                        onChange={(e) =>
                          setGoalDrafts((prev) => ({ ...prev, [m.emp.id]: e.target.value }))
                        }
                        className="h-7 w-28 ml-auto text-right font-mono text-xs"
                      />
                    </TableCell>
                    <TableCell className="text-center">
                      {m.goalPct === null ? (
                        <span className="text-muted-foreground text-[11px]">Sin meta</span>
                      ) : (
                        <div className="space-y-1 min-w-[90px]">
                          <span className="font-mono font-black text-[11px]">{m.goalPct}%</span>
                          <div className="w-full h-1.5 rounded-full bg-muted overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                m.goalPct >= 100 ? 'bg-emerald-500' : m.goalPct >= 70 ? 'bg-amber-500' : 'bg-rose-500'
                              }`}
                              style={{ width: `${Math.min(100, m.goalPct)}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-right font-mono font-black">
                      {m.attributedSales > 0 ? `${m.roiMultiple.toFixed(1)}×` : '—'}
                    </TableCell>
                    <TableCell className="text-center px-4 text-[10.5px]">
                      {m.lateCount > 0 || m.leaveDays > 0 ? (
                        <span className="text-amber-600 dark:text-amber-400 font-semibold">
                          {m.lateCount > 0 ? `${m.lateCount} tarde (${m.lateMinutes}m)` : ''}
                          {m.lateCount > 0 && m.leaveDays > 0 ? ' · ' : ''}
                          {m.leaveDays > 0 ? `${m.leaveDays}d nov.` : ''}
                        </span>
                      ) : (
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Sin incidencias</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
