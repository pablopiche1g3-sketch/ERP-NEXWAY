'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useBms, GuideTask } from '@/contexts/BmsContext';
import { useRouter, usePathname } from 'next/navigation';
import { CheckSquare, ChevronRight, X, Loader2, Sparkles, EyeOff, RotateCcw, RefreshCw, Clock } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

const BMS_SNOOZE_STORAGE_KEY = 'nexway_bms_snoozed_v1';
export const BMS_SNOOZE_EVENT = 'nexway:bms-snooze-changed';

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

export function AgendaWidget() {
  const { tasks, loading, auditSystem, requestChange, confirmChange } = useBms();
  const router = useRouter();
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const [snoozedMap, setSnoozedMap] = useState<Record<string, SnoozedEntry>>({});
  const [showSnoozed, setShowSnoozed] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>('');

  useEffect(() => {
    setSnoozedMap(readBmsSnoozedMap());
    const syncSnooze = () => setSnoozedMap(readBmsSnoozedMap());
    const handleOpen = () => setIsOpen(true);
    const handleToggle = () => setIsOpen(prev => !prev);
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

  // Re-sincronizar automáticamente al abrir el panel BMS para evitar mostrar notificaciones viejas
  useEffect(() => {
    if (!isOpen) return;
    setSnoozedMap(readBmsSnoozedMap());
    Promise.resolve(auditSystem()).finally(() => {
      const now = new Date();
      setLastSyncedAt(
        now.toLocaleTimeString('es-SV', { hour: '2-digit', minute: '2-digit' })
      );
    });
  }, [isOpen]);

  const allPendingTasks = useMemo(
    () => (tasks || []).filter(t => t.status === 'pending'),
    [tasks]
  );

  const activePendingTasks = useMemo(
    () => allPendingTasks.filter(t => !isBmsTaskSnoozed(t, snoozedMap)),
    [allPendingTasks, snoozedMap]
  );

  const snoozedTasks = useMemo(
    () => allPendingTasks.filter(t => isBmsTaskSnoozed(t, snoozedMap)),
    [allPendingTasks, snoozedMap]
  );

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

  const handleRestoreAllSnoozed = () => {
    setSnoozedMap({});
    setShowSnoozed(false);
    try {
      window.localStorage.removeItem(BMS_SNOOZE_STORAGE_KEY);
      window.dispatchEvent(new Event(BMS_SNOOZE_EVENT));
    } catch {
      // ignore
    }
  };

  if (pathname === '/login' || !isOpen) return null;

  const visibleList = showSnoozed ? snoozedTasks : activePendingTasks;

  return (
    <div
      className="fixed inset-0 z-[110] flex items-start justify-end p-4 sm:p-6 bg-black/30 backdrop-blur-[2px] print:hidden"
      onClick={() => setIsOpen(false)}
    >
      <Card
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm mt-14 bg-card/98 dark:bg-[#11111e]/98 backdrop-blur-xl border border-border shadow-2xl overflow-hidden animate-in fade-in slide-in-from-top-3 duration-200"
      >
        <CardHeader className="py-3.5 px-4 border-b border-border bg-muted/40 flex flex-row items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Sparkles size={16} className="text-emerald-500 shrink-0" />
              <CardTitle className="text-sm font-black uppercase tracking-widest text-foreground truncate">
                BMS Agenda ({activePendingTasks.length})
              </CardTitle>
            </div>
            <p className="text-[10px] text-muted-foreground flex items-center gap-1 mt-0.5">
              <Clock size={10} />
              {loading
                ? 'Auditando sistema en vivo...'
                : lastSyncedAt
                ? `Auditado hoy ${lastSyncedAt} · Alertas vivas`
                : 'Alertas vivas del sistema'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                Promise.resolve(auditSystem()).finally(() => {
                  setLastSyncedAt(
                    new Date().toLocaleTimeString('es-SV', { hour: '2-digit', minute: '2-digit' })
                  );
                });
              }}
              className="text-muted-foreground hover:text-foreground transition-colors inline-flex items-center gap-1 px-1.5 py-1 rounded hover:bg-muted"
              title="Re-auditar ahora"
            >
              {loading ? (
                <Loader2 size={13} className="animate-spin text-emerald-500" />
              ) : (
                <RefreshCw size={12} />
              )}
              <span className="text-[10px] font-bold uppercase tracking-wider">Sync</span>
            </button>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="text-muted-foreground hover:text-rose-500 transition-colors"
              title="Cerrar"
            >
              <X size={16} />
            </button>
          </div>
        </CardHeader>

        <CardContent className="p-0 max-h-[70vh] overflow-y-auto no-scrollbar">
          {visibleList.length === 0 ? (
            <div className="p-8 text-center text-muted-foreground">
              <CheckSquare size={32} className="mx-auto mb-2 text-emerald-500/60" />
              <p className="text-xs font-bold text-foreground">
                {showSnoozed ? 'Sin notificaciones pospuestas' : '¡Todo al día!'}
              </p>
              <p className="text-[11px] text-muted-foreground mt-1">
                {showSnoozed
                  ? 'Todas las alertas activas están visibles.'
                  : snoozedTasks.length > 0
                  ? `Tienes ${snoozedTasks.length} aviso(s) marcados como vistos hoy.`
                  : 'No hay tareas pendientes en el BMS.'}
              </p>
            </div>
          ) : (
            <div className="flex flex-col">
              {visibleList.map((task) => (
                <div
                  key={task.id}
                  className="flex flex-col text-left p-4 border-b border-border/60 hover:bg-muted/40 transition-colors group cursor-default"
                >
                  <div className="flex items-start justify-between w-full gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 mb-1">
                        <span className="text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                          Pendiente en sistema
                        </span>
                        {task.badgeText && (
                          <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-rose-500/10 text-rose-600 dark:text-rose-400">
                            {task.badgeText}
                          </span>
                        )}
                      </div>
                      <h4 className="text-sm font-bold text-rose-600 dark:text-rose-400 leading-snug">
                        {task.title}
                      </h4>
                    </div>
                    {task.actionPath && (
                      <button
                        type="button"
                        onClick={() => {
                          router.push(task.actionPath!);
                          setIsOpen(false);
                        }}
                        className="text-muted-foreground hover:text-foreground transition-colors shrink-0"
                        title="Ir al módulo"
                      >
                        <ChevronRight size={14} className="mt-0.5" />
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1 line-clamp-3 leading-relaxed">
                    {task.description}
                  </p>
                  <div className="flex items-center justify-between gap-2 mt-3 pt-1">
                    {task.actionLabel ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (task.id === 'alert_smart_change') {
                            if (task.actionLabel === 'Solicitar Cambio') requestChange();
                            else if (task.actionLabel === 'Confirmar Ingreso') confirmChange();
                          } else if (task.actionPath) {
                            router.push(task.actionPath);
                            setIsOpen(false);
                          }
                        }}
                        className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10 px-2 py-1 -ml-2 rounded transition-colors uppercase tracking-widest flex items-center gap-1 cursor-pointer"
                      >
                        {task.actionLabel}
                      </button>
                    ) : (
                      <span />
                    )}

                    {!showSnoozed && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSnoozeTask(task);
                        }}
                        className="text-[10px] font-semibold text-muted-foreground hover:text-foreground hover:bg-muted px-2 py-1 rounded transition-colors inline-flex items-center gap-1"
                        title="Ocultar esta alerta por hoy (reaparecerá si cambia el conteo)"
                      >
                        <EyeOff size={11} />
                        Posponer hoy
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {snoozedTasks.length > 0 && (
            <div className="px-4 py-2.5 bg-muted/30 border-t border-border flex items-center justify-between gap-2 text-[11px]">
              <button
                type="button"
                onClick={() => setShowSnoozed(prev => !prev)}
                className="font-semibold text-muted-foreground hover:text-foreground transition-colors"
              >
                {showSnoozed
                  ? `← Volver a activas (${activePendingTasks.length})`
                  : `Ver ${snoozedTasks.length} pospuesta(s) hoy`}
              </button>
              <button
                type="button"
                onClick={handleRestoreAllSnoozed}
                className="inline-flex items-center gap-1 font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                <RotateCcw size={11} /> Restaurar
              </button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
