'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Inbox,
  KeyRound,
  MessageSquare,
  Package,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Truck,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from 'lucide-react';
import { useInbox, type InboxDrawerTab } from '@/contexts/InboxContext';
import { useUser } from '@/supabase/use-user';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  canUserApproveThread,
  computeSlaBadge,
  isThreadClosed,
  type InboxPriority,
  type InboxTargetArea,
  type InboxThreadRecord,
  type InboxThreadStatus,
} from '@/lib/contextual-inbox';

const STORE_TO_WAREHOUSE_CHIPS = [
  '🚨 Cliente esperando en mostrador (Urgente)',
  '¿Confirmas existencia física disponible ahora?',
  '¿Ya viene en camino este traslado?',
  'Necesito confirmar presentación / alternativa',
];

const GENERAL_QUERY_CHIPS = [
  '¿Puedes confirmar cantidades recibidas de este documento?',
  'Falta respaldo / diferencia detectada — favor revisar',
  '¿Se puede proceder con el cierre / registro contable?',
];

const STATUS_BADGE_MAP: Record<InboxThreadStatus, { label: string; cls: string }> = {
  ABIERTO: { label: 'Abierto', cls: 'bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/30' },
  EN_PREPARACION: { label: 'En preparación', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35' },
  LISTO_DESPACHO: { label: 'Listo p/ despacho', cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35' },
  SIN_STOCK: { label: 'Sin stock / Alt.', cls: 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/35' },
  PENDIENTE_APROBACION: { label: 'Por aprobar', cls: 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/35' },
  CORRECCION_SOLICITADA: { label: 'Pedida corrección', cls: 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/35' },
  APROBADO: { label: 'Aprobado ✓', cls: 'bg-emerald-600 text-white border-emerald-600' },
  RECHAZADO: { label: 'Rechazado', cls: 'bg-rose-600 text-white border-rose-600' },
  RESUELTO: { label: 'Resuelto ✓', cls: 'bg-slate-500/20 text-slate-600 dark:text-slate-300 border-slate-500/30' },
};

export function GlobalInboxDrawer() {
  const router = useRouter();
  const { role, isAdmin } = useUser();
  const {
    visibleThreads,
    loading,
    tableMissing,
    isOpen,
    activeTab,
    selectedThread,
    messages,
    loadingMessages,
    composeDraft,
    soundMuted,
    toggleSoundMuted,
    approvalsPendingCount,
    warehousePendingCount,
    queriesPendingCount,
    totalActionableCount,
    isThreadUnread,
    openInbox,
    closeInbox,
    setActiveTab,
    selectThread,
    clearComposeDraft,
    refreshInbox,
    submitNewThread,
    replyToThread,
    submitApproval,
  } = useInbox();

  const [showResolved, setShowResolved] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [viewAllHistory, setViewAllHistory] = useState(false);

  // Estado del compositor contextual
  const [draftArea, setDraftArea] = useState<InboxTargetArea>('BODEGA');
  const [draftPriority, setDraftPriority] = useState<InboxPriority>('NORMAL');
  const [draftText, setDraftText] = useState('');
  const [sendingDraft, setSendingDraft] = useState(false);

  // Estado de respuesta dentro del hilo abierto
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  // Estado para tarjeta de aprobación con PIN
  const [approvalActionMode, setApprovalActionMode] = useState<'APPROVE' | 'REQUEST_FIX' | 'REJECT' | null>(null);
  const [approvalPin, setApprovalPin] = useState('');
  const [approvalNote, setApprovalNote] = useState('');
  const [submittingApproval, setSubmittingApproval] = useState(false);

  React.useEffect(() => {
    if (!composeDraft) return;
    setDraftArea(
      composeDraft.targetArea ||
        (composeDraft.category === 'BODEGA'
          ? 'BODEGA'
          : composeDraft.category === 'APROBACION'
          ? 'GERENCIA'
          : 'LOGISTICA')
    );
    setDraftPriority(composeDraft.priority || 'NORMAL');
    setDraftText(composeDraft.initialMessage || '');
  }, [composeDraft]);

  React.useEffect(() => {
    setApprovalActionMode(null);
    setApprovalPin('');
    setApprovalNote('');
    setReplyText('');
  }, [selectedThread?.id]);

  const tabThreads = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return visibleThreads.filter((t) => {
      if (!viewAllHistory) {
        if (t.category !== activeTab) return false;
        if (!showResolved && isThreadClosed(t.status)) return false;
      }
      if (!q) return true;
      return (
        String(t.entity_label || '').toLowerCase().includes(q) ||
        String(t.subject || '').toLowerCase().includes(q) ||
        String(t.last_message_preview || '').toLowerCase().includes(q) ||
        String(t.created_by_name || '').toLowerCase().includes(q) ||
        String(t.target_area || '').toLowerCase().includes(q)
      );
    });
  }, [visibleThreads, activeTab, showResolved, viewAllHistory, historySearch]);

  const handleNavigateEntity = (route: string) => {
    if (!route) return;
    closeInbox();
    router.push(route);
  };

  const handleSendDraft = async () => {
    if (!composeDraft) return;
    const cleanText = draftText.trim();
    if (!cleanText) return;
    setSendingDraft(true);
    try {
      await submitNewThread({
        ...composeDraft,
        targetArea: draftArea,
        priority: draftPriority,
        subject: composeDraft.subject || `${composeDraft.entityLabel} — ${cleanText.slice(0, 60)}`,
        initialMessage: cleanText,
      });
      setDraftText('');
    } finally {
      setSendingDraft(false);
    }
  };

  const handleSendReply = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedThread || !replyText.trim()) return;
    setSendingReply(true);
    try {
      await replyToThread(selectedThread, replyText.trim());
      setReplyText('');
    } finally {
      setSendingReply(false);
    }
  };

  const handleQuickWarehouseStatus = async (
    thread: InboxThreadRecord,
    nextStatus: InboxThreadStatus,
    text: string,
    code: string
  ) => {
    setSendingReply(true);
    try {
      await replyToThread(thread, text, {
        nextStatus,
        messageType: 'QUICK_STATUS',
        actionCode: code,
      });
    } finally {
      setSendingReply(false);
    }
  };

  const handleSubmitApproval = async () => {
    if (!selectedThread || !approvalActionMode) return;
    setSubmittingApproval(true);
    try {
      const ok = await submitApproval({
        thread: selectedThread,
        decision: approvalActionMode,
        pin: approvalPin,
        comment: approvalNote,
      });
      if (ok) {
        setApprovalActionMode(null);
        setApprovalPin('');
        setApprovalNote('');
      }
    } finally {
      setSubmittingApproval(false);
    }
  };

  const [compactFab, setCompactFab] = useState(false);

  const hasUrgentOpen = useMemo(
    () => visibleThreads.some((t) => !isThreadClosed(t.status) && t.priority === 'URGENTE'),
    [visibleThreads]
  );

  const canApprove = canUserApproveThread(role, isAdmin);

  return (
    <>
      {/* Botón flotante persistente de Mi Buzón siempre visible en todos los módulos */}
      {!isOpen && (
        <div className="fixed bottom-5 right-5 z-[90] print:hidden flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => openInbox()}
            title="Abrir Mi Buzón (Operaciones, Aprobaciones y Notificaciones)"
            className={`group relative flex items-center gap-2 rounded-full shadow-2xl border transition-all active:scale-95 ${
              compactFab ? 'h-12 w-12 justify-center p-0' : 'h-11 px-4'
            } ${
              hasUrgentOpen
                ? 'bg-rose-600 hover:bg-rose-700 text-white border-rose-400/50 shadow-rose-600/30'
                : 'bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-400/40 shadow-indigo-600/30'
            }`}
          >
            <Inbox size={17} className="shrink-0" />
            {!compactFab && (
              <span className="text-xs font-black tracking-wide whitespace-nowrap">Mi Buzón</span>
            )}
            {totalActionableCount > 0 && (
              <span
                className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 text-[10px] font-black rounded-full ${
                  hasUrgentOpen
                    ? 'bg-white text-rose-600 animate-pulse'
                    : 'bg-amber-400 text-slate-950'
                } ${compactFab ? 'absolute -top-1 -right-1' : ''}`}
              >
                {totalActionableCount > 99 ? '99+' : totalActionableCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setCompactFab((v) => !v)}
            title={compactFab ? 'Expandir botón Mi Buzón' : 'Minimizar a ícono'}
            className="h-7 w-7 rounded-full bg-card/90 backdrop-blur border border-border text-muted-foreground hover:text-foreground shadow-md flex items-center justify-center text-[10px] font-black"
          >
            {compactFab ? '‹' : '›'}
          </button>
        </div>
      )}

      {/* Overlay + Drawer Lateral Derecho */}
      {isOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[2px] animate-in fade-in duration-150">
          <div className="flex-1" onClick={closeInbox} />
          <aside className="w-full max-w-xl h-full bg-card border-l border-border shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-right duration-200">
            {/* Header del Drawer */}
            <div className="p-4 border-b border-border bg-slate-900 text-white flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-primary/20 border border-primary/40 flex items-center justify-center shrink-0">
                  <Inbox size={18} className="text-sky-400" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-black tracking-tight truncate">
                    Mi Buzón · Operaciones y Aprobaciones
                  </h2>
                  <p className="text-[11px] text-slate-400 truncate">
                    Avisos amarrados a documentos reales en tiempo real
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  onClick={toggleSoundMuted}
                  title={soundMuted ? 'Activar sonido de urgencias' : 'Silenciar alertas sonoras'}
                  className="h-8 w-8 text-slate-300 hover:text-white hover:bg-white/10 rounded-lg"
                >
                  {soundMuted ? <VolumeX size={15} /> : <Volume2 size={15} className="text-emerald-400" />}
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  onClick={refreshInbox}
                  disabled={loading}
                  title="Actualizar buzón"
                  className="h-8 w-8 text-slate-300 hover:text-white hover:bg-white/10 rounded-lg"
                >
                  <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  onClick={closeInbox}
                  className="h-8 w-8 text-slate-300 hover:text-white hover:bg-white/10 rounded-lg"
                >
                  <X size={17} />
                </Button>
              </div>
            </div>

            {/* Aviso amigable si falta ejecutar la migración SQL */}
            {tableMissing && (
              <div className="m-4 p-4 rounded-2xl bg-amber-500/10 border border-amber-500/40 text-xs space-y-1.5">
                <p className="font-black text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                  <AlertTriangle size={14} /> Activación de Base de Datos Pendiente
                </p>
                <p className="text-muted-foreground leading-relaxed">
                  Ejecuta el script <code className="font-mono font-bold">docs/contextual_inbox_approvals_migration.sql</code> en el SQL Editor de Supabase para habilitar las tablas livianas y Realtime de Mi Buzón.
                </p>
              </div>
            )}

            {/* Pestañas Limpias + Historial Completo */}
            {!selectedThread && !composeDraft && (
              <div className="px-4 pt-3 pb-2.5 border-b border-border bg-muted/20 space-y-2 shrink-0">
                <div className="grid grid-cols-4 gap-1 bg-muted/60 p-1 rounded-xl border border-border">
                  {(
                    [
                      { id: 'APROBACION', label: 'Aprobar', count: approvalsPendingCount, icon: ShieldCheck },
                      { id: 'BODEGA', label: 'Bodega', count: warehousePendingCount, icon: Truck },
                      { id: 'CONSULTA', label: 'Consultas', count: queriesPendingCount, icon: MessageSquare },
                    ] as Array<{ id: InboxDrawerTab; label: string; count: number; icon: any }>
                  ).map((t) => {
                    const Icon = t.icon;
                    const active = !viewAllHistory && activeTab === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setViewAllHistory(false);
                          setActiveTab(t.id);
                        }}
                        className={`h-8 px-1.5 rounded-lg text-[10.5px] font-black flex items-center justify-center gap-1 transition-all ${
                          active
                            ? 'bg-primary text-primary-foreground shadow-sm'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        <Icon size={12} />
                        <span className="truncate">{t.label}</span>
                        {t.count > 0 && (
                          <span
                            className={`px-1 py-0.5 rounded-full text-[9px] font-black leading-none ${
                              active ? 'bg-white/20 text-white' : 'bg-rose-600 text-white'
                            }`}
                          >
                            {t.count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setViewAllHistory(true)}
                    className={`h-8 px-1.5 rounded-lg text-[10.5px] font-black flex items-center justify-center gap-1 transition-all ${
                      viewAllHistory
                        ? 'bg-primary text-primary-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <Clock size={12} />
                    <span className="truncate">Historial</span>
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <Input
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="Buscar por módulo, documento o mensaje..."
                    className="h-8 text-xs rounded-lg bg-background flex-1"
                  />
                  {!viewAllHistory && (
                    <button
                      type="button"
                      onClick={() => setShowResolved((v) => !v)}
                      className="text-[10.5px] font-bold text-primary hover:underline shrink-0"
                    >
                      {showResolved ? 'Solo activos' : '+ Resueltos'}
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-between text-[10.5px] text-muted-foreground">
                  <span>
                    {tabThreads.length} conversación(es) {viewAllHistory ? 'en historial global' : showResolved ? '(incl. resueltos)' : 'activas'}
                  </span>
                </div>
              </div>
            )}

            {/* CONTENIDO DEL DRAWER */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {/* VISTA 1: COMPOSITOR CONTEXTUAL AMARRADO A UN DOCUMENTO */}
              {composeDraft ? (
                <div className="space-y-4">
                  <button
                    type="button"
                    onClick={clearComposeDraft}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground"
                  >
                    <ArrowLeft size={14} /> Volver al buzón
                  </button>

                  <div className="p-4 rounded-2xl bg-muted/40 border border-border space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <Badge className="text-[10px] font-black uppercase bg-primary/15 text-primary border-0">
                        {composeDraft.category === 'APROBACION'
                          ? '🔐 Solicitud de Verificación / PIN'
                          : composeDraft.category === 'BODEGA'
                          ? '🏭 Aviso a Bodega'
                          : '💬 Consulta sobre Documento'}
                      </Badge>
                      <span className="text-[10px] font-mono font-bold text-muted-foreground">
                        {composeDraft.entityType}
                      </span>
                    </div>
                    <p className="text-sm font-black text-foreground">{composeDraft.entityLabel}</p>
                    {composeDraft.summaryPayload && Object.keys(composeDraft.summaryPayload).length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1 text-[11px] text-muted-foreground">
                        {composeDraft.summaryPayload.amount !== undefined && (
                          <span className="px-2 py-0.5 rounded-md bg-background border border-border font-mono font-bold text-foreground">
                            Monto: ${Number(composeDraft.summaryPayload.amount).toFixed(2)}
                          </span>
                        )}
                        {composeDraft.summaryPayload.supplier && (
                          <span className="px-2 py-0.5 rounded-md bg-background border border-border font-semibold">
                            Proveedor: {composeDraft.summaryPayload.supplier}
                          </span>
                        )}
                        {composeDraft.summaryPayload.customer && (
                          <span className="px-2 py-0.5 rounded-md bg-background border border-border font-semibold">
                            Cliente: {composeDraft.summaryPayload.customer}
                          </span>
                        )}
                        {composeDraft.summaryPayload.sku && (
                          <span className="px-2 py-0.5 rounded-md bg-background border border-border font-mono font-semibold">
                            SKU: {composeDraft.summaryPayload.sku}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-[10px] font-black uppercase text-muted-foreground">Área Destino</Label>
                      <Select value={draftArea} onValueChange={(v) => setDraftArea(v as InboxTargetArea)}>
                        <SelectTrigger className="h-9 rounded-xl text-xs font-bold">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="BODEGA" className="text-xs">@Bodega (Picking / Stock)</SelectItem>
                          <SelectItem value="LOGISTICA" className="text-xs">@Logística</SelectItem>
                          <SelectItem value="COMPRAS" className="text-xs">@Compras</SelectItem>
                          <SelectItem value="CONTABILIDAD" className="text-xs">@Contabilidad</SelectItem>
                          <SelectItem value="TESORERIA" className="text-xs">@Tesorería (CXP / CXC)</SelectItem>
                          <SelectItem value="GERENCIA" className="text-xs">@Gerencia (Aprobaciones)</SelectItem>
                          <SelectItem value="CAJA" className="text-xs">@Caja / Mostrador</SelectItem>
                          <SelectItem value="CRM" className="text-xs">@CRM / Comercial</SelectItem>
                          <SelectItem value="VENTAS" className="text-xs">@Ventas / Cotizaciones</SelectItem>
                          <SelectItem value="RRHH" className="text-xs">@RRHH / Nómina</SelectItem>
                          <SelectItem value="ADMINISTRACION" className="text-xs">@Administración / Directorio</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[10px] font-black uppercase text-muted-foreground">Prioridad</Label>
                      <Select value={draftPriority} onValueChange={(v) => setDraftPriority(v as InboxPriority)}>
                        <SelectTrigger className="h-9 rounded-xl text-xs font-bold">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="NORMAL" className="text-xs">Normal</SelectItem>
                          <SelectItem value="ALTA" className="text-xs font-bold text-amber-600">Alta</SelectItem>
                          <SelectItem value="URGENTE" className="text-xs font-black text-rose-600">🚨 Urgente (Sonido)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {/* Chips rápidos en 1 clic */}
                  {composeDraft.category !== 'APROBACION' && (
                    <div className="space-y-1.5">
                      <span className="text-[10px] font-black uppercase text-muted-foreground block">
                        Mensaje rápido (1 toque):
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {(composeDraft.category === 'BODEGA' ? STORE_TO_WAREHOUSE_CHIPS : GENERAL_QUERY_CHIPS).map(
                          (chip) => (
                            <button
                              key={chip}
                              type="button"
                              onClick={() => {
                                setDraftText(chip);
                                if (chip.includes('Urgente')) setDraftPriority('URGENTE');
                              }}
                              className="text-[11px] font-semibold px-2.5 py-1 rounded-lg border border-border bg-muted/40 hover:bg-primary/10 hover:border-primary/40 transition-colors text-left"
                            >
                              {chip}
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  )}

                  <div className="space-y-1">
                    <Label className="text-[10px] font-black uppercase text-muted-foreground">
                      {composeDraft.category === 'APROBACION' ? 'Motivo / Justificación para Gerencia *' : 'Mensaje o Consulta *'}
                    </Label>
                    <textarea
                      rows={3}
                      value={draftText}
                      onChange={(e) => setDraftText(e.target.value)}
                      placeholder="Escribe el detalle breve y claro..."
                      className="w-full rounded-xl border border-input bg-background p-3 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-primary"
                    />
                  </div>

                  <Button
                    type="button"
                    disabled={sendingDraft || !draftText.trim()}
                    onClick={handleSendDraft}
                    className={`w-full h-11 rounded-xl text-xs font-black text-white gap-2 ${
                      draftPriority === 'URGENTE'
                        ? 'bg-rose-600 hover:bg-rose-700'
                        : composeDraft.category === 'APROBACION'
                        ? 'bg-violet-600 hover:bg-violet-700'
                        : 'bg-primary hover:bg-primary/90'
                    }`}
                  >
                    <Send size={15} />
                    {sendingDraft
                      ? 'Enviando...'
                      : composeDraft.category === 'APROBACION'
                      ? 'Enviar Tarjeta de Verificación a Gerencia'
                      : 'Enviar Aviso en Tiempo Real'}
                  </Button>
                </div>
              ) : selectedThread ? (
                /* VISTA 2: DETALLE DE HILO + RESPUESTAS 1 CLIC / TARJETA DE APROBACIÓN PIN */
                <div className="flex flex-col h-full space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => selectThread(null)}
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground"
                    >
                      <ArrowLeft size={14} /> Volver
                    </button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleNavigateEntity(selectedThread.entity_route)}
                      className="h-7 px-2.5 text-[11px] font-bold rounded-lg gap-1"
                    >
                      <ExternalLink size={12} /> Ir al Documento
                    </Button>
                  </div>

                  {/* Tarjeta Estructurada del Documento */}
                  <div className="p-4 rounded-2xl bg-muted/35 border border-border space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <Badge variant="outline" className={`text-[10px] font-black ${STATUS_BADGE_MAP[selectedThread.status]?.cls}`}>
                          {STATUS_BADGE_MAP[selectedThread.status]?.label || selectedThread.status}
                        </Badge>
                        {selectedThread.priority === 'URGENTE' && (
                          <Badge className="bg-rose-600 text-white text-[9px] font-black px-1.5">🚨 URGENTE</Badge>
                        )}
                      </div>
                      {(() => {
                        const sla = computeSlaBadge(selectedThread);
                        return (
                          <span
                            className={`text-[10px] font-black px-2 py-0.5 rounded-full inline-flex items-center gap-1 ${
                              sla.tone === 'red'
                                ? 'bg-rose-500/20 text-rose-600 dark:text-rose-400'
                                : sla.tone === 'amber'
                                ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                : sla.tone === 'done'
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            }`}
                          >
                            <Clock size={11} /> {sla.label}
                          </span>
                        );
                      })()}
                    </div>

                    <div>
                      <p className="text-sm font-black text-foreground">{selectedThread.entity_label}</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        De: <strong>{selectedThread.created_by_name}</strong> → Área: <strong>@{selectedThread.target_area}</strong> ·{' '}
                        {new Date(selectedThread.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </p>
                    </div>

                    {selectedThread.summary_payload && Object.keys(selectedThread.summary_payload).length > 0 && (
                      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-border/60 text-[11px]">
                        {selectedThread.summary_payload.amount !== undefined && (
                          <div>
                            <span className="text-[9px] uppercase font-bold text-muted-foreground block">Monto</span>
                            <span className="font-mono font-black text-sm text-foreground">
                              ${Number(selectedThread.summary_payload.amount).toFixed(2)}
                            </span>
                          </div>
                        )}
                        {selectedThread.summary_payload.supplier && (
                          <div>
                            <span className="text-[9px] uppercase font-bold text-muted-foreground block">Proveedor</span>
                            <span className="font-bold text-foreground">{selectedThread.summary_payload.supplier}</span>
                          </div>
                        )}
                        {selectedThread.summary_payload.customer && (
                          <div>
                            <span className="text-[9px] uppercase font-bold text-muted-foreground block">Cliente</span>
                            <span className="font-bold text-foreground">{selectedThread.summary_payload.customer}</span>
                          </div>
                        )}
                        {selectedThread.summary_payload.requestedLimit !== undefined && (
                          <div>
                            <span className="text-[9px] uppercase font-bold text-muted-foreground block">Nuevo Límite</span>
                            <span className="font-mono font-black text-emerald-600">
                              ${Number(selectedThread.summary_payload.requestedLimit).toFixed(2)}
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Firma de aprobación si ya fue aprobado con PIN */}
                    {selectedThread.pin_verified && selectedThread.resolved_by_name && (
                      <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-[11px] text-emerald-700 dark:text-emerald-300 font-bold flex items-center gap-2">
                        <ShieldCheck size={15} />
                        Firmado con PIN por {selectedThread.resolved_by_name} ·{' '}
                        {selectedThread.resolved_at ? new Date(selectedThread.resolved_at).toLocaleString('es-SV') : ''}
                      </div>
                    )}
                  </div>

                  {/* RESPUESTAS RÁPIDAS 1 CLIC PARA BODEGA */}
                  {selectedThread.category === 'BODEGA' && !isThreadClosed(selectedThread.status) && (
                    <div className="p-3 rounded-xl bg-amber-500/[0.06] border border-amber-500/30 space-y-2">
                      <span className="text-[10px] font-black uppercase text-amber-700 dark:text-amber-300 block">
                        Respuesta Rápida de Bodega (1 Clic):
                      </span>
                      <div className="grid grid-cols-3 gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          disabled={sendingReply}
                          onClick={() =>
                            handleQuickWarehouseStatus(
                              selectedThread,
                              'EN_PREPARACION',
                              '📦 Recibido en bodega — En preparación ahora mismo.',
                              'EN_PREPARACION'
                            )
                          }
                          className="h-8 text-[10px] font-black bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-lg px-2"
                        >
                          En preparación
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          disabled={sendingReply}
                          onClick={() =>
                            handleQuickWarehouseStatus(
                              selectedThread,
                              'LISTO_DESPACHO',
                              '🚚 Listo para despacho / entrega a tienda.',
                              'LISTO_DESPACHO'
                            )
                          }
                          className="h-8 text-[10px] font-black bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg px-2"
                        >
                          Listo despacho
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={sendingReply}
                          onClick={() =>
                            handleQuickWarehouseStatus(
                              selectedThread,
                              'SIN_STOCK',
                              '⚠️ Sin existencia física en bodega — verificar alternativa.',
                              'SIN_STOCK'
                            )
                          }
                          className="h-8 text-[10px] font-black border-rose-500/40 text-rose-600 dark:text-rose-400 rounded-lg px-2"
                        >
                          Sin stock
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* ACCIONES ESTRUCTURADAS DE TARJETA DE VERIFICACIÓN / APROBACIÓN CON PIN */}
                  {selectedThread.category === 'APROBACION' &&
                    !isThreadClosed(selectedThread.status) &&
                    canApprove && (
                      <div className="p-3.5 rounded-2xl bg-violet-500/[0.08] border border-violet-500/35 space-y-3">
                        <span className="text-[10px] font-black uppercase text-violet-700 dark:text-violet-300 flex items-center gap-1.5">
                          <KeyRound size={13} /> Decisión de Verificación (Requiere PIN para aprobar)
                        </span>

                        <div className="grid grid-cols-3 gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant={approvalActionMode === 'APPROVE' ? 'default' : 'outline'}
                            onClick={() => setApprovalActionMode('APPROVE')}
                            className={`h-9 text-[11px] font-black rounded-xl gap-1 ${
                              approvalActionMode === 'APPROVE'
                                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                : 'border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                            }`}
                          >
                            <CheckCircle2 size={13} /> Aprobar
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant={approvalActionMode === 'REQUEST_FIX' ? 'default' : 'outline'}
                            onClick={() => setApprovalActionMode('REQUEST_FIX')}
                            className={`h-9 text-[11px] font-black rounded-xl gap-1 ${
                              approvalActionMode === 'REQUEST_FIX'
                                ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                                : 'border-amber-500/40 text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            <RotateCcw size={13} /> Corregir
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant={approvalActionMode === 'REJECT' ? 'default' : 'outline'}
                            onClick={() => setApprovalActionMode('REJECT')}
                            className={`h-9 text-[11px] font-black rounded-xl gap-1 ${
                              approvalActionMode === 'REJECT'
                                ? 'bg-rose-600 hover:bg-rose-700 text-white'
                                : 'border-rose-500/40 text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            <XCircle size={13} /> Rechazar
                          </Button>
                        </div>

                        {approvalActionMode && (
                          <div className="space-y-2.5 pt-1 animate-in fade-in">
                            {approvalActionMode === 'APPROVE' && (
                              <div className="space-y-1">
                                <Label className="text-[10px] font-black uppercase text-muted-foreground">
                                  PIN de Seguridad Interno *
                                </Label>
                                <Input
                                  type="password"
                                  inputMode="numeric"
                                  maxLength={6}
                                  placeholder="Ingresa tu PIN (4-6 dígitos)"
                                  value={approvalPin}
                                  onChange={(e) => setApprovalPin(e.target.value)}
                                  className="h-9 text-sm font-mono font-black tracking-widest rounded-xl"
                                />
                              </div>
                            )}
                            <div className="space-y-1">
                              <Label className="text-[10px] font-black uppercase text-muted-foreground">
                                {approvalActionMode === 'APPROVE'
                                  ? 'Nota de aprobación (Opcional)'
                                  : approvalActionMode === 'REQUEST_FIX'
                                  ? 'Qué corrección solicitas *'
                                  : 'Motivo del rechazo *'}
                              </Label>
                              <Input
                                value={approvalNote}
                                onChange={(e) => setApprovalNote(e.target.value)}
                                placeholder={
                                  approvalActionMode === 'APPROVE'
                                    ? 'Ej. Verificado con factura original'
                                    : 'Escribe el detalle...'
                                }
                                className="h-9 text-xs rounded-xl"
                              />
                            </div>
                            <Button
                              type="button"
                              disabled={submittingApproval}
                              onClick={handleSubmitApproval}
                              className={`w-full h-9 text-xs font-black text-white rounded-xl ${
                                approvalActionMode === 'APPROVE'
                                  ? 'bg-emerald-600 hover:bg-emerald-700'
                                  : approvalActionMode === 'REQUEST_FIX'
                                  ? 'bg-amber-600 hover:bg-amber-700'
                                  : 'bg-rose-600 hover:bg-rose-700'
                              }`}
                            >
                              {submittingApproval
                                ? 'Procesando...'
                                : approvalActionMode === 'APPROVE'
                                ? 'Confirmar Aprobación con PIN'
                                : approvalActionMode === 'REQUEST_FIX'
                                ? 'Devolver para Corrección'
                                : 'Confirmar Rechazo'}
                            </Button>
                          </div>
                        )}
                      </div>
                    )}

                  {/* Conversación Auditable del Hilo */}
                  <div className="flex-1 space-y-2.5 min-h-[160px]">
                    {loadingMessages ? (
                      <p className="text-center text-xs text-muted-foreground py-6">Cargando hilo...</p>
                    ) : (
                      messages.map((m) => (
                        <div
                          key={m.id}
                          className={`p-3 rounded-xl border text-xs space-y-1 ${
                            m.message_type === 'APPROVAL_ACTION'
                              ? 'bg-emerald-500/10 border-emerald-500/35'
                              : m.message_type === 'QUICK_STATUS'
                              ? 'bg-amber-500/10 border-amber-500/35'
                              : 'bg-background border-border'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-[10px]">
                            <span className="font-black text-foreground">
                              {m.sender_name}{' '}
                              {m.sender_role && (
                                <span className="font-normal text-muted-foreground uppercase">({m.sender_role})</span>
                              )}
                            </span>
                            <span className="font-mono text-muted-foreground">
                              {new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                          <p className="text-foreground/90 leading-relaxed whitespace-pre-wrap">{m.body}</p>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Caja de respuesta + Botón Cerrar / Marcar Resuelto */}
                  {!isThreadClosed(selectedThread.status) && (
                    <div className="pt-3 border-t border-border space-y-2 shrink-0">
                      <form onSubmit={handleSendReply} className="flex gap-2">
                        <Input
                          value={replyText}
                          onChange={(e) => setReplyText(e.target.value)}
                          placeholder="Responder en este documento..."
                          className="h-9 text-xs rounded-xl flex-1"
                        />
                        <Button
                          type="submit"
                          size="sm"
                          disabled={sendingReply || !replyText.trim()}
                          className="h-9 px-3 rounded-xl font-bold bg-primary text-primary-foreground"
                        >
                          <Send size={14} />
                        </Button>
                      </form>
                      {selectedThread.category !== 'APROBACION' && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={sendingReply}
                          onClick={() =>
                            replyToThread(selectedThread, '✅ Caso verificado y cerrado como resuelto.', {
                              nextStatus: 'RESUELTO',
                              messageType: 'SYSTEM_EVENT',
                              actionCode: 'RESOLVED',
                            })
                          }
                          className="w-full h-8 text-[11px] font-bold rounded-xl text-emerald-600 dark:text-emerald-400 border-emerald-500/40"
                        >
                          <Check size={13} className="mr-1" /> Marcar Hilo como Resuelto y Cerrar
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                /* VISTA 3: LISTADO DE HILOS DE LA PESTAÑA ACTIVA */
                <>
                  {tabThreads.length === 0 ? (
                    <div className="py-16 text-center space-y-2 border border-dashed border-border rounded-2xl">
                      <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-500/70" />
                      <p className="text-sm font-black text-foreground">Bandeja al día</p>
                      <p className="text-xs text-muted-foreground max-w-xs mx-auto">
                        {activeTab === 'APROBACION'
                          ? 'No tienes solicitudes pendientes por verificar con PIN.'
                          : activeTab === 'BODEGA'
                          ? 'No hay consultas activas entre tiendas y bodega en este momento.'
                          : 'No hay consultas internas abiertas sobre documentos.'}
                      </p>
                    </div>
                  ) : (
                    tabThreads.map((t) => {
                      const sla = computeSlaBadge(t);
                      const unread = isThreadUnread(t);
                      const statusMeta = STATUS_BADGE_MAP[t.status] || STATUS_BADGE_MAP.ABIERTO;

                      return (
                        <div
                          key={t.id}
                          onClick={() => selectThread(t.id)}
                          className={`p-3.5 rounded-2xl border transition-all cursor-pointer space-y-2 ${
                            t.priority === 'URGENTE' && !isThreadClosed(t.status)
                              ? 'bg-rose-500/[0.08] border-rose-500/50 hover:border-rose-500 shadow-sm'
                              : unread
                              ? 'bg-primary/[0.05] border-primary/40 hover:border-primary'
                              : 'bg-background border-border hover:border-primary/40'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                              {unread && <span className="w-2 h-2 rounded-full bg-primary shrink-0" />}
                              {t.priority === 'URGENTE' && !isThreadClosed(t.status) && (
                                <Badge className="bg-rose-600 text-white text-[9px] font-black px-1.5 h-4">
                                  🚨 URGENTE
                                </Badge>
                              )}
                              <Badge variant="outline" className={`text-[9px] font-black px-1.5 h-4 ${statusMeta.cls}`}>
                                {statusMeta.label}
                              </Badge>
                              <span className="text-[10px] font-mono text-muted-foreground">@{t.target_area}</span>
                            </div>

                            <span
                              className={`text-[10px] font-black px-2 py-0.5 rounded-full shrink-0 inline-flex items-center gap-1 ${
                                sla.tone === 'red'
                                  ? 'bg-rose-500/20 text-rose-600 dark:text-rose-400'
                                  : sla.tone === 'amber'
                                  ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                  : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              }`}
                            >
                              <Clock size={10} /> {sla.label}
                            </span>
                          </div>

                          <div>
                            <p className="text-xs font-black text-foreground truncate">{t.entity_label}</p>
                            <p className="text-[11px] text-muted-foreground line-clamp-2 mt-0.5">
                              <strong>{t.created_by_name}:</strong> {t.last_message_preview || t.subject}
                            </p>
                          </div>

                          {t.summary_payload?.amount !== undefined && (
                            <div className="flex items-center justify-between pt-1.5 border-t border-border/50 text-[11px]">
                              <span className="text-muted-foreground truncate">
                                {t.summary_payload.supplier || t.summary_payload.customer || t.entity_type}
                              </span>
                              <span className="font-mono font-black text-foreground">
                                ${Number(t.summary_payload.amount).toFixed(2)}
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </>
              )}
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
