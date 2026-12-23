'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowDown,
  ArrowUp,
  Bike,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  MapPin,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useUser } from '@/supabase/use-user';
import { useToast } from '@/hooks/use-toast';
import {
  ACTIVITY_CATEGORY_META,
  DRIVER_STATUS_META,
  loadMotoRoutesState,
  priorityRank,
  resolveStopPriority,
  saveMotoRoutesState,
  subscribeMotoRoutesRealtime,
  type DriverLiveStatus,
  type MotoActivityCategory,
  type MotoDriverActivity,
  type MotoPriorityLevel,
  type MotoRouteStop,
  type MotoRoutesPersistedState,
  type MotoUnit,
} from '@/lib/moto-dispatch';

interface CashierMotoSyncModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onLiveBadgeChange?: (count: number) => void;
}

export function CashierMotoSyncModal({
  open,
  onOpenChange,
  onLiveBadgeChange,
}: CashierMotoSyncModalProps) {
  const router = useRouter();
  const { user, role } = useUser();
  const { toast } = useToast();

  const [units, setUnits] = useState<MotoUnit[]>([]);
  const [stops, setStops] = useState<MotoRouteStop[]>([]);
  const [activities, setActivities] = useState<MotoDriverActivity[]>([]);
  const [selectedUnitId, setSelectedUnitId] = useState<string>('all');
  const [loading, setLoading] = useState(false);

  const [taskUnitId, setTaskUnitId] = useState<string>('');
  const [taskCategory, setTaskCategory] = useState<MotoActivityCategory>('RETIRO_PROVEEDOR');
  const [taskDesc, setTaskDesc] = useState('');

  const actorLabel = useMemo(() => {
    const base = user?.email ? user.email.split('@')[0] : 'Caja';
    return role ? `${base} (${role})` : base;
  }, [user, role]);

  const applyState = (st: MotoRoutesPersistedState) => {
    const uList = Array.isArray(st.units) ? st.units : [];
    const sList = Array.isArray(st.stops) ? st.stops : [];
    const aList = Array.isArray(st.activities) ? st.activities : [];
    setUnits(uList);
    setStops(sList);
    setActivities(aList);
    if (!taskUnitId && uList.length > 0) {
      setTaskUnitId(uList[0].id);
    }
    if (onLiveBadgeChange) {
      const pendingStops = sList.filter((s) => !s.delivered).length;
      const activeActs = aList.filter((a) => a.status === 'EN_CURSO').length;
      onLiveBadgeChange(pendingStops + activeActs);
    }
  };

  const refresh = async () => {
    setLoading(true);
    try {
      const st = await loadMotoRoutesState();
      applyState(st);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh();
    const unsub = subscribeMotoRoutesRealtime((incoming) => {
      if (incoming) {
        applyState(incoming);
      } else {
        refresh();
      }
    });
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, 30000);
    return () => {
      clearInterval(timer);
      unsub();
    };
  }, []);

  useEffect(() => {
    if (open) refresh();
  }, [open]);

  const persist = async (
    nextUnits: MotoUnit[],
    nextStops: MotoRouteStop[],
    nextActivities: MotoDriverActivity[]
  ) => {
    const nextState: MotoRoutesPersistedState = {
      units: nextUnits,
      stops: nextStops,
      activities: nextActivities,
    };
    applyState(nextState);
    await saveMotoRoutesState(nextState);
  };

  const visibleStops = useMemo(() => {
    const list =
      selectedUnitId === 'all' ? stops : stops.filter((s) => s.motoId === selectedUnitId);
    return [...list].sort((a, b) => {
      if (a.delivered !== b.delivered) return a.delivered ? 1 : -1;
      const pa = priorityRank(resolveStopPriority(a));
      const pb = priorityRank(resolveStopPriority(b));
      if (pa !== pb) return pa - pb;
      const oa = typeof a.sortOrder === 'number' ? a.sortOrder : Number.MAX_SAFE_INTEGER;
      const ob = typeof b.sortOrder === 'number' ? b.sortOrder : Number.MAX_SAFE_INTEGER;
      if (oa !== ob) return oa - ob;
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    });
  }, [stops, selectedUnitId]);

  const visibleActivities = useMemo(() => {
    const list =
      selectedUnitId === 'all'
        ? activities
        : activities.filter((a) => a.motoId === selectedUnitId);
    return [...list].sort((a, b) => {
      if (a.status !== b.status) return a.status === 'EN_CURSO' ? -1 : 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [activities, selectedUnitId]);

  const handleSetPriority = async (stopId: string, level: MotoPriorityLevel) => {
    const nextStops = stops.map((s) =>
      s.id === stopId ? { ...s, priority: level, urgent: level === 'URGENTE' } : s
    );
    await persist(units, nextStops, activities);
  };

  const handleMoveOrder = async (stopId: string, dir: 'up' | 'down') => {
    const pending = visibleStops.filter((s) => !s.delivered);
    const idx = pending.findIndex((s) => s.id === stopId);
    if (idx === -1) return;
    const targetIdx = dir === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= pending.length) return;

    const current = pending[idx];
    const target = pending[targetIdx];
    const targetPriority = resolveStopPriority(target);

    const reordered = [...pending];
    reordered.splice(idx, 1);
    reordered.splice(targetIdx, 0, {
      ...current,
      priority: targetPriority,
      urgent: targetPriority === 'URGENTE',
    });

    const rankMap = new Map<string, { sortOrder: number; priority: MotoPriorityLevel }>();
    reordered.forEach((st, i) => {
      rankMap.set(st.id, {
        sortOrder: i,
        priority: st.id === stopId ? targetPriority : resolveStopPriority(st),
      });
    });

    const nextStops = stops.map((s) => {
      const upd = rankMap.get(s.id);
      if (!upd) return s;
      return {
        ...s,
        sortOrder: upd.sortOrder,
        priority: upd.priority,
        urgent: upd.priority === 'URGENTE',
      };
    });
    await persist(units, nextStops, activities);
  };

  const handleAssignActivity = async () => {
    const clean = taskDesc.trim();
    if (!clean) return;
    const chosen = units.find((u) => u.id === taskUnitId) || units[0];
    if (!chosen) {
      toast({
        variant: 'destructive',
        title: 'Sin motoristas registrados',
        description: 'Agrega una moto o motorista desde CRM → Rutas primero.',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const act: MotoDriverActivity = {
      id: `mact-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      motoId: chosen.id,
      motoName: chosen.name,
      category: taskCategory,
      description: clean,
      status: 'EN_CURSO',
      createdBy: actorLabel,
      createdAt: nowIso,
    };

    const nextUnits = units.map((u) =>
      u.id === chosen.id
        ? {
            ...u,
            liveStatus: (taskCategory === 'ENTREGA' ? 'EN_RUTA' : 'EN_DILIGENCIA') as DriverLiveStatus,
            currentActivity: `${ACTIVITY_CATEGORY_META[taskCategory].emoji} ${clean}`,
            statusUpdatedAt: nowIso,
            statusUpdatedBy: actorLabel,
          }
        : u
    );

    await persist(nextUnits, stops, [act, ...activities].slice(0, 80));
    setTaskDesc('');
    toast({
      title: 'Asignado en tiempo real',
      description: `${chosen.name} ya ve esta actividad en su teléfono.`,
    });
  };

  const handleToggleActivity = async (id: string) => {
    const nowIso = new Date().toISOString();
    const nextActs = activities.map((a) =>
      a.id === id
        ? {
            ...a,
            status: (a.status === 'EN_CURSO' ? 'COMPLETADO' : 'EN_CURSO') as 'EN_CURSO' | 'COMPLETADO',
            completedAt: a.status === 'EN_CURSO' ? nowIso : undefined,
          }
        : a
    );
    await persist(units, stops, nextActs);
  };

  const handleDeleteActivity = async (id: string) => {
    await persist(units, stops, activities.filter((a) => a.id !== id));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[88vh] overflow-y-auto rounded-2xl">
        <DialogHeader>
          <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
            <div>
              <DialogTitle className="flex items-center gap-2 text-base font-black">
                <Bike size={18} className="text-red-500" />
                Sincronización en Vivo · Caja ↔ Motociclistas y Motoristas
              </DialogTitle>
              <DialogDescription className="text-xs mt-0.5">
                Coordina la trayectoria de entregas, cambia prioridades y mira en tiempo real qué anda realizando cada unidad.
              </DialogDescription>
            </div>
            <div className="flex items-center gap-1.5">
              <Button type="button" size="sm" variant="outline" onClick={refresh} disabled={loading} className="h-8 text-xs font-bold gap-1 rounded-xl">
                <RefreshCw size={12} className={loading ? 'animate-spin' : ''} /> Actualizar
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  onOpenChange(false);
                  router.push('/crm?tab=mapa');
                }}
                className="h-8 text-xs font-bold gap-1 rounded-xl"
              >
                <ExternalLink size={12} /> Ver Mapa
              </Button>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4 pt-1">
          {/* Tarjetas de estado en vivo de cada Motociclista / Motorista */}
          {units.length === 0 ? (
            <div className="p-4 rounded-xl border border-amber-500/35 bg-amber-500/10 text-xs text-amber-700 dark:text-amber-300">
              Aún no hay motociclistas o motoristas registrados. Créalos en <strong>CRM → Monitoreo de Rutas y Mapa → Rutas de Motociclistas</strong> o al enviar una factura a ruta.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {units.map((u) => {
                const stMeta = DRIVER_STATUS_META[u.liveStatus || 'DISPONIBLE'];
                const pendCount = stops.filter((s) => s.motoId === u.id && !s.delivered).length;
                const doneCount = stops.filter((s) => s.motoId === u.id && s.delivered).length;
                const isSelected = selectedUnitId === u.id;
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => setSelectedUnitId(isSelected ? 'all' : u.id)}
                    className={`text-left p-3 rounded-xl border transition-all ${
                      isSelected
                        ? 'border-indigo-500 bg-indigo-500/10'
                        : 'border-border bg-muted/30 hover:bg-muted/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black text-foreground truncate">
                        {u.vehicleType === 'VEHICULO' ? '🚗' : '🏍️'} {u.name} {u.plate ? `(${u.plate})` : ''}
                      </span>
                      <Badge variant="outline" className={`text-[9.5px] font-black shrink-0 ${stMeta.badgeClass}`}>
                        {stMeta.short}
                      </Badge>
                    </div>
                    <div className="text-[11px] text-muted-foreground mt-1 truncate">
                      {u.currentActivity ? u.currentActivity : 'Sin actividad reportada aún'}
                    </div>
                    <div className="flex items-center justify-between mt-1.5 text-[10px] font-bold text-muted-foreground">
                      <span>Paradas: {doneCount}/{pendCount + doneCount} entregadas</span>
                      {u.statusUpdatedAt && (
                        <span>
                          {new Date(u.statusUpdatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Asignar actividad / diligencia rápida desde Caja al Motociclista/Motorista */}
          {units.length > 0 && (
            <div className="p-3.5 rounded-xl border border-border bg-muted/25 space-y-2.5">
              <div className="text-[11px] font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <ClipboardList size={13} className="text-indigo-500" />
                Asignar Diligencia o Registrar Actividad en Vivo
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <div className="sm:col-span-4">
                  <Select value={taskUnitId || units[0]?.id} onValueChange={setTaskUnitId}>
                    <SelectTrigger className="h-8 text-xs font-bold rounded-xl">
                      <SelectValue placeholder="Unidad..." />
                    </SelectTrigger>
                    <SelectContent>
                      {units.map((u) => (
                        <SelectItem key={u.id} value={u.id} className="text-xs font-semibold">
                          {u.vehicleType === 'VEHICULO' ? '🚗' : '🏍️'} {u.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="sm:col-span-3">
                  <Select value={taskCategory} onValueChange={(v) => setTaskCategory(v as MotoActivityCategory)}>
                    <SelectTrigger className="h-8 text-xs font-bold rounded-xl">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(Object.keys(ACTIVITY_CATEGORY_META) as MotoActivityCategory[]).map((cat) => (
                        <SelectItem key={cat} value={cat} className="text-xs font-semibold">
                          {ACTIVITY_CATEGORY_META[cat].emoji} {ACTIVITY_CATEGORY_META[cat].label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="sm:col-span-5 flex gap-1.5">
                  <Input
                    value={taskDesc}
                    onChange={(e) => setTaskDesc(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAssignActivity();
                      }
                    }}
                    placeholder="Ej. Pasar a retirar pedido donde proveedor..."
                    className="h-8 text-xs rounded-xl flex-1"
                  />
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleAssignActivity}
                    disabled={!taskDesc.trim()}
                    className="h-8 px-2.5 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shrink-0"
                  >
                    <Plus size={13} />
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* Trayectoria de Paradas (Reordenar y Priorizar en Vivo) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-black text-foreground flex items-center gap-1.5">
                <MapPin size={14} className="text-red-500" />
                Trayectoria de Entregas de Hoy ({visibleStops.filter((s) => !s.delivered).length} pendientes)
              </h4>
              {selectedUnitId !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSelectedUnitId('all')}
                  className="text-[11px] font-bold text-indigo-500 hover:underline"
                >
                  Ver todas las unidades
                </button>
              )}
            </div>

            {visibleStops.length === 0 ? (
              <div className="p-4 text-center rounded-xl border border-dashed border-border text-xs text-muted-foreground">
                No hay entregas en ruta hoy. Activa <strong>&ldquo;Enviar a Ruta de Motociclista&rdquo;</strong> al cobrar una factura para despachar en 1 clic.
              </div>
            ) : (
              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {visibleStops.map((st, idx) => {
                  const unitName = units.find((u) => u.id === st.motoId)?.name || 'Unidad';
                  const pLevel = resolveStopPriority(st);
                  const pendingList = visibleStops.filter((x) => !x.delivered);
                  const pendingIdx = pendingList.findIndex((x) => x.id === st.id);
                  return (
                    <div
                      key={st.id}
                      className={`p-2.5 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                        st.delivered
                          ? 'bg-emerald-500/5 border-emerald-500/25 opacity-75'
                          : st.inTransit
                          ? 'bg-sky-500/10 border-sky-500/45'
                          : 'bg-card border-border'
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono font-black text-[10px] px-1.5 py-0.5 rounded bg-muted">
                            #{idx + 1}
                          </span>
                          <span className="font-black text-foreground truncate">{st.customerName}</span>
                          <span className="text-[10px] font-bold text-muted-foreground">· {unitName}</span>
                          {st.inTransit && !st.delivered && (
                            <Badge className="bg-sky-600 text-white text-[9px] font-black">EN CAMINO 🛵</Badge>
                          )}
                          {st.delivered && (
                            <Badge className="bg-emerald-600 text-white text-[9px] font-black">ENTREGADO ✓</Badge>
                          )}
                        </div>
                        <div className="text-[10.5px] text-muted-foreground truncate">
                          📍 {st.address} {st.invoiceCorrelative ? `· DTE ${st.invoiceCorrelative}` : ''}
                          {st.receivedBy ? ` · Recibió: ${st.receivedBy}` : ''}
                        </div>
                      </div>

                      {!st.delivered && (
                        <div className="flex flex-wrap items-center gap-1 shrink-0">
                          {(['URGENTE', 'ALTA', 'NORMAL'] as MotoPriorityLevel[]).map((lvl) => (
                            <button
                              key={lvl}
                              type="button"
                              onClick={() => handleSetPriority(st.id, lvl)}
                              className={`text-[9px] font-black px-2 py-0.5 rounded-full border ${
                                pLevel === lvl
                                  ? lvl === 'URGENTE'
                                    ? 'bg-red-600 text-white border-red-600'
                                    : lvl === 'ALTA'
                                    ? 'bg-amber-500 text-slate-950 border-amber-500'
                                    : 'bg-blue-600 text-white border-blue-600'
                                  : 'bg-background text-muted-foreground border-border'
                              }`}
                            >
                              {lvl === 'URGENTE' ? 'Urg.' : lvl === 'ALTA' ? 'Alta' : 'Norm.'}
                            </button>
                          ))}
                          <button
                            type="button"
                            disabled={pendingIdx <= 0}
                            onClick={() => handleMoveOrder(st.id, 'up')}
                            className="h-6 w-6 rounded border border-border flex items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-30"
                            title="Subir en trayectoria"
                          >
                            <ArrowUp size={11} />
                          </button>
                          <button
                            type="button"
                            disabled={pendingIdx === -1 || pendingIdx >= pendingList.length - 1}
                            onClick={() => handleMoveOrder(st.id, 'down')}
                            className="h-6 w-6 rounded border border-border flex items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-30"
                            title="Bajar en trayectoria"
                          >
                            <ArrowDown size={11} />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Bitácora de Actividades / Diligencias del día */}
          {visibleActivities.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-border">
              <h4 className="text-xs font-black text-foreground flex items-center gap-1.5">
                <CheckCircle2 size={14} className="text-emerald-500" />
                Bitácora de Actividades / Diligencias ({visibleActivities.filter((a) => a.status === 'EN_CURSO').length} en curso)
              </h4>
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                {visibleActivities.slice(0, 10).map((act) => (
                  <div
                    key={act.id}
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs ${
                      act.status === 'COMPLETADO'
                        ? 'bg-emerald-500/5 border-emerald-500/20 opacity-75'
                        : 'bg-muted/25 border-border'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-foreground truncate">
                        {ACTIVITY_CATEGORY_META[act.category]?.emoji || '📝'} {act.description}{' '}
                        <span className="text-[10px] text-muted-foreground font-semibold">· {act.motoName}</span>
                      </div>
                      <div className="text-[10px] text-muted-foreground">
                        {new Date(act.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        {act.createdBy ? ` · por ${act.createdBy}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleActivity(act.id)}
                        className={`text-[9.5px] font-black px-2 py-0.5 rounded-full border ${
                          act.status === 'COMPLETADO'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-background text-muted-foreground border-border hover:border-emerald-500'
                        }`}
                      >
                        {act.status === 'COMPLETADO' ? 'LISTO ✓' : 'COMPLETAR'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteActivity(act.id)}
                        className="h-6 w-6 rounded flex items-center justify-center text-muted-foreground hover:text-rose-500"
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
