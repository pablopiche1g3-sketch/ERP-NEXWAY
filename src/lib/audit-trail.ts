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

const AUDIT_CONFIG_KEY = 'erp_audit_trail';
const AUDIT_LOCAL_KEY = 'nexway_erp_audit_trail';
const MAX_STORED_EVENTS = 1000;

export async function loadAuditTrail(): Promise<ErpAuditEvent[]> {
  let localEvents: ErpAuditEvent[] = [];
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(AUDIT_LOCAL_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) localEvents = parsed;
      }
    } catch {
      // ignore
    }
  }

  try {
    const { data } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', AUDIT_CONFIG_KEY)
      .maybeSingle();

    if (Array.isArray(data?.value)) {
      const remoteEvents = data.value as ErpAuditEvent[];
      const map = new Map<string, ErpAuditEvent>();
      for (const ev of [...remoteEvents, ...localEvents]) {
        if (ev?.id) map.set(ev.id, ev);
      }
      const merged = Array.from(map.values())
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
        .slice(0, MAX_STORED_EVENTS);
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(AUDIT_LOCAL_KEY, JSON.stringify(merged));
        } catch {
          // ignore
        }
      }
      return merged;
    }
  } catch (e) {
    console.warn('Error cargando bitácora de auditoría:', e);
  }

  return localEvents;
}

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
    const current = await loadAuditTrail();
    const updated = [entry, ...current].slice(0, MAX_STORED_EVENTS);

    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(AUDIT_LOCAL_KEY, JSON.stringify(updated));
      } catch {
        // ignore
      }
    }

    await supabase
      .from('system_config')
      .upsert({ key: AUDIT_CONFIG_KEY, value: updated }, { onConflict: 'key' });
  } catch (e) {
    console.warn('No se pudo persistir evento de auditoría:', e);
  }

  return entry;
}
