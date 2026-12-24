'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Bell,
  CalendarClock,
  CheckCircle2,
  Circle,
  Clock,
  Plus,
  Trash2,
  Truck,
  ShoppingCart,
  Wallet,
  Bookmark,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Bike,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useUser } from '@/supabase/use-user';
import { useBms } from '@/contexts/BmsContext';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/supabase/client';
import { getSafeOperatorLabel } from '@/lib/session-operator';
import { DeliveryCalendarView } from '@/components/DeliveryCalendarView';
import {
  REMINDERS_UPDATED_EVENT,
  getLocalTodayIso,
  getLocalTomorrowIso,
  inferActionPathForReminderKind,
  isReminderVisibleForUser,
  loadOperationalReminders,
  persistOperationalReminders,
  type OperationalReminder,
  type ReminderKind,
  type ReminderPriority,
  type ReminderTargetRole,
} from '@/lib/operational-reminders';

const KIND_META: Record<
  ReminderKind,
  { label: string; shortLabel: string; badgeClass: string; icon: React.ComponentType<any> }
> = {
  ENTREGA: {
    label: 'Entrega de Producto',
    shortLabel: 'Entrega',
    badgeClass: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
    icon: Truck,
  },
  PEDIDO: {
    label: 'Pedido / Stock',
    shortLabel: 'Pedido',
    badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
    icon: ShoppingCart,
  },
  COBRO: {
    label: 'Cliente / Cobro',
    shortLabel: 'Cobro',
    badgeClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    icon: Wallet,
  },
  GENERAL: {
    label: 'General / Seguimiento',
    shortLabel: 'General',
    badgeClass: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30',
    icon: Bookmark,
  },
};

const TARGET_ROLE_LABELS: Record<ReminderTargetRole, string> = {
  TODOS: 'Todo el equipo',
  PROPIO: 'Solo para mí',
  bodeguero: 'Bodega',
  cajero: 'Caja / POS',
  motociclista: 'Motociclista / Entregas',
  vendedor: 'Ventas / CRM',
  admin: 'Gerencia / Admin',
};

interface AutoDeliveryReminder {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  urgent?: boolean;
  path: string;
  source: 'TRASLADO' | 'MOTO';
}

interface OperationalRemindersPanelProps {
  compact?: boolean;
  defaultComposerOpen?: boolean;
  onPendingCountChange?: (count: number) => void;
}

export function OperationalRemindersPanel({
  compact = false,
  defaultComposerOpen = false,
  onPendingCountChange,
}: OperationalRemindersPanelProps) {
  const router = useRouter();
  const { toast } = useToast();
  const { user, role, isAdmin } = useUser();
  const { stats } = useBms();

  const [reminders, setReminders] = useState<OperationalReminder[]>([]);
  const [motoStops, setMotoStops] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [filterTab, setFilterTab] = useState<'pendientes' | 'hoy' | 'completados' | 'calendario'>('pendientes');
  const [showComposer, setShowComposer] = useState(defaultComposerOpen);

  // Formulario rápido de 2 pasos
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [kind, setKind] = useState<ReminderKind>('ENTREGA');
  const [priority, setPriority] = useState<ReminderPriority>('ALTA');
  const [dueDate, setDueDate] = useState<string>(() => getLocalTodayIso());
  const [dueTime, setDueTime] = useState<string>('');
  const [targetRole, setTargetRole] = useState<ReminderTargetRole>('TODOS');

  const todayIso = getLocalTodayIso();
  const tomorrowIso = getLocalTomorrowIso();

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [remList, motoRes] = await Promise.all([
        loadOperationalReminders(),
        supabase
          .from('system_config')
          .select('value')
          .eq('key', 'erp_moto_routes_state')
          .maybeSingle()
          .then((r) => (r.error ? null : r.data?.value)),
      ]);
      setReminders(remList);
      const stops = Array.isArray((motoRes as any)?.stops) ? (motoRes as any).stops : [];
      setMotoStops(stops.filter((s: any) => !s?.delivered));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
    const onSync = () => {
      loadOperationalReminders().then(setReminders).catch(() => {});
    };
    if (typeof window !== 'undefined') {
      window.addEventListener(REMINDERS_UPDATED_EVENT, onSync);
      return () => window.removeEventListener(REMINDERS_UPDATED_EVENT, onSync);
    }
  }, [fetchAll]);

  // Entregas pendientes automáticas (sin duplicar, leyendo directo del BMS + rutas de moto)
  const autoDeliveries = useMemo<AutoDeliveryReminder[]>(() => {
    const out: AutoDeliveryReminder[] = [];
    const roleNorm = String(role || '').toLowerCase();
    const canSeeTransfers =
      isAdmin || ['encargado', 'bodeguero', 'motociclista', 'sub_encargado', 'cajero'].includes(roleNorm);
    const canSeeMoto =
      isAdmin || ['encargado', 'motociclista', 'bodeguero', 'vendedor', 'sub_encargado'].includes(roleNorm);

    if (canSeeTransfers) {
      (stats.activeTransfersList || []).slice(0, 4).forEach((tr) => {
        out.push({
          id: `auto_tr_${tr.id}`,
          title: `Entrega Traslado ${tr.correlativo}: ${tr.origen} ➔ ${tr.destino}`,
          subtitle: `${tr.itemsSummary} (${tr.itemsCount} uds)`,
          badge: tr.estado === 'DESPACHADO' ? 'EN RUTA' : tr.estado === 'EN_PICKING' ? 'EN PICKING' : 'SOLICITADO',
          urgent: tr.estado === 'DESPACHADO',
          path: tr.estado === 'DESPACHADO' ? '/logistica?tab=traslados&step=recepcion' : '/logistica?tab=traslados&step=despacho',
          source: 'TRASLADO',
        });
      });
    }

    if (canSeeMoto) {
      motoStops.slice(0, 4).forEach((st: any, idx: number) => {
        out.push({
          id: `auto_moto_${st.id || idx}`,
          title: `Entrega Cliente: ${st.customerName || st.name || 'Parada pendiente'}`,
          subtitle: st.address || st.note || 'Ruta de entrega en motocicleta pendiente',
          badge: st.urgent ? 'URGENTE MOTO' : 'ENTREGA MOTO',
          urgent: Boolean(st.urgent),
          path: '/crm?tab=mapa&subtab=motociclistas',
          source: 'MOTO',
        });
      });
    }

    return out;
  }, [stats.activeTransfersList, motoStops, role, isAdmin]);

  const visibleReminders = useMemo(() => {
    const email = user?.email || '';
    const r = String(role || '');
    return reminders.filter((rem) => isReminderVisibleForUser(rem, email, r, Boolean(isAdmin)));
  }, [reminders, user?.email, role, isAdmin]);

  const pendingReminders = useMemo(() => {
    const weight: Record<ReminderPriority, number> = { URGENTE: 0, ALTA: 1, NORMAL: 2 };
    return visibleReminders
      .filter((r) => r.status === 'pending')
      .sort((a, b) => {
        if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
        return weight[a.priority] - weight[b.priority];
      });
  }, [visibleReminders]);

  const todayReminders = useMemo(
    () => pendingReminders.filter((r) => r.dueDate <= todayIso),
    [pendingReminders, todayIso]
  );

  const completedReminders = useMemo(
    () => visibleReminders.filter((r) => r.status === 'completed').slice(0, 20),
    [visibleReminders]
  );

  const totalPendingAll = pendingReminders.length + autoDeliveries.length;

  useEffect(() => {
    onPendingCountChange?.(totalPendingAll);
  }, [totalPendingAll, onPendingCountChange]);

  const displayedList =
    filterTab === 'hoy'
      ? todayReminders
      : filterTab === 'completados'
      ? completedReminders
      : pendingReminders;

  const handleAddReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) return;

    setSaving(true);
    try {
      const nextItem: OperationalReminder = {
        id: `rem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title: cleanTitle,
        notes: notes.trim() || undefined,
        kind,
        priority,
        dueDate: dueDate || todayIso,
        dueTime: dueTime.trim() || undefined,
        targetRole,
        createdBy: getSafeOperatorLabel(user?.email, 'Equipo Operativo'),
        status: 'pending',
        actionPath: inferActionPathForReminderKind(kind),
        createdAt: new Date().toISOString(),
      };

      const nextList = await persistOperationalReminders([nextItem, ...reminders]);
      setReminders(nextList);
      setTitle('');
      setNotes('');
      setDueTime('');
      setShowComposer(false);
      setFilterTab('pendientes');
      toast({
        title: 'Recordatorio guardado ✓',
        description: `Visible para ${TARGET_ROLE_LABELS[targetRole]} (${nextItem.dueDate}).`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'No se pudo guardar el recordatorio',
        description: err?.message || 'Intenta nuevamente.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleDone = async (rem: OperationalReminder) => {
    const nextStatus: 'pending' | 'completed' = rem.status === 'completed' ? 'pending' : 'completed';
    const nextList = reminders.map((r) =>
      r.id === rem.id
        ? {
            ...r,
            status: nextStatus,
            completedAt: nextStatus === 'completed' ? new Date().toISOString() : undefined,
          }
        : r
    );
    setReminders(nextList);
    try {
      await persistOperationalReminders(nextList);
    } catch {
      fetchAll();
    }
  };

  const handleDelete = async (id: string) => {
    const nextList = reminders.filter((r) => r.id !== id);
    setReminders(nextList);
    try {
      await persistOperationalReminders(nextList);
    } catch {
      fetchAll();
    }
  };

  return (
    <div className={`space-y-3 ${compact ? 'pt-3 border-t border-border/70' : ''}`}>
      {/* Cabecera compacta + filtros + botón Nuevo */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-black uppercase tracking-wider text-foreground flex items-center gap-1.5">
            <Bell size={13} className="text-indigo-500" />
            Recordatorios y Entregas Pendientes
          </span>
          <div className="inline-flex items-center bg-muted/60 border border-border p-0.5 rounded-lg">
            <button
              type="button"
              onClick={() => setFilterTab('pendientes')}
              className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-all ${
                filterTab === 'pendientes'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Pendientes ({totalPendingAll})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('hoy')}
              className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-all ${
                filterTab === 'hoy'
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Hoy ({todayReminders.length + autoDeliveries.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('completados')}
              className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-all ${
                filterTab === 'completados'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Hechos ({completedReminders.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('calendario')}
              className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-all ${
                filterTab === 'calendario'
                  ? 'bg-sky-600 text-white shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Calendario
            </button>
          </div>
        </div>

        {filterTab !== 'calendario' && (
          <Button
            type="button"
            size="sm"
            onClick={() => setShowComposer((v) => !v)}
            className="h-7 px-2.5 rounded-lg text-[11px] font-black bg-indigo-600 hover:bg-indigo-700 text-white gap-1"
          >
            {showComposer ? <ChevronUp size={12} /> : <Plus size={12} />}
            {showComposer ? 'Cerrar' : 'Nuevo Recordatorio'}
          </Button>
        )}
      </div>

      {filterTab === 'calendario' && <DeliveryCalendarView scope="all" compact={compact} />}

      {/* Formulario rápido en 2 pasos */}
      {filterTab !== 'calendario' && showComposer && (
        <form
          onSubmit={handleAddReminder}
          className="p-3 rounded-xl bg-muted/35 border border-indigo-500/30 space-y-2.5 animate-in fade-in duration-150"
        >
          {/* Chips de categoría rápida */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(Object.keys(KIND_META) as ReminderKind[]).map((k) => {
              const Icon = KIND_META[k].icon;
              const active = kind === k;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => setKind(k)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[10px] font-bold transition-all ${
                    active
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                      : 'bg-card border-border text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Icon size={11} />
                  {KIND_META[k].label}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <Input
              required
              placeholder="Ej. Entregar 4 galones a Constructora Sol / Confirmar pedido pendiente..."
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="sm:col-span-7 h-9 text-xs rounded-lg bg-card font-semibold"
            />
            <Input
              placeholder="Detalle / cliente / teléfono (opcional)"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="sm:col-span-5 h-9 text-xs rounded-lg bg-card"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Atajos de fecha */}
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => setDueDate(todayIso)}
                className={`px-2 h-8 rounded-lg border text-[10px] font-bold ${
                  dueDate === todayIso
                    ? 'bg-amber-500 text-slate-950 border-amber-500'
                    : 'bg-card border-border text-muted-foreground'
                }`}
              >
                Hoy
              </button>
              <button
                type="button"
                onClick={() => setDueDate(tomorrowIso)}
                className={`px-2 h-8 rounded-lg border text-[10px] font-bold ${
                  dueDate === tomorrowIso
                    ? 'bg-amber-500 text-slate-950 border-amber-500'
                    : 'bg-card border-border text-muted-foreground'
                }`}
              >
                Mañana
              </button>
              <Input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="h-8 w-32 text-[11px] rounded-lg bg-card px-2"
              />
              <Input
                type="time"
                value={dueTime}
                onChange={(e) => setDueTime(e.target.value)}
                className="h-8 w-24 text-[11px] rounded-lg bg-card px-2"
                title="Hora opcional"
              />
            </div>

            <Select value={priority} onValueChange={(v) => setPriority(v as ReminderPriority)}>
              <SelectTrigger className="h-8 w-28 text-[11px] rounded-lg bg-card font-bold">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="URGENTE" className="text-xs font-bold text-rose-600">🔴 Urgente</SelectItem>
                <SelectItem value="ALTA" className="text-xs font-bold text-amber-600">🟠 Alta</SelectItem>
                <SelectItem value="NORMAL" className="text-xs">🔵 Normal</SelectItem>
              </SelectContent>
            </Select>

            <Select value={targetRole} onValueChange={(v) => setTargetRole(v as ReminderTargetRole)}>
              <SelectTrigger className="h-8 w-40 text-[11px] rounded-lg bg-card font-bold">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(TARGET_ROLE_LABELS) as ReminderTargetRole[]).map((rk) => (
                  <SelectItem key={rk} value={rk} className="text-xs">
                    Para: {TARGET_ROLE_LABELS[rk]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button
              type="submit"
              disabled={saving || !title.trim()}
              className="h-8 px-3.5 rounded-lg text-xs font-black bg-emerald-600 hover:bg-emerald-700 text-white ml-auto"
            >
              {saving ? 'Guardando...' : 'Guardar Recordatorio'}
            </Button>
          </div>
        </form>
      )}

      {/* Listado unificado: Entregas Automáticas + Recordatorios Manuales */}
      {filterTab !== 'calendario' && (
      <div className="space-y-1.5">
        {filterTab !== 'completados' &&
          autoDeliveries.map((autoItem) => (
            <div
              key={autoItem.id}
              onClick={() => router.push(autoItem.path)}
              className={`p-2.5 rounded-xl border cursor-pointer transition-all flex items-center justify-between gap-2.5 ${
                autoItem.urgent
                  ? 'bg-rose-500/[0.06] border-rose-500/35 hover:border-rose-500/70'
                  : 'bg-sky-500/[0.05] border-sky-500/30 hover:border-sky-500/60'
              }`}
            >
              <div className="flex items-start gap-2 min-w-0">
                <div className="mt-0.5 text-sky-600 dark:text-sky-400 shrink-0">
                  {autoItem.source === 'MOTO' ? <Bike size={14} /> : <Truck size={14} />}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge
                      className={`text-[9px] font-black px-1.5 h-4 border-0 ${
                        autoItem.urgent ? 'bg-rose-600 text-white' : 'bg-sky-600 text-white'
                      }`}
                    >
                      AUTO · {autoItem.badge}
                    </Badge>
                    <span className="text-xs font-bold text-foreground truncate">{autoItem.title}</span>
                  </div>
                  <p className="text-[10.5px] text-muted-foreground truncate mt-0.5">{autoItem.subtitle}</p>
                </div>
              </div>
              <span className="text-[10px] font-black text-sky-600 dark:text-sky-400 shrink-0 inline-flex items-center gap-0.5">
                Atender <ArrowUpRight size={11} />
              </span>
            </div>
          ))}

        {displayedList.map((rem) => {
          const meta = KIND_META[rem.kind] || KIND_META.GENERAL;
          const Icon = meta.icon;
          const isOverdue = rem.status === 'pending' && rem.dueDate < todayIso;
          const isToday = rem.status === 'pending' && rem.dueDate === todayIso;

          return (
            <div
              key={rem.id}
              className={`p-2.5 rounded-xl border transition-all flex items-start justify-between gap-2.5 ${
                rem.status === 'completed'
                  ? 'bg-muted/25 border-border/60 opacity-75'
                  : isOverdue || rem.priority === 'URGENTE'
                  ? 'bg-rose-500/[0.05] border-rose-500/35'
                  : 'bg-card border-border hover:border-indigo-500/40'
              }`}
            >
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => handleToggleDone(rem)}
                  className="mt-0.5 text-muted-foreground hover:text-emerald-600 transition-colors shrink-0"
                  title={rem.status === 'completed' ? 'Marcar como pendiente' : 'Marcar como completado'}
                >
                  {rem.status === 'completed' ? (
                    <CheckCircle2 size={16} className="text-emerald-500" />
                  ) : (
                    <Circle size={16} />
                  )}
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline" className={`text-[9px] font-black px-1.5 h-4 gap-1 ${meta.badgeClass}`}>
                      <Icon size={9} /> {meta.shortLabel}
                    </Badge>
                    {rem.priority === 'URGENTE' && rem.status === 'pending' && (
                      <Badge className="bg-rose-600 text-white border-0 text-[9px] font-black px-1.5 h-4">
                        URGENTE
                      </Badge>
                    )}
                    <span
                      className={`text-xs font-bold ${
                        rem.status === 'completed' ? 'line-through text-muted-foreground' : 'text-foreground'
                      }`}
                    >
                      {rem.title}
                    </span>
                  </div>
                  {rem.notes && (
                    <p className="text-[11px] text-muted-foreground mt-0.5 line-clamp-2">{rem.notes}</p>
                  )}
                  <div className="flex flex-wrap items-center gap-2 mt-1 text-[10px] text-muted-foreground">
                    <span
                      className={`inline-flex items-center gap-1 font-bold ${
                        isOverdue ? 'text-rose-600 dark:text-rose-400' : isToday ? 'text-amber-600 dark:text-amber-400' : ''
                      }`}
                    >
                      <CalendarClock size={10} />
                      {isOverdue ? `Vencido (${rem.dueDate})` : isToday ? 'Hoy' : rem.dueDate}
                      {rem.dueTime ? ` · ${rem.dueTime}` : ''}
                    </span>
                    <span>• Para: <strong>{TARGET_ROLE_LABELS[rem.targetRole] || rem.targetRole}</strong></span>
                    {rem.createdBy && <span className="hidden sm:inline">• Por: {rem.createdBy.split('@')[0]}</span>}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {rem.actionPath && rem.actionPath !== '/' && rem.status === 'pending' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => router.push(rem.actionPath!)}
                    className="h-7 px-2 text-[10px] font-bold text-indigo-600 dark:text-indigo-400"
                  >
                    Ir <ArrowUpRight size={11} className="ml-0.5" />
                  </Button>
                )}
                <button
                  type="button"
                  onClick={() => handleDelete(rem.id)}
                  className="p-1 text-muted-foreground/60 hover:text-rose-500 transition-colors"
                  title="Eliminar recordatorio"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          );
        })}

        {!loading && displayedList.length === 0 && (filterTab === 'completados' || autoDeliveries.length === 0) && (
          <div className="py-5 px-3 text-center rounded-xl border border-dashed border-border bg-muted/20 text-[11px] text-muted-foreground">
            {filterTab === 'completados'
              ? 'Aún no hay recordatorios completados.'
              : 'Sin recordatorios ni entregas pendientes. Pulsa "+ Nuevo Recordatorio" para agendar entregas de productos o pendientes.'}
          </div>
        )}
      </div>
      )}
    </div>
  );
}
