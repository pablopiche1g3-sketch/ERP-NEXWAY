import { supabase } from '@/supabase/client';

export const USER_ERROR_REPORTS_CONFIG_KEY = 'erp_user_error_reports';

export type ErrorReportType = 'error' | 'improvement' | 'question';
export type ErrorReportPriority = 'ALTA' | 'MEDIA' | 'BAJA';
export type ErrorReportStatus = 'pendiente' | 'en_revision' | 'resuelto' | 'descartado';

export interface CapturedTargetElement {
  tag: string;
  text: string;
  section: string;
  selector: string;
}

export interface UserErrorReportRecord {
  id: string;
  type: ErrorReportType;
  priority: ErrorReportPriority;
  status: ErrorReportStatus;
  moduleName: string;
  route: string;
  viewport: string;
  userEmail: string;
  userRole: string;
  targetElement?: CapturedTargetElement | null;
  description: string;
  technicalErrors: string[];
  resolutionNote?: string;
  createdAt: string;
  updatedAt?: string;
}

export async function loadUserErrorReports(): Promise<UserErrorReportRecord[]> {
  try {
    const { data, error } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', USER_ERROR_REPORTS_CONFIG_KEY)
      .maybeSingle();
    if (error || !Array.isArray(data?.value)) return [];
    return (data.value as UserErrorReportRecord[]).filter((r) => r && r.id);
  } catch {
    return [];
  }
}

export async function saveUserErrorReports(
  list: UserErrorReportRecord[]
): Promise<{ ok: boolean; error?: string }> {
  const trimmed = list.slice(0, 200);
  // Regla AGENTS.md: upsert únicamente con { key, value } (sin updated_at)
  const { error } = await supabase
    .from('system_config')
    .upsert({ key: USER_ERROR_REPORTS_CONFIG_KEY, value: trimmed }, { onConflict: 'key' });
  if (error) {
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function appendUserErrorReport(
  report: UserErrorReportRecord
): Promise<{ ok: boolean; error?: string }> {
  const existing = await loadUserErrorReports();
  return saveUserErrorReports([report, ...existing]);
}

export async function updateUserErrorReportStatus(
  id: string,
  status: ErrorReportStatus,
  resolutionNote?: string
): Promise<{ ok: boolean; list: UserErrorReportRecord[]; error?: string }> {
  const existing = await loadUserErrorReports();
  const nowIso = new Date().toISOString();
  const next = existing.map((item) =>
    item.id === id
      ? {
          ...item,
          status,
          resolutionNote: resolutionNote !== undefined ? resolutionNote : item.resolutionNote,
          updatedAt: nowIso,
        }
      : item
  );
  const res = await saveUserErrorReports(next);
  return { ok: res.ok, list: next, error: res.error };
}

export async function deleteUserErrorReport(
  id: string
): Promise<{ ok: boolean; list: UserErrorReportRecord[]; error?: string }> {
  const existing = await loadUserErrorReports();
  const next = existing.filter((item) => item.id !== id);
  const res = await saveUserErrorReports(next);
  return { ok: res.ok, list: next, error: res.error };
}

export function formatErrorReportForPrompt(r: UserErrorReportRecord): string {
  const typeLabel =
    r.type === 'error' ? 'Error / Bug' : r.type === 'improvement' ? 'Mejora Visual / UX' : 'Consulta / Duda';
  const lines = [
    `[${r.priority} · ${typeLabel}] ${r.moduleName} (${r.route} · ${r.viewport} · ID: ${r.id})`,
    `Reportó: ${r.userEmail} (${r.userRole})`,
  ];
  if (r.targetElement) {
    lines.push(
      `Elemento señalado: <${r.targetElement.tag}> "${r.targetElement.text}"${
        r.targetElement.section ? ` en "${r.targetElement.section}"` : ''
      }`
    );
  }
  lines.push(`Detalle: ${r.description}`);
  if (r.technicalErrors && r.technicalErrors.length > 0) {
    lines.push(`Errores técnicos capturados: ${r.technicalErrors.join(' | ')}`);
  }
  return lines.join('\n');
}
