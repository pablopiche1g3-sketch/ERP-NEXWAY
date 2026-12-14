'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useBms, GuideTask, isBmsTaskVisibleForRole } from '@/contexts/BmsContext';
import { useUser } from '@/supabase/use-user';
import { useRouter, usePathname } from 'next/navigation';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Clock,
  EyeOff,
  Flame,
  Loader2,
  RefreshCw,
  RotateCcw,
  Shield,
  Sparkles,
  X,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

const BMS_SNOOZE_STORAGE_KEY = 'nexway_bms_snoozed_v1';
export const BMS_SNOOZE_EVENT = 'nexway:bms-snooze-changed';

type AgendaTab = 'hoy' | 'urgentes' | 'completadas';

interface SnoozedEntry {
  date: string;
  signature: string;
}

function getTodayKey(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getBmsTaskSignature(task: GuideTask): string {
  return `${task.title || ''}::${task.badgeText || ''}`;
}

export function readBmsSnoozedMap(): Record<string, SnoozedEntry> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(BMS_SNOOZE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const today = getTodayKey();
    const cleaned: Record<string, SnoozedEntry> = {};
    Object.entries(parsed).forEach(([k, v]: [string, any]) => {
      if (v && v.date === today && typeof v.signature === 'string') {
        cleaned[k] = { date: v.date, signature: v.signature };
      }
    });
    return cleaned;
  } catch {
    return {};
  }
}

export function isBmsTaskSnoozed(task: GuideTask, snoozedMap: Record<string, SnoozedEntry>): boolean {
  const entry = snoozedMap[task.id];
  if (!entry) return false;
  return entry.date === getTodayKey() && entry.signature === getBmsTaskSignature(task);
}

const PRIORITY_WEIGHT: Record<string, number> = {
  URGENTE: 0,
  ALTA: 1,
  NORMAL: 2,
};

function resolveRoleDisplayLabel(role?: string | null, isAdmin?: boolean): string {
  const r = String(role || '').toLowerCase().trim();
  if (isAdmin || ['admin', 'administrador', 'gerencia', 'gerente', 'superadmin'].includes(r)) {
    return 'Gerencia / Admin';
  }
  if (r === 'encargado' || r === 'supervisor') return 'Encargado';
  if (r === 'cajero') return 'Caja / POS';
  if (r === 'bodeguero') return 'Bodega';
  if (r === 'motociclista') return 'Ruta / Despacho';
  if (r === 'vendedor' || r === 'atencion_cliente') return 'Comercial';
  if (r === 'sub_encargado') return 'Sub-Encargado';
  return 'Operativo';
}

function formatPendingElapsed(detectedAt: string | undefined, nowMs: number): string {
  if (!detectedAt) return 'Hoy';
  const parsed = new Date(detectedAt).getTime();
  if (!Number.isFinite(parsed)) return 'Hoy';
  const diffMin = Math.max(0, Math.floor((nowMs - parsed) / 60000));
  if (diffMin < 1) return 'Recién detectado';
  if (diffMin < 60) return `Hace ${diffMin} min`;
  const hrs = Math.floor(diffMin / 60);
  const remMin = diffMin % 60;
  if (hrs < 24) return remMin > 0 ? `Hace ${hrs} h ${remMin} m` : `Hace ${hrs} h`;
  const days = Math.floor(hrs / 24);
  return days === 1 ? 'Hace 1 día' : `Hace ${days} días`;
}

function inferModuleLabel(task: GuideTask): string {
  if (task.moduleLabel) return task.moduleLabel;
  const p = String(task.actionPath || '').toLowerCase();
  if (p.startsWith('/billing')) return 'Facturación';
  if (p.includes('traslados')) return 'Traslados';
  if (p.startsWith('/logistica')) return 'Logística';
  if (p.startsWith('/compras')) return 'Compras';
  if (p.startsWith('/crm')) return 'CRM';
  if (p.startsWith('/accounting')) return 'Contabilidad';
  if (p.startsWith('/finanzas')) return 'Finanzas';
  if (p.startsWith('/management')) return 'Gerencia';
  return 'Sistema';
}

function getPriorityStyles(priority?: GuideTask['priority'], isDone?: boolean) {
  if (isDone) {
    return {
      borderLeft: 'border-l-emerald-500/70',
      badge: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30',
      titleColor: 'text-foreground',
      label: 'Completada',
    };
  }
  if (priority === 'URGENTE') {
    return {
      borderLeft: 'border-l-rose-500',
      badge: 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/35',
      titleColor: 'text-rose-600 dark:text-rose-400',
      label: 'Urgente',
    };
  }
  if (priority === 'ALTA') {
    return {
      borderLeft: 'border-l-amber-500',
      badge: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35',
      titleColor: 'text-amber-700 dark:text-amber-300',
      label: 'Alta',
    };
  }
  return {
    borderLeft: 'border-l-sky-500/80',
    badge: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
    titleColor: 'text-foreground',
    label: 'Normal',
  };
}

export function AgendaWidget() {
  const { tasks, loading, auditSystem, requestChange, confirmChange, operatingDateLabel } = useBms();
  const { role, isAdmin } = useUser();
  const router = useRouter();
  const pathname = usePathname();

  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<AgendaTab>('hoy');
  const [snoozedMap, setSnoozedMap] = useState<Record<string, SnoozedEntry>>({});
  const [expandedTaskIds, setExpandedTaskIds] = useState<Record<string, boolean>>({});
  const [lastSyncedAt, setLastSyncedAt] = useState<string>('');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    setSnoozedMap(readBmsSnoozedMap());
    const syncSnooze = () => setSnoozedMap(readBmsSnoozedMap());
    const handleOpen = () => setIsOpen(true);
    const handleToggle = () => setIsOpen((prev) => !prev);
    const handleClose = () => setIsOpen(false);
    window.addEventListener('nexway:open-bms', handleOpen);
    window.addEventListener('nexway:toggle-bms', handleToggle);
    window.addEventListener('nexway:close-bms', handleClose);
    window.addEventListener(BMS_SNOOZE_EVENT, syncSnooze);
    return () => {
      window.removeEventListener('nexway:open-bms', handleOpen);
      window.removeEventListener('nexway:toggle-bms', handleToggle);
      window.removeEventListener('nexway:close-bms', handleClose);
      window.removeEventListener(BMS_SNOOZE_EVENT, syncSnooze);
    };
  }, []);

  // Re-sincronizar al abrir y refrescar reloj de tiempo pendiente cada minuto
  useEffect(() => {
    if (!isOpen) return;
    setNowMs(Date.now());
    setSnoozedMap(readBmsSnoozedMap());
    Promise.resolve(auditSystem()).finally(() => {
      setLastSyncedAt(
        new Date().toLocaleTimeString('es-SV', { hour: '2-digit', minute: '2-digit' })
      );
      setNowMs(Date.now());
    });
    const tick = setInterval(() => setNowMs(Date.now()), 60000);
    return () => clearInterval(tick);
  }, [isOpen]);

  // 1. Filtrado automático por rol activo sin duplicar lógica del BMS
  const roleScopedTasks = useMemo(
    () => (tasks || []).filter((t) => isBmsTaskVisibleForRole(t, role, isAdmin)),
    [tasks, role, isAdmin]
  );

  // 2. Clasificación por pestañas: Hoy | Urgentes | Completadas
  const todayTasks = useMemo(() => {
    return roleScopedTasks
      .filter((t) => (t.status === 'pending' || t.status === 'info') && !isBmsTaskSnoozed(t, snoozedMap))
      .sort((a, b) => {
        const wa = PRIORITY_WEIGHT[a.priority || 'NORMAL'] ?? 2;
        const wb = PRIORITY_WEIGHT[b.priority || 'NORMAL'] ?? 2;
        if (wa !== wb) return wa - wb;
        return a.status === 'pending' ? -1 : 1;
      });
  }, [roleScopedTasks, snoozedMap]);

  const urgentTasks = useMemo(
    () => todayTasks.filter((t) => t.priority === 'URGENTE' && t.status === 'pending'),
    [todayTasks]
  );

  const snoozedPendingTasks = useMemo(
    () => roleScopedTasks.filter((t) => t.status === 'pending' && isBmsTaskSnoozed(t, snoozedMap)),
    [roleScopedTasks, snoozedMap]
  );

  const completedTasks = useMemo(() => {
    const doneSystem = roleScopedTasks.filter((t) => t.status === 'completed');
    return [...doneSystem, ...snoozedPendingTasks];
  }, [roleScopedTasks, snoozedPendingTasks]);

  const handleSnoozeTask = (task: GuideTask) => {
    const next = {
      ...readBmsSnoozedMap(),
      [task.id]: {
        date: getTodayKey(),
        signature: getBmsTaskSignature(task),
      },
    };
    setSnoozedMap(next);
    try {
      window.localStorage.setItem(BMS_SNOOZE_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event(BMS_SNOOZE_EVENT));
    } catch {
      // ignore storage errors
    }
  };

  const handleRestoreSingleSnoozed = (taskId: string) => {
    const current = readBmsSnoozedMap();
    delete current[taskId];
    setSnoozedMap(current);
    try {
      window.localStorage.setItem(BMS_SNOOZE_STORAGE_KEY, JSON.stringify(current));
      window.dispatchEvent(new Event(BMS_SNOOZE_EVENT));
    } catch {
      // ignore
    }
  };

  const handleRestoreAllSnoozed = () => {
    setSnoozedMap({});
    setActiveTab('hoy');
    try {
      window.localStorage.removeItem(BMS_SNOOZE_STORAGE_KEY);
      window.dispatchEvent(new Event(BMS_SNOOZE_EVENT));
    } catch {
      // ignore
    }
  };

  const handleRunPrimaryAction = (task: GuideTask) => {
    if (task.id === 'alert_smart_change') {
      if (task.actionLabel === 'Solicitar Cambio') {
        requestChange();
        return;
      }
      if (task.actionLabel === 'Confirmar Ingreso') {
        confirmChange();
        return;
      }
    }
    if (task.actionPath) {
      router.push(task.actionPath);
      setIsOpen(false);
    }
  };

  const toggleExpandPreview = (taskId: string) => {
    setExpandedTaskIds((prev) => ({ ...prev, [taskId]: !prev[taskId] }));
  };

  if (pathname === '/login' || !isOpen) return null;

  const visibleList =
    activeTab === 'urgentes'
      ? urgentTasks
      : activeTab === 'completadas'
      ? completedTasks
      : todayTasks;

  const roleLabel = resolveRoleDisplayLabel(role, isAdmin);

  return (
    <div
      className="fixed inset-0 z-[110] flex items-start justify-end p-3 sm:p-6 bg-black/40 backdrop-blur-[2px] print:hidden"
      onClick={() => setIsOpen(false)}
    >
      <Card
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md mt-12 sm:mt-14 bg-card/98 dark:bg-[#11111e]/98 backdrop-blur-xl border border-border shadow-2xl overflow-hidden animate-in fade-in slide-in-from-top-3 duration-200 flex flex-col max-h-[82vh]"
      >
        {/* CABECERA TÁCTICA */}
        <CardHeader className="py-3.5 px-4 border-b border-border bg-muted/40 space-y-2.5 shrink-0">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <Sparkles size={15} className="text-emerald-500 shrink-0" />
                <CardTitle className="text-sm font-black uppercase tracking-wider text-foreground">
                  Agenda Táctica
                </CardTitle>
                <span className="inline-flex items-center gap-1 text-[9.5px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border border-indigo-500/25">
                  <Shield size={9} />
                  {roleLabel}
                </span>
              </div>
              <p className="text-[10px] text-muted-foreground flex items-center gap-1.5 mt-1 truncate">
                <Clock size={10} className="shrink-0" />
                {loading
                  ? 'Auditando BMS en vivo...'
                  : `${operatingDateLabel ? `${operatingDateLabel} · ` : ''}${
                      lastSyncedAt ? `Sync ${lastSyncedAt}` : 'Conectado al BMS'
                    }`}
              </p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  Promise.resolve(auditSystem()).finally(() => {
                    setLastSyncedAt(
                      new Date().toLocaleTimeString('es-SV', { hour: '2-digit', minute: '2-digit' })
                    );
                    setNowMs(Date.now());
                  });
                }}
                className="text-muted-foreground hover:text-foreground transition-colors inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-muted border border-transparent hover:border-border"
                title="Re-auditar BMS ahora"
              >
                {loading ? (
                  <Loader2 size={12} className="animate-spin text-emerald-500" />
                ) : (
                  <RefreshCw size={12} />
                )}
                <span className="text-[10px] font-bold uppercase tracking-wider">Sync</span>
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="text-muted-foreground hover:text-rose-500 transition-colors p-1 rounded-lg hover:bg-muted"
                title="Cerrar"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* PESTAÑAS RÁPIDAS: HOY | URGENTES | COMPLETADAS */}
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-background/70 dark:bg-black/30 border border-border/70">
            <button
              type="button"
              onClick={() => setActiveTab('hoy')}
              className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-[11px] font-bold transition-all ${
                activeTab === 'hoy'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
              }`}
            >
              <span>Hoy</span>
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                  activeTab === 'hoy'
                    ? 'bg-white/20 text-white'
                    : 'bg-muted text-foreground/80'
                }`}
              >
                {todayTasks.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('urgentes')}
              className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-[11px] font-bold transition-all ${
                activeTab === 'urgentes'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'text-muted-foreground hover:text-rose-400 hover:bg-rose-500/10'
              }`}
            >
              <Flame size={11} />
              <span>Urgentes</span>
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                  activeTab === 'urgentes'
                    ? 'bg-white/20 text-white'
                    : urgentTasks.length > 0
                    ? 'bg-rose-500/20 text-rose-500 dark:text-rose-300'
                    : 'bg-muted text-muted-foreground'
                }`}
              >
                {urgentTasks.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('completadas')}
              className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-[11px] font-bold transition-all ${
                activeTab === 'completadas'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-muted-foreground hover:text-emerald-400 hover:bg-emerald-500/10'
              }`}
            >
              <CheckCircle2 size={11} />
              <span>Listas</span>
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                  activeTab === 'completadas'
                    ? 'bg-white/20 text-white'
                    : 'bg-muted text-foreground/80'
                }`}
              >
                {completedTasks.length}
              </span>
            </button>
          </div>
        </CardHeader>

        {/* CUERPO DE PENDIENTES */}
        <CardContent className="p-0 overflow-y-auto flex-1 no-scrollbar">
          {visibleList.length === 0 ? (
            <div className="p-8 text-center text-muted-foreground">
              <CheckSquare size={32} className="mx-auto mb-2 text-emerald-500/60" />
              <p className="text-xs font-bold text-foreground">
                {activeTab === 'urgentes'
                  ? 'Sin alertas urgentes para tu rol'
                  : activeTab === 'completadas'
                  ? 'Aún no hay tareas completadas hoy'
                  : '¡Agenda despejada para tu turno!'}
              </p>
              <p className="text-[11px] text-muted-foreground mt-1">
                {activeTab === 'hoy' && snoozedPendingTasks.length > 0
                  ? `Tienes ${snoozedPendingTasks.length} aviso(s) pospuesto(s) en la pestaña Listas.`
                  : 'El BMS sigue monitoreando inventario, caja y traslados en segundo plano.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border/60">
              {visibleList.map((task) => {
                const isSnoozed = isBmsTaskSnoozed(task, snoozedMap);
                const isDone = task.status === 'completed' || isSnoozed;
                const styles = getPriorityStyles(task.priority, isDone);
                const moduleTag = inferModuleLabel(task);
                const elapsedLabel = formatPendingElapsed(task.detectedAt, nowMs);
                const hasPreview = Array.isArray(task.itemsPreview) && task.itemsPreview.length > 0;
                const isExpanded = Boolean(expandedTaskIds[task.id]);

                return (
                  <div
                    key={task.id}
                    className={`p-3.5 border-l-[3px] ${styles.borderLeft} hover:bg-muted/35 transition-colors`}
                  >
                    {/* FILA SUPERIOR: PRIORIDAD + MÓDULO + TIEMPO PENDIENTE */}
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <span
                          className={`inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded border ${styles.badge}`}
                        >
                          {!isDone && task.priority === 'URGENTE' && (
                            <AlertTriangle size={9} className="shrink-0" />
                          )}
                          {isSnoozed ? 'Pospuesta hoy' : styles.label}
                        </span>
                        <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-muted text-muted-foreground border border-border/70">
                          {moduleTag}
                        </span>
                        {task.badgeText && (
                          <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-300">
                            {task.badgeText}
                          </span>
                        )}
                      </div>

                      {!isDone && (
                        <span
                          className="text-[9.5px] font-medium text-muted-foreground inline-flex items-center gap-1 shrink-0"
                          title="Tiempo pendiente desde detección en BMS"
                        >
                          <Clock size={9.5} />
                          {elapsedLabel}
                        </span>
                      )}
                    </div>

                    {/* TÍTULO Y DESCRIPCIÓN */}
                    <h4 className={`text-[13px] font-bold leading-snug ${styles.titleColor}`}>
                      {task.title}
                    </h4>
                    <p className="text-[11.5px] text-muted-foreground mt-1 leading-relaxed">
                      {task.description}
                    </p>

                    {/* DETALLE COLAPSABLE DE ÍTEMS / TRASLADOS */}
                    {hasPreview && (
                      <div className="mt-2">
                        <button
                          type="button"
                          onClick={() => toggleExpandPreview(task.id)}
                          className="text-[10px] font-bold text-muted-foreground hover:text-foreground inline-flex items-center gap-1 transition-colors"
                        >
                          {isExpanded ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
                          {isExpanded
                            ? 'Ocultar detalle'
                            : `Ver detalle (${task.itemsPreview!.length})`}
                        </button>
                        {isExpanded && (
                          <ul className="mt-1.5 space-y-1 rounded-lg bg-muted/50 dark:bg-black/30 border border-border/60 p-2 text-[10.5px] font-mono text-foreground/90">
                            {task.itemsPreview!.slice(0, 5).map((line, i) => (
                              <li key={i} className="truncate">
                                {line}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}

                    {/* ACCIONES EN 1 CLIC */}
                    <div className="flex flex-wrap items-center justify-between gap-2 mt-3 pt-2 border-t border-border/40">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(task.actionLabel || task.actionPath) && (
                          <button
                            type="button"
                            onClick={() => handleRunPrimaryAction(task)}
                            className="inline-flex items-center gap-1 text-[10.5px] font-bold px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs transition-colors cursor-pointer"
                          >
                            <span>{task.actionLabel || `Ir a ${moduleTag}`}</span>
                            <ArrowUpRight size={12} />
                          </button>
                        )}
                        {task.secondaryActionLabel && task.secondaryActionPath && (
                          <button
                            type="button"
                            onClick={() => {
                              router.push(task.secondaryActionPath!);
                              setIsOpen(false);
                            }}
                            className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-lg bg-muted hover:bg-muted/80 text-foreground border border-border/80 transition-colors cursor-pointer"
                          >
                            {task.secondaryActionLabel}
                          </button>
                        )}
                      </div>

                      {!isDone && task.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => handleSnoozeTask(task)}
                          className="text-[10px] font-semibold text-muted-foreground hover:text-foreground hover:bg-muted px-2 py-1 rounded-lg transition-colors inline-flex items-center gap-1"
                          title="Posponer por hoy (reaparece si cambia el conteo)"
                        >
                          <EyeOff size={11} />
                          Posponer
                        </button>
                      )}

                      {isSnoozed && (
                        <button
                          type="button"
                          onClick={() => handleRestoreSingleSnoozed(task.id)}
                          className="text-[10px] font-bold text-indigo-500 hover:text-indigo-400 px-2 py-1 rounded-lg hover:bg-indigo-500/10 transition-colors inline-flex items-center gap-1"
                        >
                          <RotateCcw size={10} />
                          Reactivar
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>

        {/* PIE TÁCTICO: RESTAURAR POSPUESTAS SI EXISTEN */}
        {snoozedPendingTasks.length > 0 && (
          <div className="px-4 py-2.5 bg-muted/35 border-t border-border flex items-center justify-between gap-2 text-[11px] shrink-0">
            <span className="text-muted-foreground">
              {snoozedPendingTasks.length} aviso(s) pospuesto(s) hoy
            </span>
            <button
              type="button"
              onClick={handleRestoreAllSnoozed}
              className="font-bold text-indigo-500 hover:text-indigo-400 inline-flex items-center gap-1"
            >
              <RotateCcw size={11} />
              Restaurar todos
            </button>
          </div>
        )}
      </Card>
    </div>
  );
}
