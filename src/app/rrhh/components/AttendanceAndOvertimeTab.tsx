'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  Download,
  HeartPulse,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Plus,
  Trash2,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import { verifySecurityPin } from '@/lib/credit-authorization';
import {
  calculateIsssLeaveSv,
  calculateOvertimeSv,
  loadHrAttendanceLogs,
  loadHrOvertimeAndLeaves,
  saveHrAttendanceLogs,
  saveHrOvertimeAndLeaves,
  type HrAttendanceRecord,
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
  const [attendanceLogs, setAttendanceLogs] = useState<HrAttendanceRecord[]>([]);
  const [overtimeLeaves, setOvertimeLeaves] = useState<HrOvertimeOrLeaveRecord[]>([]);

  // 1. Reloj Marcador con PIN
  const [clockEmpId, setClockEmpId] = useState('');
  const [clockPin, setClockPin] = useState('');
  const [shiftStartTime, setShiftStartTime] = useState('08:00');
  const [clockBusy, setClockBusy] = useState(false);

  // 2. Registro de Horas Extras
  const [otEmpId, setOtEmpId] = useState('');
  const [otDate, setOtDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [otType, setOtType] = useState<HrOvertimeType>('DIURNA_2X');
  const [otHours, setOtHours] = useState('2');
  const [otReason, setOtReason] = useState('');
  const [otSaving, setOtSaving] = useState(false);

  // 3. Permisos e Incapacidades ISSS
  const [lvEmpId, setLvEmpId] = useState('');
  const [lvDate, setLvDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [lvType, setLvType] = useState<HrLeaveType>('INCAPACIDAD_ISSS');
  const [lvDays, setLvDays] = useState('3');
  const [lvCert, setLvCert] = useState('');
  const [lvReason, setLvReason] = useState('');
  const [lvSaving, setLvSaving] = useState(false);

  useEffect(() => {
    setLoading(true);
    Promise.all([loadHrAttendanceLogs(), loadHrOvertimeAndLeaves()])
      .then(([att, ov]) => {
        setAttendanceLogs(att);
        setOvertimeLeaves(ov);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (activeEmployees.length > 0) {
      if (!clockEmpId) setClockEmpId(activeEmployees[0].id);
      if (!otEmpId) setOtEmpId(activeEmployees[0].id);
      if (!lvEmpId) setLvEmpId(activeEmployees[0].id);
    }
  }, [activeEmployees, clockEmpId, otEmpId, lvEmpId]);

  const nowDateStr = new Date().toISOString().slice(0, 10);

  const handleClockAction = async (mode: 'IN' | 'OUT') => {
    const emp = activeEmployees.find((e) => e.id === clockEmpId);
    if (!emp) {
      toast({ variant: 'destructive', title: 'Selecciona un colaborador' });
      return;
    }
    if (clockPin.trim().length < 4) {
      toast({ variant: 'destructive', title: 'PIN requerido', description: 'Ingresa el PIN personal o de encargado (mín. 4 dígitos).' });
      return;
    }
    setClockBusy(true);
    try {
      const pinRes = await verifySecurityPin(clockPin, emp.email || undefined);
      if (!pinRes.valid) {
        toast({ variant: 'destructive', title: 'PIN inválido', description: pinRes.error || 'Verifica el PIN.' });
        return;
      }

      const now = new Date();
      const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const todayStr = now.toISOString().slice(0, 10);

      if (mode === 'IN') {
        const [shH, shM] = shiftStartTime.split(':').map((n) => parseInt(n, 10) || 0);
        const shiftMin = shH * 60 + shM;
        const nowMin = now.getHours() * 60 + now.getMinutes();
        const lateMinutes = Math.max(0, nowMin - shiftMin);

        const newRec: HrAttendanceRecord = {
          id: `att-${crypto.randomUUID().slice(0, 10)}`,
          employeeId: emp.id,
          employeeName: emp.fullName,
          branchName: emp.branchName || 'General',
          date: todayStr,
          checkInTime: timeStr,
          isLate: lateMinutes > 5,
          lateMinutes,
          verifiedByPin: true,
          verifiedBy: pinRes.authorizedByName || emp.fullName,
          createdAt: now.toISOString(),
        };
        const next = [newRec, ...attendanceLogs];
        const res = await saveHrAttendanceLogs(next);
        if (!res.ok) throw new Error(res.error);
        setAttendanceLogs(next);
        setClockPin('');
        toast({
          title: `Entrada registrada (${timeStr}) ✓`,
          description:
            lateMinutes > 5
              ? `${emp.fullName} marcó con ${lateMinutes} min de retraso.`
              : `${emp.fullName} marcó puntual.`,
        });
      } else {
        const openIdx = attendanceLogs.findIndex(
          (r) => r.employeeId === emp.id && r.date === todayStr && !r.checkOutTime
        );
        if (openIdx < 0) {
          toast({
            variant: 'destructive',
            title: 'Sin entrada abierta hoy',
            description: `${emp.fullName} no tiene una marca de entrada abierta hoy (${todayStr}).`,
          });
          return;
        }
        const target = attendanceLogs[openIdx];
        const [inH, inM] = target.checkInTime.split(':').map((n) => parseInt(n, 10) || 0);
        const diffHrs = Number(
          Math.max(0, (now.getHours() * 60 + now.getMinutes() - (inH * 60 + inM)) / 60).toFixed(2)
        );
        const updated = attendanceLogs.map((r, idx) =>
          idx === openIdx ? { ...r, checkOutTime: timeStr, workedHours: diffHrs } : r
        );
        const res = await saveHrAttendanceLogs(updated);
        if (!res.ok) throw new Error(res.error);
        setAttendanceLogs(updated);
        setClockPin('');
        toast({
          title: `Salida registrada (${timeStr}) ✓`,
          description: `${emp.fullName} acumuló ${diffHrs} h hoy.`,
        });
      }
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error en marcación', description: err?.message });
    } finally {
      setClockBusy(false);
    }
  };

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
        description: `${emp.fullName} · ${hrs}h (${calc.multiplier}×).`,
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
        attendanceLogs.map((a) => ({
          Fecha: a.date,
          Colaborador: a.employeeName,
          Sucursal: a.branchName,
          Entrada: a.checkInTime,
          Salida: a.checkOutTime || 'Abierta',
          Horas: a.workedHours ?? '',
          Tardanza_Min: a.lateMinutes || 0,
        }))
      ),
      'Asistencia'
    );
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
      'Extras_e_Incapacidades'
    );
    XLSX.writeFile(wb, `Asistencia_Extras_Incapacidades_${nowDateStr}.xlsx`);
  };

  const selectedOtEmp = activeEmployees.find((e) => e.id === otEmpId);
  const otPreview = selectedOtEmp
    ? calculateOvertimeSv(selectedOtEmp.baseSalary, Number(otHours) || 0, otType)
    : null;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* 1. RELOJ MARCADOR CON PIN */}
        <Card className="rounded-2xl border-emerald-500/30 bg-card shadow-sm">
          <CardHeader className="p-4 border-b border-border bg-emerald-500/5">
            <CardTitle className="text-sm font-black flex items-center gap-2">
              <Clock size={16} className="text-emerald-600" /> Reloj Marcador con PIN
            </CardTitle>
            <CardDescription className="text-xs">
              Marcación diaria de Entrada y Salida verificada con PIN personal.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-4 space-y-3 text-xs">
            <div>
              <Label className="text-[10px] font-bold uppercase text-muted-foreground">Colaborador</Label>
              <select
                value={clockEmpId}
                onChange={(e) => setClockEmpId(e.target.value)}
                className="w-full h-9 mt-1 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold"
              >
                {activeEmployees.length === 0 && <option value="">Sin colaboradores activos</option>}
                {activeEmployees.map((e) => (
                  <option key={e.id} value={e.id}>{e.fullName}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-[10px] font-bold uppercase text-muted-foreground">Hora Entrada Turno</Label>
                <Input type="time" value={shiftStartTime} onChange={(e) => setShiftStartTime(e.target.value)} className="h-9 mt-1 font-mono text-xs" />
              </div>
              <div>
                <Label className="text-[10px] font-bold uppercase text-muted-foreground">PIN de Marcación *</Label>
                <Input
                  type="password"
                  value={clockPin}
                  onChange={(e) => setClockPin(e.target.value)}
                  placeholder="****"
                  className="h-9 mt-1 font-mono tracking-widest"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <Button
                type="button"
                disabled={clockBusy || !clockEmpId}
                onClick={() => handleClockAction('IN')}
                className="h-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black gap-1.5"
              >
                {clockBusy ? <Loader2 size={13} className="animate-spin" /> : <LogIn size={13} />}
                Marcar Entrada
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={clockBusy || !clockEmpId}
                onClick={() => handleClockAction('OUT')}
                className="h-9 rounded-xl border-indigo-500/40 text-indigo-700 dark:text-indigo-300 text-xs font-black gap-1.5"
              >
                <LogOut size={13} /> Marcar Salida
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* 2. HORAS EXTRAS Y ASUETOS SV */}
        <Card className="rounded-2xl border-border bg-card shadow-sm">
          <CardHeader className="p-4 border-b border-border bg-indigo-500/5">
            <CardTitle className="text-sm font-black flex items-center gap-2">
              <CalendarClock size={16} className="text-indigo-600" /> Horas Extras y Asuetos (CT SV)
            </CardTitle>
            <CardDescription className="text-xs">
              Diurna 2.0× · Nocturna 2.5× (+25% + 100%) · Asueto 2.0×.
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
                    className="w-full h-8 mt-1 rounded-lg border border-border bg-background px-2 text-xs font-semibold"
                  >
                    {activeEmployees.map((e) => (
                      <option key={e.id} value={e.id}>{e.fullName}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">Fecha</Label>
                  <Input type="date" value={otDate} onChange={(e) => setOtDate(e.target.value)} className="h-8 mt-1 font-mono text-xs" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">Tipo Recargo</Label>
                  <select
                    value={otType}
                    onChange={(e) => setOtType(e.target.value as HrOvertimeType)}
                    className="w-full h-8 mt-1 rounded-lg border border-border bg-background px-2 text-xs font-semibold"
                  >
                    <option value="DIURNA_2X">Diurna (+100% · 2.0×)</option>
                    <option value="NOCTURNA_2_5X">Nocturna (2.5×)</option>
                    <option value="ASUETO_2X">Asueto / Descanso (2.0×)</option>
                  </select>
                </div>
                <div>
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">Horas</Label>
                  <Input type="number" step="0.5" min="0.5" value={otHours} onChange={(e) => setOtHours(e.target.value)} className="h-8 mt-1 font-mono text-xs" />
                </div>
              </div>
              <Input value={otReason} onChange={(e) => setOtReason(e.target.value)} placeholder="Motivo (ej. Inventario nocturno)" className="h-8 text-xs" />
              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] font-mono font-black text-indigo-600 dark:text-indigo-400">
                  Monto: ${otPreview ? otPreview.totalUsd.toFixed(2) : '0.00'}
                </span>
                <Button type="submit" size="sm" disabled={otSaving || !otEmpId} className="h-8 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold gap-1">
                  <Plus size={12} /> Registrar
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* 3. INCAPACIDADES ISSS Y PERMISOS */}
        <Card className="rounded-2xl border-border bg-card shadow-sm">
          <CardHeader className="p-4 border-b border-border bg-amber-500/5">
            <CardTitle className="text-sm font-black flex items-center gap-2">
              <HeartPulse size={16} className="text-amber-600" /> Incapacidades ISSS y Permisos
            </CardTitle>
            <CardDescription className="text-xs">
              ISSS: días 1–3 patrono (75%), día 4+ subsidio ISSS.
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
                    className="w-full h-8 mt-1 rounded-lg border border-border bg-background px-2 text-xs font-semibold"
                  >
                    {activeEmployees.map((e) => (
                      <option key={e.id} value={e.id}>{e.fullName}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">Fecha Inicio</Label>
                  <Input type="date" value={lvDate} onChange={(e) => setLvDate(e.target.value)} className="h-8 mt-1 font-mono text-xs" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">Tipo</Label>
                  <select
                    value={lvType}
                    onChange={(e) => setLvType(e.target.value as HrLeaveType)}
                    className="w-full h-8 mt-1 rounded-lg border border-border bg-background px-2 text-xs font-semibold"
                  >
                    <option value="INCAPACIDAD_ISSS">Incapacidad ISSS</option>
                    <option value="PERMISO_CON_GOCE">Permiso con Goce</option>
                    <option value="PERMISO_SIN_GOCE">Permiso sin Goce</option>
                    <option value="VACACION_GOZADA">Vacación Gozada</option>
                  </select>
                </div>
                <div>
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">Días</Label>
                  <Input type="number" min="1" step="1" value={lvDays} onChange={(e) => setLvDays(e.target.value)} className="h-8 mt-1 font-mono text-xs" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Input value={lvCert} onChange={(e) => setLvCert(e.target.value)} placeholder="N.° Cert. ISSS (opc.)" className="h-8 text-xs font-mono" />
                <Input value={lvReason} onChange={(e) => setLvReason(e.target.value)} placeholder="Observación" className="h-8 text-xs" />
              </div>
              <div className="flex justify-end pt-1">
                <Button type="submit" size="sm" disabled={lvSaving || !lvEmpId} className="h-8 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold gap-1">
                  <Plus size={12} /> Guardar Novedad
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* HISTORIAL UNIFICADO */}
      <Card className="rounded-2xl border-border bg-card shadow-sm">
        <CardHeader className="p-4 border-b border-border flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle className="text-sm font-black">Bitácora de Marcaciones, Horas Extras e Incapacidades</CardTitle>
            <CardDescription className="text-xs">
              {attendanceLogs.length} marcación(es) · {overtimeLeaves.length} novedad(es) registradas.
            </CardDescription>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={attendanceLogs.length === 0 && overtimeLeaves.length === 0}
            onClick={handleExportExcel}
            className="h-8 rounded-xl text-xs font-bold gap-1.5"
          >
            <Download size={13} /> Exportar Excel
          </Button>
        </CardHeader>
        <CardContent className="p-4 grid grid-cols-1 xl:grid-cols-2 gap-4">
          {/* Tabla Marcaciones */}
          <div className="border border-border rounded-xl overflow-hidden">
            <div className="px-3 py-2 bg-muted/40 text-[10.5px] font-black uppercase text-muted-foreground">
              Últimas Marcaciones (Reloj PIN)
            </div>
            <Table>
              <TableHeader>
                <TableRow className="text-[10px]">
                  <TableHead>Fecha</TableHead>
                  <TableHead>Colaborador</TableHead>
                  <TableHead>Entrada / Salida</TableHead>
                  <TableHead className="text-right">Horas</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="text-xs">
                {loading ? (
                  <TableRow><TableCell colSpan={4} className="text-center py-8"><Loader2 className="animate-spin mx-auto h-4 w-4" /></TableCell></TableRow>
                ) : attendanceLogs.length === 0 ? (
                  <TableRow><TableCell colSpan={4} className="text-center py-8 text-muted-foreground">Sin marcaciones registradas todavía.</TableCell></TableRow>
                ) : (
                  attendanceLogs.slice(0, 15).map((a) => (
                    <TableRow key={a.id}>
                      <TableCell className="font-mono text-[11px]">{a.date}</TableCell>
                      <TableCell>
                        <div className="font-bold">{a.employeeName}</div>
                        <div className="text-[10px] text-muted-foreground">{a.branchName}</div>
                      </TableCell>
                      <TableCell className="font-mono text-[11px]">
                        <span>{a.checkInTime}</span> → <span>{a.checkOutTime || 'En turno'}</span>
                        {a.isLate && (
                          <Badge className="ml-1.5 bg-rose-500/15 text-rose-700 dark:text-rose-400 border border-rose-500/30 text-[9px]">
                            +{a.lateMinutes}m tarde
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right font-mono font-bold">
                        {a.workedHours !== undefined ? `${a.workedHours}h` : '—'}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>

          {/* Tabla Extras / Incapacidades */}
          <div className="border border-border rounded-xl overflow-hidden">
            <div className="px-3 py-2 bg-muted/40 text-[10.5px] font-black uppercase text-muted-foreground">
              Horas Extras, Permisos e Incapacidades ISSS
            </div>
            <Table>
              <TableHeader>
                <TableRow className="text-[10px]">
                  <TableHead>Fecha</TableHead>
                  <TableHead>Colaborador / Tipo</TableHead>
                  <TableHead className="text-right">Detalle / Monto</TableHead>
                  <TableHead className="w-8" />
                </TableRow>
              </TableHeader>
              <TableBody className="text-xs">
                {overtimeLeaves.length === 0 ? (
                  <TableRow><TableCell colSpan={4} className="text-center py-8 text-muted-foreground">Sin horas extras ni incapacidades registradas.</TableCell></TableRow>
                ) : (
                  overtimeLeaves.slice(0, 15).map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="font-mono text-[11px]">{r.date}</TableCell>
                      <TableCell>
                        <div className="font-bold">{r.employeeName}</div>
                        <div className="text-[10px] text-muted-foreground">
                          {r.kind === 'OVERTIME' ? r.overtimeType : r.leaveType}
                          {r.isssCertNumber ? ` · Cert. ${r.isssCertNumber}` : ''}
                        </div>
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
                        >
                          <Trash2 size={12} />
                        </button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
