'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import {
  calculateInspectionScore,
  computeEmployeeOperationalKpis,
  DEFAULT_HR_OPERATIONAL_KPI_CONFIG,
  detectOperationalRoleProfile,
  loadHrOperationalKpiConfig,
  loadHrWorkplaceInspections,
  ROLE_PROFILE_META,
  saveHrOperationalKpiConfig,
  saveHrWorkplaceInspections,
  type EmployeeOperationalKpiSummary,
  type HrOperationalKpiConfig,
  type HrOperationalRoleProfile,
  type HrWorkplaceInspectionItem,
  type HrWorkplaceInspectionRecord,
  type InspectionRating,
} from '@/lib/hr-operational-kpi';
import {
  Activity,
  Award,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Loader2,
  Plus,
  RefreshCw,
  Settings2,
  Sparkles,
  Star,
  Trash2,
  XCircle,
} from 'lucide-react';

interface Props {
  employees: HrEmployeeRecord[];
}

export default function HrTalentAndVacationsTab({ employees }: Props) {
  const { toast } = useToast();
  const { user } = useUser();

  const [subView, setSubView] = useState<'vacations' | 'performance' | 'training'>('vacations');
  const [perfPanel, setPerfPanel] = useState<'kpi' | 'inspection' | 'reviews'>('kpi');
  const [loading, setLoading] = useState(true);

  const [vacations, setVacations] = useState<HrVacationRequest[]>([]);
  const [reviews, setReviews] = useState<HrPerformanceReview[]>([]);
  const [trainings, setTrainings] = useState<HrTrainingRecord[]>([]);

  // Motor de Desempeño Operativo + Inspecciones de Puesto
  const [kpiPeriod, setKpiPeriod] = useState(() => new Date().toISOString().slice(0, 7));
  const [kpiConfig, setKpiConfig] = useState<HrOperationalKpiConfig>(DEFAULT_HR_OPERATIONAL_KPI_CONFIG);
  const [inspections, setInspections] = useState<HrWorkplaceInspectionRecord[]>([]);
  const [kpiSummaries, setKpiSummaries] = useState<EmployeeOperationalKpiSummary[]>([]);
  const [kpiLoading, setKpiLoading] = useState(false);
  const [showSlaConfig, setShowSlaConfig] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [configChecklistRole, setConfigChecklistRole] = useState<HrOperationalRoleProfile>('BODEGA');
  const [newCriterionText, setNewCriterionText] = useState('');

  const activeEmployees = useMemo(() => employees.filter((e) => e.status === 'ACTIVO'), [employees]);

  // Form Vacaciones
  const [vacEmpId, setVacEmpId] = useState('');
  const [vacStart, setVacStart] = useState('');
  const [vacEnd, setVacEnd] = useState('');
  const [vacDays, setVacDays] = useState('15');
  const [vacNotes, setVacNotes] = useState('');

  // Form Inspección de Puesto y Rutinas (5S / Orden y Mantenimiento)
  const [inspEmpId, setInspEmpId] = useState('');
  const [inspRoleOverride, setInspRoleOverride] = useState<HrOperationalRoleProfile>('BODEGA');
  const [inspDate, setInspDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [inspRatings, setInspRatings] = useState<Record<string, InspectionRating>>({});
  const [inspNotes, setInspNotes] = useState('');

  // Form Desempeño Oficial
  const [revEmpId, setRevEmpId] = useState('');
  const [revPeriod, setRevPeriod] = useState(() => new Date().toISOString().slice(0, 7));
  const [revGoals, setRevGoals] = useState('4');
  const [revQuality, setRevQuality] = useState('4');
  const [revTeam, setRevTeam] = useState('4');
  const [revComments, setRevComments] = useState('');
  const [revAutoLoaded, setRevAutoLoaded] = useState(false);

  // Form Capacitaciones
  const [trEmpId, setTrEmpId] = useState('');
  const [trTitle, setTrTitle] = useState('');
  const [trProvider, setTrProvider] = useState('');
  const [trDate, setTrDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [trHours, setTrHours] = useState('4');
  const [trStatus, setTrStatus] = useState<HrTrainingRecord['status']>('PROGRAMADA');

  useEffect(() => {
    Promise.all([
      loadHrVacations(),
      loadHrPerformanceReviews(),
      loadHrTrainings(),
      loadHrOperationalKpiConfig(),
      loadHrWorkplaceInspections(),
    ])
      .then(([v, r, t, cfg, ins]) => {
        setVacations(v);
        setReviews(r);
        setTrainings(t);
        setKpiConfig(cfg);
        setInspections(ins);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (activeEmployees.length > 0) {
      if (!vacEmpId) setVacEmpId(activeEmployees[0].id);
      if (!revEmpId) setRevEmpId(activeEmployees[0].id);
      if (!trEmpId) setTrEmpId(activeEmployees[0].id);
      if (!inspEmpId) {
        setInspEmpId(activeEmployees[0].id);
        setInspRoleOverride(detectOperationalRoleProfile(activeEmployees[0]));
      }
    }
  }, [activeEmployees, vacEmpId, revEmpId, trEmpId, inspEmpId]);

  const refreshOperationalKpis = useCallback(
    async (
      periodToUse = kpiPeriod,
      cfgToUse = kpiConfig,
      insToUse = inspections
    ) => {
      if (activeEmployees.length === 0) {
        setKpiSummaries([]);
        return;
      }
      setKpiLoading(true);
      try {
        const res = await computeEmployeeOperationalKpis({
          employees: activeEmployees,
          period: periodToUse,
          config: cfgToUse,
          inspections: insToUse,
        });
        setKpiSummaries(res);
      } finally {
        setKpiLoading(false);
      }
    },
    [activeEmployees, kpiPeriod, kpiConfig, inspections]
  );

  useEffect(() => {
    if (!loading && subView === 'performance') {
      void refreshOperationalKpis(kpiPeriod, kpiConfig, inspections);
    }
  }, [loading, subView, kpiPeriod, activeEmployees.length, refreshOperationalKpis, kpiConfig, inspections]);

  // Inicializar ratings por defecto al cambiar perfil de inspección o checklist
  const activeChecklist = useMemo(
    () => kpiConfig.checklists[inspRoleOverride] || [],
    [kpiConfig, inspRoleOverride]
  );

  useEffect(() => {
    const next: Record<string, InspectionRating> = {};
    for (const item of activeChecklist) {
      next[item.id] = inspRatings[item.id] || 'CUMPLE';
    }
    setInspRatings(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inspRoleOverride, activeChecklist.length]);

  const liveInspectionItems: HrWorkplaceInspectionItem[] = useMemo(
    () =>
      activeChecklist.map((c) => ({
        criterionId: c.id,
        label: c.label,
        rating: inspRatings[c.id] || 'CUMPLE',
      })),
    [activeChecklist, inspRatings]
  );

  const liveInspectionPreview = useMemo(
    () => calculateInspectionScore(liveInspectionItems),
    [liveInspectionItems]
  );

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

  const kpiSummaryByEmp = useMemo(() => {
    const map = new Map<string, EmployeeOperationalKpiSummary>();
    for (const row of kpiSummaries) {
      map.set(row.employeeId, row);
    }
    return map;
  }, [kpiSummaries]);

  const periodInspections = useMemo(
    () => inspections.filter((i) => i.period === kpiPeriod),
    [inspections, kpiPeriod]
  );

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

  const handleSelectInspectionEmployee = (empId: string) => {
    setInspEmpId(empId);
    const emp = activeEmployees.find((e) => e.id === empId);
    if (emp) {
      setInspRoleOverride(detectOperationalRoleProfile(emp));
    }
  };

  const handleSaveInspection = async () => {
    const emp = activeEmployees.find((e) => e.id === inspEmpId);
    if (!emp) {
      toast({ variant: 'destructive', title: 'Colaborador requerido', description: 'Selecciona un colaborador activo.' });
      return;
    }
    if (liveInspectionItems.length === 0) {
      toast({ variant: 'destructive', title: 'Sin criterios', description: 'Agrega al menos un criterio para este puesto.' });
      return;
    }
    const { scoreOutOf5, compliancePct } = calculateInspectionScore(liveInspectionItems);
    const cleanDate = inspDate || new Date().toISOString().slice(0, 10);
    const next: HrWorkplaceInspectionRecord = {
      id: `insp-${Date.now()}`,
      employeeId: emp.id,
      employeeName: emp.fullName,
      roleProfile: inspRoleOverride,
      period: cleanDate.slice(0, 7),
      date: cleanDate,
      items: liveInspectionItems,
      scoreOutOf5,
      compliancePct,
      inspectorName: user?.email || 'Encargado',
      notes: inspNotes.trim(),
      createdAt: new Date().toISOString(),
    };
    const updated = [next, ...inspections];
    const res = await saveHrWorkplaceInspections(updated);
    if (!res.ok) {
      toast({ variant: 'destructive', title: 'Error', description: res.error });
      return;
    }
    setInspections(updated);
    setInspNotes('');
    toast({
      title: 'Inspección de puesto guardada',
      description: `${emp.fullName}: ${compliancePct}% de cumplimiento (${scoreOutOf5.toFixed(2)} / 5.00).`,
    });
    void refreshOperationalKpis(kpiPeriod, kpiConfig, updated);
  };

  const handleDeleteInspection = async (id: string) => {
    const updated = inspections.filter((i) => i.id !== id);
    const res = await saveHrWorkplaceInspections(updated);
    if (res.ok) {
      setInspections(updated);
      void refreshOperationalKpis(kpiPeriod, kpiConfig, updated);
    }
  };

  const handlePrefillReviewFromKpi = (summary: EmployeeOperationalKpiSummary) => {
    setRevEmpId(summary.employeeId);
    setRevPeriod(summary.period);
    setRevGoals(summary.suggestedGoalsScore.toFixed(1));
    setRevQuality(summary.suggestedQualityScore.toFixed(1));
    setRevTeam(summary.suggestedWorkplaceScore.toFixed(1));
    setRevComments(
      summary.highlights.length > 0
        ? `Respaldo operativo (${summary.period}): ${summary.highlights.join(' | ')}`
        : ''
    );
    setRevAutoLoaded(true);
    setPerfPanel('reviews');
    toast({
      title: 'Puntaje real cargado',
      description: `Se precargaron los indicadores reales de ${summary.employeeName}. Revisa y guarda la evaluación.`,
    });
  };

  const handleCreateReview = async () => {
    const emp = activeEmployees.find((e) => e.id === revEmpId);
    if (!emp) return;
    const g = Math.min(5, Math.max(1, Number(revGoals) || 3));
    const q = Math.min(5, Math.max(1, Number(revQuality) || 3));
    const t = Math.min(5, Math.max(1, Number(revTeam) || 3));
    const autoWeight = Math.min(1, Math.max(0, kpiConfig.autoKpiWeightPct / 100));
    const workplaceWeight = 1 - autoWeight;
    const avg = Number((((g + q) / 2) * autoWeight + t * workplaceWeight).toFixed(2));
    const summary = kpiSummaryByEmp.get(emp.id);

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
      operationalSnapshot: summary
        ? {
            roleProfile: summary.roleProfile,
            highlights: summary.highlights,
            avgDispatchMinutes: summary.avgDispatchMinutes,
            dispatchWithinSlaPct: summary.dispatchWithinSlaPct,
            cashAccuracyPct: summary.cashAccuracyPct,
            inspectionCompliancePct: summary.inspectionCompliancePct,
            autoGenerated: revAutoLoaded,
          }
        : undefined,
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
    setRevAutoLoaded(false);
    toast({ title: 'Evaluación guardada', description: `${emp.fullName}: resultado ${avg.toFixed(2)} / 5.00.` });
  };

  const handleSaveKpiConfig = async () => {
    setSavingConfig(true);
    try {
      const res = await saveHrOperationalKpiConfig(kpiConfig);
      if (!res.ok) {
        toast({ variant: 'destructive', title: 'Error guardando metas', description: res.error });
        return;
      }
      toast({ title: 'Metas y criterios actualizados', description: 'Los indicadores se recalcularon con la nueva configuración.' });
      setShowSlaConfig(false);
      void refreshOperationalKpis(kpiPeriod, kpiConfig, inspections);
    } finally {
      setSavingConfig(false);
    }
  };

  const handleAddCriterion = () => {
    const clean = newCriterionText.trim();
    if (!clean) return;
    setKpiConfig((prev) => ({
      ...prev,
      checklists: {
        ...prev.checklists,
        [configChecklistRole]: [
          ...(prev.checklists[configChecklistRole] || []),
          { id: `${configChecklistRole.toLowerCase()}-${Date.now()}`, label: clean },
        ],
      },
    }));
    setNewCriterionText('');
  };

  const handleRemoveCriterion = (role: HrOperationalRoleProfile, criterionId: string) => {
    setKpiConfig((prev) => ({
      ...prev,
      checklists: {
        ...prev.checklists,
        [role]: (prev.checklists[role] || []).filter((c) => c.id !== criterionId),
      },
    }));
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
        <div className="space-y-4">
          {/* Barra de control del motor de desempeño operativo */}
          <Card className="rounded-2xl border-border/70">
            <CardContent className="p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant={perfPanel === 'kpi' ? 'default' : 'outline'}
                  onClick={() => setPerfPanel('kpi')}
                  className="rounded-xl text-xs font-bold gap-1.5"
                >
                  <Activity size={13} /> Indicadores Automáticos
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={perfPanel === 'inspection' ? 'default' : 'outline'}
                  onClick={() => setPerfPanel('inspection')}
                  className="rounded-xl text-xs font-bold gap-1.5"
                >
                  <ClipboardCheck size={13} /> Inspección de Puesto ({periodInspections.length})
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={perfPanel === 'reviews' ? 'default' : 'outline'}
                  onClick={() => setPerfPanel('reviews')}
                  className="rounded-xl text-xs font-bold gap-1.5"
                >
                  <Star size={13} /> Evaluaciones ({reviews.length})
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5">
                  <Label className="text-[11px] font-bold text-muted-foreground">Período</Label>
                  <Input
                    type="month"
                    value={kpiPeriod}
                    onChange={(e) => {
                      setKpiPeriod(e.target.value);
                      setRevPeriod(e.target.value);
                    }}
                    className="h-8 w-36 text-xs"
                  />
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void refreshOperationalKpis(kpiPeriod, kpiConfig, inspections)}
                  disabled={kpiLoading}
                  className="h-8 rounded-xl text-xs gap-1.5"
                >
                  <RefreshCw size={12} className={kpiLoading ? 'animate-spin' : ''} /> Actualizar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={showSlaConfig ? 'default' : 'outline'}
                  onClick={() => setShowSlaConfig((v) => !v)}
                  className="h-8 rounded-xl text-xs gap-1.5"
                >
                  <Settings2 size={12} /> Metas y Criterios
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Panel configurable de Metas SLA y Criterios por Puesto */}
          {showSlaConfig && (
            <Card className="rounded-2xl border-indigo-500/30 bg-indigo-500/5">
              <CardHeader className="p-4 pb-2">
                <CardTitle className="text-sm font-black">Configuración de Metas Operativas y Listas de Chequeo</CardTitle>
                <CardDescription className="text-xs">
                  Define los tiempos objetivo y los criterios de orden y mantenimiento por puesto. El puntaje oficial combina {kpiConfig.autoKpiWeightPct}% operación real del sistema y {100 - kpiConfig.autoKpiWeightPct}% inspección de puesto.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-4 pt-2 space-y-4 text-xs">
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold">Meta despacho bodega (min)</Label>
                    <Input
                      type="number"
                      min={1}
                      max={240}
                      value={kpiConfig.warehouseDispatchSlaMinutes}
                      onChange={(e) =>
                        setKpiConfig((p) => ({ ...p, warehouseDispatchSlaMinutes: Math.max(1, Number(e.target.value) || 15) }))
                      }
                      className="h-8 text-xs font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold">Despachos ref. / mes</Label>
                    <Input
                      type="number"
                      min={1}
                      value={kpiConfig.warehouseMonthlyTargetDispatches}
                      onChange={(e) =>
                        setKpiConfig((p) => ({ ...p, warehouseMonthlyTargetDispatches: Math.max(1, Number(e.target.value) || 20) }))
                      }
                      className="h-8 text-xs font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold">Ventas ref. / mes</Label>
                    <Input
                      type="number"
                      min={1}
                      value={kpiConfig.salesMonthlyTargetDocs}
                      onChange={(e) =>
                        setKpiConfig((p) => ({ ...p, salesMonthlyTargetDocs: Math.max(1, Number(e.target.value) || 40) }))
                      }
                      className="h-8 text-xs font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold">Meta entrega ruta (min)</Label>
                    <Input
                      type="number"
                      min={5}
                      value={kpiConfig.driverDeliverySlaMinutes}
                      onChange={(e) =>
                        setKpiConfig((p) => ({ ...p, driverDeliverySlaMinutes: Math.max(5, Number(e.target.value) || 45) }))
                      }
                      className="h-8 text-xs font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold">Peso operación real (%)</Label>
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      value={kpiConfig.autoKpiWeightPct}
                      onChange={(e) =>
                        setKpiConfig((p) => ({ ...p, autoKpiWeightPct: Math.min(100, Math.max(0, Number(e.target.value) || 70)) }))
                      }
                      className="h-8 text-xs font-mono"
                    />
                  </div>
                </div>

                <div className="space-y-2 border-t border-border/60 pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label className="text-xs font-black">Criterios de Orden y Mantenimiento por Puesto</Label>
                    <div className="flex flex-wrap gap-1">
                      {(['BODEGA', 'CAJA_VENTAS', 'MOTORISTA', 'ADMIN'] as HrOperationalRoleProfile[]).map((role) => (
                        <Button
                          key={role}
                          type="button"
                          size="sm"
                          variant={configChecklistRole === role ? 'default' : 'outline'}
                          onClick={() => setConfigChecklistRole(role)}
                          className="h-7 rounded-lg text-[11px] font-bold"
                        >
                          {ROLE_PROFILE_META[role].shortLabel}
                        </Button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    {(kpiConfig.checklists[configChecklistRole] || []).map((c) => (
                      <div key={c.id} className="flex items-center justify-between gap-2 p-2 rounded-lg bg-background border border-border/60">
                        <span className="text-xs">{c.label}</span>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          onClick={() => handleRemoveCriterion(configChecklistRole, c.id)}
                          className="h-6 w-6 text-rose-500 shrink-0"
                        >
                          <Trash2 size={12} />
                        </Button>
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <Input
                      value={newCriterionText}
                      onChange={(e) => setNewCriterionText(e.target.value)}
                      placeholder="Nuevo criterio de orden, limpieza o rutina para este puesto..."
                      className="h-8 text-xs"
                    />
                    <Button type="button" size="sm" variant="outline" onClick={handleAddCriterion} className="h-8 text-xs font-bold gap-1 shrink-0">
                      <Plus size={12} /> Agregar
                    </Button>
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <Button type="button" size="sm" variant="ghost" onClick={() => setShowSlaConfig(false)} className="h-8 text-xs">
                    Cancelar
                  </Button>
                  <Button type="button" size="sm" onClick={handleSaveKpiConfig} disabled={savingConfig} className="h-8 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold">
                    {savingConfig ? 'Guardando...' : 'Guardar Configuración'}
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* SUBVISTA 1: Tablero de Indicadores Automáticos del ERP */}
          {perfPanel === 'kpi' && (
            <Card className="rounded-2xl border-border/70">
              <CardHeader className="p-4 pb-2">
                <CardTitle className="text-sm font-black flex items-center gap-2">
                  <Activity size={15} className="text-indigo-500" />
                  Desempeño Operativo Automático ({kpiPeriod})
                </CardTitle>
                <CardDescription className="text-xs">
                  Medición objetiva extraída directamente de despachos de bodega, ventas, cierres de caja, rutas e inspecciones de puesto del período.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-4 pt-2 space-y-2.5">
                {kpiLoading ? (
                  <div className="py-12 flex items-center justify-center gap-2 text-xs text-muted-foreground">
                    <Loader2 size={18} className="animate-spin text-indigo-500" /> Calculando indicadores reales del período...
                  </div>
                ) : kpiSummaries.length === 0 ? (
                  <p className="py-10 text-center text-xs text-muted-foreground">
                    No hay colaboradores activos registrados en Expedientes.
                  </p>
                ) : (
                  kpiSummaries.map((row) => {
                    const roleMeta = ROLE_PROFILE_META[row.roleProfile];
                    return (
                      <div
                        key={row.employeeId}
                        className="p-3.5 rounded-xl bg-muted/25 border border-border/70 flex flex-col md:flex-row md:items-center justify-between gap-3"
                      >
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-xs font-black text-foreground">{row.employeeName}</p>
                            <Badge variant="outline" className={`text-[10px] font-bold ${roleMeta.badgeClass}`}>
                              {roleMeta.shortLabel}
                            </Badge>
                            <span className="text-[11px] text-muted-foreground">
                              {row.position} · {row.branchName}
                            </span>
                          </div>

                          {row.highlights.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5">
                              {row.highlights.map((h, idx) => (
                                <span
                                  key={idx}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-background border border-border/60 text-[11px] text-foreground/90 font-medium"
                                >
                                  {h}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <p className="text-[11px] text-muted-foreground">
                              Sin movimientos registrados a su nombre en {kpiPeriod}. Registra una inspección de puesto o verifica su correo/nombre en operaciones.
                            </p>
                          )}

                          <div className="flex flex-wrap items-center gap-3 text-[10px] text-muted-foreground pt-0.5">
                            <span>Eficiencia: <strong className="text-foreground">{row.suggestedGoalsScore.toFixed(1)}/5</strong></span>
                            <span>Calidad/SLA: <strong className="text-foreground">{row.suggestedQualityScore.toFixed(1)}/5</strong></span>
                            <span>
                              Orden/Puesto:{' '}
                              <strong className="text-foreground">
                                {row.inspectionAvgScore !== null ? `${row.inspectionAvgScore.toFixed(1)}/5` : 'Sin inspección'}
                              </strong>
                            </span>
                            {row.avgDispatchMinutes !== null && (
                              <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-bold">
                                <Clock size={11} /> Despacho prom: {row.avgDispatchMinutes} min
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <Badge className="bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30 font-mono font-black text-xs px-2.5 py-1">
                            ★ {row.suggestedOverallScore.toFixed(2)} / 5
                          </Badge>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              handleSelectInspectionEmployee(row.employeeId);
                              setPerfPanel('inspection');
                            }}
                            className="h-8 rounded-xl text-[11px] font-bold gap-1"
                          >
                            <ClipboardCheck size={12} /> Inspeccionar
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => handlePrefillReviewFromKpi(row)}
                            className="h-8 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold gap-1"
                          >
                            <Sparkles size={12} /> Evaluar Mes
                          </Button>
                        </div>
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>
          )}

          {/* SUBVISTA 2: Inspección Rápida de Puesto y Rutinas (Encargado) */}
          {perfPanel === 'inspection' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <Card className="lg:col-span-2 rounded-2xl border-border/70">
                <CardHeader className="p-4 pb-2">
                  <CardTitle className="text-sm font-black">Inspección Rápida de Puesto, Orden y Mantenimiento</CardTitle>
                  <CardDescription className="text-xs">
                    Verificación directa del encargado sobre cómo el colaborador mantiene su área de trabajo y cumple sus rutinas operativas.
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-4 pt-2 space-y-3 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div className="space-y-1">
                      <Label className="text-[11px] font-bold">Colaborador</Label>
                      <select
                        value={inspEmpId}
                        onChange={(e) => handleSelectInspectionEmployee(e.target.value)}
                        className="w-full h-9 rounded-lg border border-border bg-background px-2.5 text-xs"
                      >
                        {activeEmployees.map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.fullName}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px] font-bold">Perfil de Lista</Label>
                      <select
                        value={inspRoleOverride}
                        onChange={(e) => setInspRoleOverride(e.target.value as HrOperationalRoleProfile)}
                        className="w-full h-9 rounded-lg border border-border bg-background px-2.5 text-xs"
                      >
                        {(['BODEGA', 'CAJA_VENTAS', 'MOTORISTA', 'ADMIN'] as HrOperationalRoleProfile[]).map((role) => (
                          <option key={role} value={role}>
                            {ROLE_PROFILE_META[role].label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px] font-bold">Fecha</Label>
                      <Input type="date" value={inspDate} onChange={(e) => setInspDate(e.target.value)} className="h-9 text-xs" />
                    </div>
                  </div>

                  <div className="space-y-2 pt-1">
                    {activeChecklist.map((criterion) => {
                      const current = inspRatings[criterion.id] || 'CUMPLE';
                      return (
                        <div
                          key={criterion.id}
                          className="p-2.5 rounded-xl bg-muted/25 border border-border/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <span className="text-xs font-medium text-foreground">{criterion.label}</span>
                          <div className="flex items-center gap-1 shrink-0">
                            {(
                              [
                                { val: 'CUMPLE', label: 'Cumple', activeCls: 'bg-emerald-600 text-white border-emerald-600' },
                                { val: 'PARCIAL', label: 'Parcial', activeCls: 'bg-amber-500 text-white border-amber-500' },
                                { val: 'NO_CUMPLE', label: 'No cumple', activeCls: 'bg-rose-600 text-white border-rose-600' },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={opt.val}
                                type="button"
                                onClick={() =>
                                  setInspRatings((prev) => ({ ...prev, [criterion.id]: opt.val }))
                                }
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                                  current === opt.val
                                    ? opt.activeCls
                                    : 'bg-background text-muted-foreground border-border hover:text-foreground'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold">Observación / Hallazgo del Encargado</Label>
                    <Input
                      value={inspNotes}
                      onChange={(e) => setInspNotes(e.target.value)}
                      placeholder="Ej. Pasillo 2 ordenado, pendiente rotular estante de repuestos..."
                      className="h-9 text-xs"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="text-xs font-mono font-black">
                        Cumplimiento: {liveInspectionPreview.compliancePct}%
                      </Badge>
                      <Badge className="bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30 text-xs font-mono font-black">
                        Nota puesto: {liveInspectionPreview.scoreOutOf5.toFixed(2)} / 5
                      </Badge>
                    </div>
                    <Button
                      type="button"
                      onClick={handleSaveInspection}
                      className="h-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs gap-1.5"
                    >
                      <ClipboardCheck size={14} /> Guardar Inspección
                    </Button>
                  </div>
                </CardContent>
              </Card>

              <Card className="rounded-2xl border-border/70">
                <CardHeader className="p-4 pb-2">
                  <CardTitle className="text-sm font-black">Inspecciones de {kpiPeriod}</CardTitle>
                  <CardDescription className="text-xs">Chequeos registrados en el período seleccionado.</CardDescription>
                </CardHeader>
                <CardContent className="p-4 pt-2 space-y-2 max-h-[460px] overflow-y-auto">
                  {periodInspections.length === 0 ? (
                    <p className="py-10 text-center text-xs text-muted-foreground">
                      Sin inspecciones de puesto en {kpiPeriod}.
                    </p>
                  ) : (
                    periodInspections.map((ins) => (
                      <div key={ins.id} className="p-2.5 rounded-xl bg-muted/30 border border-border/60 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-black text-foreground truncate">{ins.employeeName}</p>
                          <div className="flex items-center gap-1 shrink-0">
                            <Badge variant="outline" className="text-[10px] font-mono font-bold">
                              {ins.compliancePct}% · {ins.scoreOutOf5.toFixed(1)}/5
                            </Badge>
                            <Button
                              size="icon"
                              variant="ghost"
                              onClick={() => handleDeleteInspection(ins.id)}
                              className="h-6 w-6 text-rose-500"
                            >
                              <Trash2 size={11} />
                            </Button>
                          </div>
                        </div>
                        <p className="text-[10px] text-muted-foreground">
                          {ins.date} · {ROLE_PROFILE_META[ins.roleProfile].shortLabel} · Por: {ins.inspectorName}
                        </p>
                        {ins.notes && <p className="text-[11px] text-foreground/85">{ins.notes}</p>}
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          )}

          {/* SUBVISTA 3: Evaluación Oficial del Período e Historial */}
          {perfPanel === 'reviews' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <Card className="rounded-2xl border-border/70">
                <CardHeader className="p-4 pb-2">
                  <CardTitle className="text-sm font-black">Nueva Evaluación Oficial</CardTitle>
                  <CardDescription className="text-xs">
                    Combina {kpiConfig.autoKpiWeightPct}% indicadores operativos y {100 - kpiConfig.autoKpiWeightPct}% orden/equipo.
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-4 pt-2 space-y-3 text-xs">
                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold">Colaborador</Label>
                    <select
                      value={revEmpId}
                      onChange={(e) => {
                        setRevEmpId(e.target.value);
                        setRevAutoLoaded(false);
                      }}
                      className="w-full h-9 rounded-lg border border-border bg-background px-2.5 text-xs"
                    >
                      {activeEmployees.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.fullName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold">Período</Label>
                    <Input type="month" value={revPeriod} onChange={(e) => setRevPeriod(e.target.value)} className="h-9 text-xs" />
                  </div>

                  {kpiSummaryByEmp.get(revEmpId) && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const s = kpiSummaryByEmp.get(revEmpId);
                        if (s) handlePrefillReviewFromKpi(s);
                      }}
                      className="w-full h-8 rounded-xl border-indigo-500/40 text-indigo-600 dark:text-indigo-300 font-bold text-[11px] gap-1.5"
                    >
                      <Sparkles size={12} /> Cargar puntaje real del período ({kpiSummaryByEmp.get(revEmpId)?.suggestedOverallScore.toFixed(2)}/5)
                    </Button>
                  )}

                  <div className="grid grid-cols-3 gap-2">
                    <div className="space-y-1">
                      <Label className="text-[10px] font-bold">Eficiencia (1-5)</Label>
                      <Input type="number" step="0.1" min={1} max={5} value={revGoals} onChange={(e) => setRevGoals(e.target.value)} className="h-8 text-xs font-mono" />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px] font-bold">Calidad (1-5)</Label>
                      <Input type="number" step="0.1" min={1} max={5} value={revQuality} onChange={(e) => setRevQuality(e.target.value)} className="h-8 text-xs font-mono" />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px] font-bold">Orden/Puesto (1-5)</Label>
                      <Input type="number" step="0.1" min={1} max={5} value={revTeam} onChange={(e) => setRevTeam(e.target.value)} className="h-8 text-xs font-mono" />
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
                  <CardDescription className="text-xs">Resultados oficiales con respaldo operativo por período.</CardDescription>
                </CardHeader>
                <CardContent className="p-4 pt-2 space-y-2 max-h-[460px] overflow-y-auto">
                  {reviews.length === 0 ? (
                    <p className="py-10 text-center text-xs text-muted-foreground">Aún no hay evaluaciones de desempeño registradas.</p>
                  ) : (
                    reviews.map((r) => (
                      <div key={r.id} className="p-3 rounded-xl bg-muted/30 border border-border/60 flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="text-xs font-black text-foreground">
                              {r.employeeName} · <span className="font-mono text-muted-foreground">{r.period}</span>
                            </p>
                            {r.operationalSnapshot?.autoGenerated && (
                              <Badge variant="outline" className="text-[9px] font-bold border-emerald-500/40 text-emerald-600 dark:text-emerald-400">
                                Basado en datos ERP
                              </Badge>
                            )}
                          </div>
                          <p className="text-[11px] text-muted-foreground">
                            Eficiencia: {r.scoreGoals}/5 · Calidad: {r.scoreQuality}/5 · Orden/Puesto: {r.scoreTeamwork}/5
                          </p>
                          {r.operationalSnapshot?.highlights && r.operationalSnapshot.highlights.length > 0 && (
                            <div className="flex flex-wrap gap-1 pt-0.5">
                              {r.operationalSnapshot.highlights.map((h, i) => (
                                <span key={i} className="px-1.5 py-0.5 rounded bg-background border border-border/50 text-[10px] text-muted-foreground">
                                  {h}
                                </span>
                              ))}
                            </div>
                          )}
                          {r.comments && <p className="text-[11px] text-foreground/85 mt-1">{r.comments}</p>}
                        </div>
                        <Badge className="bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30 font-mono font-black text-xs shrink-0">
                          ★ {r.averageScore.toFixed(2)} / 5
                        </Badge>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          )}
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
