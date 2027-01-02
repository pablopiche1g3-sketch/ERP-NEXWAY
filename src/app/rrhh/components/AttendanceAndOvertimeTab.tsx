'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  Download,
  HeartPulse,
  Loader2,
  Plus,
  Trash2,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import {
  calculateIsssLeaveSv,
  calculateOvertimeSv,
  loadHrOvertimeAndLeaves,
  saveHrOvertimeAndLeaves,
  type HrEmployeeRecord,
  type HrLeaveType,
  type HrOvertimeOrLeaveRecord,
  type HrOvertimeType,
} from '@/lib/hr-sv-2026';

interface AttendanceAndOvertimeTabProps {
  employees: HrEmployeeRecord[];
}

export default function AttendanceAndOvertimeTab({ employees }: AttendanceAndOvertimeTabProps) {
  const { toast } = useToast();
  const activeEmployees = useMemo(
    () => employees.filter((e) => e.status === 'ACTIVO'),
    [employees]
  );

  const [loading, setLoading] = useState(true);
  const [overtimeLeaves, setOvertimeLeaves] = useState<HrOvertimeOrLeaveRecord[]>([]);

  // 1. Registro de Horas Extras
  const [otEmpId, setOtEmpId] = useState('');
  const [otDate, setOtDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [otType, setOtType] = useState<HrOvertimeType>('DIURNA_2X');
  const [otHours, setOtHours] = useState('2');
  const [otReason, setOtReason] = useState('');
  const [otSaving, setOtSaving] = useState(false);

  // 2. Permisos e Incapacidades ISSS
  const [lvEmpId, setLvEmpId] = useState('');
  const [lvDate, setLvDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [lvType, setLvType] = useState<HrLeaveType>('INCAPACIDAD_ISSS');
  const [lvDays, setLvDays] = useState('3');
  const [lvCert, setLvCert] = useState('');
  const [lvReason, setLvReason] = useState('');
  const [lvSaving, setLvSaving] = useState(false);

  useEffect(() => {
    setLoading(true);
    loadHrOvertimeAndLeaves()
      .then(setOvertimeLeaves)
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (activeEmployees.length > 0) {
      if (!otEmpId) setOtEmpId(activeEmployees[0].id);
      if (!lvEmpId) setLvEmpId(activeEmployees[0].id);
    }
  }, [activeEmployees, otEmpId, lvEmpId]);

  const nowDateStr = new Date().toISOString().slice(0, 10);

  const handleAddOvertime = async (e: React.FormEvent) => {
    e.preventDefault();
    const emp = activeEmployees.find((x) => x.id === otEmpId);
    const hrs = Number(otHours) || 0;
    if (!emp || hrs <= 0) {
      toast({ variant: 'destructive', title: 'Datos incompletos', description: 'Selecciona colaborador y horas > 0.' });
      return;
    }
    setOtSaving(true);
    try {
      const calc = calculateOvertimeSv(emp.baseSalary, hrs, otType);
      const rec: HrOvertimeOrLeaveRecord = {
        id: `ot-${crypto.randomUUID().slice(0, 10)}`,
        kind: 'OVERTIME',
        employeeId: emp.id,
        employeeName: emp.fullName,
        branchName: emp.branchName || 'General',
        date: otDate,
        overtimeType: otType,
        hours: hrs,
        amountUsd: calc.totalUsd,
        reason: otReason.trim() || undefined,
        createdAt: new Date().toISOString(),
      };
      const next = [rec, ...overtimeLeaves];
      const res = await saveHrOvertimeAndLeaves(next);
      if (!res.ok) throw new Error(res.error);
      setOvertimeLeaves(next);
      setOtReason('');
      toast({
        title: `Horas extras registradas ($${calc.totalUsd.toFixed(2)}) ✓`,
        description: `${emp.fullName} · ${hrs}h (${calc.multiplier}×). Puedes importarlas directo en Planilla.`,
      });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message });
    } finally {
      setOtSaving(false);
    }
  };

  const handleAddLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    const emp = activeEmployees.find((x) => x.id === lvEmpId);
    const daysNum = Math.max(1, Number(lvDays) || 1);
    if (!emp) return;
    setLvSaving(true);
    try {
      const daily = (Number(emp.baseSalary) || 0) / 30;
      let employerPaidDays = 0;
      let isssSubsidyDays = 0;
      let employerCostUsd = 0;
      let deductionUsd = 0;

      if (lvType === 'INCAPACIDAD_ISSS') {
        const isssCalc = calculateIsssLeaveSv(emp.baseSalary, daysNum);
        employerPaidDays = isssCalc.employerPaidDays;
        isssSubsidyDays = isssCalc.isssSubsidyDays;
        employerCostUsd = isssCalc.employerCostUsd;
        // Ajuste a descontar en planilla: 25% días 1-3 + 100% días 4+ que cubre directamente el ISSS
        deductionUsd = Number(Math.max(0, daily * daysNum - employerCostUsd).toFixed(2));
      } else if (lvType === 'PERMISO_SIN_GOCE') {
        deductionUsd = Number((daily * daysNum).toFixed(2));
      } else {
        employerPaidDays = daysNum;
        employerCostUsd = Number((daily * daysNum).toFixed(2));
      }

      const rec: HrOvertimeOrLeaveRecord = {
        id: `lv-${crypto.randomUUID().slice(0, 10)}`,
        kind: 'LEAVE',
        employeeId: emp.id,
        employeeName: emp.fullName,
        branchName: emp.branchName || 'General',
        date: lvDate,
        leaveType: lvType,
        days: daysNum,
        employerPaidDays,
        isssSubsidyDays,
        employerCostUsd,
        deductionUsd,
        isssCertNumber: lvCert.trim() || undefined,
        reason: lvReason.trim() || undefined,
        createdAt: new Date().toISOString(),
      };
      const next = [rec, ...overtimeLeaves];
      const res = await saveHrOvertimeAndLeaves(next);
      if (!res.ok) throw new Error(res.error);
      setOvertimeLeaves(next);
      setLvCert('');
      setLvReason('');
      toast({
        title: 'Novedad laboral registrada ✓',
        description:
          lvType === 'INCAPACIDAD_ISSS'
            ? `${emp.fullName}: ${employerPaidDays}d empresa (75%: $${employerCostUsd.toFixed(2)}) + ${isssSubsidyDays}d subsidio ISSS.`
            : `${emp.fullName}: ${daysNum} día(s) registrados.`,
      });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message });
    } finally {
      setLvSaving(false);
    }
  };

  const handleDeleteRecord = async (id: string) => {
    const next = overtimeLeaves.filter((r) => r.id !== id);
    const res = await saveHrOvertimeAndLeaves(next);
    if (res.ok) setOvertimeLeaves(next);
  };

  const handleExportExcel = async () => {
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        overtimeLeaves.map((r) => ({
          Fecha: r.date,
          Tipo: r.kind === 'OVERTIME' ? r.overtimeType : r.leaveType,
          Colaborador: r.employeeName,
          Sucursal: r.branchName,
          Horas: r.hours ?? '',
          Dias: r.days ?? '',
          Monto_Extra_o_Empresa: r.kind === 'OVERTIME' ? r.amountUsd : r.employerCostUsd,
          Dias_ISSS: r.isssSubsidyDays ?? '',
          Descuento_Sin_Goce: r.deductionUsd ?? '',
          Certificado_ISSS: r.isssCertNumber || '',
          Motivo: r.reason || '',
        }))
      ),
      'Horas_Extras_y_Permisos'
    );
    XLSX.writeFile(wb, `Horas_Extras_y_Permisos_${nowDateStr}.xlsx`);
  };

  const selectedOtEmp = activeEmployees.find((e) => e.id === otEmpId);
  const otPreview = selectedOtEmp
    ? calculateOvertimeSv(selectedOtEmp.baseSalary, Number(otHours) || 0, otType)
    : null;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* 1. HORAS EXTRAS Y ASUETOS */}
        <Card className="rounded-2xl border-border bg-card shadow-sm">
          <CardHeader className="p-4 border-b border-border bg-indigo-500/5">
            <CardTitle className="text-sm font-black flex items-center gap-2">
              <CalendarClock size={16} className="text-indigo-600" /> Horas Extras y Asuetos
            </CardTitle>
            <CardDescription className="text-xs">
              Cálculo automático según recargos de ley SV: Diurna (2.0×), Nocturna (2.5×), Descanso (+50% · 1.5×) y Asueto (2.0×).
            </CardDescription>
          </CardHeader>
          <CardContent className="p-4">
            <form onSubmit={handleAddOvertime} className="space-y-2.5 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">Colaborador</Label>
                  <select
                    value={otEmpId}
                    onChange={(e) => setOtEmpId(e.target.value)}
                    className="w-full h-9 mt-1 rounded-lg border border-border bg-background px-2 text-xs font-semibold"
                  >
                    {activeEmployees.map((e) => (
                      <option key={e.id} value={e.id}>{e.fullName}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">Fecha</Label>
                  <Input type="date" value={otDate} onChange={(e) => setOtDate(e.target.value)} className="h-9 mt-1 font-mono text-xs" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">Tipo de Recargo</Label>
                  <select
                    value={otType}
                    onChange={(e) => setOtType(e.target.value as HrOvertimeType)}
                    className="w-full h-9 mt-1 rounded-lg border border-border bg-background px-2 text-xs font-semibold"
                  >
                    <option value="DIURNA_2X">Diurna (+100% · 2.0×)</option>
                    <option value="NOCTURNA_2_5X">Nocturna (2.5×)</option>
                    <option value="DESCANSO_1_5X">Día de Descanso (+50% · 1.5× Art. 175 CT)</option>
                    <option value="ASUETO_2X">Asueto Laborado (+100% · 2.0× Art. 192 CT)</option>
                  </select>
                </div>
                <div>
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">Horas</Label>
                  <Input type="number" step="0.5" min="0.5" value={otHours} onChange={(e) => setOtHours(e.target.value)} className="h-9 mt-1 font-mono text-xs" />
                </div>
              </div>
              <Input value={otReason} onChange={(e) => setOtReason(e.target.value)} placeholder="Motivo (ej. Inventario nocturno, cierre de mes)" className="h-9 text-xs" />
              <div className="flex items-center justify-between pt-1">
                <span className="text-xs font-mono font-black text-indigo-600 dark:text-indigo-400">
                  Monto estimado: ${otPreview ? otPreview.totalUsd.toFixed(2) : '0.00'}
                </span>
                <Button type="submit" size="sm" disabled={otSaving || !otEmpId} className="h-9 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold gap-1">
                  <Plus size={13} /> Registrar Horas Extras
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* 2. INCAPACIDADES ISSS Y PERMISOS */}
        <Card className="rounded-2xl border-border bg-card shadow-sm">
          <CardHeader className="p-4 border-b border-border bg-amber-500/5">
            <CardTitle className="text-sm font-black flex items-center gap-2">
              <HeartPulse size={16} className="text-amber-600" /> Incapacidades ISSS y Permisos
            </CardTitle>
            <CardDescription className="text-xs">
              Incapacidad ISSS: días 1–3 al 75% empleador y día 4+ subsidio ISSS. Permisos con/sin goce y vacaciones gozadas.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-4">
            <form onSubmit={handleAddLeave} className="space-y-2.5 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">Colaborador</Label>
                  <select
                    value={lvEmpId}
                    onChange={(e) => setLvEmpId(e.target.value)}
                    className="w-full h-9 mt-1 rounded-lg border border-border bg-background px-2 text-xs font-semibold"
                  >
                    {activeEmployees.map((e) => (
                      <option key={e.id} value={e.id}>{e.fullName}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">Fecha Inicio</Label>
                  <Input type="date" value={lvDate} onChange={(e) => setLvDate(e.target.value)} className="h-9 mt-1 font-mono text-xs" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">Tipo de Novedad</Label>
                  <select
                    value={lvType}
                    onChange={(e) => setLvType(e.target.value as HrLeaveType)}
                    className="w-full h-9 mt-1 rounded-lg border border-border bg-background px-2 text-xs font-semibold"
                  >
                    <option value="INCAPACIDAD_ISSS">Incapacidad ISSS</option>
                    <option value="PERMISO_CON_GOCE">Permiso con Goce</option>
                    <option value="PERMISO_SIN_GOCE">Permiso sin Goce</option>
                    <option value="VACACION_GOZADA">Vacación Gozada</option>
                  </select>
                </div>
                <div>
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">Días</Label>
                  <Input type="number" min="1" step="1" value={lvDays} onChange={(e) => setLvDays(e.target.value)} className="h-9 mt-1 font-mono text-xs" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Input value={lvCert} onChange={(e) => setLvCert(e.target.value)} placeholder="N.° Cert. ISSS (opcional)" className="h-9 text-xs font-mono" />
                <Input value={lvReason} onChange={(e) => setLvReason(e.target.value)} placeholder="Observación" className="h-9 text-xs" />
              </div>
              <div className="flex justify-end pt-1">
                <Button type="submit" size="sm" disabled={lvSaving || !lvEmpId} className="h-9 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold gap-1">
                  <Plus size={13} /> Guardar Novedad
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* HISTORIAL DE HORAS EXTRAS, PERMISOS E INCAPACIDADES */}
      <Card className="rounded-2xl border-border bg-card shadow-sm">
        <CardHeader className="p-4 border-b border-border flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle className="text-sm font-black">Historial de Horas Extras, Permisos e Incapacidades</CardTitle>
            <CardDescription className="text-xs">
              {overtimeLeaves.length} registro(s) disponibles para importar a Planilla.
            </CardDescription>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={overtimeLeaves.length === 0}
            onClick={handleExportExcel}
            className="h-8 rounded-xl text-xs font-bold gap-1.5"
          >
            <Download size={13} /> Exportar Excel
          </Button>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <Table>
            <TableHeader className="bg-muted/40">
              <TableRow className="text-[10px] font-black uppercase">
                <TableHead className="px-4">Fecha</TableHead>
                <TableHead>Colaborador</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead>Observación / Cert.</TableHead>
                <TableHead className="text-right">Detalle / Monto</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody className="text-xs">
              {loading ? (
                <TableRow><TableCell colSpan={6} className="text-center py-8"><Loader2 className="animate-spin mx-auto h-4 w-4" /></TableCell></TableRow>
              ) : overtimeLeaves.length === 0 ? (
                <TableRow><TableCell colSpan={6} className="text-center py-10 text-muted-foreground">Sin horas extras, permisos ni incapacidades registradas.</TableCell></TableRow>
              ) : (
                overtimeLeaves.slice(0, 30).map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="px-4 font-mono text-[11px]">{r.date}</TableCell>
                    <TableCell>
                      <div className="font-bold">{r.employeeName}</div>
                      <div className="text-[10px] text-muted-foreground">{r.branchName}</div>
                    </TableCell>
                    <TableCell className="text-[11px] font-semibold">
                      {r.kind === 'OVERTIME' ? r.overtimeType : r.leaveType}
                    </TableCell>
                    <TableCell className="text-[11px] text-muted-foreground">
                      {[r.isssCertNumber ? `Cert. ${r.isssCertNumber}` : '', r.reason || ''].filter(Boolean).join(' · ') || '—'}
                    </TableCell>
                    <TableCell className="text-right font-mono text-[11px]">
                      {r.kind === 'OVERTIME' ? (
                        <span className="font-bold text-indigo-600 dark:text-indigo-400">
                          {r.hours}h · +${Number(r.amountUsd || 0).toFixed(2)}
                        </span>
                      ) : r.leaveType === 'PERMISO_SIN_GOCE' ? (
                        <span className="font-bold text-rose-600">
                          {r.days}d · -${Number(r.deductionUsd || 0).toFixed(2)}
                        </span>
                      ) : (
                        <span>
                          {r.days}d {r.isssSubsidyDays ? `(${r.employerPaidDays}d emp / ${r.isssSubsidyDays}d ISSS)` : ''}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <button
                        type="button"
                        onClick={() => handleDeleteRecord(r.id)}
                        className="text-muted-foreground hover:text-rose-600 p-1"
                        title="Eliminar registro"
                      >
                        <Trash2 size={12} />
                      </button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
