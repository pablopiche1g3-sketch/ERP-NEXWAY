import { supabase } from '@/supabase/client';

export const OPERATIONAL_REMINDERS_KEY = 'erp_operational_reminders';
export const REMINDERS_UPDATED_EVENT = 'nexway:reminders-updated';

export type ReminderKind = 'ENTREGA' | 'PEDIDO' | 'COBRO' | 'GENERAL';
export type ReminderPriority = 'URGENTE' | 'ALTA' | 'NORMAL';
export type ReminderTargetRole =
  | 'TODOS'
  | 'PROPIO'
  | 'admin'
  | 'bodeguero'
  | 'cajero'
  | 'motociclista'
  | 'vendedor';

export interface OperationalReminder {
  id: string;
  title: string;
  notes?: string;
  kind: ReminderKind;
  priority: ReminderPriority;
  dueDate: string; // YYYY-MM-DD
  dueTime?: string; // HH:mm
  targetRole: ReminderTargetRole;
  createdBy: string;
  status: 'pending' | 'completed';
  actionPath?: string;
  createdAt: string;
  completedAt?: string;
}

export function getLocalTodayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function getLocalTomorrowIso(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function isReminderVisibleForUser(
  rem: OperationalReminder,
  userEmail: string,
  userRole: string,
  isAdmin: boolean
): boolean {
  const emailNorm = String(userEmail || '').trim().toLowerCase();
  const creatorNorm = String(rem.createdBy || '').trim().toLowerCase();
  const roleNorm = String(userRole || '').trim().toLowerCase();

  if (rem.targetRole === 'TODOS') return true;
  if (rem.targetRole === 'PROPIO') {
    return !creatorNorm || creatorNorm === emailNorm;
  }
  if (isAdmin) return true;
  if (creatorNorm && creatorNorm === emailNorm) return true;

  if (rem.targetRole === 'admin') {
    return isAdmin || ['admin', 'administrador', 'gerencia', 'encargado', 'supervisor'].includes(roleNorm);
  }
  return rem.targetRole.toLowerCase() === roleNorm;
}

export async function loadOperationalReminders(): Promise<OperationalReminder[]> {
  try {
    const { data, error } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', OPERATIONAL_REMINDERS_KEY)
      .maybeSingle();

    if (!error && Array.isArray(data?.value)) {
      return data.value as OperationalReminder[];
    }

    // Fallback suave: si aún no existe la clave, importar pendientes de agenda_tasks si hubiera
    const legacy = await supabase
      .from('agenda_tasks')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(40);

    if (!legacy.error && Array.isArray(legacy.data) && legacy.data.length > 0) {
      const migrated: OperationalReminder[] = legacy.data.map((t: any) => ({
        id: String(t.id || `rem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`),
        title: String(t.title || 'Recordatorio'),
        notes: t.description ? String(t.description) : undefined,
        kind: 'GENERAL',
        priority: 'ALTA',
        dueDate: String(t.due_date || getLocalTodayIso()).slice(0, 10),
        targetRole: 'TODOS',
        createdBy: 'Sistema',
        status: t.status === 'completed' ? 'completed' : 'pending',
        createdAt: String(t.created_at || new Date().toISOString()),
      }));
      return migrated;
    }

    return [];
  } catch {
    return [];
  }
}

export async function persistOperationalReminders(
  list: OperationalReminder[]
): Promise<OperationalReminder[]> {
  const trimmed = list.slice(0, 150);
  const { error } = await supabase
    .from('system_config')
    .upsert({ key: OPERATIONAL_REMINDERS_KEY, value: trimmed }, { onConflict: 'key' });
  if (error) throw error;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(REMINDERS_UPDATED_EVENT));
  }
  return trimmed;
}

export function inferActionPathForReminderKind(kind: ReminderKind): string {
  switch (kind) {
    case 'ENTREGA':
      return '/logistica?tab=traslados';
    case 'PEDIDO':
      return '/compras?tab=ordenes';
    case 'COBRO':
      return '/finanzas?tab=cxc';
    default:
      return '/';
  }
}
