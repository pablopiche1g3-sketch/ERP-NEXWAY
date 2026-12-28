'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  AtSign,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  Crosshair,
  ExternalLink,
  Inbox,
  KeyRound,
  Loader2,
  MessageSquare,
  MessageSquarePlus,
  Package,
  PackageCheck,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Truck,
  User,
  Users,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from 'lucide-react';
import { useInbox, type InboxDirectoryUser, type InboxDrawerTab } from '@/contexts/InboxContext';
import { useUser } from '@/supabase/use-user';
import { supabase } from '@/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { receiveTransferInStore } from '@/lib/transfer-reception';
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
  'Cliente esperando en mostrador (Urgente)',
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

function getInitials(name?: string | null): string {
  const parts = String(name || 'U')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function getRoleAvatarTone(role?: string | null): string {
  const r = String(role || '').toLowerCase();
  if (r.includes('admin') || r.includes('geren')) return 'bg-indigo-600 text-white';
  if (r.includes('bodeg') || r.includes('moto')) return 'bg-amber-600 text-white';
  if (r.includes('caj') || r.includes('vend')) return 'bg-sky-600 text-white';
  if (r.includes('encarg') || r.includes('super')) return 'bg-violet-600 text-white';
  return 'bg-slate-600 text-white';
}

function formatDayDivider(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
  if (sameDay(d, now)) return 'Hoy';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(d, yesterday)) return 'Ayer';
  return d.toLocaleDateString('es-SV', { day: '2-digit', month: 'short', year: 'numeric' });
}

function renderMessageWithMentions(body: string, isOwn: boolean): React.ReactNode {
  const tokens = String(body || '').split(/(@[A-Za-zÁÉÍÓÚÑáéíóúñ0-9._-]+)/g);
  return tokens.map((tok, idx) => {
    if (tok.startsWith('@') && tok.length > 1) {
      return (
        <span
          key={idx}
          className={`inline-block font-bold px-1 py-0.2 rounded ${
            isOwn
              ? 'bg-white/20 text-white'
              : 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
          }`}
        >
          {tok}
        </span>
      );
    }
    return <React.Fragment key={idx}>{tok}</React.Fragment>;
  });
}

function detectActiveMentionQuery(text: string): string | null {
  const match = text.match(/(?:^|\s)@([^\s@]{0,24})$/);
  return match ? match[1] : null;
}

function applyMentionReplacement(text: string, userName: string): string {
  const cleanHandle = userName.trim().split(/\s+/).slice(0, 2).join('.');
  if (/(?:^|\s)@([^\s@]{0,24})$/.test(text)) {
    return text.replace(/@([^\s@]{0,24})$/, `@${cleanHandle} `);
  }
  const spacer = text.length > 0 && !text.endsWith(' ') ? ' ' : '';
  return `${text}${spacer}@${cleanHandle} `;
}

export function GlobalInboxDrawer() {
  const router = useRouter();
  const { role, isAdmin, assignedWarehouseId } = useUser();
  const { toast } = useToast();
  const {
    visibleThreads,
    directoryUsers,
    currentUserEmail,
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
    openDirectCompose,
    clearComposeDraft,
    refreshInbox,
    submitNewThread,
    replyToThread,
    submitApproval,
  } = useInbox();

  const [showResolved, setShowResolved] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [viewAllHistory, setViewAllHistory] = useState(false);

  // Estado del compositor contextual / directo
  const [draftArea, setDraftArea] = useState<InboxTargetArea>('BODEGA');
  const [draftTargetUser, setDraftTargetUser] = useState<string>('__AREA_ALL__');
  const [draftPriority, setDraftPriority] = useState<InboxPriority>('NORMAL');
  const [draftSubject, setDraftSubject] = useState('');
  const [draftText, setDraftText] = useState('');
  const [sendingDraft, setSendingDraft] = useState(false);

  // Selector exacto de elemento / documento + Modo Mira en pantalla
  const [showEntityPicker, setShowEntityPicker] = useState(false);
  const [entitySearchKind, setEntitySearchKind] = useState<'PRODUCTO' | 'FACTURA' | 'COMPRA' | 'CLIENTE' | 'PROVEEDOR' | 'PROYECTO'>('PRODUCTO');
  const [entitySearchQuery, setEntitySearchQuery] = useState('');
  const [entitySearchResults, setEntitySearchResults] = useState<Array<{ id: string; label: string; sub: string; route: string; type: string }>>([]);
  const [searchingEntities, setSearchingEntities] = useState(false);
  const [pickedEntity, setPickedEntity] = useState<{ type: string; id: string; label: string; route: string } | null>(null);
  const [isScreenPicking, setIsScreenPicking] = useState(false);

  // Estado de respuesta dentro del hilo abierto
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [receivingTransfer, setReceivingTransfer] = useState(false);
  const [showReplyMentionPicker, setShowReplyMentionPicker] = useState(false);
  const [showDraftMentionPicker, setShowDraftMentionPicker] = useState(false);

  // Estado para tarjeta de aprobación con PIN
  const [approvalActionMode, setApprovalActionMode] = useState<'APPROVE' | 'REQUEST_FIX' | 'REJECT' | null>(null);
  const [approvalPin, setApprovalPin] = useState('');
  const [approvalNote, setApprovalNote] = useState('');
  const [submittingApproval, setSubmittingApproval] = useState(false);

  const [compactFab, setCompactFab] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const replyInputRef = useRef<HTMLTextAreaElement | null>(null);

  const userByEmailMap = useMemo(() => {
    const map: Record<string, InboxDirectoryUser> = {};
    directoryUsers.forEach((u) => {
      map[u.email.toLowerCase().trim()] = u;
    });
    return map;
  }, [directoryUsers]);

  const selectableRecipients = useMemo(
    () => directoryUsers.filter((u) => u.email.toLowerCase().trim() !== currentUserEmail),
    [directoryUsers, currentUserEmail]
  );

  useEffect(() => {
    if (!composeDraft) return;
    setDraftArea(
      composeDraft.targetArea ||
        (composeDraft.category === 'BODEGA'
          ? 'BODEGA'
          : composeDraft.category === 'APROBACION'
          ? 'GERENCIA'
          : 'LOGISTICA')
    );
    setDraftTargetUser(composeDraft.targetUserEmail || '__AREA_ALL__');
    setDraftPriority(composeDraft.priority || 'NORMAL');
    setDraftSubject(composeDraft.subject || '');
    setDraftText(composeDraft.initialMessage || '');
    setShowDraftMentionPicker(false);
    setPickedEntity(null);
    setShowEntityPicker(false);
    setEntitySearchQuery('');
    setEntitySearchResults([]);
  }, [composeDraft]);

  // Buscador bajo demanda de registros exactos para señalar en el Buzón
  useEffect(() => {
    if (!showEntityPicker) return;
    const q = entitySearchQuery.trim();
    if (!q) {
      setEntitySearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearchingEntities(true);
      try {
        if (entitySearchKind === 'PRODUCTO') {
          const { data } = await supabase
            .from('inventory_stock')
            .select('id, sku, name, quantity')
            .or(`sku.ilike.%${q}%,name.ilike.%${q}%`)
            .limit(8);
          setEntitySearchResults(
            (data || []).map((r: any) => ({
              id: String(r.sku || r.id),
              label: `[${r.sku}] ${r.name}`,
              sub: `Stock: ${Number(r.quantity || 0)}`,
              route: `/logistica`,
              type: 'PRODUCTO',
            }))
          );
        } else if (entitySearchKind === 'FACTURA') {
          const { data } = await supabase
            .from('sales')
            .select('id, correlative, customer_name, total')
            .or(`correlative.ilike.%${q}%,customer_name.ilike.%${q}%`)
            .order('created_at', { ascending: false })
            .limit(8);
          setEntitySearchResults(
            (data || []).map((r: any) => ({
              id: String(r.id),
              label: `Factura ${r.correlative || r.id?.slice(0, 8)} — ${r.customer_name || 'Cliente'}`,
              sub: `Total: $${Number(r.total || 0).toFixed(2)}`,
              route: `/billing`,
              type: 'FACTURA',
            }))
          );
        } else if (entitySearchKind === 'COMPRA') {
          const { data } = await supabase
            .from('purchases')
            .select('id, order_id, supplier_name, total')
            .or(`order_id.ilike.%${q}%,supplier_name.ilike.%${q}%`)
            .order('created_at', { ascending: false })
            .limit(8);
          setEntitySearchResults(
            (data || []).map((r: any) => ({
              id: String(r.id),
              label: `Compra ${r.order_id || r.id?.slice(0, 8)} — ${r.supplier_name || 'Proveedor'}`,
              sub: `Total: $${Number(r.total || 0).toFixed(2)}`,
              route: `/compras`,
              type: 'COMPRA',
            }))
          );
        } else if (entitySearchKind === 'CLIENTE') {
          const { data } = await supabase
            .from('customers')
            .select('id, name, nit, phone')
            .or(`name.ilike.%${q}%,nit.ilike.%${q}%`)
            .limit(8);
          setEntitySearchResults(
            (data || []).map((r: any) => ({
              id: String(r.id),
              label: `Cliente: ${r.name}`,
              sub: r.nit || r.phone || 'Directorio',
              route: `/directorio?tab=clientes`,
              type: 'CLIENTE',
            }))
          );
        } else if (entitySearchKind === 'PROVEEDOR') {
          const { data } = await supabase
            .from('suppliers')
            .select('id, name, nit, phone')
            .or(`name.ilike.%${q}%,nit.ilike.%${q}%`)
            .limit(8);
          setEntitySearchResults(
            (data || []).map((r: any) => ({
              id: String(r.id),
              label: `Proveedor: ${r.name}`,
              sub: r.nit || r.phone || 'Directorio',
              route: `/directorio?tab=proveedores`,
              type: 'PROVEEDOR',
            }))
          );
        } else if (entitySearchKind === 'PROYECTO') {
          const { data } = await supabase
            .from('institutional_projects')
            .select('id, name, purchase_order, customer_name')
            .or(`name.ilike.%${q}%,purchase_order.ilike.%${q}%`)
            .limit(8);
          setEntitySearchResults(
            (data || []).map((r: any) => ({
              id: String(r.id),
              label: `Proyecto: ${r.name}${r.purchase_order ? ` (${r.purchase_order})` : ''}`,
              sub: r.customer_name || 'Institucional',
              route: `/institutional`,
              type: 'PROYECTO',
            }))
          );
        }
      } catch {
        setEntitySearchResults([]);
      } finally {
        setSearchingEntities(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [showEntityPicker, entitySearchKind, entitySearchQuery]);

  // Modo Mira: permite hacer clic en cualquier fila/tarjeta visible en pantalla para señalarla en el Buzón
  useEffect(() => {
    if (!isScreenPicking) return;
    let lastHighlighted: HTMLElement | null = null;
    const clearHighlight = () => {
      if (lastHighlighted) {
        lastHighlighted.style.outline = '';
        lastHighlighted.style.outlineOffset = '';
        lastHighlighted = null;
      }
    };
    const handleMouseOver = (e: MouseEvent) => {
      const el = e.target as HTMLElement | null;
      if (!el || el.closest('[data-inbox-picker-banner="true"]')) return;
      clearHighlight();
      const target = (el.closest('tr, [role="row"], button, a, article, section, .rounded-xl, .rounded-2xl') as HTMLElement) || el;
      lastHighlighted = target;
      target.style.outline = '2px solid #4f46e5';
      target.style.outlineOffset = '2px';
    };
    const handleClick = (e: MouseEvent) => {
      const el = e.target as HTMLElement | null;
      if (!el || el.closest('[data-inbox-picker-banner="true"]')) return;
      e.preventDefault();
      e.stopPropagation();
      const target = (el.closest('tr, [role="row"], button, a, article, .rounded-xl, .rounded-2xl') as HTMLElement) || el;
      const rawText = (target.innerText || target.textContent || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 95);
      const currentPath = typeof window !== 'undefined' ? window.location.pathname : '/';
      clearHighlight();
      setIsScreenPicking(false);
      setPickedEntity({
        type: 'PANTALLA',
        id: `pick-${Date.now()}`,
        label: rawText || `Elemento en ${currentPath}`,
        route: currentPath,
      });
      if (!draftSubject.trim() && rawText) {
        setDraftSubject(`Señalado: ${rawText.slice(0, 55)}`);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        clearHighlight();
        setIsScreenPicking(false);
      }
    };
    document.addEventListener('mouseover', handleMouseOver, true);
    document.addEventListener('click', handleClick, true);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      clearHighlight();
      document.removeEventListener('mouseover', handleMouseOver, true);
      document.removeEventListener('click', handleClick, true);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isScreenPicking, draftSubject]);

  useEffect(() => {
    setApprovalActionMode(null);
    setApprovalPin('');
    setApprovalNote('');
    setReplyText('');
    setShowReplyMentionPicker(false);
  }, [selectedThread?.id]);

  // Auto-scroll suave al último mensaje del chat
  useEffect(() => {
    if (selectedThread && messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [selectedThread?.id, messages.length]);

  const replyMentionQuery = detectActiveMentionQuery(replyText);
  const draftMentionQuery = detectActiveMentionQuery(draftText);

  const replyMentionCandidates = useMemo(() => {
    if (replyMentionQuery === null && !showReplyMentionPicker) return [];
    const q = (replyMentionQuery || '').toLowerCase();
    return directoryUsers
      .filter((u) => !q || u.name.toLowerCase().includes(q) || u.role.toLowerCase().includes(q) || u.email.includes(q))
      .slice(0, 6);
  }, [directoryUsers, replyMentionQuery, showReplyMentionPicker]);

  const draftMentionCandidates = useMemo(() => {
    if (draftMentionQuery === null && !showDraftMentionPicker) return [];
    const q = (draftMentionQuery || '').toLowerCase();
    return directoryUsers
      .filter((u) => !q || u.name.toLowerCase().includes(q) || u.role.toLowerCase().includes(q) || u.email.includes(q))
      .slice(0, 6);
  }, [directoryUsers, draftMentionQuery, showDraftMentionPicker]);

  const tabThreads = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return visibleThreads.filter((t) => {
      if (!viewAllHistory) {
        if (t.category !== activeTab) return false;
        if (!showResolved && isThreadClosed(t.status)) return false;
      }
      if (!q) return true;
      const targetUserName = t.target_user_email
        ? userByEmailMap[t.target_user_email.toLowerCase()]?.name || t.target_user_email
        : '';
      return (
        String(t.entity_label || '').toLowerCase().includes(q) ||
        String(t.subject || '').toLowerCase().includes(q) ||
        String(t.last_message_preview || '').toLowerCase().includes(q) ||
        String(t.created_by_name || '').toLowerCase().includes(q) ||
        String(t.target_area || '').toLowerCase().includes(q) ||
        targetUserName.toLowerCase().includes(q)
      );
    });
  }, [visibleThreads, activeTab, showResolved, viewAllHistory, historySearch, userByEmailMap]);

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
      const targetEmail =
        draftTargetUser && draftTargetUser !== '__AREA_ALL__' ? draftTargetUser : null;
      const finalLabel =
        pickedEntity?.label ||
        draftSubject.trim() ||
        (composeDraft.entityLabel === 'Consulta Operativa Interna' && targetEmail
          ? `Consulta directa · ${userByEmailMap[targetEmail]?.name || targetEmail.split('@')[0]}`
          : composeDraft.entityLabel);

      await submitNewThread({
        ...composeDraft,
        entityType: (pickedEntity?.type as any) || composeDraft.entityType,
        entityId: pickedEntity?.id || composeDraft.entityId,
        entityLabel: finalLabel,
        entityRoute: pickedEntity?.route || composeDraft.entityRoute,
        targetArea: draftArea,
        targetUserEmail: targetEmail,
        priority: draftPriority,
        subject: draftSubject.trim() || `${finalLabel} — ${cleanText.slice(0, 60)}`,
        initialMessage: pickedEntity
          ? `[Elemento señalado: ${pickedEntity.label}]\n${cleanText}`
          : cleanText,
      });
      setDraftText('');
      setDraftSubject('');
      setPickedEntity(null);
      setShowEntityPicker(false);
      setShowDraftMentionPicker(false);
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
      setShowReplyMentionPicker(false);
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

      // Sincronizar con Circuito de Traslados (Logística -> Traslados -> 2. Despacho / Picking)
      if (thread.entity_type === 'TRASLADO' && thread.entity_id) {
        try {
          if (nextStatus === 'EN_PREPARACION') {
            await supabase
              .from('traslados_circuito')
              .update({ estado: 'EN_PICKING' })
              .eq('id', thread.entity_id)
              .in('estado', ['PENDIENTE', 'SOLICITADO']);
          }
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new Event('nexway:transfers-updated'));
          }
        } catch (syncErr) {
          console.warn('No se pudo sincronizar estado de traslado desde Mi Buzón:', syncErr);
        }
      }
    } finally {
      setSendingReply(false);
    }
  };

  const handleQuickReceiveTransfer = async (thread: InboxThreadRecord) => {
    if (!thread.entity_id || receivingTransfer) return;
    setReceivingTransfer(true);
    try {
      const res = await receiveTransferInStore({
        transferId: thread.entity_id,
        receivedByEmail: currentUserEmail,
        receivedByLabel: currentUserEmail || 'Caja POS',
        restrictedWarehouseId: !isAdmin ? assignedWarehouseId : null,
      });

      if (res.ok) {
        await replyToThread(
          thread,
          `✅ Recepcionado en ${res.destinationName || 'Sala de Venta'} (${res.totalUnits || 0} uds) — stock cargado y listo para facturar.`,
          {
            nextStatus: 'RESUELTO',
            messageType: 'QUICK_STATUS',
            actionCode: 'RECEPCIONADO',
          }
        );
        toast({
          title: `Producto recepcionado (${res.correlative || 'Traslado'})`,
          description: `Se cargaron ${res.totalUnits || 0} uds en ${res.destinationName || 'Sala de Venta'} y ya están disponibles en POS.`,
        });
      } else if (res.alreadyReceived) {
        await replyToThread(
          thread,
          `Traslado ${res.correlative || ''} ya había sido recepcionado en ${res.destinationName || 'destino'}. Hilo cerrado.`,
          {
            nextStatus: 'RESUELTO',
            messageType: 'QUICK_STATUS',
            actionCode: 'RECEPCIONADO',
          }
        );
        toast({
          title: 'Traslado ya recepcionado',
          description: res.error || 'El stock ya fue acreditado anteriormente.',
        });
      } else {
        toast({
          variant: 'destructive',
          title: 'No se pudo recepcionar',
          description: res.error || 'Verifica el estado del traslado en Logística → Traslados.',
        });
      }
    } finally {
      setReceivingTransfer(false);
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

  const hasUrgentOpen = useMemo(
    () => visibleThreads.some((t) => !isThreadClosed(t.status) && t.priority === 'URGENTE'),
    [visibleThreads]
  );

  const canApprove = canUserApproveThread(role, isAdmin);

  return (
    <>
      {/* Banner flotante cuando el usuario está usando el Modo Mira para señalar un elemento en pantalla */}
      {isScreenPicking && (
        <div
          data-inbox-picker-banner="true"
          className="fixed top-4 left-1/2 -translate-x-1/2 z-[120] bg-indigo-600 text-white px-4 py-2.5 rounded-full shadow-2xl flex items-center gap-3 border border-indigo-300/40 animate-in fade-in"
        >
          <Crosshair size={16} className="animate-pulse shrink-0" />
          <span className="text-xs font-black">
            Haz clic sobre el producto, fila o tarjeta que quieres indicar en el Buzón
          </span>
          <button
            type="button"
            onClick={() => setIsScreenPicking(false)}
            className="text-[11px] font-black bg-white/20 hover:bg-white/30 px-2.5 py-0.5 rounded-full"
          >
            Cancelar (ESC)
          </button>
        </div>
      )}

      {/* Botón flotante persistente de Mi Buzón siempre visible en todos los módulos */}
      {!isOpen && !isScreenPicking && (
        <div className="fixed bottom-5 right-5 z-[90] print:hidden flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => openInbox()}
            title="Abrir Mi Buzón (Chat Operativo, Bodega y Aprobaciones)"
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

      {/* Overlay + Drawer Lateral Derecho estilo Chat Corporativo */}
      {isOpen && !isScreenPicking && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[2px] animate-in fade-in duration-150">
          <div className="flex-1" onClick={closeInbox} />
          <aside className="w-full max-w-xl h-full bg-card border-l border-border shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-right duration-200">
            {/* Header del Drawer */}
            <div className="px-4 py-3.5 border-b border-border bg-slate-900 text-white flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-indigo-500/20 border border-indigo-400/40 flex items-center justify-center shrink-0">
                  <Inbox size={18} className="text-sky-400" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-black tracking-tight truncate">
                    Mi Buzón · Chat Operativo
                  </h2>
                  <p className="text-[11px] text-slate-400 truncate">
                    Comunicación por documentos, usuarios y aprobaciones PIN
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {!composeDraft && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() =>
                      openDirectCompose({
                        category: activeTab === 'BODEGA' ? 'BODEGA' : 'CONSULTA',
                      })
                    }
                    className="h-8 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold gap-1 mr-1"
                    title="Nueva consulta a un área o usuario específico"
                  >
                    <MessageSquarePlus size={13} />
                    <span className="hidden sm:inline">Consultar</span>
                  </Button>
                )}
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
              <div className="m-4 p-4 rounded-2xl bg-amber-500/10 border border-amber-500/40 text-xs space-y-1.5 shrink-0">
                <p className="font-black text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                  <AlertTriangle size={14} /> Activación de Base de Datos Pendiente
                </p>
                <p className="text-muted-foreground leading-relaxed">
                  Ejecuta el script <code className="font-mono font-bold">docs/contextual_inbox_approvals_migration.sql</code> en el SQL Editor de Supabase para habilitar las tablas livianas y Realtime de Mi Buzón.
                </p>
              </div>
            )}

            {/* Pestañas Limpias + Historial Completo (cuando estamos en vista lista) */}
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
                    placeholder="Buscar documento, usuario o mensaje..."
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
                    {tabThreads.length} conversación(es){' '}
                    {viewAllHistory ? 'en historial global' : showResolved ? '(incl. resueltos)' : 'activas'}
                  </span>
                  {selectableRecipients.length > 0 && (
                    <span className="inline-flex items-center gap-1 text-[10px]">
                      <Users size={10} /> {directoryUsers.length} usuarios en equipo
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* =================================================================== */}
            {/* VISTA 1: COMPOSITOR CONTEXTUAL O CONSULTA DIRECTA A USUARIO / ÁREA  */}
            {/* =================================================================== */}
            {composeDraft ? (
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                <button
                  type="button"
                  onClick={clearComposeDraft}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground"
                >
                  <ArrowLeft size={14} /> Volver al buzón
                </button>

                <div className="p-3.5 rounded-2xl bg-muted/40 border border-border space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Badge className="text-[10px] font-black uppercase bg-primary/15 text-primary border-0">
                      {composeDraft.category === 'APROBACION'
                        ? 'Solicitud de Verificación / PIN'
                        : composeDraft.category === 'BODEGA'
                        ? 'Aviso Operativo a Bodega'
                        : 'Consulta Operativa / Chat Directo'}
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

                {composeDraft.entityLabel === 'Consulta Operativa Interna' && (
                  <div className="space-y-1">
                    <Label className="text-[10px] font-black uppercase text-muted-foreground">
                      Asunto / Referencia (Opcional)
                    </Label>
                    <Input
                      value={draftSubject}
                      onChange={(e) => setDraftSubject(e.target.value)}
                      placeholder="Ej. Confirmar entrega de pedido #104 o duda de factura"
                      className="h-9 rounded-xl text-xs"
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                        <SelectItem value="URGENTE" className="text-xs font-black text-rose-600">Urgente (Sonido)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Selector Exacto de Elemento a Indicar + Modo Mira en Pantalla */}
                <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/[0.04] p-2.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-400 flex items-center gap-1">
                      <Crosshair size={11} /> Indicar elemento exacto (Opcional)
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setShowEntityPicker((v) => !v)}
                        className="h-7 px-2 rounded-lg text-[10.5px] font-bold gap-1"
                      >
                        <Search size={11} /> {showEntityPicker ? 'Ocultar buscador' : 'Buscar registro'}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setIsScreenPicking(true)}
                        className="h-7 px-2 rounded-lg text-[10.5px] font-bold gap-1 border-indigo-500/40 text-indigo-600 dark:text-indigo-400"
                        title="Haz clic sobre cualquier fila, producto o sección visible en pantalla para adjuntarla"
                      >
                        <Crosshair size={11} /> Señalar en pantalla
                      </Button>
                    </div>
                  </div>

                  {pickedEntity && (
                    <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-indigo-600/15 border border-indigo-500/35 text-xs">
                      <div className="min-w-0 flex items-center gap-1.5">
                        <Package size={12} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
                        <span className="font-bold text-foreground truncate">{pickedEntity.label}</span>
                        <Badge variant="outline" className="text-[9px] shrink-0">{pickedEntity.type}</Badge>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPickedEntity(null)}
                        className="text-muted-foreground hover:text-rose-500 shrink-0"
                        title="Quitar referencia"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  )}

                  {showEntityPicker && (
                    <div className="space-y-2 pt-1">
                      <div className="grid grid-cols-12 gap-1.5">
                        <div className="col-span-5">
                          <Select
                            value={entitySearchKind}
                            onValueChange={(v: any) => {
                              setEntitySearchKind(v);
                              setEntitySearchResults([]);
                            }}
                          >
                            <SelectTrigger className="h-8 rounded-lg text-[11px] font-bold">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="PRODUCTO" className="text-xs">Producto / SKU</SelectItem>
                              <SelectItem value="FACTURA" className="text-xs">Factura / Venta</SelectItem>
                              <SelectItem value="COMPRA" className="text-xs">Compra / OC</SelectItem>
                              <SelectItem value="CLIENTE" className="text-xs">Cliente</SelectItem>
                              <SelectItem value="PROVEEDOR" className="text-xs">Proveedor</SelectItem>
                              <SelectItem value="PROYECTO" className="text-xs">Proyecto Inst.</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="col-span-7 relative">
                          <Input
                            value={entitySearchQuery}
                            onChange={(e) => setEntitySearchQuery(e.target.value)}
                            placeholder="Escribe nombre o código..."
                            className="h-8 text-[11px] rounded-lg pr-7"
                          />
                          {searchingEntities && (
                            <Loader2 size={12} className="animate-spin absolute right-2 top-2 text-muted-foreground" />
                          )}
                        </div>
                      </div>
                      {entitySearchResults.length > 0 && (
                        <div className="max-h-36 overflow-y-auto rounded-lg border border-border bg-background divide-y divide-border/60">
                          {entitySearchResults.map((res) => (
                            <button
                              key={`${res.type}-${res.id}`}
                              type="button"
                              onClick={() => {
                                setPickedEntity({
                                  type: res.type,
                                  id: res.id,
                                  label: res.label,
                                  route: res.route,
                                });
                                if (!draftSubject.trim()) setDraftSubject(res.label.slice(0, 60));
                                setShowEntityPicker(false);
                                setEntitySearchQuery('');
                                setEntitySearchResults([]);
                              }}
                              className="w-full text-left px-2.5 py-1.5 hover:bg-muted/60 transition-colors flex items-center justify-between gap-2"
                            >
                              <span className="text-[11px] font-bold text-foreground truncate">{res.label}</span>
                              <span className="text-[10px] font-mono text-muted-foreground shrink-0">{res.sub}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Selector Directo de Usuario Destinatario */}
                <div className="space-y-1">
                  <Label className="text-[10px] font-black uppercase text-muted-foreground flex items-center gap-1">
                    <User size={11} /> Preguntar / Dirigir a Usuario Específico (Opcional)
                  </Label>
                  <Select value={draftTargetUser} onValueChange={setDraftTargetUser}>
                    <SelectTrigger className="h-9 rounded-xl text-xs font-semibold">
                      <SelectValue placeholder="Todo el equipo del área seleccionada" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__AREA_ALL__" className="text-xs font-semibold">
                        Todo el equipo de @{draftArea}
                      </SelectItem>
                      {selectableRecipients.map((u) => (
                        <SelectItem key={u.email} value={u.email} className="text-xs">
                          {u.name} · <span className="text-muted-foreground uppercase">{u.role}</span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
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

                <div className="space-y-1 relative">
                  <div className="flex items-center justify-between">
                    <Label className="text-[10px] font-black uppercase text-muted-foreground">
                      {composeDraft.category === 'APROBACION'
                        ? 'Motivo / Justificación para Gerencia *'
                        : 'Mensaje o Consulta * (usa @ para mencionar)'}
                    </Label>
                    {directoryUsers.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowDraftMentionPicker((v) => !v)}
                        className="text-[10px] font-bold text-indigo-500 hover:underline inline-flex items-center gap-0.5"
                      >
                        <AtSign size={10} /> Mencionar
                      </button>
                    )}
                  </div>

                  {draftMentionCandidates.length > 0 && (
                    <div className="rounded-xl border border-border bg-popover shadow-lg p-1 space-y-0.5 max-h-40 overflow-y-auto">
                      {draftMentionCandidates.map((u) => (
                        <button
                          key={u.email}
                          type="button"
                          onClick={() => {
                            setDraftText((prev) => applyMentionReplacement(prev, u.name));
                            if (draftTargetUser === '__AREA_ALL__' && u.email !== currentUserEmail) {
                              setDraftTargetUser(u.email);
                            }
                            setShowDraftMentionPicker(false);
                          }}
                          className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs hover:bg-muted transition-colors"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-5 h-5 rounded-full text-[9px] font-black flex items-center justify-center shrink-0 ${getRoleAvatarTone(u.role)}`}
                            >
                              {getInitials(u.name)}
                            </span>
                            <span className="font-bold truncate">{u.name}</span>
                          </div>
                          <span className="text-[9.5px] font-mono uppercase text-muted-foreground shrink-0">
                            {u.role}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  <textarea
                    rows={3}
                    value={draftText}
                    onChange={(e) => setDraftText(e.target.value)}
                    placeholder="Escribe el detalle claro... Puedes usar @nombre para etiquetar a alguien."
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
                      : 'bg-indigo-600 hover:bg-indigo-700'
                  }`}
                >
                  <Send size={15} />
                  {sendingDraft
                    ? 'Enviando...'
                    : composeDraft.category === 'APROBACION'
                    ? 'Enviar Tarjeta de Verificación a Gerencia'
                    : 'Enviar Mensaje en Tiempo Real'}
                </Button>
              </div>
            ) : selectedThread ? (
              /* =================================================================== */
              /* VISTA 2: CHAT CORPORATIVO PROFESIONAL + CONTROLES OPERATIVOS        */
              /* =================================================================== */
              <div className="flex-1 flex flex-col min-h-0">
                {/* Barra fija superior de la conversación */}
                <div className="px-4 py-3 border-b border-border bg-muted/25 space-y-2.5 shrink-0">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => selectThread(null)}
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground"
                    >
                      <ArrowLeft size={14} /> Conversaciones
                    </button>
                    <div className="flex items-center gap-1.5">
                      {(() => {
                        const sla = computeSlaBadge(selectedThread);
                        return (
                          <span
                            className={`text-[10px] font-black px-2 py-0.5 rounded-full inline-flex items-center gap-1 ${
                              sla.tone === 'red'
                                ? 'bg-rose-500/20 text-rose-600 dark:text-rose-400'
                                : sla.tone === 'amber'
                                ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                            }`}
                          >
                            <Clock size={10} /> {sla.label}
                          </span>
                        );
                      })()}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handleNavigateEntity(selectedThread.entity_route)}
                        className="h-7 px-2.5 text-[11px] font-bold rounded-lg gap-1"
                      >
                        <ExternalLink size={11} /> Ir al Doc
                      </Button>
                    </div>
                  </div>

                  {/* Tarjeta compacta del documento / destinatarios */}
                  <div className="rounded-xl bg-background/80 border border-border p-3 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="outline" className={`text-[9.5px] font-black ${STATUS_BADGE_MAP[selectedThread.status]?.cls}`}>
                        {STATUS_BADGE_MAP[selectedThread.status]?.label || selectedThread.status}
                      </Badge>
                      {selectedThread.priority === 'URGENTE' && (
                        <Badge className="bg-rose-600 text-white text-[9px] font-black px-1.5">URGENTE</Badge>
                      )}
                      <span className="text-[10px] font-mono text-muted-foreground">@{selectedThread.target_area}</span>
                      {selectedThread.target_user_email && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-600 dark:text-indigo-300">
                          <User size={9} />
                          Para: {userByEmailMap[selectedThread.target_user_email.toLowerCase()]?.name || selectedThread.target_user_email.split('@')[0]}
                        </span>
                      )}
                    </div>

                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-xs font-black text-foreground truncate">{selectedThread.entity_label}</p>
                      {selectedThread.summary_payload?.amount !== undefined && (
                        <span className="font-mono font-black text-xs text-foreground shrink-0">
                          ${Number(selectedThread.summary_payload.amount).toFixed(2)}
                        </span>
                      )}
                    </div>

                    {(selectedThread.summary_payload?.supplier || selectedThread.summary_payload?.customer) && (
                      <p className="text-[10.5px] text-muted-foreground truncate">
                        {selectedThread.summary_payload.supplier
                          ? `Proveedor: ${selectedThread.summary_payload.supplier}`
                          : `Cliente: ${selectedThread.summary_payload.customer}`}
                      </p>
                    )}

                    {selectedThread.pin_verified && selectedThread.resolved_by_name && (
                      <div className="p-2 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-[10.5px] text-emerald-700 dark:text-emerald-300 font-bold flex items-center gap-1.5">
                        <ShieldCheck size={14} className="shrink-0" />
                        Firmado con PIN por {selectedThread.resolved_by_name}
                      </div>
                    )}
                  </div>

                  {/* RESPUESTAS RÁPIDAS 1 CLIC PARA BODEGA */}
                  {selectedThread.category === 'BODEGA' && !isThreadClosed(selectedThread.status) && (
                    <div className="p-2.5 rounded-xl bg-amber-500/[0.07] border border-amber-500/30 space-y-1.5">
                      <span className="text-[9.5px] font-black uppercase text-amber-700 dark:text-amber-300 block">
                        Acción Rápida Bodega (1 Clic):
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
                              'Recibido en bodega — En preparación ahora mismo.',
                              'EN_PREPARACION'
                            )
                          }
                          className="h-7 text-[10px] font-black bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-lg px-2"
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
                              'Listo para despacho / entrega a tienda.',
                              'LISTO_DESPACHO'
                            )
                          }
                          className="h-7 text-[10px] font-black bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg px-2"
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
                              'Sin existencia física en bodega — verificar alternativa.',
                              'SIN_STOCK'
                            )
                          }
                          className="h-7 text-[10px] font-black border-rose-500/40 text-rose-600 dark:text-rose-400 rounded-lg px-2"
                        >
                          Sin stock
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* RECEPCIÓN RÁPIDA EN 1 CLIC PARA TRASLADOS HACIA SALA DE VENTA */}
                  {selectedThread.entity_type === 'TRASLADO' &&
                    selectedThread.entity_id &&
                    !isThreadClosed(selectedThread.status) && (
                      <div className="p-2.5 rounded-xl bg-emerald-500/[0.08] border border-emerald-500/35 flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-[9.5px] font-black uppercase text-emerald-700 dark:text-emerald-300 block">
                            Recepción en Tienda / Sala de Venta:
                          </span>
                          <span className="text-[10.5px] text-muted-foreground">
                            Al llegar el producto, recíbelo aquí para sumarlo al stock del POS al instante.
                          </span>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          disabled={receivingTransfer || sendingReply}
                          onClick={() => handleQuickReceiveTransfer(selectedThread)}
                          className="h-7 px-2.5 text-[10.5px] font-black bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg gap-1 shrink-0"
                        >
                          {receivingTransfer ? (
                            <Loader2 size={12} className="animate-spin" />
                          ) : (
                            <PackageCheck size={12} />
                          )}
                          Recepcionar Producto
                        </Button>
                      </div>
                    )}

                  {/* TARJETA DE VERIFICACIÓN / APROBACIÓN CON PIN */}
                  {selectedThread.category === 'APROBACION' &&
                    !isThreadClosed(selectedThread.status) &&
                    canApprove && (
                      <div className="p-3 rounded-xl bg-violet-500/[0.08] border border-violet-500/35 space-y-2.5">
                        <span className="text-[10px] font-black uppercase text-violet-700 dark:text-violet-300 flex items-center gap-1.5">
                          <KeyRound size={12} /> Decisión de Verificación (Requiere PIN para aprobar)
                        </span>
                        <div className="grid grid-cols-3 gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant={approvalActionMode === 'APPROVE' ? 'default' : 'outline'}
                            onClick={() => setApprovalActionMode('APPROVE')}
                            className={`h-8 text-[10.5px] font-black rounded-lg gap-1 ${
                              approvalActionMode === 'APPROVE'
                                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                : 'border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                            }`}
                          >
                            <CheckCircle2 size={12} /> Aprobar
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant={approvalActionMode === 'REQUEST_FIX' ? 'default' : 'outline'}
                            onClick={() => setApprovalActionMode('REQUEST_FIX')}
                            className={`h-8 text-[10.5px] font-black rounded-lg gap-1 ${
                              approvalActionMode === 'REQUEST_FIX'
                                ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                                : 'border-amber-500/40 text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            <RotateCcw size={12} /> Corregir
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant={approvalActionMode === 'REJECT' ? 'default' : 'outline'}
                            onClick={() => setApprovalActionMode('REJECT')}
                            className={`h-8 text-[10.5px] font-black rounded-lg gap-1 ${
                              approvalActionMode === 'REJECT'
                                ? 'bg-rose-600 hover:bg-rose-700 text-white'
                                : 'border-rose-500/40 text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            <XCircle size={12} /> Rechazar
                          </Button>
                        </div>

                        {approvalActionMode && (
                          <div className="space-y-2 pt-1 animate-in fade-in">
                            {approvalActionMode === 'APPROVE' && (
                              <Input
                                type="password"
                                inputMode="numeric"
                                maxLength={6}
                                placeholder="PIN de Seguridad Interno (4-6 dígitos)"
                                value={approvalPin}
                                onChange={(e) => setApprovalPin(e.target.value)}
                                className="h-8 text-xs font-mono font-black tracking-widest rounded-lg"
                              />
                            )}
                            <Input
                              value={approvalNote}
                              onChange={(e) => setApprovalNote(e.target.value)}
                              placeholder={
                                approvalActionMode === 'APPROVE'
                                  ? 'Nota de aprobación (opcional)'
                                  : approvalActionMode === 'REQUEST_FIX'
                                  ? 'Describe qué corrección se solicita *'
                                  : 'Motivo del rechazo *'
                              }
                              className="h-8 text-xs rounded-lg"
                            />
                            <Button
                              type="button"
                              disabled={submittingApproval}
                              onClick={handleSubmitApproval}
                              className={`w-full h-8 text-xs font-black text-white rounded-lg ${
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
                </div>

                {/* FEED DE CHAT CON BURBUJAS PROFESIONALES Y AUTO-SCROLL */}
                <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 bg-slate-50/60 dark:bg-[#0d0f1a]/80">
                  {loadingMessages ? (
                    <p className="text-center text-xs text-muted-foreground py-8">Cargando conversación...</p>
                  ) : messages.length === 0 ? (
                    <p className="text-center text-xs text-muted-foreground py-8">Sin mensajes todavía.</p>
                  ) : (
                    messages.map((m, idx) => {
                      const prev = idx > 0 ? messages[idx - 1] : null;
                      const dayLabel = formatDayDivider(m.created_at);
                      const prevDayLabel = prev ? formatDayDivider(prev.created_at) : null;
                      const showDayDivider = dayLabel !== prevDayLabel;
                      const timeStr = new Date(m.created_at).toLocaleTimeString('es-SV', {
                        hour: '2-digit',
                        minute: '2-digit',
                      });

                      const isSystemEvent =
                        m.message_type === 'APPROVAL_ACTION' ||
                        m.message_type === 'QUICK_STATUS' ||
                        m.message_type === 'SYSTEM_EVENT';
                      const isOwn =
                        Boolean(currentUserEmail) &&
                        String(m.sender_email || '').toLowerCase().trim() === currentUserEmail;

                      return (
                        <React.Fragment key={m.id}>
                          {showDayDivider && (
                            <div className="flex items-center justify-center my-2">
                              <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-muted text-muted-foreground border border-border/70">
                                {dayLabel}
                              </span>
                            </div>
                          )}

                          {isSystemEvent ? (
                            <div className="flex justify-center">
                              <div
                                className={`max-w-[92%] px-3 py-2 rounded-xl border text-[11px] text-center space-y-0.5 ${
                                  m.message_type === 'APPROVAL_ACTION'
                                    ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-800 dark:text-emerald-200'
                                    : m.message_type === 'QUICK_STATUS'
                                    ? 'bg-amber-500/12 border-amber-500/35 text-amber-800 dark:text-amber-200'
                                    : 'bg-muted/80 border-border text-muted-foreground'
                                }`}
                              >
                                <p className="font-bold leading-snug">{m.body}</p>
                                <p className="text-[9.5px] opacity-75">
                                  {m.sender_name} · {timeStr}
                                </p>
                              </div>
                            </div>
                          ) : isOwn ? (
                            <div className="flex justify-end">
                              <div className="max-w-[82%] space-y-1">
                                <div className="rounded-2xl rounded-br-sm bg-indigo-600 text-white px-3.5 py-2.5 shadow-sm text-xs leading-relaxed whitespace-pre-wrap break-words">
                                  {renderMessageWithMentions(m.body, true)}
                                </div>
                                <div className="flex items-center justify-end gap-1 text-[9.5px] text-muted-foreground pr-1">
                                  <span>{timeStr}</span>
                                  <CheckCheck size={11} className="text-indigo-500" />
                                </div>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-end gap-2">
                              <div
                                className={`w-7 h-7 rounded-full text-[10px] font-black flex items-center justify-center shrink-0 shadow-xs ${getRoleAvatarTone(
                                  m.sender_role
                                )}`}
                                title={`${m.sender_name}${m.sender_role ? ` (${m.sender_role})` : ''}`}
                              >
                                {getInitials(m.sender_name)}
                              </div>
                              <div className="max-w-[82%] space-y-1">
                                <div className="flex items-center gap-1.5 pl-1">
                                  <span className="text-[10.5px] font-bold text-foreground">
                                    {m.sender_name}
                                  </span>
                                  {m.sender_role && (
                                    <span className="text-[9px] font-bold uppercase px-1.5 py-0.2 rounded bg-muted text-muted-foreground">
                                      {m.sender_role}
                                    </span>
                                  )}
                                </div>
                                <div className="rounded-2xl rounded-bl-sm bg-card dark:bg-[#181b2e] border border-border px-3.5 py-2.5 shadow-xs text-xs text-foreground leading-relaxed whitespace-pre-wrap break-words">
                                  {renderMessageWithMentions(m.body, false)}
                                </div>
                                <span className="block text-[9.5px] text-muted-foreground pl-1">
                                  {timeStr}
                                </span>
                              </div>
                            </div>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                  <div ref={messagesEndRef} />
                </div>

                {/* BARRA FIJA INFERIOR DE RESPUESTA CON @MENCIONES */}
                {!isThreadClosed(selectedThread.status) && (
                  <div className="p-3 border-t border-border bg-card space-y-2 shrink-0 relative">
                    {replyMentionCandidates.length > 0 && (
                      <div className="absolute bottom-full left-3 right-3 mb-1.5 rounded-xl border border-border bg-popover shadow-xl p-1 space-y-0.5 max-h-44 overflow-y-auto z-20">
                        <div className="px-2 py-1 text-[9.5px] font-black uppercase text-muted-foreground">
                          Mencionar usuario del equipo
                        </div>
                        {replyMentionCandidates.map((u) => (
                          <button
                            key={u.email}
                            type="button"
                            onClick={() => {
                              setReplyText((prev) => applyMentionReplacement(prev, u.name));
                              setShowReplyMentionPicker(false);
                              replyInputRef.current?.focus();
                            }}
                            className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs hover:bg-muted transition-colors"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`w-5 h-5 rounded-full text-[9px] font-black flex items-center justify-center shrink-0 ${getRoleAvatarTone(
                                  u.role
                                )}`}
                              >
                                {getInitials(u.name)}
                              </span>
                              <span className="font-bold truncate">{u.name}</span>
                            </div>
                            <span className="text-[9.5px] font-mono uppercase text-muted-foreground shrink-0">
                              {u.role}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    <form onSubmit={handleSendReply} className="flex items-end gap-1.5">
                      {directoryUsers.length > 0 && (
                        <Button
                          type="button"
                          size="icon"
                          variant="outline"
                          onClick={() => setShowReplyMentionPicker((v) => !v)}
                          title="Mencionar compañero (@)"
                          className="h-9 w-9 rounded-xl shrink-0"
                        >
                          <AtSign size={14} />
                        </Button>
                      )}
                      <textarea
                        ref={replyInputRef}
                        rows={1}
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            handleSendReply();
                          }
                        }}
                        placeholder="Escribe un mensaje... (Enter para enviar, @ para mencionar)"
                        className="flex-1 min-h-[36px] max-h-24 resize-none rounded-xl border border-input bg-background px-3 py-2 text-xs leading-snug focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                      <Button
                        type="submit"
                        size="icon"
                        disabled={sendingReply || !replyText.trim()}
                        className="h-9 w-9 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white shrink-0"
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
                          replyToThread(selectedThread, 'Caso verificado y cerrado como resuelto.', {
                            nextStatus: 'RESUELTO',
                            messageType: 'SYSTEM_EVENT',
                            actionCode: 'RESOLVED',
                          })
                        }
                        className="w-full h-7 text-[10.5px] font-bold rounded-lg text-emerald-600 dark:text-emerald-400 border-emerald-500/35 hover:bg-emerald-500/10"
                      >
                        <Check size={12} className="mr-1" /> Marcar Conversación como Resuelta
                      </Button>
                    )}
                  </div>
                )}
              </div>
            ) : (
              /* =================================================================== */
              /* VISTA 3: BANDEJA DE CONVERSACIONES ESTILO CHAT MODERNO              */
              /* =================================================================== */
              <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
                {tabThreads.length === 0 ? (
                  <div className="py-14 px-4 text-center space-y-3 border border-dashed border-border rounded-2xl">
                    <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-500/70" />
                    <div>
                      <p className="text-sm font-black text-foreground">Bandeja al día</p>
                      <p className="text-xs text-muted-foreground max-w-xs mx-auto mt-1">
                        {activeTab === 'APROBACION'
                          ? 'No tienes solicitudes pendientes por verificar con PIN.'
                          : activeTab === 'BODEGA'
                          ? 'No hay consultas activas entre tiendas y bodega en este momento.'
                          : 'No hay consultas internas abiertas. Puedes iniciar una conversación directa con cualquier usuario.'}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() =>
                        openDirectCompose({
                          category: activeTab === 'BODEGA' ? 'BODEGA' : 'CONSULTA',
                        })
                      }
                      className="h-8 px-3 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5"
                    >
                      <MessageSquarePlus size={13} /> Nueva Consulta a Usuario o Área
                    </Button>
                  </div>
                ) : (
                  tabThreads.map((t) => {
                    const sla = computeSlaBadge(t);
                    const unread = isThreadUnread(t);
                    const statusMeta = STATUS_BADGE_MAP[t.status] || STATUS_BADGE_MAP.ABIERTO;
                    const targetPerson = t.target_user_email
                      ? userByEmailMap[t.target_user_email.toLowerCase()]?.name ||
                        t.target_user_email.split('@')[0]
                      : null;

                    return (
                      <div
                        key={t.id}
                        onClick={() => selectThread(t.id)}
                        className={`p-3 rounded-2xl border transition-all cursor-pointer flex items-start gap-3 ${
                          t.priority === 'URGENTE' && !isThreadClosed(t.status)
                            ? 'bg-rose-500/[0.08] border-rose-500/50 hover:border-rose-500 shadow-sm'
                            : unread
                            ? 'bg-indigo-500/[0.06] border-indigo-500/40 hover:border-indigo-500'
                            : 'bg-background border-border hover:border-primary/40'
                        }`}
                      >
                        {/* Avatar del remitente */}
                        <div className="relative shrink-0 mt-0.5">
                          <div
                            className={`w-9 h-9 rounded-full text-xs font-black flex items-center justify-center ${
                              t.category === 'APROBACION'
                                ? 'bg-violet-600 text-white'
                                : t.category === 'BODEGA'
                                ? 'bg-amber-600 text-white'
                                : 'bg-indigo-600 text-white'
                            }`}
                          >
                            {getInitials(t.created_by_name)}
                          </div>
                          {unread && (
                            <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-background" />
                          )}
                        </div>

                        {/* Contenido de conversación */}
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-black text-foreground truncate">{t.entity_label}</p>
                            <span
                              className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded-full shrink-0 inline-flex items-center gap-0.5 ${
                                sla.tone === 'red'
                                  ? 'bg-rose-500/20 text-rose-600 dark:text-rose-400'
                                  : sla.tone === 'amber'
                                  ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                  : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                              }`}
                            >
                              <Clock size={9} /> {sla.label}
                            </span>
                          </div>

                          <p className="text-[11px] text-muted-foreground line-clamp-2 leading-snug">
                            <strong className="text-foreground/90">{t.created_by_name}:</strong>{' '}
                            {t.last_message_preview || t.subject}
                          </p>

                          <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
                            <div className="flex flex-wrap items-center gap-1">
                              {t.priority === 'URGENTE' && !isThreadClosed(t.status) && (
                                <Badge className="bg-rose-600 text-white text-[8.5px] font-black px-1.5 h-4">
                                  URGENTE
                                </Badge>
                              )}
                              <Badge variant="outline" className={`text-[8.5px] font-black px-1.5 h-4 ${statusMeta.cls}`}>
                                {statusMeta.label}
                              </Badge>
                              <span className="text-[9.5px] font-mono text-muted-foreground">@{t.target_area}</span>
                              {targetPerson && (
                                <span className="inline-flex items-center gap-0.5 text-[9.5px] font-bold text-indigo-600 dark:text-indigo-300">
                                  <User size={9} /> {targetPerson}
                                </span>
                              )}
                            </div>

                            {t.summary_payload?.amount !== undefined && (
                              <span className="font-mono text-[10.5px] font-black text-foreground">
                                ${Number(t.summary_payload.amount).toFixed(2)}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </aside>
        </div>
      )}
    </>
  );
}
