'use client';

import React, { useMemo, useState } from 'react';
import {
  Building2,
  Calendar,
  Download,
  Gift,
  Network,
  Percent,
  ShieldCheck,
  TrendingUp,
  Users,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  SV_2026_LEGAL_PARAMS,
  calculateAguinaldo2026,
  calculateSv2026FullCost,
  calculateVacationSv,
  type HrEmployeeRecord,
} from '@/lib/hr-sv-2026';

interface OrgAndBenefitsSvTabProps {
  employees: HrEmployeeRecord[];
  branches: Array<{ id: string; name: string }>;
  monthlySalesTotal: number;
}

export default function OrgAndBenefitsSvTab({
  employees,
  branches,
  monthlySalesTotal,
}: OrgAndBenefitsSvTabProps) {
  const currentYear = new Date().getFullYear();
  const [referenceYear, setReferenceYear] = useState<number>(currentYear);
  const [forceIncaf, setForceIncaf] = useState<boolean | null>(null);

  const activeEmployees = useMemo(
    () => employees.filter((e) => e.status === 'ACTIVO'),
    [employees]
  );

  const planillaCount = useMemo(
    () => activeEmployees.filter((e) => e.fiscalRegime === 'PLANILLA').length,
    [activeEmployees]
  );

  const applyIncaf =
    forceIncaf !== null ? forceIncaf : planillaCount >= SV_2026_LEGAL_PARAMS.incafMinEmployeesThreshold;

  const employeeRows = useMemo(() => {
    return activeEmployees.map((emp) => {
      const ag =
        emp.fiscalRegime === 'PLANILLA'
          ? calculateAguinaldo2026(emp.baseSalary, emp.hireDate, referenceYear)
          : calculateAguinaldo2026(0, null, referenceYear);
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
      return { emp, ag, vac, cost };
    });
  }, [activeEmployees, referenceYear, applyIncaf]);

  const totals = useMemo(() => {
    return employeeRows.reduce(
      (acc, r) => ({
        gross: acc.gross + r.cost.grossSalary,
        isssEmp: acc.isssEmp + r.cost.isssEmployer,
        afpEmp: acc.afpEmp + r.cost.afpEmployer,
        incaf: acc.incaf + r.cost.incafEmployer,
        provisions: acc.provisions + r.cost.totalMonthlyProvisions,
        totalCompanyCost: acc.totalCompanyCost + r.cost.totalCompanyCost,
        totalAguinaldo: acc.totalAguinaldo + r.ag.grossAguinaldo,
        totalVacation: acc.totalVacation + r.vac.totalVacationPay,
      }),
      {
        gross: 0,
        isssEmp: 0,
        afpEmp: 0,
        incaf: 0,
        provisions: 0,
        totalCompanyCost: 0,
        totalAguinaldo: 0,
        totalVacation: 0,
      }
    );
  }, [employeeRows]);

  const payrollToSalesPct =
    monthlySalesTotal > 0 ? Number(((totals.totalCompanyCost / monthlySalesTotal) * 100).toFixed(1)) : null;

  // Organigrama agrupado por Sucursal
  const orgByBranch = useMemo(() => {
    const groups = new Map<string, { branchName: string; members: HrEmployeeRecord[]; monthlyCost: number }>();
    employeeRows.forEach(({ emp, cost }) => {
      const key = emp.branchId || 'sin-sucursal';
      const label =
        emp.branchName || branches.find((b) => b.id === emp.branchId)?.name || 'Sin Sucursal Asignada';
      const prev = groups.get(key) || { branchName: label, members: [], monthlyCost: 0 };
      prev.members.push(emp);
      prev.monthlyCost += cost.totalCompanyCost;
      groups.set(key, prev);
    });
    return Array.from(groups.values()).sort((a, b) => b.members.length - a.members.length);
  }, [employeeRows, branches]);

  const handleExportExcel = async () => {
    const XLSX = await import('xlsx');
    const rows = employeeRows.map(({ emp, ag, vac, cost }) => ({
      Colaborador: emp.fullName,
      Sucursal: emp.branchName || 'Sin sucursal',
      Puesto: emp.position || '',
      Regimen: emp.fiscalRegime,
      Fecha_Ingreso: emp.hireDate || 'Pendiente',
      Antiguedad_Anios: ag.yearsOfService,
      Salario_Base: cost.grossSalary,
      ISSS_Patronal_7_5: cost.isssEmployer,
      AFP_Patronal_8_75: cost.afpEmployer,
      INCAF_1: cost.incafEmployer,
      Provision_Mensual_Ley: cost.totalMonthlyProvisions,
      Costo_Total_Empresa_Mes: cost.totalCompanyCost,
      Aguinaldo_Dias: ag.entitledDays,
      Aguinaldo_Bruto: ag.grossAguinaldo,
      Aguinaldo_Exento_1500: ag.exemptAmount,
      Aguinaldo_Gravado_ISR: ag.taxableExcess,
      Vacaciones_15d_Mas_30pct: vac.totalVacationPay,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `Prestaciones_SV_${referenceYear}`);
    XLSX.writeFile(wb, `Prestaciones_y_Costo_Patronal_SV_${referenceYear}.xlsx`);
  };

  return (
    <div className="space-y-4">
      {/* KPIs de Ingeniería de Negocios (Costo Real + Pasivo Laboral + Ratio Nómina/Ventas) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <Card className="rounded-2xl border-border bg-card">
          <CardContent className="p-4">
            <div className="text-[10px] font-black uppercase text-muted-foreground">Costo Real Mensual Empresa</div>
            <div className="text-xl font-black font-mono text-foreground mt-1">
              ${totals.totalCompanyCost.toFixed(2)}
            </div>
            <div className="text-[10.5px] text-muted-foreground mt-0.5">
              Bruto ${totals.gross.toFixed(2)} + Patrono ${(totals.isssEmp + totals.afpEmp + totals.incaf).toFixed(2)} + Prov. ${totals.provisions.toFixed(2)}
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-border bg-card">
          <CardContent className="p-4">
            <div className="text-[10px] font-black uppercase text-muted-foreground flex items-center gap-1">
              <Gift size={11} className="text-amber-500" /> Aguinaldo {referenceYear} (Decreto 669)
            </div>
            <div className="text-xl font-black font-mono text-amber-600 dark:text-amber-400 mt-1">
              ${totals.totalAguinaldo.toFixed(2)}
            </div>
            <div className="text-[10.5px] text-muted-foreground mt-0.5">
              Ventana legal: 1 oct – 20 dic · Exento ISR ≤ $1,500
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-border bg-card">
          <CardContent className="p-4">
            <div className="text-[10px] font-black uppercase text-muted-foreground flex items-center gap-1">
              <Calendar size={11} className="text-indigo-500" /> Vacaciones Anuales (15d + 30%)
            </div>
            <div className="text-xl font-black font-mono text-indigo-600 dark:text-indigo-400 mt-1">
              ${totals.totalVacation.toFixed(2)}
            </div>
            <div className="text-[10.5px] text-muted-foreground mt-0.5">
              Pasivo laboral total (Ag. + Vac.): ${(totals.totalAguinaldo + totals.totalVacation).toFixed(2)}
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-border bg-card">
          <CardContent className="p-4">
            <div className="text-[10px] font-black uppercase text-muted-foreground flex items-center gap-1">
              <TrendingUp size={11} className="text-emerald-500" /> % Nómina sobre Ventas (Mes)
            </div>
            <div className="text-xl font-black font-mono text-emerald-600 dark:text-emerald-400 mt-1">
              {payrollToSalesPct !== null ? `${payrollToSalesPct}%` : '—'}
            </div>
            <div className="text-[10.5px] text-muted-foreground mt-0.5">
              Ventas reales mes actual: ${monthlySalesTotal.toFixed(2)}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Organigrama por Sucursal */}
      <Card className="rounded-2xl border-border bg-card shadow-sm">
        <CardHeader className="p-4 border-b border-border flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle className="text-sm font-black flex items-center gap-2">
              <Network size={16} className="text-indigo-500" />
              Organigrama y Distribución por Sucursal
            </CardTitle>
            <CardDescription className="text-xs">
              Colaboradores activos, puestos, jefatura directa y costo mensual real por sucursal.
            </CardDescription>
          </div>
          <Badge variant="outline" className="text-[10px] font-black">
            {activeEmployees.length} Activo(s) · {orgByBranch.length} Sucursal(es)
          </Badge>
        </CardHeader>
        <CardContent className="p-4">
          {orgByBranch.length === 0 ? (
            <div className="py-10 text-center text-xs text-muted-foreground">
              Aún no hay colaboradores activos con sucursal asignada. Completa sus fichas en la pestaña <strong>Expedientes</strong>.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {orgByBranch.map((grp) => (
                <div key={grp.branchName} className="p-3.5 rounded-2xl border border-border bg-muted/20 space-y-2.5">
                  <div className="flex items-center justify-between border-b border-border/60 pb-2">
                    <div className="flex items-center gap-1.5 font-black text-xs text-foreground">
                      <Building2 size={14} className="text-indigo-500" />
                      {grp.branchName}
                    </div>
                    <Badge variant="secondary" className="font-mono text-[10px]">
                      ${grp.monthlyCost.toFixed(2)}/mes
                    </Badge>
                  </div>
                  <div className="space-y-1.5">
                    {grp.members.map((m) => (
                      <div key={m.id} className="p-2 rounded-xl bg-background border border-border/60 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <div className="font-bold truncate">{m.fullName}</div>
                          <div className="text-[10px] text-muted-foreground truncate">
                            {m.position || 'Sin puesto'}
                            {m.managerName ? ` · Reporta a: ${m.managerName}` : ''}
                          </div>
                        </div>
                        <span className="font-mono text-[10.5px] font-bold text-emerald-600 shrink-0">
                          ${Number(m.baseSalary || 0).toFixed(2)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Tabla detallada de Costo Patronal + Prestaciones SV 2026 */}
      <Card className="rounded-2xl border-border bg-card shadow-sm">
        <CardHeader className="p-4 border-b border-border flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-sm font-black flex items-center gap-2">
              <ShieldCheck size={16} className="text-emerald-600" />
              Cálculo de Aportes Patronales y Prestaciones de Ley (MTPS / MH 2026)
            </CardTitle>
            <CardDescription className="text-xs">
              ISSS Patronal 7.5% (tope $75) · AFP Patronal 8.75% · INCAF 1% ({applyIncaf ? 'ACTIVO' : 'Inactivo <10 emp.'}) · Aguinaldo corte 12 dic (exento ISR ≤ $1,500) · Vacaciones 15d + 30%.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={referenceYear}
              onChange={(e) => setReferenceYear(Number(e.target.value))}
              className="h-8 rounded-xl border border-border bg-background px-2.5 text-xs font-bold"
            >
              {[currentYear - 1, currentYear, currentYear + 1].map((yr) => (
                <option key={yr} value={yr}>Año {yr}</option>
              ))}
            </select>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setForceIncaf((prev) => (prev === null ? !applyIncaf : !prev))}
              className="h-8 rounded-xl text-xs font-bold gap-1"
            >
              <Percent size={12} /> INCAF 1%: {applyIncaf ? 'Sí' : 'No'}
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={employeeRows.length === 0}
              onClick={handleExportExcel}
              className="h-8 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black gap-1.5"
            >
              <Download size={13} /> Exportar Excel (.xlsx)
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          {employeeRows.length === 0 ? (
            <div className="py-12 text-center text-xs text-muted-foreground">
              Sin colaboradores activos registrados.
            </div>
          ) : (
            <Table>
              <TableHeader className="bg-muted/40">
                <TableRow>
                  <TableHead className="text-[10px] font-black uppercase px-4">Colaborador</TableHead>
                  <TableHead className="text-[10px] font-black uppercase">Ingreso / Antig.</TableHead>
                  <TableHead className="text-right text-[10px] font-black uppercase">Salario</TableHead>
                  <TableHead className="text-right text-[10px] font-black uppercase">ISSS Pat.</TableHead>
                  <TableHead className="text-right text-[10px] font-black uppercase">AFP Pat.</TableHead>
                  <TableHead className="text-right text-[10px] font-black uppercase">INCAF</TableHead>
                  <TableHead className="text-right text-[10px] font-black uppercase text-amber-600">Aguinaldo {referenceYear}</TableHead>
                  <TableHead className="text-right text-[10px] font-black uppercase text-indigo-600">Vacación +30%</TableHead>
                  <TableHead className="text-right text-[10px] font-black uppercase px-4 text-emerald-600">Costo Mes</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {employeeRows.map(({ emp, ag, vac, cost }) => (
                  <TableRow key={emp.id} className="text-xs">
                    <TableCell className="px-4">
                      <div className="font-bold">{emp.fullName}</div>
                      <div className="text-[10px] text-muted-foreground">
                        {emp.branchName || 'Sin sucursal'} · {emp.fiscalRegime}
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-[10.5px]">
                      {emp.hireDate ? (
                        <>
                          <div>{emp.hireDate}</div>
                          <div className="text-muted-foreground">{ag.yearsOfService} años ({ag.entitledDays}d)</div>
                        </>
                      ) : (
                        <span className="text-amber-600 font-sans text-[10px]">Falta fecha ingreso</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right font-mono font-bold">${cost.grossSalary.toFixed(2)}</TableCell>
                    <TableCell className="text-right font-mono">${cost.isssEmployer.toFixed(2)}</TableCell>
                    <TableCell className="text-right font-mono">${cost.afpEmployer.toFixed(2)}</TableCell>
                    <TableCell className="text-right font-mono">${cost.incafEmployer.toFixed(2)}</TableCell>
                    <TableCell className="text-right font-mono font-bold text-amber-700 dark:text-amber-400">
                      ${ag.grossAguinaldo.toFixed(2)}
                      {ag.taxableExcess > 0 && (
                        <div className="text-[9.5px] font-normal text-rose-600">
                          Gravado: ${ag.taxableExcess.toFixed(2)}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-right font-mono font-bold text-indigo-700 dark:text-indigo-400">
                      ${vac.totalVacationPay.toFixed(2)}
                    </TableCell>
                    <TableCell className="text-right font-mono font-black px-4 text-emerald-700 dark:text-emerald-400">
                      ${cost.totalCompanyCost.toFixed(2)}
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
