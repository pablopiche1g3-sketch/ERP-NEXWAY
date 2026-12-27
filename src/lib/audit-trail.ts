import { supabase } from '@/supabase/client';

export type AuditModule =
  | 'FACTURACION'
  | 'FINANZAS'
  | 'COMPRAS'
  | 'LOGISTICA'
  | 'INVENTARIO'
  | 'CRM'
  | 'GERENCIA'
  | 'CONTABILIDAD'
  | 'INSTITUCIONAL';

export type AuditSeverity = 'INFO' | 'WARNING' | 'CRITICAL';

export interface ErpAuditEvent {
  id: string;
  timestamp: string;
  module: AuditModule;
  action: string;
  entity: string;
  summary: string;
  userEmail: string;
  severity: AuditSeverity;
  branchId?: string | null;
  branchName?: string | null;
  warehouseId?: string | null;
  warehouseName?: string | null;
  metadata?: Record<string, any>;
}

const LEGACY_AUDIT_CONFIG_KEY = 'erp_audit_trail';
const AUDIT_LOCAL_KEY = 'nexway_erp_audit_trail';
const MAX_RETURNED_EVENTS = 600;

function inferModuleFromEntityType(entityType?: string | null): AuditModule {
  const t = String(entityType || '').toUpperCase();
  if (t.includes('USER') || t.includes('BACKUP') || t.includes('APPROVAL')) return 'GERENCIA';
  if (t.includes('PERIOD') || t.includes('JOURNAL') || t.includes('ACCOUNT')) return 'CONTABILIDAD';
  if (t.includes('QUOTE') || t.includes('PROMO') || t.includes('CRM')) return 'CRM';
  if (t.includes('STOCK') || t.includes('KARDEX') || t.includes('INVENT')) return 'INVENTARIO';
  if (t.includes('PURCH') || t.includes('PO')) return 'COMPRAS';
  if (t.includes('SALE') || t.includes('BILL') || t.includes('POS')) return 'FACTURACION';
  if (t.includes('CXC') || t.includes('CXP') || t.includes('FINAN') || t.includes('REMIT')) return 'FINANZAS';
  if (t.includes('INST')) return 'INSTITUCIONAL';
  return 'GERENCIA';
}

function mapAuditLogRowToEvent(row: any): ErpAuditEvent {
  const payload = row?.despues && typeof row.despues === 'object' ? row.despues : {};
  const moduleVal = (payload.module as AuditModule) || inferModuleFromEntityType(row?.entity_type);
  const severityVal: AuditSeverity =
    payload.severity === 'CRITICAL' || payload.severity === 'WARNING' || payload.severity === 'INFO'
      ? payload.severity
      : String(row?.action || '').includes('DELETE') ||
        String(row?.action || '').includes('REAPERTURA') ||
        String(row?.action || '').includes('ROLE')
      ? 'CRITICAL'
      : 'INFO';

  const summary =
    payload.summary ||
    row?.motivo ||
    `${row?.action || 'EVENTO'} sobre ${row?.entity_type || 'entidad'} (${row?.entity_id || '—'})`;

  return {
    id: String(row?.id || `AUD-${Date.now()}`),
    timestamp: row?.created_at || new Date().toISOString(),
    module: moduleVal,
    action: String(row?.action || 'EVENTO'),
    entity: String(payload.entity || row?.entity_id || row?.entity_type || 'Sistema'),
    summary: String(summary),
    userEmail: String(payload.userEmail || row?.aprobado_por || row?.usuario_id || 'Sistema'),
    severity: severityVal,
    branchId: payload.branchId || null,
    branchName: payload.branchName || null,
    warehouseId: payload.warehouseId || null,
    warehouseName: payload.warehouseName || null,
    metadata: {
      ...(payload.metadata && typeof payload.metadata === 'object' ? payload.metadata : {}),
      ...(row?.motivo ? { reason: row.motivo } : {}),
      ...(row?.aprobado_por ? { authorizedBy: row.aprobado_por } : {}),
      immutable: true,
    },
  };
}

/**
 * Carga la bitácora oficial desde la tabla inmutable `public.audit_logs`
 * (sin UPDATE/DELETE), fusionando solo en lectura registros históricos heredados.
 */
export async function loadAuditTrail(): Promise<ErpAuditEvent[]> {
  const map = new Map<string, ErpAuditEvent>();

  try {
    const [immutableRes, legacyRes] = await Promise.all([
      supabase
        .from('audit_logs')
        .select('id, created_at, entity_type, entity_id, action, antes, despues, motivo, usuario_id, aprobado_por')
        .order('created_at', { ascending: false })
        .limit(500),
      supabase
        .from('system_config')
        .select('value')
        .eq('key', LEGACY_AUDIT_CONFIG_KEY)
        .maybeSingle(),
    ]);

    if (Array.isArray(immutableRes.data)) {
      for (const row of immutableRes.data) {
        const ev = mapAuditLogRowToEvent(row);
        map.set(ev.id, ev);
      }
    }

    if (Array.isArray(legacyRes.data?.value)) {
      for (const ev of legacyRes.data.value as ErpAuditEvent[]) {
        if (ev?.id && !map.has(ev.id)) {
          map.set(ev.id, ev);
        }
      }
    }
  } catch (e) {
    console.warn('Error cargando bitácora inmutable de auditoría:', e);
  }

  if (map.size === 0 && typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(AUDIT_LOCAL_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          parsed.forEach((ev: ErpAuditEvent) => {
            if (ev?.id) map.set(ev.id, ev);
          });
        }
      }
    } catch {
      // ignore
    }
  }

  return Array.from(map.values())
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, MAX_RETURNED_EVENTS);
}

/**
 * Registra un evento en la tabla inmutable `public.audit_logs` (solo INSERT).
 * Nunca sobrescribe `system_config('erp_audit_trail')`.
 */
export async function logAuditEvent(input: {
  module: AuditModule;
  action: string;
  entity: string;
  summary: string;
  userEmail?: string;
  severity?: AuditSeverity;
  branchId?: string | null;
  branchName?: string | null;
  warehouseId?: string | null;
  warehouseName?: string | null;
  metadata?: Record<string, any>;
}): Promise<ErpAuditEvent> {
  const entry: ErpAuditEvent = {
    id: `AUD-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    timestamp: new Date().toISOString(),
    module: input.module,
    action: input.action,
    entity: input.entity,
    summary: input.summary,
    userEmail: input.userEmail || 'Sistema',
    severity: input.severity || 'INFO',
    branchId: input.branchId || null,
    branchName: input.branchName || null,
    warehouseId: input.warehouseId || null,
    warehouseName: input.warehouseName || null,
    metadata: input.metadata,
  };

  try {
    const { data: sessionRes } = await supabase.auth.getUser().catch(() => ({ data: { user: null } }));
    const authUserId = sessionRes?.user?.id || null;
    const tenantId =
      (typeof window !== 'undefined' && localStorage.getItem('nexway_tenant')) || 'tenant-principal';

    await supabase.from('audit_logs').insert({
      tenant_id: tenantId,
      entity_type: input.module.toLowerCase(),
      entity_id: input.entity,
      action: input.action,
      antes: null,
      despues: {
        module: entry.module,
        entity: entry.entity,
        summary: entry.summary,
        userEmail: entry.userEmail,
        severity: entry.severity,
        branchId: entry.branchId,
        branchName: entry.branchName,
        warehouseId: entry.warehouseId,
        warehouseName: entry.warehouseName,
        metadata: entry.metadata || null,
      },
      motivo: String(input.metadata?.reason || input.summary).slice(0, 500),
      usuario_id: authUserId,
      aprobado_por: String(input.metadata?.authorizedBy || entry.userEmail),
    });
  } catch (e) {
    console.warn('No se pudo insertar evento en audit_logs:', e);
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem(AUDIT_LOCAL_KEY);
        const prev = raw ? (JSON.parse(raw) as ErpAuditEvent[]) : [];
        localStorage.setItem(AUDIT_LOCAL_KEY, JSON.stringify([entry, ...prev].slice(0, 200)));
      } catch {
        // ignore
      }
    }
  }

  return entry;
}
