import { supabase } from '@/supabase/client';
import { verifySecurityPin } from '@/lib/credit-authorization';
import { logAuditEvent } from '@/lib/audit-trail';

export type InboxEntityType =
  | 'TRASLADO'
  | 'PEDIDO_STOCK'
  | 'PRODUCTO_SKU'
  | 'COMPRA_DTE'
  | 'AJUSTE_INVENTARIO'
  | 'CXP_PAGO'
  | 'QUEDAN'
  | 'CREDITO_CLIENTE'
  | 'NOTA_CREDITO_DTE'
  | 'ORDEN_COMPRA'
  | 'FACTURA_VENTA'
  | 'COTIZACION'
  | 'NOMINA'
  | 'BANCOS'
  | 'OPORTUNIDAD_CRM'
  | 'ASIENTO_CONTABLE'
  | 'MODULO_INICIO'
  | 'MODULO_POS'
  | 'MODULO_LOGISTICA'
  | 'MODULO_COMPRAS'
  | 'MODULO_FINANZAS'
  | 'MODULO_CONTABILIDAD'
  | 'MODULO_CRM'
  | 'MODULO_DIRECTORIO'
  | 'MODULO_GERENCIA'
  | 'MODULO_INSTITUCIONAL';

export type InboxCategory = 'BODEGA' | 'CONSULTA' | 'APROBACION';
export type InboxPriority = 'NORMAL' | 'ALTA' | 'URGENTE';
export type InboxTargetArea =
  | 'BODEGA'
  | 'LOGISTICA'
  | 'COMPRAS'
  | 'CONTABILIDAD'
  | 'TESORERIA'
  | 'GERENCIA'
  | 'CAJA'
  | 'VENTAS'
  | 'CRM'
  | 'RRHH'
  | 'ADMINISTRACION';

export type InboxThreadStatus =
  | 'ABIERTO'
  | 'EN_PREPARACION'
  | 'LISTO_DESPACHO'
  | 'SIN_STOCK'
  | 'PENDIENTE_APROBACION'
  | 'CORRECCION_SOLICITADA'
  | 'APROBADO'
  | 'RECHAZADO'
  | 'RESUELTO';

export interface InboxThreadRecord {
  id: string;
  tenant_id: string;
  branch_id?: string | null;
  warehouse_id?: string | null;
  entity_type: InboxEntityType;
  entity_id: string;
  entity_label: string;
  entity_route: string;
  category: InboxCategory;
  priority: InboxPriority;
  status: InboxThreadStatus;
  created_by_id?: string | null;
  created_by_email: string;
  created_by_name: string;
  target_area: InboxTargetArea;
  target_user_email?: string | null;
  subject: string;
  summary_payload: Record<string, any>;
  first_response_at?: string | null;
  resolved_at?: string | null;
  resolved_by_email?: string | null;
  resolved_by_name?: string | null;
  pin_verified: boolean;
  last_message_preview?: string | null;
  last_message_at: string;
  created_at: string;
}

export interface InboxMessageRecord {
  id: string;
  thread_id: string;
  tenant_id: string;
  sender_email: string;
  sender_name: string;
  sender_role?: string | null;
  message_type: 'COMMENT' | 'QUICK_STATUS' | 'APPROVAL_ACTION' | 'SYSTEM_EVENT';
  body: string;
  action_code?: string | null;
  created_at: string;
}

export interface OpenEntityThreadInput {
  entityType: InboxEntityType;
  entityId: string;
  entityLabel: string;
  entityRoute: string;
  category?: InboxCategory;
  priority?: InboxPriority;
  targetArea?: InboxTargetArea;
  targetUserEmail?: string | null;
  subject?: string;
  initialMessage?: string;
  summaryPayload?: Record<string, any>;
  branchId?: string | null;
  warehouseId?: string | null;
}

export const INBOX_CLOSED_STATUSES: InboxThreadStatus[] = ['APROBADO', 'RECHAZADO', 'RESUELTO'];

export function isThreadClosed(status: InboxThreadStatus): boolean {
  return INBOX_CLOSED_STATUSES.includes(status);
}

/**
 * Semáforo operativo SLA para medir rapidez de respuesta de Bodega y áreas internas.
 */
export function computeSlaBadge(thread: InboxThreadRecord): {
  minutes: number;
  label: string;
  tone: 'green' | 'amber' | 'red' | 'done';
} {
  if (isThreadClosed(thread.status)) {
    const startMs = new Date(thread.created_at).getTime();
    const endMs = new Date(thread.resolved_at || thread.last_message_at).getTime();
    const mins = Math.max(1, Math.round((endMs - startMs) / 60000));
    return { minutes: mins, label: `Resuelto en ${formatElapsedMinutes(mins)}`, tone: 'done' };
  }

  const refDate = thread.first_response_at || thread.created_at;
  const elapsedMin = Math.max(0, Math.round((Date.now() - new Date(refDate).getTime()) / 60000));
  const label = formatElapsedMinutes(elapsedMin);

  if (thread.priority === 'URGENTE') {
    if (elapsedMin >= 15) return { minutes: elapsedMin, label, tone: 'red' };
    if (elapsedMin >= 6) return { minutes: elapsedMin, label, tone: 'amber' };
    return { minutes: elapsedMin, label, tone: 'green' };
  }

  if (elapsedMin >= 25) return { minutes: elapsedMin, label, tone: 'red' };
  if (elapsedMin >= 10) return { minutes: elapsedMin, label, tone: 'amber' };
  return { minutes: elapsedMin, label, tone: 'green' };
}

export function formatElapsedMinutes(mins: number): string {
  if (mins < 1) return 'Ahora';
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  if (h < 24) return rem > 0 ? `${h}h ${rem}m` : `${h}h`;
  const d = Math.floor(h / 24);
  return `${d}d`;
}

/**
 * Mapea el rol del ERP a las áreas de destino que debe atender en Mi Buzón.
 */
export function getAreasForUserRole(role?: string | null, isAdmin?: boolean): InboxTargetArea[] {
  if (isAdmin) {
    return ['BODEGA', 'LOGISTICA', 'COMPRAS', 'CONTABILIDAD', 'TESORERIA', 'GERENCIA', 'CAJA'];
  }
  const r = String(role || '').toLowerCase().trim();
  switch (r) {
    case 'bodeguero':
      return ['BODEGA', 'LOGISTICA'];
    case 'motociclista':
      return ['BODEGA', 'LOGISTICA'];
    case 'cajero':
      return ['CAJA'];
    case 'vendedor':
      return ['CAJA'];
    case 'contador':
      return ['CONTABILIDAD', 'TESORERIA'];
    case 'pedidos':
      return ['COMPRAS', 'LOGISTICA'];
    case 'sub_encargado':
    case 'encargado':
      return ['BODEGA', 'LOGISTICA', 'COMPRAS', 'CAJA', 'TESORERIA'];
    default:
      return ['CAJA', 'LOGISTICA'];
  }
}

export function canUserSeeThread(params: {
  thread: InboxThreadRecord;
  userEmail: string;
  role?: string | null;
  isAdmin: boolean;
  assignedWarehouseId?: string | null;
}): boolean {
  const { thread, userEmail, role, isAdmin, assignedWarehouseId } = params;
  if (isAdmin) return true;

  const cleanEmail = (userEmail || '').toLowerCase().trim();
  if (cleanEmail && thread.created_by_email.toLowerCase().trim() === cleanEmail) return true;
  if (cleanEmail && thread.target_user_email && thread.target_user_email.toLowerCase().trim() === cleanEmail) {
    return true;
  }

  const myAreas = getAreasForUserRole(role, false);
  if (!myAreas.includes(thread.target_area)) return false;

  // Si el usuario tiene bodega asignada y el hilo apunta a una bodega específica, filtrar a su bodega
  if (assignedWarehouseId && thread.warehouse_id && thread.target_area === 'BODEGA') {
    return thread.warehouse_id === assignedWarehouseId;
  }

  return true;
}

export function canUserApproveThread(role?: string | null, isAdmin?: boolean): boolean {
  if (isAdmin) return true;
  const r = String(role || '').toLowerCase().trim();
  return ['admin', 'administrador', 'gerencia', 'gerente', 'encargado', 'contador'].includes(r);
}

/**
 * Reproduce un tono corto y limpio con Web Audio API (sin archivos externos) para urgencias en bodega.
 */
export function playUrgentInboxChime() {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(880, now);
    osc1.frequency.exponentialRampToValueAtTime(1174.66, now + 0.14);
    gain1.gain.setValueAtTime(0.001, now);
    gain1.gain.exponentialRampToValueAtTime(0.11, now + 0.02);
    gain1.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.36);
  } catch {
    // El navegador puede bloquear audio antes de interacción; ignorar silenciosamente
  }
}

export async function fetchInboxThreads(tenantId: string): Promise<{
  threads: InboxThreadRecord[];
  tableMissing: boolean;
}> {
  const { data, error } = await supabase
    .from('erp_inbox_threads')
    .select('*')
    .eq('tenant_id', tenantId || 'tenant-principal')
    .order('last_message_at', { ascending: false })
    .limit(120);

  if (error) {
    const msg = String(error.message || '').toLowerCase();
    const missing =
      error.code === '42P01' ||
      error.code === 'PGRST205' ||
      msg.includes('erp_inbox_threads') ||
      msg.includes('does not exist');
    if (missing) return { threads: [], tableMissing: true };
    throw error;
  }

  return { threads: (data || []) as InboxThreadRecord[], tableMissing: false };
}

export async function fetchThreadMessages(threadId: string): Promise<InboxMessageRecord[]> {
  const { data, error } = await supabase
    .from('erp_inbox_messages')
    .select('*')
    .eq('thread_id', threadId)
    .order('created_at', { ascending: true })
    .limit(200);

  if (error) throw error;
  return (data || []) as InboxMessageRecord[];
}

export async function fetchUserInboxReads(userEmail: string): Promise<Record<string, string>> {
  if (!userEmail) return {};
  const { data, error } = await supabase
    .from('erp_inbox_reads')
    .select('thread_id, last_read_at')
    .eq('user_email', userEmail.toLowerCase().trim());

  if (error || !Array.isArray(data)) return {};
  const map: Record<string, string> = {};
  data.forEach((row: any) => {
    map[row.thread_id] = row.last_read_at;
  });
  return map;
}

export async function markThreadAsRead(threadId: string, userEmail: string): Promise<void> {
  if (!threadId || !userEmail) return;
  await supabase.from('erp_inbox_reads').upsert(
    {
      thread_id: threadId,
      user_email: userEmail.toLowerCase().trim(),
      last_read_at: new Date().toISOString(),
    },
    { onConflict: 'thread_id,user_email' }
  );
}

const ALLOWED_INBOX_ENTITY_TYPES = new Set<InboxEntityType>([
  'TRASLADO',
  'PEDIDO_STOCK',
  'PRODUCTO_SKU',
  'COMPRA_DTE',
  'AJUSTE_INVENTARIO',
  'CXP_PAGO',
  'QUEDAN',
  'CREDITO_CLIENTE',
  'NOTA_CREDITO_DTE',
  'ORDEN_COMPRA',
  'FACTURA_VENTA',
  'COTIZACION',
  'NOMINA',
  'BANCOS',
  'OPORTUNIDAD_CRM',
  'ASIENTO_CONTABLE',
  'MODULO_INICIO',
  'MODULO_POS',
  'MODULO_LOGISTICA',
  'MODULO_COMPRAS',
  'MODULO_FINANZAS',
  'MODULO_CONTABILIDAD',
  'MODULO_CRM',
  'MODULO_DIRECTORIO',
  'MODULO_GERENCIA',
  'MODULO_INSTITUCIONAL',
]);

function normalizeInboxEntityType(raw?: string | null): InboxEntityType {
  const clean = String(raw || '').trim().toUpperCase() as InboxEntityType;
  return ALLOWED_INBOX_ENTITY_TYPES.has(clean) ? clean : 'MODULO_INICIO';
}

export async function createInboxThread(params: {
  tenantId: string;
  userId?: string | null;
  userEmail: string;
  userName: string;
  userRole?: string | null;
  input: OpenEntityThreadInput;
}): Promise<InboxThreadRecord> {
  const { tenantId, userId, userEmail, userName, userRole, input } = params;
  const nowIso = new Date().toISOString();
  const category: InboxCategory = input.category || 'CONSULTA';
  const initialStatus: InboxThreadStatus =
    category === 'APROBACION' ? 'PENDIENTE_APROBACION' : 'ABIERTO';
  const subject = input.subject?.trim() || `${input.entityLabel}`;
  const firstBody = input.initialMessage?.trim() || subject;
  const safeEntityType = normalizeInboxEntityType(input.entityType);

  const { data: thread, error } = await supabase
    .from('erp_inbox_threads')
    .insert({
      tenant_id: tenantId || 'tenant-principal',
      branch_id: input.branchId || null,
      warehouse_id: input.warehouseId || null,
      entity_type: safeEntityType,
      entity_id: String(input.entityId),
      entity_label: input.entityLabel,
      entity_route: input.entityRoute,
      category,
      priority: input.priority || 'NORMAL',
      status: initialStatus,
      created_by_id: userId || null,
      created_by_email: userEmail.toLowerCase().trim(),
      created_by_name: userName || userEmail,
      target_area: input.targetArea || (category === 'BODEGA' ? 'BODEGA' : category === 'APROBACION' ? 'GERENCIA' : 'LOGISTICA'),
      target_user_email: input.targetUserEmail ? input.targetUserEmail.toLowerCase().trim() : null,
      subject,
      summary_payload: input.summaryPayload || {},
      last_message_preview: firstBody.slice(0, 140),
      last_message_at: nowIso,
      created_at: nowIso,
    })
    .select()
    .single();

  if (error || !thread) throw error || new Error('No se pudo crear el hilo en Mi Buzón.');

  await supabase.from('erp_inbox_messages').insert({
    thread_id: thread.id,
    tenant_id: tenantId || 'tenant-principal',
    sender_email: userEmail.toLowerCase().trim(),
    sender_name: userName || userEmail,
    sender_role: userRole || null,
    message_type: 'COMMENT',
    body: firstBody,
    created_at: nowIso,
  });

  await markThreadAsRead(thread.id, userEmail);
  return thread as InboxThreadRecord;
}

export async function postInboxReply(params: {
  thread: InboxThreadRecord;
  senderEmail: string;
  senderName: string;
  senderRole?: string | null;
  body: string;
  nextStatus?: InboxThreadStatus;
  messageType?: 'COMMENT' | 'QUICK_STATUS' | 'APPROVAL_ACTION' | 'SYSTEM_EVENT';
  actionCode?: string;
}): Promise<void> {
  const { thread, senderEmail, senderName, senderRole, body, nextStatus, messageType, actionCode } = params;
  const nowIso = new Date().toISOString();
  const cleanBody = body.trim();
  if (!cleanBody) return;

  const { error: msgErr } = await supabase.from('erp_inbox_messages').insert({
    thread_id: thread.id,
    tenant_id: thread.tenant_id || 'tenant-principal',
    sender_email: senderEmail.toLowerCase().trim(),
    sender_name: senderName || senderEmail,
    sender_role: senderRole || null,
    message_type: messageType || 'COMMENT',
    body: cleanBody,
    action_code: actionCode || null,
    created_at: nowIso,
  });
  if (msgErr) throw msgErr;

  const isRespondentDifferent =
    senderEmail.toLowerCase().trim() !== thread.created_by_email.toLowerCase().trim();

  const updatePatch: Record<string, any> = {
    last_message_preview: cleanBody.slice(0, 140),
    last_message_at: nowIso,
  };

  if (!thread.first_response_at && isRespondentDifferent) {
    updatePatch.first_response_at = nowIso;
  }

  if (nextStatus) {
    updatePatch.status = nextStatus;
    if (isThreadClosed(nextStatus)) {
      updatePatch.resolved_at = nowIso;
      updatePatch.resolved_by_email = senderEmail.toLowerCase().trim();
      updatePatch.resolved_by_name = senderName || senderEmail;
    }
  }

  const { error: updErr } = await supabase
    .from('erp_inbox_threads')
    .update(updatePatch)
    .eq('id', thread.id);
  if (updErr) throw updErr;

  await markThreadAsRead(thread.id, senderEmail);
}

/**
 * Ejecuta una acción formal en Tarjeta de Verificación / Aprobación:
 * - APPROVE: exige PIN interno vía verifySecurityPin, actualiza el documento real en Supabase y audita.
 * - REQUEST_FIX: solicita corrección con motivo obligatorio.
 * - REJECT: rechaza con motivo auditable.
 */
export async function executeApprovalDecision(params: {
  thread: InboxThreadRecord;
  decision: 'APPROVE' | 'REQUEST_FIX' | 'REJECT';
  pin?: string;
  comment: string;
  actorEmail: string;
  actorName: string;
  actorRole?: string | null;
}): Promise<{ authorizedByName: string }> {
  const { thread, decision, pin, comment, actorEmail, actorName, actorRole } = params;
  const nowIso = new Date().toISOString();

  if (decision === 'APPROVE') {
    const pinResult = await verifySecurityPin(pin || '', actorEmail);
    if (!pinResult.valid) {
      throw new Error('PIN de seguridad inválido. Verifica tu PIN personal o de Gerencia.');
    }

    const signerName = pinResult.authorizedByName || actorName || actorEmail;
    const signerEmail = pinResult.authorizedByEmail || actorEmail;

    // Aplicar efecto real sobre el documento vinculado
    await applyApprovedEntitySideEffects({
      thread,
      authorizedByName: signerName,
      authorizedByEmail: signerEmail,
      approvedAt: nowIso,
    });

    const msgBody = `✅ APROBADO CON PIN por ${signerName}${comment.trim() ? ` — Nota: ${comment.trim()}` : ''}`;

    await supabase.from('erp_inbox_messages').insert({
      thread_id: thread.id,
      tenant_id: thread.tenant_id || 'tenant-principal',
      sender_email: signerEmail.toLowerCase().trim(),
      sender_name: signerName,
      sender_role: actorRole || null,
      message_type: 'APPROVAL_ACTION',
      body: msgBody,
      action_code: 'APPROVED_PIN',
      created_at: nowIso,
    });

    await supabase
      .from('erp_inbox_threads')
      .update({
        status: 'APROBADO',
        pin_verified: true,
        first_response_at: thread.first_response_at || nowIso,
        resolved_at: nowIso,
        resolved_by_email: signerEmail.toLowerCase().trim(),
        resolved_by_name: signerName,
        last_message_preview: msgBody.slice(0, 140),
        last_message_at: nowIso,
      })
      .eq('id', thread.id);

    await logAuditEvent({
      module: thread.entity_type === 'CXP_PAGO' || thread.entity_type === 'QUEDAN' ? 'FINANZAS' : 'GERENCIA',
      action: `INBOX_APROBADO_${thread.entity_type}`,
      entity: thread.entity_label,
      summary: `Aprobado con PIN (${pinResult.source}) por ${signerName}: ${thread.subject}`,
      userEmail: signerEmail,
      severity: 'INFO',
      metadata: { threadId: thread.id, entityId: thread.entity_id, payload: thread.summary_payload },
    }).catch(() => {});

    await markThreadAsRead(thread.id, actorEmail);
    return { authorizedByName: signerName };
  }

  // REQUEST_FIX o REJECT requieren comentario obligatorio
  const cleanComment = comment.trim();
  if (!cleanComment) {
    throw new Error(
      decision === 'REQUEST_FIX'
        ? 'Escribe qué corrección se necesita antes de devolver la solicitud.'
        : 'Escribe el motivo del rechazo para dejar rastro auditable.'
    );
  }

  const nextStatus: InboxThreadStatus =
    decision === 'REQUEST_FIX' ? 'CORRECCION_SOLICITADA' : 'RECHAZADO';
  const prefix = decision === 'REQUEST_FIX' ? '↩️ CORRECCIÓN SOLICITADA' : '❌ RECHAZADO';
  const msgBody = `${prefix} por ${actorName}: ${cleanComment}`;

  await postInboxReply({
    thread,
    senderEmail: actorEmail,
    senderName: actorName,
    senderRole: actorRole,
    body: msgBody,
    nextStatus,
    messageType: 'APPROVAL_ACTION',
    actionCode: decision,
  });

  await logAuditEvent({
    module: thread.entity_type === 'CXP_PAGO' || thread.entity_type === 'QUEDAN' ? 'FINANZAS' : 'GERENCIA',
    action: `INBOX_${decision}_${thread.entity_type}`,
    entity: thread.entity_label,
    summary: `${prefix} por ${actorName}: ${cleanComment}`,
    userEmail: actorEmail,
    severity: decision === 'REJECT' ? 'WARNING' : 'INFO',
    metadata: { threadId: thread.id, entityId: thread.entity_id },
  }).catch(() => {});

  return { authorizedByName: actorName };
}

/**
 * Actualiza automáticamente el documento real del ERP cuando se aprueba con PIN desde Mi Buzón.
 */
async function applyApprovedEntitySideEffects(params: {
  thread: InboxThreadRecord;
  authorizedByName: string;
  authorizedByEmail: string;
  approvedAt: string;
}) {
  const { thread, authorizedByName, authorizedByEmail, approvedAt } = params;
  const payload = thread.summary_payload || {};

  // 1. Pago CXP / Factura de Proveedor -> activar autorización en system_config('cxp_payment_authorizations')
  if (thread.entity_type === 'CXP_PAGO') {
    const { data: cfg } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', 'cxp_payment_authorizations')
      .maybeSingle();

    const currentMap = (cfg?.value && typeof cfg.value === 'object' ? { ...(cfg.value as any) } : {}) as Record<string, any>;
    const idsToAuthorize: string[] = Array.isArray(payload.purchaseIds) && payload.purchaseIds.length > 0
      ? payload.purchaseIds.map(String)
      : [String(thread.entity_id)];

    idsToAuthorize.forEach((pid) => {
      currentMap[pid] = {
        authorized: true,
        authorizedAt: approvedAt,
        authorizedBy: `${authorizedByName} (${authorizedByEmail})`,
        viaInboxThreadId: thread.id,
      };
    });

    await supabase
      .from('system_config')
      .upsert({ key: 'cxp_payment_authorizations', value: currentMap }, { onConflict: 'key' });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('nexway:bms-sync'));
    }
    return;
  }

  // 2. Aumento de Límite de Crédito de Cliente -> actualizar customers.credit_limit
  const requestedLimitVal = Number(payload.requestedLimit ?? payload.requestedCreditLimit ?? 0);
  if (thread.entity_type === 'CREDITO_CLIENTE' && requestedLimitVal > 0) {
    await supabase
      .from('customers')
      .update({
        is_authorized_credit: true,
        credit_limit: requestedLimitVal,
      })
      .eq('id', thread.entity_id);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('nexway:bms-sync'));
    }
    return;
  }

  // 3. Nota de Crédito / Invalidación DTE -> guardar visto bueno autorizado en system_config
  if (thread.entity_type === 'NOTA_CREDITO_DTE') {
    const { data: cfg } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', 'dte_credit_note_approvals')
      .maybeSingle();
    const map = (cfg?.value && typeof cfg.value === 'object' ? { ...(cfg.value as any) } : {}) as Record<string, any>;
    map[String(thread.entity_id)] = {
      approved: true,
      approvedBy: authorizedByName,
      approvedAt,
      threadId: thread.id,
    };
    await supabase
      .from('system_config')
      .upsert({ key: 'dte_credit_note_approvals', value: map }, { onConflict: 'key' });
  }
}
