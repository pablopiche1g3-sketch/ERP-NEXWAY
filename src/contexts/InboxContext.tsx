'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/supabase/client';
import { useUser } from '@/supabase/use-user';
import { useTenantPlan } from '@/contexts/TenantPlanContext';
import { useToast } from '@/hooks/use-toast';
import {
  canUserSeeThread,
  createInboxThread,
  executeApprovalDecision,
  fetchInboxThreads,
  fetchThreadMessages,
  fetchUserInboxReads,
  isThreadClosed,
  markThreadAsRead,
  playUrgentInboxChime,
  postInboxReply,
  type InboxCategory,
  type InboxEntityType,
  type InboxMessageRecord,
  type InboxThreadRecord,
  type InboxThreadStatus,
  type OpenEntityThreadInput,
} from '@/lib/contextual-inbox';

export type InboxDrawerTab = 'APROBACION' | 'BODEGA' | 'CONSULTA';

interface InboxContextValue {
  threads: InboxThreadRecord[];
  visibleThreads: InboxThreadRecord[];
  loading: boolean;
  tableMissing: boolean;
  isOpen: boolean;
  activeTab: InboxDrawerTab;
  selectedThreadId: string | null;
  selectedThread: InboxThreadRecord | null;
  messages: InboxMessageRecord[];
  loadingMessages: boolean;
  composeDraft: OpenEntityThreadInput | null;
  soundMuted: boolean;
  toggleSoundMuted: () => void;

  // Contadores en vivo
  approvalsPendingCount: number;
  warehousePendingCount: number;
  queriesPendingCount: number;
  totalActionableCount: number;
  unreadCount: number;
  isThreadUnread: (thread: InboxThreadRecord) => boolean;
  getEntityThreadCount: (entityType: InboxEntityType, entityId: string) => number;

  // Acciones UI
  openInbox: (tab?: InboxDrawerTab) => void;
  closeInbox: () => void;
  setActiveTab: (tab: InboxDrawerTab) => void;
  selectThread: (threadId: string | null) => void;
  openEntityThread: (input: OpenEntityThreadInput) => void;
  clearComposeDraft: () => void;
  refreshInbox: () => Promise<void>;

  // Acciones de dominio
  submitNewThread: (input: OpenEntityThreadInput) => Promise<InboxThreadRecord | null>;
  replyToThread: (
    thread: InboxThreadRecord,
    body: string,
    opts?: {
      nextStatus?: InboxThreadStatus;
      messageType?: 'COMMENT' | 'QUICK_STATUS' | 'SYSTEM_EVENT';
      actionCode?: string;
    }
  ) => Promise<void>;
  submitApproval: (params: {
    thread: InboxThreadRecord;
    decision: 'APPROVE' | 'REQUEST_FIX' | 'REJECT';
    pin?: string;
    comment: string;
  }) => Promise<boolean>;
}

const InboxContext = createContext<InboxContextValue | null>(null);

const SOUND_MUTED_KEY = 'nexway_inbox_sound_muted';

export function InboxProvider({ children }: { children: React.ReactNode }) {
  const { user, role, isAdmin, assignedWarehouseId } = useUser();
  const { tenant } = useTenantPlan();
  const { toast } = useToast();

  const tenantId = tenant?.id || 'tenant-principal';
  const userEmail = (user?.email || '').toLowerCase().trim();
  const userName = useMemo(() => {
    const meta = (user?.user_metadata?.full_name as string) || (user?.user_metadata?.name as string) || '';
    if (meta.trim()) return meta.trim();
    return userEmail ? userEmail.split('@')[0] : 'Usuario';
  }, [user, userEmail]);

  const [threads, setThreads] = useState<InboxThreadRecord[]>([]);
  const [readsMap, setReadsMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [tableMissing, setTableMissing] = useState(false);

  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<InboxDrawerTab>('BODEGA');
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<InboxMessageRecord[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [composeDraft, setComposeDraft] = useState<OpenEntityThreadInput | null>(null);

  const [soundMuted, setSoundMuted] = useState<boolean>(false);
  const soundMutedRef = useRef<boolean>(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const saved = localStorage.getItem(SOUND_MUTED_KEY) === '1';
      setSoundMuted(saved);
      soundMutedRef.current = saved;
    } catch {}
  }, []);

  const toggleSoundMuted = useCallback(() => {
    setSoundMuted((prev) => {
      const next = !prev;
      soundMutedRef.current = next;
      try {
        localStorage.setItem(SOUND_MUTED_KEY, next ? '1' : '0');
      } catch {}
      return next;
    });
  }, []);

  const refreshInbox = useCallback(async () => {
    if (!userEmail) return;
    setLoading(true);
    try {
      const [res, reads] = await Promise.all([
        fetchInboxThreads(tenantId),
        fetchUserInboxReads(userEmail),
      ]);
      setThreads(res.threads);
      setTableMissing(res.tableMissing);
      setReadsMap(reads);
    } catch (err) {
      console.warn('No se pudo cargar Mi Buzón:', err);
    } finally {
      setLoading(false);
    }
  }, [tenantId, userEmail]);

  useEffect(() => {
    if (!userEmail) return;
    refreshInbox();
  }, [userEmail, refreshInbox]);

  const selectedThreadIdRef = useRef<string | null>(null);
  useEffect(() => {
    selectedThreadIdRef.current = selectedThreadId;
  }, [selectedThreadId]);

  const loadMessagesForThread = useCallback(
    async (threadId: string) => {
      setLoadingMessages(true);
      try {
        const list = await fetchThreadMessages(threadId);
        setMessages(list);
        await markThreadAsRead(threadId, userEmail);
        setReadsMap((prev) => ({ ...prev, [threadId]: new Date().toISOString() }));
      } catch (err) {
        console.warn('Error cargando mensajes del hilo:', err);
      } finally {
        setLoadingMessages(false);
      }
    },
    [userEmail]
  );

  useEffect(() => {
    if (!selectedThreadId) {
      setMessages([]);
      return;
    }
    loadMessagesForThread(selectedThreadId);
  }, [selectedThreadId, loadMessagesForThread]);

  // Suscripción única a Supabase Realtime para hilos y mensajes del tenant
  useEffect(() => {
    if (!userEmail || tableMissing) return;

    const channel = supabase
      .channel(`erp-inbox-${tenantId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'erp_inbox_threads',
          filter: `tenant_id=eq.${tenantId}`,
        },
        (payload) => {
          const rec = (payload.new || null) as InboxThreadRecord | null;
          if (!rec || !rec.id) return;

          setThreads((prev) => {
            const exists = prev.some((t) => t.id === rec.id);
            const updated = exists
              ? prev.map((t) => (t.id === rec.id ? rec : t))
              : [rec, ...prev];
            return [...updated].sort(
              (a, b) => new Date(b.last_message_at).getTime() - new Date(a.last_message_at).getTime()
            );
          });

          // Si es un nuevo aviso relevante para este usuario enviado por otra persona -> alerta + sonido si es urgente
          if (
            payload.eventType === 'INSERT' &&
            rec.created_by_email.toLowerCase().trim() !== userEmail &&
            canUserSeeThread({ thread: rec, userEmail, role, isAdmin, assignedWarehouseId })
          ) {
            const isUrgent = rec.priority === 'URGENTE' || rec.category === 'APROBACION';
            if (isUrgent && !soundMutedRef.current) {
              playUrgentInboxChime();
            }
            toast({
              title:
                rec.priority === 'URGENTE'
                  ? `🚨 URGENTE en Mi Buzón · ${rec.entity_label}`
                  : rec.category === 'APROBACION'
                  ? `🔐 Solicitud de Aprobación · ${rec.entity_label}`
                  : `💬 Nuevo aviso · ${rec.entity_label}`,
              description: `${rec.created_by_name}: ${rec.last_message_preview || rec.subject}`,
            });
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'erp_inbox_messages',
          filter: `tenant_id=eq.${tenantId}`,
        },
        (payload) => {
          const msg = payload.new as InboxMessageRecord | null;
          if (!msg || !msg.thread_id) return;
          if (selectedThreadIdRef.current === msg.thread_id) {
            setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
            markThreadAsRead(msg.thread_id, userEmail).catch(() => {});
            setReadsMap((prev) => ({ ...prev, [msg.thread_id]: new Date().toISOString() }));
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [tenantId, userEmail, role, isAdmin, assignedWarehouseId, tableMissing, toast]);

  const visibleThreads = useMemo(
    () =>
      threads.filter((t) =>
        canUserSeeThread({
          thread: t,
          userEmail,
          role,
          isAdmin,
          assignedWarehouseId,
        })
      ),
    [threads, userEmail, role, isAdmin, assignedWarehouseId]
  );

  const isThreadUnread = useCallback(
    (thread: InboxThreadRecord) => {
      if (isThreadClosed(thread.status)) return false;
      const lastRead = readsMap[thread.id];
      if (!lastRead) {
        return thread.created_by_email.toLowerCase().trim() !== userEmail;
      }
      return new Date(thread.last_message_at).getTime() > new Date(lastRead).getTime() + 1000;
    },
    [readsMap, userEmail]
  );

  const approvalsPendingCount = useMemo(
    () =>
      visibleThreads.filter(
        (t) => t.category === 'APROBACION' && !isThreadClosed(t.status)
      ).length,
    [visibleThreads]
  );

  const warehousePendingCount = useMemo(
    () =>
      visibleThreads.filter(
        (t) => t.category === 'BODEGA' && !isThreadClosed(t.status)
      ).length,
    [visibleThreads]
  );

  const queriesPendingCount = useMemo(
    () =>
      visibleThreads.filter(
        (t) => t.category === 'CONSULTA' && !isThreadClosed(t.status)
      ).length,
    [visibleThreads]
  );

  const totalActionableCount = approvalsPendingCount + warehousePendingCount + queriesPendingCount;

  const unreadCount = useMemo(
    () => visibleThreads.filter((t) => isThreadUnread(t)).length,
    [visibleThreads, isThreadUnread]
  );

  const selectedThread = useMemo(
    () => threads.find((t) => t.id === selectedThreadId) || null,
    [threads, selectedThreadId]
  );

  const getEntityThreadCount = useCallback(
    (entityType: InboxEntityType, entityId: string) =>
      threads.filter(
        (t) =>
          t.entity_type === entityType &&
          String(t.entity_id) === String(entityId) &&
          !isThreadClosed(t.status)
      ).length,
    [threads]
  );

  const openInbox = useCallback(
    (tab?: InboxDrawerTab) => {
      if (tab) {
        setActiveTab(tab);
      } else if (approvalsPendingCount > 0) {
        setActiveTab('APROBACION');
      } else if (warehousePendingCount > 0) {
        setActiveTab('BODEGA');
      } else {
        setActiveTab('CONSULTA');
      }
      setComposeDraft(null);
      setIsOpen(true);
    },
    [approvalsPendingCount, warehousePendingCount]
  );

  const closeInbox = useCallback(() => {
    setIsOpen(false);
    setComposeDraft(null);
  }, []);

  const selectThread = useCallback((threadId: string | null) => {
    setComposeDraft(null);
    setSelectedThreadId(threadId);
  }, []);

  const openEntityThread = useCallback(
    (input: OpenEntityThreadInput) => {
      const cat: InboxCategory = input.category || 'CONSULTA';
      setActiveTab(cat);

      // Si ya existe un hilo abierto para ese mismo documento y categoría, abrirlo directo
      const existing = threads.find(
        (t) =>
          t.entity_type === input.entityType &&
          String(t.entity_id) === String(input.entityId) &&
          t.category === cat &&
          !isThreadClosed(t.status)
      );

      if (existing) {
        setComposeDraft(null);
        setSelectedThreadId(existing.id);
      } else {
        setSelectedThreadId(null);
        setComposeDraft({
          ...input,
          category: cat,
        });
      }
      setIsOpen(true);
    },
    [threads]
  );

  const clearComposeDraft = useCallback(() => setComposeDraft(null), []);

  const submitNewThread = useCallback(
    async (input: OpenEntityThreadInput): Promise<InboxThreadRecord | null> => {
      if (!userEmail) return null;
      if (tableMissing) {
        toast({
          variant: 'destructive',
          title: 'Falta ejecutar migración SQL',
          description: 'Ejecuta docs/contextual_inbox_approvals_migration.sql en Supabase para activar Mi Buzón.',
        });
        return null;
      }
      try {
        const created = await createInboxThread({
          tenantId,
          userId: user?.id || null,
          userEmail,
          userName,
          userRole: role,
          input,
        });
        setThreads((prev) => [created, ...prev.filter((t) => t.id !== created.id)]);
        setComposeDraft(null);
        setActiveTab(created.category);
        setSelectedThreadId(created.id);
        toast({
          title:
            created.category === 'APROBACION'
              ? 'Solicitud de Aprobación enviada 🔐'
              : created.priority === 'URGENTE'
              ? '🚨 Aviso URGENTE enviado a Bodega'
              : 'Hilo contextual creado ✓',
          description: `${created.entity_label} dirigido a ${created.target_area}.`,
        });
        return created;
      } catch (err: any) {
        toast({
          variant: 'destructive',
          title: 'Error enviando a Mi Buzón',
          description: err?.message || 'Verifica que la migración SQL de Mi Buzón esté ejecutada en Supabase.',
        });
        return null;
      }
    },
    [tenantId, user?.id, userEmail, userName, role, tableMissing, toast]
  );

  const replyToThread = useCallback(
    async (
      thread: InboxThreadRecord,
      body: string,
      opts?: {
        nextStatus?: InboxThreadStatus;
        messageType?: 'COMMENT' | 'QUICK_STATUS' | 'SYSTEM_EVENT';
        actionCode?: string;
      }
    ) => {
      if (!userEmail) return;
      try {
        await postInboxReply({
          thread,
          senderEmail: userEmail,
          senderName: userName,
          senderRole: role,
          body,
          nextStatus: opts?.nextStatus,
          messageType: opts?.messageType,
          actionCode: opts?.actionCode,
        });
        await Promise.all([refreshInbox(), loadMessagesForThread(thread.id)]);
      } catch (err: any) {
        toast({
          variant: 'destructive',
          title: 'Error enviando respuesta',
          description: err?.message || 'No se pudo publicar el mensaje.',
        });
      }
    },
    [userEmail, userName, role, refreshInbox, loadMessagesForThread, toast]
  );

  const submitApproval = useCallback(
    async (params: {
      thread: InboxThreadRecord;
      decision: 'APPROVE' | 'REQUEST_FIX' | 'REJECT';
      pin?: string;
      comment: string;
    }): Promise<boolean> => {
      if (!userEmail) return false;
      try {
        const res = await executeApprovalDecision({
          thread: params.thread,
          decision: params.decision,
          pin: params.pin,
          comment: params.comment,
          actorEmail: userEmail,
          actorName: userName,
          actorRole: role,
        });
        toast({
          title:
            params.decision === 'APPROVE'
              ? `✅ Aprobado con PIN (${res.authorizedByName})`
              : params.decision === 'REQUEST_FIX'
              ? '↩️ Corrección solicitada'
              : '❌ Solicitud rechazada',
          description:
            params.decision === 'APPROVE'
              ? `El documento ${params.thread.entity_label} fue actualizado automáticamente y quedó firmado en auditoría.`
              : `Se notificó al solicitante en ${params.thread.entity_label}.`,
        });
        await Promise.all([refreshInbox(), loadMessagesForThread(params.thread.id)]);
        return true;
      } catch (err: any) {
        toast({
          variant: 'destructive',
          title: 'No se pudo completar la acción',
          description: err?.message || 'Verifica el PIN o comentario.',
        });
        return false;
      }
    },
    [userEmail, userName, role, refreshInbox, loadMessagesForThread, toast]
  );

  return (
    <InboxContext.Provider
      value={{
        threads,
        visibleThreads,
        loading,
        tableMissing,
        isOpen,
        activeTab,
        selectedThreadId,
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
        unreadCount,
        isThreadUnread,
        getEntityThreadCount,
        openInbox,
        closeInbox,
        setActiveTab,
        selectThread,
        openEntityThread,
        clearComposeDraft,
        refreshInbox,
        submitNewThread,
        replyToThread,
        submitApproval,
      }}
    >
      {children}
    </InboxContext.Provider>
  );
}

export function useInbox() {
  const ctx = useContext(InboxContext);
  if (!ctx) {
    throw new Error('useInbox debe usarse dentro de InboxProvider');
  }
  return ctx;
}

export function useInboxOptional() {
  return useContext(InboxContext);
}
