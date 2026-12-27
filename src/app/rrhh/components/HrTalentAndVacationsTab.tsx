'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { useUser } from '@/supabase/use-user';
import type { HrEmployeeRecord } from '@/lib/hr-sv-2026';
import {
  loadHrPerformanceReviews,
  loadHrTrainings,
  loadHrVacations,
  saveHrPerformanceReviews,
  saveHrTrainings,
  saveHrVacations,
  type HrPerformanceReview,
  type HrTrainingRecord,
  type HrVacationRequest,
} from '@/lib/hr-talent';
import { Award, BookOpen, CalendarDays, CheckCircle2, Loader2, Plus, Star, Trash2, XCircle } from 'lucide-react';

interface Props {
  employees: HrEmployeeRecord[];
}

export default function HrTalentAndVacationsTab({ employees }: Props) {
  const { toast } = useToast();
  const { user } = useUser();

  const [subView, setSubView] = useState<'vacations' | 'performance' | 'training'>('vacations');
  const [loading, setLoading] = useState(true);

  const [vacations, setVacations] = useState<HrVacationRequest[]>([]);
  const [reviews, setReviews] = useState<HrPerformanceReview[]>([]);
  const [trainings, setTrainings] = useState<HrTrainingRecord[]>([]);

  const activeEmployees = useMemo(() => employees.filter((e) => e.status === 'ACTIVO'), [employees]);

  // Form Vacaciones
  const [vacEmpId, setVacEmpId] = useState('');
  const [vacStart, setVacStart] = useState('');
  const [vacEnd, setVacEnd] = useState('');
  const [vacDays, setVacDays] = useState('15');
  const [vacNotes, setVacNotes] = useState('');

  // Form Desempeño
  const [revEmpId, setRevEmpId] = useState('');
  const [revPeriod, setRevPeriod] = useState(() => new Date().toISOString().slice(0, 7));
  const [revGoals, setRevGoals] = useState('4');
  const [revQuality, setRevQuality] = useState('4');
  const [revTeam, setRevTeam] = useState('4');
  const [revComments, setRevComments] = useState('');

  // Form Capacitaciones
  const [trEmpId, setTrEmpId] = useState('');
  const [trTitle, setTrTitle] = useState('');
  const [trProvider, setTrProvider] = useState('');
  const [trDate, setTrDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [trHours, setTrHours] = useState('4');
  const [trStatus, setTrStatus] = useState<HrTrainingRecord['status']>('PROGRAMADA');

  useEffect(() => {
    Promise.all([loadHrVacations(), loadHrPerformanceReviews(), loadHrTrainings()])
      .then(([v, r, t]) => {
        setVacations(v);
        setReviews(r);
        setTrainings(t);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (activeEmployees.length > 0) {
      if (!vacEmpId) setVacEmpId(activeEmployees[0].id);
      if (!revEmpId) setRevEmpId(activeEmployees[0].id);
      if (!trEmpId) setTrEmpId(activeEmployees[0].id);
    }
  }, [activeEmployees, vacEmpId, revEmpId, trEmpId]);

  const approvedDaysByEmp = useMemo(() => {
    const year = new Date().getFullYear().toString();
    const map = new Map<string, number>();
    for (const v of vacations) {
      if (v.status === 'APROBADA' && String(v.startDate || '').startsWith(year)) {
        map.set(v.employeeId, (map.get(v.employeeId) || 0) + Number(v.days || 0));
      }
    }
    return map;
  }, [vacations]);

  const handleCreateVacation = async () => {
    const emp = activeEmployees.find((e) => e.id === vacEmpId);
    if (!emp || !vacStart || !vacEnd) {
      toast({ variant: 'destructive', title: 'Datos incompletos', description: 'Selecciona colaborador y fechas.' });
      return;
    }
    const next: HrVacationRequest = {
      id: `vac-${Date.now()}`,
      employeeId: emp.id,
      employeeName: emp.fullName,
      startDate: vacStart,
      endDate: vacEnd,
      days: Math.max(1, Number(vacDays) || 1),
      status: 'PENDIENTE',
      notes: vacNotes.trim(),
      createdAt: new Date().toISOString(),
    };
    const updated = [next, ...vacations];
    const res = await saveHrVacations(updated);
    if (!res.ok) {
      toast({ variant: 'destructive', title: 'Error', description: res.error });
      return;
    }
    setVacations(updated);
    setVacNotes('');
    toast({ title: 'Solicitud registrada', description: `Vacaciones registradas para ${emp.fullName}.` });
  };

  const handleUpdateVacationStatus = async (id: string, status: 'APROBADA' | 'RECHAZADA') => {
    const updated = vacations.map((v) => (v.id === id ? { ...v, status } : v));
    const res = await saveHrVacations(updated);
    if (res.ok) {
      setVacations(updated);
      toast({ title: status === 'APROBADA' ? 'Vacaciones aprobadas' : 'Solicitud rechazada' });
    }
  };

  const handleCreateReview = async () => {
    const emp = activeEmployees.find((e) => e.id === revEmpId);
    if (!emp) return;
    const g = Math.min(5, Math.max(1, Number(revGoals) || 3));
    const q = Math.min(5, Math.max(1, Number(revQuality) || 3));
    const t = Math.min(5, Math.max(1, Number(revTeam) || 3));
    const avg = Number(((g + q + t) / 3).toFixed(2));
    const next: HrPerformanceReview = {
      id: `rev-${Date.now()}`,
      employeeId: emp.id,
      employeeName: emp.fullName,
      period: revPeriod || new Date().toISOString().slice(0, 7),
      scoreGoals: g,
      scoreQuality: q,
      scoreTeamwork: t,
      averageScore: avg,
      reviewerName: user?.email || 'Gerencia',
      comments: revComments.trim(),
      createdAt: new Date().toISOString(),
    };
    const updated = [next, ...reviews];
    const res = await saveHrPerformanceReviews(updated);
    if (!res.ok) {
      toast({ variant: 'destructive', title: 'Error', description: res.error });
      return;
    }
    setReviews(updated);
    setRevComments('');
    toast({ title: 'Evaluación guardada', description: `${emp.fullName}: promedio ${avg.toFixed(2)} / 5.00.` });
  };

  const handleCreateTraining = async () => {
    const emp = activeEmployees.find((e) => e.id === trEmpId);
    if (!emp || !trTitle.trim()) {
      toast({ variant: 'destructive', title: 'Datos incompletos', description: 'Indica colaborador y nombre del curso.' });
      return;
    }
    const next: HrTrainingRecord = {
      id: `trn-${Date.now()}`,
      employeeId: emp.id,
      employeeName: emp.fullName,
      courseTitle: trTitle.trim(),
      provider: trProvider.trim() || 'Interno',
      date: trDate,
      hours: Math.max(1, Number(trHours) || 1),
      status: trStatus,
      createdAt: new Date().toISOString(),
    };
    const updated = [next, ...trainings];
    const res = await saveHrTrainings(updated);
    if (!res.ok) {
      toast({ variant: 'destructive', title: 'Error', description: res.error });
      return;
    }
    setTrainings(updated);
    setTrTitle('');
    setTrProvider('');
    toast({ title: 'Capacitación registrada', description: `${next.courseTitle} asignada a ${emp.fullName}.` });
  };

  const handleDeleteTraining = async (id: string) => {
    const updated = trainings.filter((t) => t.id !== id);
    const res = await saveHrTrainings(updated);
    if (res.ok) setTrainings(updated);
  };

  if (loading) {
    return (
      <div className="py-16 flex justify-center">
        <Loader2 className="animate-spin text-indigo-500" size={26} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-card border border-border/70 p-2 rounded-2xl">
        <div className="flex flex-wrap gap-1.5">
          <Button
            type="button"
            size="sm"
            variant={subView === 'vacations' ? 'default' : 'ghost'}
            onClick={() => setSubView('vacations')}
            className="rounded-xl text-xs font-bold gap-1.5"
          >
            <CalendarDays size={13} /> Vacaciones ({vacations.length})
          </Button>
          <Button
            type="button"
            size="sm"
            variant={subView === 'performance' ? 'default' : 'ghost'}
            onClick={() => setSubView('performance')}
            className="rounded-xl text-xs font-bold gap-1.5"
          >
            <Award size={13} /> Desempeño ({reviews.length})
          </Button>
          <Button
            type="button"
            size="sm"
            variant={subView === 'training' ? 'default' : 'ghost'}
            onClick={() => setSubView('training')}
            className="rounded-xl text-xs font-bold gap-1.5"
          >
            <BookOpen size={13} /> Capacitaciones ({trainings.length})
          </Button>
        </div>
      </div>

      {subView === 'vacations' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Card className="rounded-2xl border-border/70">
            <CardHeader className="p-4 pb-2">
              <CardTitle className="text-sm font-black">Nueva Solicitud de Vacaciones</CardTitle>
              <CardDescription className="text-xs">Control de 15 días anuales remunerados (+30% de recargo de ley).</CardDescription>
            </CardHeader>
            <CardContent className="p-4 pt-2 space-y-3 text-xs">
              <div className="space-y-1">
                <Label className="text-[11px] font-bold">Colaborador</Label>
                <select
                  value={vacEmpId}
                  onChange={(e) => setVacEmpId(e.target.value)}
                  className="w-full h-9 rounded-lg border border-border bg-background px-2.5 text-xs"
                >
                  {activeEmployees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.fullName} (Usados este año: {approvedDaysByEmp.get(e.id) || 0}/15 d)
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold">Desde</Label>
                  <Input type="date" value={vacStart} onChange={(e) => setVacStart(e.target.value)} className="h-9 text-xs" />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold">Hasta</Label>
                  <Input type="date" value={vacEnd} onChange={(e) => setVacEnd(e.target.value)} className="h-9 text-xs" />
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] font-bold">Días solicitados</Label>
                <Input type="number" min={1} max={30} value={vacDays} onChange={(e) => setVacDays(e.target.value)} className="h-9 text-xs font-mono" />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] font-bold">Observación</Label>
                <Input value={vacNotes} onChange={(e) => setVacNotes(e.target.value)} placeholder="Ej. Período anual correspondiente" className="h-9 text-xs" />
              </div>
              <Button type="button" onClick={handleCreateVacation} className="w-full h-9 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs gap-1.5">
                <Plus size={13} /> Registrar Solicitud
              </Button>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2 rounded-2xl border-border/70">
            <CardHeader className="p-4 pb-2">
              <CardTitle className="text-sm font-black">Control de Vacaciones</CardTitle>
              <CardDescription className="text-xs">Aprobación y seguimiento de días tomados por colaborador.</CardDescription>
            </CardHeader>
            <CardContent className="p-4 pt-2 space-y-2 max-h-[420px] overflow-y-auto">
              {vacations.length === 0 ? (
                <p className="py-10 text-center text-xs text-muted-foreground">No hay solicitudes de vacaciones registradas.</p>
              ) : (
                vacations.map((v) => (
                  <div key={v.id} className="p-3 rounded-xl bg-muted/30 border border-border/60 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-black text-foreground">{v.employeeName}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {v.startDate} → {v.endDate} · <span className="font-bold text-foreground">{v.days} días</span>
                        {v.notes ? ` · ${v.notes}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Badge
                        variant="outline"
                        className={`text-[10px] font-black ${
                          v.status === 'APROBADA'
                            ? 'border-emerald-500/40 text-emerald-600 bg-emerald-500/10'
                            : v.status === 'RECHAZADA'
                            ? 'border-rose-500/40 text-rose-600 bg-rose-500/10'
                            : 'border-amber-500/40 text-amber-600 bg-amber-500/10'
                        }`}
                      >
                        {v.status}
                      </Badge>
                      {v.status === 'PENDIENTE' && (
                        <>
                          <Button size="sm" variant="outline" onClick={() => handleUpdateVacationStatus(v.id, 'APROBADA')} className="h-7 px-2 text-[11px] text-emerald-600 border-emerald-500/30">
                            <CheckCircle2 size={12} />
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => handleUpdateVacationStatus(v.id, 'RECHAZADA')} className="h-7 px-2 text-[11px] text-rose-600 border-rose-500/30">
                            <XCircle size={12} />
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {subView === 'performance' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Card className="rounded-2xl border-border/70">
            <CardHeader className="p-4 pb-2">
              <CardTitle className="text-sm font-black">Nueva Evaluación</CardTitle>
              <CardDescription className="text-xs">Califica de 1 a 5 por período y deja retroalimentación documentada.</CardDescription>
            </CardHeader>
            <CardContent className="p-4 pt-2 space-y-3 text-xs">
              <div className="space-y-1">
                <Label className="text-[11px] font-bold">Colaborador</Label>
                <select value={revEmpId} onChange={(e) => setRevEmpId(e.target.value)} className="w-full h-9 rounded-lg border border-border bg-background px-2.5 text-xs">
                  {activeEmployees.map((e) => (
                    <option key={e.id} value={e.id}>{e.fullName}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] font-bold">Período</Label>
                <Input type="month" value={revPeriod} onChange={(e) => setRevPeriod(e.target.value)} className="h-9 text-xs" />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-1">
                  <Label className="text-[10px] font-bold">Metas (1-5)</Label>
                  <Input type="number" min={1} max={5} value={revGoals} onChange={(e) => setRevGoals(e.target.value)} className="h-8 text-xs font-mono" />
                </div>
                <div className="space-y-1">
                  <Label className="text-[10px] font-bold">Calidad (1-5)</Label>
                  <Input type="number" min={1} max={5} value={revQuality} onChange={(e) => setRevQuality(e.target.value)} className="h-8 text-xs font-mono" />
                </div>
                <div className="space-y-1">
                  <Label className="text-[10px] font-bold">Equipo (1-5)</Label>
                  <Input type="number" min={1} max={5} value={revTeam} onChange={(e) => setRevTeam(e.target.value)} className="h-8 text-xs font-mono" />
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] font-bold">Comentarios / Acuerdos</Label>
                <Input value={revComments} onChange={(e) => setRevComments(e.target.value)} placeholder="Fortalezas y oportunidades de mejora" className="h-9 text-xs" />
              </div>
              <Button type="button" onClick={handleCreateReview} className="w-full h-9 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs gap-1.5">
                <Star size={13} /> Guardar Evaluación
              </Button>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2 rounded-2xl border-border/70">
            <CardHeader className="p-4 pb-2">
              <CardTitle className="text-sm font-black">Historial de Desempeño</CardTitle>
              <CardDescription className="text-xs">Resultados registrados por período y evaluador.</CardDescription>
            </CardHeader>
            <CardContent className="p-4 pt-2 space-y-2 max-h-[420px] overflow-y-auto">
              {reviews.length === 0 ? (
                <p className="py-10 text-center text-xs text-muted-foreground">Aún no hay evaluaciones de desempeño registradas.</p>
              ) : (
                reviews.map((r) => (
                  <div key={r.id} className="p-3 rounded-xl bg-muted/30 border border-border/60 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-black text-foreground">{r.employeeName} · <span className="font-mono text-muted-foreground">{r.period}</span></p>
                      <p className="text-[11px] text-muted-foreground">
                        Metas: {r.scoreGoals}/5 · Calidad: {r.scoreQuality}/5 · Equipo: {r.scoreTeamwork}/5
                      </p>
                      {r.comments && <p className="text-[11px] text-foreground/85 mt-1">{r.comments}</p>}
                    </div>
                    <Badge className="bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30 font-mono font-black text-xs">
                      ★ {r.averageScore.toFixed(2)} / 5
                    </Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {subView === 'training' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Card className="rounded-2xl border-border/70">
            <CardHeader className="p-4 pb-2">
              <CardTitle className="text-sm font-black">Registrar Capacitación</CardTitle>
              <CardDescription className="text-xs">Lleva control de cursos, certificaciones y horas de formación.</CardDescription>
            </CardHeader>
            <CardContent className="p-4 pt-2 space-y-3 text-xs">
              <div className="space-y-1">
                <Label className="text-[11px] font-bold">Colaborador</Label>
                <select value={trEmpId} onChange={(e) => setTrEmpId(e.target.value)} className="w-full h-9 rounded-lg border border-border bg-background px-2.5 text-xs">
                  {activeEmployees.map((e) => (
                    <option key={e.id} value={e.id}>{e.fullName}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] font-bold">Nombre del Curso / Taller</Label>
                <Input value={trTitle} onChange={(e) => setTrTitle(e.target.value)} placeholder="Ej. Atención al Cliente y Facturación" className="h-9 text-xs" />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] font-bold">Institución / Instructor</Label>
                <Input value={trProvider} onChange={(e) => setTrProvider(e.target.value)} placeholder="Ej. INCAF / Interno" className="h-9 text-xs" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold">Fecha</Label>
                  <Input type="date" value={trDate} onChange={(e) => setTrDate(e.target.value)} className="h-9 text-xs" />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold">Horas</Label>
                  <Input type="number" min={1} value={trHours} onChange={(e) => setTrHours(e.target.value)} className="h-9 text-xs font-mono" />
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] font-bold">Estado</Label>
                <select value={trStatus} onChange={(e) => setTrStatus(e.target.value as any)} className="w-full h-9 rounded-lg border border-border bg-background px-2.5 text-xs">
                  <option value="PROGRAMADA">Programada</option>
                  <option value="EN_CURSO">En curso</option>
                  <option value="COMPLETADA">Completada</option>
                </select>
              </div>
              <Button type="button" onClick={handleCreateTraining} className="w-full h-9 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs gap-1.5">
                <Plus size={13} /> Guardar Capacitación
              </Button>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2 rounded-2xl border-border/70">
            <CardHeader className="p-4 pb-2">
              <CardTitle className="text-sm font-black">Plan y Registro de Capacitaciones</CardTitle>
              <CardDescription className="text-xs">Historial formativo del personal.</CardDescription>
            </CardHeader>
            <CardContent className="p-4 pt-2 space-y-2 max-h-[420px] overflow-y-auto">
              {trainings.length === 0 ? (
                <p className="py-10 text-center text-xs text-muted-foreground">Sin capacitaciones registradas todavía.</p>
              ) : (
                trainings.map((t) => (
                  <div key={t.id} className="p-3 rounded-xl bg-muted/30 border border-border/60 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-black text-foreground">{t.courseTitle}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {t.employeeName} · {t.provider} · {t.date} ({t.hours} h)
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Badge variant="outline" className="text-[10px] font-bold">
                        {t.status.replace('_', ' ')}
                      </Badge>
                      <Button size="icon" variant="ghost" onClick={() => handleDeleteTraining(t.id)} className="h-7 w-7 text-rose-500">
                        <Trash2 size={12} />
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
