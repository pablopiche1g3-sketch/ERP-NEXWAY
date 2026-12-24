'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowUpRight,
  Bike,
  Briefcase,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Package,
  Plus,
  Truck,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useUser } from '@/supabase/use-user';
import { useBms } from '@/contexts/BmsContext';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/supabase/client';
import { getSafeOperatorLabel } from '@/lib/session-operator';
import {
  REMINDERS_UPDATED_EVENT,
  getLocalTodayIso,
  loadOperationalReminders,
  persistOperationalReminders,
  type OperationalReminder,
  type ReminderPriority,
  type ReminderTargetRole,
} from '@/lib/operational-reminders';
import {
  INSTITUTIONAL_UPDATED_EVENT,
  loadInstitutionalRemissions,
  type InstitutionalRemissionRecord,
} from '@/lib/institutional-flow';

export interface CalendarDeliveryItem {
  id: string;
  date: string; // YYYY-MM-DD
  time?: string;
  title: string;
  subtitle?: string;
  source: 'MANUAL' | 'INSTITUCIONAL' | 'TRASLADO' | 'MOTO' | 'COMPRA';
  status: string;
  priority?: ReminderPriority;
  actionPath?: string;
  reminderId?: string;
  completed?: boolean;
}

const SOURCE_STYLE: Record<
  CalendarDeliveryItem['source'],
  { label: string; dot: string; badge: string; icon: React.ComponentType<any> }
> = {
  MANUAL: {
    label: 'Entrega Agendada',
    dot: 'bg-sky-500',
    badge: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
    icon: CalendarIcon,
  },
  INSTITUCIONAL: {
    label: 'Institucional',
    dot: 'bg-indigo-500',
    badge: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30',
    icon: Briefcase,
  },
  TRASLADO: {
    label: 'Traslado',
    dot: 'bg-amber-500',
    badge: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
    icon: Truck,
  },
  MOTO: {
    label: 'Ruta Moto',
    dot: 'bg-emerald-500',
    badge: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    icon: Bike,
  },
  COMPRA: {
    label: 'Orden Compra',
    dot: 'bg-purple-500',
    badge: 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30',
    icon: Package,
  },
};

const WEEKDAYS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

interface DeliveryCalendarViewProps {
  scope?: 'all' | 'institutional';
  compact?: boolean;
}

export function DeliveryCalendarView({
  scope = 'all',
  compact = false,
}: DeliveryCalendarViewProps) {
  const router = useRouter();
  const { toast } = useToast();
  const { user } = useUser();
  const { stats } = useBms();

  const todayIso = getLocalTodayIso();
  const [cursorDate, setCursorDate] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);

  const [reminders, setReminders] = useState<OperationalReminder[]>([]);
  const [remissions, setRemissions] = useState<InstitutionalRemissionRecord[]>([]);
  const [motoStops, setMotoStops] = useState<any[]>([]);
  const [pendingOrders, setPendingOrders] = useState<any[]>([]);

  // Alta rápida en la fecha seleccionada
  const [newTitle, setNewTitle] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [newTime, setNewTime] = useState('09:00');
  const [newPriority, setNewPriority] = useState<ReminderPriority>('ALTA');
  const [newTargetRole, setNewTargetRole] = useState<ReminderTargetRole>(
    scope === 'institutional' ? 'admin' : 'TODOS'
  );
  const [saving, setSaving] = useState(false);

  const loadSources = useCallback(async () => {
    const [remList, instRems, motoRes, poRes] = await Promise.all([
      loadOperationalReminders(),
      loadInstitutionalRemissions(),
      scope === 'all'
        ? supabase
            .from('system_config')
            .select('value')
            .eq('key', 'erp_moto_routes_state')
            .maybeSingle()
            .then((r) => (r.error ? null : r.data?.value))
        : Promise.resolve(null),
      scope === 'all'
        ? supabase
            .from('supplier_orders')
            .select('id, code, supplier_name, status, created_at')
            .in('status', ['PENDIENTE', 'ENVIADA', 'APROBADA'])
            .order('created_at', { ascending: false })
            .limit(40)
            .then((r) => (r.error ? [] : r.data || []))
        : Promise.resolve([]),
    ]);

    setReminders(remList);
    setRemissions(instRems);
    const stops = Array.isArray((motoRes as any)?.stops) ? (motoRes as any).stops : [];
    setMotoStops(stops.filter((s: any) => !s?.delivered));
    setPendingOrders(poRes);
  }, [scope]);

  useEffect(() => {
    void loadSources();
    const onSync = () => {
      void loadSources();
    };
    window.addEventListener(REMINDERS_UPDATED_EVENT, onSync);
    window.addEventListener(INSTITUTIONAL_UPDATED_EVENT, onSync);
    return () => {
      window.removeEventListener(REMINDERS_UPDATED_EVENT, onSync);
      window.removeEventListener(INSTITUTIONAL_UPDATED_EVENT, onSync);
    };
  }, [loadSources]);

  const calendarItems = useMemo<CalendarDeliveryItem[]>(() => {
    const list: CalendarDeliveryItem[] = [];

    // 1. Recordatorios / Entregas agendadas manualmente
    reminders.forEach((r) => {
      const isInst =
        r.actionPath?.startsWith('/institutional') ||
        r.title.toLowerCase().includes('institucional') ||
        r.title.toLowerCase().includes('licitación') ||
        r.title.toLowerCase().includes('remisión');
      if (scope === 'institutional' && !isInst && r.kind !== 'ENTREGA') return;
      list.push({
        id: `rem-${r.id}`,
        date: String(r.dueDate || todayIso).slice(0, 10),
        time: r.dueTime,
        title: r.title,
        subtitle: r.notes,
        source: isInst ? 'INSTITUCIONAL' : 'MANUAL',
        status: r.status === 'completed' ? 'COMPLETADO' : 'PENDIENTE',
        priority: r.priority,
        actionPath: r.actionPath || (scope === 'institutional' ? '/institutional' : '/'),
        reminderId: r.id,
        completed: r.status === 'completed',
      });
    });

    // 2. Remisiones institucionales
    remissions.forEach((rem) => {
      const dt = String(rem.scheduledDeliveryDate || rem.date || todayIso).slice(0, 10);
      list.push({
        id: `inst-rem-${rem.id}`,
        date: dt,
        title: `${rem.correlative} · ${rem.customerName}`,
        subtitle: `${rem.projectName} · ${rem.destination} (${rem.items.length} ítem(s))`,
        source: 'INSTITUCIONAL',
        status: rem.status,
        priority:
          rem.status === 'ENTREGA_PARCIAL' || rem.status === 'CON_DEVOLUCION' ? 'URGENTE' : 'ALTA',
        actionPath: '/institutional',
        completed: rem.status === 'FACTURADA' || rem.status === 'ENTREGADA_COMPLETA',
      });
    });

    if (scope === 'all') {
      // 3. Traslados activos del BMS
      (stats.activeTransfersList || []).forEach((tr) => {
        list.push({
          id: `tr-${tr.id}`,
          date: todayIso,
          title: `Traslado ${tr.correlativo}: ${tr.origen} → ${tr.destino}`,
          subtitle: `Estado: ${tr.estado}`,
          source: 'TRASLADO',
          status: tr.estado,
          priority: 'ALTA',
          actionPath: '/logistica?tab=traslados',
        });
      });

      // 4. Rutas de moto pendientes
      motoStops.forEach((st: any, idx: number) => {
        list.push({
          id: `moto-${st.id || idx}`,
          date: todayIso,
          title: `Moto: ${st.customerName || st.address || 'Entrega en ruta'}`,
          subtitle: st.invoiceRef ? `Doc: ${st.invoiceRef}` : st.address,
          source: 'MOTO',
          status: 'EN RUTA',
          priority: 'ALTA',
          actionPath: '/crm?tab=mapa&subtab=motociclistas',
        });
      });

      // 5. Órdenes de compra activas
      pendingOrders.forEach((po: any) => {
        const dt = String(po.created_at || todayIso).slice(0, 10);
        list.push({
          id: `po-${po.id}`,
          date: dt,
          title: `OC ${po.code || ''} · ${po.supplier_name || 'Proveedor'}`,
          subtitle: `Estado: ${po.status}`,
          source: 'COMPRA',
          status: po.status || 'PENDIENTE',
          priority: 'NORMAL',
          actionPath: '/compras?tab=ordenes',
        });
      });
    }

    return list;
  }, [reminders, remissions, stats.activeTransfersList, motoStops, pendingOrders, scope, todayIso]);

  const itemsByDate = useMemo(() => {
    const map = new Map<string, CalendarDeliveryItem[]>();
    calendarItems.forEach((it) => {
      const arr = map.get(it.date) || [];
      arr.push(it);
      map.set(it.date, arr);
    });
    return map;
  }, [calendarItems]);

  const year = cursorDate.getFullYear();
  const month = cursorDate.getMonth();
  const monthLabel = cursorDate.toLocaleDateString('es-SV', { month: 'long', year: 'numeric' });

  const calendarCells = useMemo(() => {
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ iso: string | null; dayNum?: number }> = [];
    for (let i = 0; i < firstDay; i++) cells.push({ iso: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ iso, dayNum: d });
    }
    return cells;
  }, [year, month]);

  const selectedDayItems = itemsByDate.get(selectedDate) || [];

  const handleAddDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setSaving(true);
    try {
      const newRem: OperationalReminder = {
        id: `cal_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title: scope === 'institutional' && !newTitle.toLowerCase().includes('instituc')
          ? `[Institucional] ${newTitle.trim()}`
          : newTitle.trim(),
        notes: newNotes.trim() || undefined,
        kind: 'ENTREGA',
        priority: newPriority,
        dueDate: selectedDate,
        dueTime: newTime || undefined,
        targetRole: newTargetRole,
        createdBy: getSafeOperatorLabel(user?.email, 'Equipo Operativo'),
        status: 'pending',
        actionPath: scope === 'institutional' ? '/institutional' : '/logistica?tab=traslados',
        createdAt: new Date().toISOString(),
      };
      const updated = await persistOperationalReminders([newRem, ...reminders]);
      setReminders(updated);
      setNewTitle('');
      setNewNotes('');
      toast({
        title: 'Entrega agendada en el calendario ✓',
        description: `Programada para el ${selectedDate}${newTime ? ` a las ${newTime}` : ''}. Visible en Dashboard e Institucional.`,
      });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'No se pudo agendar', description: err?.message });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleReminderDone = async (remId: string) => {
    const next = reminders.map((r) =>
      r.id === remId
        ? {
            ...r,
            status: (r.status === 'completed' ? 'pending' : 'completed') as 'pending' | 'completed',
            completedAt: r.status === 'completed' ? undefined : new Date().toISOString(),
          }
        : r
    );
    const saved = await persistOperationalReminders(next);
    setReminders(saved);
  };

  return (
    <div className={`grid grid-cols-1 ${compact ? 'lg:grid-cols-12' : 'xl:grid-cols-12'} gap-4`}>
      {/* Grilla Mensual */}
      <Card className={`${compact ? 'lg:col-span-7' : 'xl:col-span-7'} rounded-2xl border-border bg-card shadow-sm overflow-hidden`}>
        <CardHeader className="pb-3 border-b border-border/60">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-sm font-black flex items-center gap-2 capitalize">
                <CalendarIcon size={16} className="text-indigo-500" />
                {monthLabel}
              </CardTitle>
              <CardDescription className="text-[11px]">
                {scope === 'institutional'
                  ? 'Calendario compartido de entregas de licitaciones, remisiones y compromisos institucionales.'
                  : 'Calendario operativo unificado: entregas, institucional, traslados, rutas de moto y compras.'}
              </CardDescription>
            </div>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-8 w-8 rounded-lg"
                onClick={() => setCursorDate(new Date(year, month - 1, 1))}
              >
                <ChevronLeft size={14} />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 px-2.5 rounded-lg text-[11px] font-bold"
                onClick={() => {
                  const now = new Date();
                  setCursorDate(new Date(now.getFullYear(), now.getMonth(), 1));
                  setSelectedDate(todayIso);
                }}
              >
                Hoy
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-8 w-8 rounded-lg"
                onClick={() => setCursorDate(new Date(year, month + 1, 1))}
              >
                <ChevronRight size={14} />
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-2">
            {(['MANUAL', 'INSTITUCIONAL', ...(scope === 'all' ? (['TRASLADO', 'MOTO', 'COMPRA'] as const) : [])] as const).map(
              (src) => (
                <span key={src} className="inline-flex items-center gap-1.5 text-[10px] font-semibold text-muted-foreground">
                  <span className={`w-2 h-2 rounded-full ${SOURCE_STYLE[src].dot}`} />
                  {SOURCE_STYLE[src].label}
                </span>
              )
            )}
          </div>
        </CardHeader>

        <CardContent className="p-3">
          <div className="grid grid-cols-7 gap-1 mb-1.5">
            {WEEKDAYS.map((wd) => (
              <div key={wd} className="text-center text-[10px] font-black uppercase text-muted-foreground py-1">
                {wd}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {calendarCells.map((cell, idx) => {
              if (!cell.iso) return <div key={`empty-${idx}`} className="h-16 sm:h-20 rounded-xl bg-muted/15" />;
              const dayItems = itemsByDate.get(cell.iso) || [];
              const isToday = cell.iso === todayIso;
              const isSelected = cell.iso === selectedDate;
              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => setSelectedDate(cell.iso!)}
                  className={`h-16 sm:h-20 p-1.5 rounded-xl border text-left flex flex-col justify-between transition-all ${
                    isSelected
                      ? 'border-indigo-500 bg-indigo-500/10 ring-1 ring-indigo-500/40'
                      : isToday
                      ? 'border-sky-500/50 bg-sky-500/5'
                      : 'border-border/60 bg-background hover:bg-muted/30'
                  }`}
                >
                  <div className="flex items-center justify-between w-full">
                    <span
                      className={`text-[11px] font-black ${
                        isToday ? 'text-sky-600 dark:text-sky-400' : 'text-foreground'
                      }`}
                    >
                      {cell.dayNum}
                    </span>
                    {dayItems.length > 0 && (
                      <span className="text-[9.5px] font-mono font-black px-1.5 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300">
                        {dayItems.length}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1 overflow-hidden">
                    {dayItems.slice(0, 4).map((it) => (
                      <span
                        key={it.id}
                        className={`w-2 h-2 rounded-full ${SOURCE_STYLE[it.source].dot} ${it.completed ? 'opacity-40' : ''}`}
                        title={it.title}
                      />
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Agenda del Día Seleccionado + Alta Rápida */}
      <Card className={`${compact ? 'lg:col-span-5' : 'xl:col-span-5'} rounded-2xl border-border bg-card shadow-sm flex flex-col`}>
        <CardHeader className="pb-3 border-b border-border/60">
          <CardTitle className="text-sm font-black flex items-center justify-between">
            <span>Entregas del {selectedDate}</span>
            <Badge variant="outline" className="font-mono text-[10px]">
              {selectedDayItems.length} evento(s)
            </Badge>
          </CardTitle>
          <CardDescription className="text-[11px]">
            Apunta entregas, horarios, direcciones o compromisos para esta fecha.
          </CardDescription>
        </CardHeader>

        <CardContent className="p-3.5 space-y-4 flex-1 flex flex-col">
          {/* Formulario rápido */}
          <form onSubmit={handleAddDelivery} className="p-3 rounded-xl bg-muted/25 border border-border/70 space-y-2">
            <Input
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder={
                scope === 'institutional'
                  ? 'Ej. Entrega 2ª Remisión Hospital Rosales / Proveedor...'
                  : 'Ej. Entrega pintura cliente Constructora / Ruta Escalón...'
              }
              className="h-8 text-xs bg-background rounded-lg"
            />
            <Input
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              placeholder="Dirección, contacto o detalle (opcional)"
              className="h-8 text-xs bg-background rounded-lg"
            />
            <div className="grid grid-cols-3 gap-1.5">
              <Input
                type="time"
                value={newTime}
                onChange={(e) => setNewTime(e.target.value)}
                className="h-8 text-xs bg-background rounded-lg"
              />
              <Select value={newPriority} onValueChange={(v) => setNewPriority(v as ReminderPriority)}>
                <SelectTrigger className="h-8 text-[11px] bg-background rounded-lg">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="URGENTE">Urgente</SelectItem>
                  <SelectItem value="ALTA">Alta</SelectItem>
                  <SelectItem value="NORMAL">Normal</SelectItem>
                </SelectContent>
              </Select>
              <Select value={newTargetRole} onValueChange={(v) => setNewTargetRole(v as ReminderTargetRole)}>
                <SelectTrigger className="h-8 text-[11px] bg-background rounded-lg">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="TODOS">Todo equipo</SelectItem>
                  <SelectItem value="bodeguero">Bodega</SelectItem>
                  <SelectItem value="motociclista">Motorista</SelectItem>
                  <SelectItem value="admin">Gerencia</SelectItem>
                  <SelectItem value="vendedor">Ventas</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button
              type="submit"
              disabled={saving || !newTitle.trim()}
              size="sm"
              className="w-full h-8 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black gap-1.5"
            >
              <Plus size={13} /> Agendar Entrega para {selectedDate}
            </Button>
          </form>

          {/* Listado del día */}
          <div className="space-y-2 flex-1 overflow-y-auto max-h-[360px]">
            {selectedDayItems.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted-foreground border border-dashed border-border rounded-xl">
                Sin entregas programadas para el {selectedDate}.
              </div>
            ) : (
              selectedDayItems.map((it) => {
                const meta = SOURCE_STYLE[it.source];
                const Icon = meta.icon;
                return (
                  <div
                    key={it.id}
                    className={`p-2.5 rounded-xl border border-border/80 bg-background flex items-start justify-between gap-2 ${
                      it.completed ? 'opacity-60' : ''
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline" className={`text-[9.5px] font-bold gap-1 ${meta.badge}`}>
                          <Icon size={10} /> {meta.label}
                        </Badge>
                        {it.time && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-mono text-muted-foreground">
                            <Clock size={10} /> {it.time}
                          </span>
                        )}
                        <Badge variant="outline" className="text-[9px] font-mono">
                          {it.status}
                        </Badge>
                      </div>
                      <p className={`text-xs font-bold text-foreground ${it.completed ? 'line-through' : ''}`}>
                        {it.title}
                      </p>
                      {it.subtitle && (
                        <p className="text-[11px] text-muted-foreground line-clamp-2">{it.subtitle}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {it.reminderId && (
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 rounded-lg"
                          onClick={() => handleToggleReminderDone(it.reminderId!)}
                          title={it.completed ? 'Reabrir' : 'Marcar entregada'}
                        >
                          <CheckCircle2
                            size={14}
                            className={it.completed ? 'text-emerald-500' : 'text-muted-foreground'}
                          />
                        </Button>
                      )}
                      {it.actionPath && (
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 rounded-lg"
                          onClick={() => router.push(it.actionPath!)}
                          title="Abrir módulo"
                        >
                          <ArrowUpRight size={14} />
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
