'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';
import {
  Bug,
  CheckCircle2,
  ClipboardEdit,
  Copy,
  HelpCircle,
  Loader2,
  MapPin,
  Monitor,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { useUser } from '@/supabase/use-user';
import { isAdminEmail } from '@/lib/admin-emails';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  AdminReviewNote,
  ReviewNoteCategory,
  ReviewNotePriority,
  ReviewNoteStatus,
  addAdminReviewNote,
  deleteAdminReviewNote,
  detectDeviceLabel,
  formatNotesForAgent,
  loadAdminReviewNotes,
  resolveModuleLabel,
  updateAdminReviewNote,
} from '@/lib/admin-review-notes';

const CATEGORY_META: Record<
  ReviewNoteCategory,
  { label: string; short: string; icon: React.ReactNode; badgeClass: string }
> = {
  bug: {
    label: 'Error / Bug',
    short: 'Error',
    icon: <Bug size={12} />,
    badgeClass: 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30',
  },
  mejora_ui: {
    label: 'Mejora Visual / UX',
    short: 'Mejora UI',
    icon: <Wand2 size={12} />,
    badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30',
  },
  nueva_funcion: {
    label: 'Nueva Función',
    short: 'Función',
    icon: <Sparkles size={12} />,
    badgeClass: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border-indigo-500/30',
  },
  duda: {
    label: 'Consulta / Idea',
    short: 'Duda',
    icon: <HelpCircle size={12} />,
    badgeClass: 'bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/30',
  },
};

const PRIORITY_META: Record<
  ReviewNotePriority,
  { label: string; dotClass: string; activeClass: string }
> = {
  alta: {
    label: 'Alta',
    dotClass: 'bg-rose-500',
    activeClass: 'bg-rose-600 text-white border-rose-600',
  },
  media: {
    label: 'Media',
    dotClass: 'bg-amber-500',
    activeClass: 'bg-amber-500 text-slate-950 border-amber-500',
  },
  baja: {
    label: 'Baja',
    dotClass: 'bg-emerald-500',
    activeClass: 'bg-emerald-600 text-white border-emerald-600',
  },
};

const STATUS_META: Record<
  ReviewNoteStatus,
  { label: string; className: string }
> = {
  pendiente: {
    label: 'Pendiente',
    className: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  },
  en_plan: {
    label: 'En Plan',
    className: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border-indigo-500/30',
  },
  completado: {
    label: 'Hecho',
    className: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  },
  descartado: {
    label: 'Descartado',
    className: 'bg-slate-500/15 text-slate-500 border-slate-500/30',
  },
};

export function AdminReviewNotepad() {
  const { user, role, loading: authLoading } = useUser();
  const pathname = usePathname();
  const { toast } = useToast();

  // Visibilidad estricta: solo administradores reales
  const isStrictAdmin = useMemo(() => {
    if (authLoading || !user) return false;
    const email = (user.email || '').trim().toLowerCase();
    return role === 'admin' || isAdminEmail(email);
  }, [authLoading, user, role]);

  const [isOpen, setIsOpen] = useState(false);
  const [notes, setNotes] = useState<AdminReviewNote[]>([]);
  const [loadingNotes, setLoadingNotes] = useState(false);
  const [saving, setSaving] = useState(false);

  // Formulario rápido
  const [noteText, setNoteText] = useState('');
  const [category, setCategory] = useState<ReviewNoteCategory>('mejora_ui');
  const [priority, setPriority] = useState<ReviewNotePriority>('media');
  const [deviceInfo, setDeviceInfo] = useState<string>('Desktop');

  // Filtros y edición
  const [statusFilter, setStatusFilter] = useState<'pendiente' | 'en_plan' | 'completado' | 'todas'>('pendiente');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState<string>('');

  const refreshNotes = useCallback(async (silent = false) => {
    if (!isStrictAdmin) return;
    if (!silent) setLoadingNotes(true);
    try {
      const data = await loadAdminReviewNotes();
      setNotes(data);
    } catch (err: any) {
      if (!silent) {
        toast({
          variant: 'destructive',
          title: 'Error cargando el Bloc',
          description: err?.message || 'No se pudieron leer las notas de revisión.',
        });
      }
    } finally {
      if (!silent) setLoadingNotes(false);
    }
  }, [isStrictAdmin, toast]);

  // Cargar contador inicial cuando inicia sesión el admin
  useEffect(() => {
    if (isStrictAdmin) {
      refreshNotes(true);
    }
  }, [isStrictAdmin, refreshNotes]);

  // Detectar dispositivo al abrir el panel
  useEffect(() => {
    if (isOpen) {
      setDeviceInfo(detectDeviceLabel());
      refreshNotes(false);
    }
  }, [isOpen, refreshNotes]);

  // Atajo rápido de teclado: Alt + Shift + N
  useEffect(() => {
    if (!isStrictAdmin) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && e.shiftKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isStrictAdmin]);

  const pendingCount = useMemo(
    () => notes.filter((n) => n.status === 'pendiente').length,
    [notes]
  );

  const inPlanCount = useMemo(
    () => notes.filter((n) => n.status === 'en_plan').length,
    [notes]
  );

  const doneCount = useMemo(
    () => notes.filter((n) => n.status === 'completado').length,
    [notes]
  );

  const visibleNotes = useMemo(() => {
    if (statusFilter === 'todas') return notes;
    return notes.filter((n) => n.status === statusFilter);
  }, [notes, statusFilter]);

  if (!isStrictAdmin) return null;

  const currentModule = resolveModuleLabel(pathname);

  const handleAddNote = async () => {
    if (!noteText.trim()) return;
    setSaving(true);
    try {
      const updated = await addAdminReviewNote({
        authorEmail: user?.email || 'admin',
        route: pathname || '/',
        category,
        priority,
        note: noteText,
      });
      setNotes(updated);
      setNoteText('');
      setStatusFilter('pendiente');
      toast({
        title: 'Nota guardada en el Bloc',
        description: `Registrada en ${currentModule} (${pathname || '/'}).`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'No se pudo guardar la nota',
        description: err?.message || 'Verifica conexión con Supabase.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (id: string, status: ReviewNoteStatus) => {
    try {
      const updated = await updateAdminReviewNote(id, { status });
      setNotes(updated);
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error actualizando estado',
        description: err?.message || 'Intenta de nuevo.',
      });
    }
  };

  const handleSaveEdit = async (id: string) => {
    if (!editingText.trim()) return;
    try {
      const updated = await updateAdminReviewNote(id, { note: editingText.trim() });
      setNotes(updated);
      setEditingId(null);
      setEditingText('');
      toast({ title: 'Observación actualizada' });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error guardando edición',
        description: err?.message || 'Intenta de nuevo.',
      });
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const updated = await deleteAdminReviewNote(id);
      setNotes(updated);
      toast({ title: 'Nota eliminada' });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error al eliminar',
        description: err?.message || 'Intenta de nuevo.',
      });
    }
  };

  const handleCopyForAgent = async () => {
    const formatted = formatNotesForAgent(notes);
    try {
      await navigator.clipboard.writeText(formatted);
      toast({
        title: 'Pendientes copiados',
        description: 'Listo para pegar a Antigravity (o solo dime "lee el bloc de cambios").',
      });
    } catch {
      toast({
        variant: 'destructive',
        title: 'No se pudo copiar automáticamente',
        description: 'Tu navegador bloqueó el portapapeles.',
      });
    }
  };

  return (
    <>
      {/* Botón flotante discreto solo para Administrador */}
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        title="Bloc de Revisión del Administrador (Alt + Shift + N)"
        className="print:hidden fixed bottom-5 left-4 z-[95] flex items-center gap-2 px-3.5 py-2.5 rounded-full bg-slate-900/95 dark:bg-slate-800/95 text-white border border-amber-400/40 shadow-xl hover:bg-slate-800 hover:scale-[1.02] active:scale-[0.98] transition-all backdrop-blur-md"
      >
        <ClipboardEdit size={16} className="text-amber-400 shrink-0" />
        <span className="text-xs font-bold tracking-tight">Bloc Admin</span>
        {pendingCount > 0 && (
          <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black flex items-center justify-center">
            {pendingCount}
          </span>
        )}
      </button>

      {/* Panel lateral (Drawer) cómodo para PC e iPad */}
      {isOpen && (
        <div className="print:hidden fixed inset-0 z-[120] flex justify-end">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px] animate-in fade-in duration-150"
            onClick={() => setIsOpen(false)}
          />

          {/* Drawer Content */}
          <div className="relative z-10 w-[94vw] max-w-md h-full bg-card border-l border-border shadow-2xl flex flex-col animate-in slide-in-from-right duration-200">
            {/* Header */}
            <div className="p-4 border-b border-border bg-muted/30 flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-1.5">
                  <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30 text-[9px] font-black uppercase tracking-wider px-2 py-0.5">
                    <ShieldCheck size={10} className="mr-1" /> Solo Administrador
                  </Badge>
                  <span className="text-[10px] font-mono text-muted-foreground hidden sm:inline">
                    Alt+Shift+N
                  </span>
                </div>
                <h2 className="text-base font-black tracking-tight text-foreground mt-1 flex items-center gap-1.5">
                  <ClipboardEdit size={17} className="text-amber-500" />
                  Bloc de Revisión ERP
                </h2>
                <p className="text-[11px] text-muted-foreground leading-snug mt-0.5">
                  Apunta mejoras o errores mientras revisas. Sincronizado entre PC e iPad.
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setIsOpen(false)}
                className="h-8 w-8 rounded-full shrink-0"
              >
                <X size={16} />
              </Button>
            </div>

            {/* Formulario de captura rápida */}
            <div className="p-4 border-b border-border space-y-3 bg-background/60">
              {/* Contexto capturado automáticamente */}
              <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-medium text-muted-foreground">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-muted border border-border text-foreground font-semibold">
                  <MapPin size={10} className="text-amber-500" />
                  {currentModule}
                  <span className="font-mono text-[9px] text-muted-foreground">({pathname || '/'})</span>
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-muted border border-border">
                  <Monitor size={10} />
                  {deviceInfo}
                </span>
              </div>

              {/* Tipo de nota */}
              <div className="grid grid-cols-4 gap-1.5">
                {(Object.keys(CATEGORY_META) as ReviewNoteCategory[]).map((cat) => {
                  const meta = CATEGORY_META[cat];
                  const active = category === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-xl text-[10px] font-bold border transition-all ${
                        active
                          ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-transparent shadow-sm'
                          : 'bg-background text-muted-foreground border-border hover:text-foreground'
                      }`}
                    >
                      {meta.icon}
                      <span className="truncate">{meta.short}</span>
                    </button>
                  );
                })}
              </div>

              {/* Textarea + Prioridad */}
              <Textarea
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    handleAddNote();
                  }
                }}
                placeholder="Ej. Aquí en facturación falta un botón para..., o en el iPad esta columna se corta..."
                className="min-h-[82px] text-xs rounded-xl resize-none bg-background"
              />

              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1">
                  <span className="text-[10px] font-bold text-muted-foreground mr-1">Prioridad:</span>
                  {(['alta', 'media', 'baja'] as ReviewNotePriority[]).map((p) => {
                    const meta = PRIORITY_META[p];
                    const active = priority === p;
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setPriority(p)}
                        className={`px-2.5 py-1 rounded-full text-[10px] font-bold border transition-all ${
                          active
                            ? meta.activeClass
                            : 'bg-background text-muted-foreground border-border hover:text-foreground'
                        }`}
                      >
                        {meta.label}
                      </button>
                    );
                  })}
                </div>

                <Button
                  type="button"
                  size="sm"
                  disabled={saving || !noteText.trim()}
                  onClick={handleAddNote}
                  className="h-8 px-3.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs shadow-sm"
                >
                  {saving ? (
                    <Loader2 size={14} className="animate-spin mr-1.5" />
                  ) : (
                    <Plus size={14} className="mr-1" />
                  )}
                  Apuntar
                </Button>
              </div>
            </div>

            {/* Barra de filtros */}
            <div className="px-4 py-2.5 border-b border-border flex items-center justify-between gap-2 bg-muted/20">
              <div className="flex items-center gap-1 overflow-x-auto">
                {(
                  [
                    { id: 'pendiente', label: `Pendientes (${pendingCount})` },
                    { id: 'en_plan', label: `En Plan (${inPlanCount})` },
                    { id: 'completado', label: `Hechos (${doneCount})` },
                    { id: 'todas', label: `Todas (${notes.length})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-full text-[10px] font-bold whitespace-nowrap transition-all ${
                      statusFilter === tab.id
                        ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 shadow-sm'
                        : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => refreshNotes(false)}
                disabled={loadingNotes}
                className="h-7 w-7 rounded-full shrink-0"
                title="Sincronizar notas desde Supabase"
              >
                <RefreshCw size={13} className={loadingNotes ? 'animate-spin' : ''} />
              </Button>
            </div>

            {/* Lista de notas con scroll táctil nativo */}
            <div
              className="flex-1 overflow-y-auto p-4 space-y-2.5 touch-pan-y"
              style={{ WebkitOverflowScrolling: 'touch' }}
            >
              {loadingNotes && notes.length === 0 ? (
                <div className="py-12 flex flex-col items-center justify-center gap-2 text-muted-foreground text-xs">
                  <Loader2 size={20} className="animate-spin text-amber-500" />
                  Cargando observaciones...
                </div>
              ) : visibleNotes.length === 0 ? (
                <div className="py-12 text-center space-y-1.5">
                  <ClipboardEdit size={28} className="mx-auto text-muted-foreground/40" />
                  <p className="text-xs font-semibold text-muted-foreground">
                    No hay notas en esta vista.
                  </p>
                  <p className="text-[11px] text-muted-foreground/80">
                    Escribe arriba cualquier detalle que veas mientras pruebas el ERP.
                  </p>
                </div>
              ) : (
                visibleNotes.map((item) => {
                  const cat = CATEGORY_META[item.category];
                  const prio = PRIORITY_META[item.priority];
                  const st = STATUS_META[item.status];
                  const isEditing = editingId === item.id;
                  const formattedDate = new Date(item.createdAt).toLocaleString('es-SV', {
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  });

                  return (
                    <div
                      key={item.id}
                      className="p-3 rounded-2xl bg-background border border-border shadow-sm space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${prio.dotClass}`}
                            title={`Prioridad ${prio.label}`}
                          />
                          <Badge
                            variant="outline"
                            className={`text-[9px] font-bold px-1.5 py-0 h-5 flex items-center gap-1 ${cat.badgeClass}`}
                          >
                            {cat.icon}
                            {cat.short}
                          </Badge>
                          <Badge
                            variant="outline"
                            className={`text-[9px] font-bold px-1.5 py-0 h-5 ${st.className}`}
                          >
                            {st.label}
                          </Badge>
                        </div>
                        <span className="text-[9px] font-mono text-muted-foreground whitespace-nowrap">
                          {formattedDate}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                        <span className="font-bold text-foreground">{item.moduleLabel}</span>
                        <span className="font-mono text-[9px] opacity-80">{item.route}</span>
                        <span>·</span>
                        <span>{item.deviceInfo}</span>
                      </div>

                      {isEditing ? (
                        <div className="space-y-2">
                          <Textarea
                            value={editingText}
                            onChange={(e) => setEditingText(e.target.value)}
                            className="min-h-[68px] text-xs rounded-xl"
                          />
                          <div className="flex justify-end gap-1.5">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-7 text-[11px]"
                              onClick={() => {
                                setEditingId(null);
                                setEditingText('');
                              }}
                            >
                              Cancelar
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              className="h-7 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white"
                              onClick={() => handleSaveEdit(item.id)}
                            >
                              Guardar
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs text-foreground whitespace-pre-wrap leading-relaxed">
                          {item.note}
                        </p>
                      )}

                      {item.resolutionNote && (
                        <div className="text-[10px] p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300">
                          <strong>Resolución:</strong> {item.resolutionNote}
                        </div>
                      )}

                      {/* Acciones rápidas de estado */}
                      <div className="pt-1.5 border-t border-border/60 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1">
                          {item.status !== 'completado' ? (
                            <button
                              type="button"
                              onClick={() => handleStatusChange(item.id, 'completado')}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 transition-colors"
                            >
                              <CheckCircle2 size={11} /> Marcar hecho
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleStatusChange(item.id, 'pendiente')}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 transition-colors"
                            >
                              Reabrir
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-muted-foreground hover:text-foreground"
                            onClick={() => {
                              setEditingId(item.id);
                              setEditingText(item.note);
                            }}
                            title="Editar observación"
                          >
                            <Pencil size={12} />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-muted-foreground hover:text-rose-500"
                            onClick={() => handleDelete(item.id)}
                            title="Eliminar observación"
                          >
                            <Trash2 size={12} />
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer con regla de seguridad y botón copiar */}
            <div className="p-3.5 border-t border-border bg-muted/30 space-y-2.5">
              <div className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[10px] text-amber-900 dark:text-amber-200 leading-snug">
                <ShieldCheck size={14} className="text-amber-500 shrink-0 mt-0.5" />
                <span>
                  <strong>Regla activa:</strong> Cuando le pidas a Antigravity que lea este bloc, siempre creará un <strong>plan para tu aprobación</strong> antes de modificar código.
                </span>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleCopyForAgent}
                  disabled={pendingCount + inPlanCount === 0}
                  className="flex-1 h-9 rounded-xl text-xs font-bold"
                >
                  <Copy size={13} className="mr-1.5" />
                  Copiar Pendientes ({pendingCount + inPlanCount})
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
