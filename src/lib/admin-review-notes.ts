import { supabase } from '@/supabase/client';

export const ADMIN_REVIEW_NOTEPAD_KEY = 'erp_admin_review_notepad';

export type ReviewNoteCategory = 'bug' | 'mejora_ui' | 'nueva_funcion' | 'duda';
export type ReviewNotePriority = 'alta' | 'media' | 'baja';
export type ReviewNoteStatus = 'pendiente' | 'en_plan' | 'completado' | 'descartado';

export interface AdminReviewNote {
  id: string;
  createdAt: string;
  updatedAt: string;
  authorEmail: string;
  route: string;
  moduleLabel: string;
  deviceInfo: string;
  category: ReviewNoteCategory;
  priority: ReviewNotePriority;
  status: ReviewNoteStatus;
  note: string;
  resolutionNote?: string;
}

const ROUTE_LABELS: Array<{ prefix: string; label: string }> = [
  { prefix: '/billing', label: 'Facturación y POS' },
  { prefix: '/logistica', label: 'Logística e Inventario' },
  { prefix: '/compras', label: 'Compras y Proveedores' },
  { prefix: '/directorio', label: 'Directorio (Clientes / Proveedores)' },
  { prefix: '/finanzas', label: 'Finanzas, CXC y CXP' },
  { prefix: '/management', label: 'Gerencia y Análisis Profundo' },
  { prefix: '/crm', label: 'CRM Comercial' },
  { prefix: '/accounting', label: 'Contabilidad y Reportes' },
  { prefix: '/institutional', label: 'Módulo Institucional' },
  { prefix: '/inventory', label: 'Inventario' },
  { prefix: '/customers', label: 'Clientes' },
  { prefix: '/suppliers', label: 'Proveedores' },
  { prefix: '/purchases', label: 'Compras' },
  { prefix: '/quedan', label: 'Gestión de Quedan' },
  { prefix: '/documents', label: 'Centro Documental' },
];

export function resolveModuleLabel(pathname: string | null | undefined): string {
  const clean = (pathname || '/').trim() || '/';
  if (clean === '/') return 'Dashboard Principal';
  const match = ROUTE_LABELS.find((item) => clean.startsWith(item.prefix));
  if (match) return match.label;
  return clean.replace(/^\//, '').toUpperCase();
}

export function detectDeviceLabel(): string {
  if (typeof window === 'undefined') return 'Desconocido';
  const w = window.innerWidth;
  const h = window.innerHeight;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isIpad =
    /iPad/i.test(ua) ||
    (/Macintosh/i.test(ua) && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1);
  if (isIpad) return `iPad (${w}×${h})`;
  if (/iPhone|Android.*Mobile/i.test(ua) || w < 640) return `Móvil (${w}×${h})`;
  if (/Android|Tablet/i.test(ua) || (w >= 640 && w <= 1024)) return `Tablet (${w}×${h})`;
  return `Desktop (${w}×${h})`;
}

function normalizeNotesPayload(raw: any): AdminReviewNote[] {
  const arr = Array.isArray(raw) ? raw : Array.isArray(raw?.notes) ? raw.notes : [];
  return arr
    .filter((item: any) => item && typeof item === 'object' && typeof item.note === 'string')
    .map((item: any) => ({
      id: String(item.id || `note-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`),
      createdAt: String(item.createdAt || new Date().toISOString()),
      updatedAt: String(item.updatedAt || item.createdAt || new Date().toISOString()),
      authorEmail: String(item.authorEmail || 'admin'),
      route: String(item.route || '/'),
      moduleLabel: String(item.moduleLabel || resolveModuleLabel(item.route)),
      deviceInfo: String(item.deviceInfo || 'Desktop'),
      category: (['bug', 'mejora_ui', 'nueva_funcion', 'duda'].includes(item.category)
        ? item.category
        : 'mejora_ui') as ReviewNoteCategory,
      priority: (['alta', 'media', 'baja'].includes(item.priority)
        ? item.priority
        : 'media') as ReviewNotePriority,
      status: (['pendiente', 'en_plan', 'completado', 'descartado'].includes(item.status)
        ? item.status
        : 'pendiente') as ReviewNoteStatus,
      note: String(item.note),
      resolutionNote: item.resolutionNote ? String(item.resolutionNote) : undefined,
    }))
    .sort((a: AdminReviewNote, b: AdminReviewNote) =>
      b.createdAt.localeCompare(a.createdAt)
    );
}

export async function loadAdminReviewNotes(): Promise<AdminReviewNote[]> {
  const { data, error } = await supabase
    .from('system_config')
    .select('value')
    .eq('key', ADMIN_REVIEW_NOTEPAD_KEY)
    .maybeSingle();

  if (error) {
    throw error;
  }
  return normalizeNotesPayload(data?.value);
}

async function saveAdminReviewNotes(notes: AdminReviewNote[]): Promise<AdminReviewNote[]> {
  const sorted = [...notes].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const payload = {
    version: 1,
    lastUpdatedAt: new Date().toISOString(),
    notes: sorted,
  };

  const { error } = await supabase
    .from('system_config')
    .upsert(
      { key: ADMIN_REVIEW_NOTEPAD_KEY, value: payload },
      { onConflict: 'key' }
    );

  if (error) {
    throw error;
  }
  return sorted;
}

export async function addAdminReviewNote(input: {
  authorEmail: string;
  route: string;
  category: ReviewNoteCategory;
  priority: ReviewNotePriority;
  note: string;
}): Promise<AdminReviewNote[]> {
  const current = await loadAdminReviewNotes();
  const now = new Date().toISOString();
  const newNote: AdminReviewNote = {
    id: `REV-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
    createdAt: now,
    updatedAt: now,
    authorEmail: input.authorEmail || 'admin',
    route: input.route || '/',
    moduleLabel: resolveModuleLabel(input.route),
    deviceInfo: detectDeviceLabel(),
    category: input.category,
    priority: input.priority,
    status: 'pendiente',
    note: input.note.trim(),
  };

  return saveAdminReviewNotes([newNote, ...current]);
}

export async function updateAdminReviewNote(
  id: string,
  patch: Partial<Pick<AdminReviewNote, 'note' | 'category' | 'priority' | 'status' | 'resolutionNote'>>
): Promise<AdminReviewNote[]> {
  const current = await loadAdminReviewNotes();
  const now = new Date().toISOString();
  const next = current.map((item) =>
    item.id === id
      ? {
          ...item,
          ...patch,
          updatedAt: now,
        }
      : item
  );
  return saveAdminReviewNotes(next);
}

export async function deleteAdminReviewNote(id: string): Promise<AdminReviewNote[]> {
  const current = await loadAdminReviewNotes();
  const next = current.filter((item) => item.id !== id);
  return saveAdminReviewNotes(next);
}

const CATEGORY_TEXT: Record<ReviewNoteCategory, string> = {
  bug: 'Error / Bug',
  mejora_ui: 'Mejora Visual / UX',
  nueva_funcion: 'Nueva Función',
  duda: 'Consulta / Duda',
};

const PRIORITY_TEXT: Record<ReviewNotePriority, string> = {
  alta: 'ALTA',
  media: 'MEDIA',
  baja: 'BAJA',
};

export function formatNotesForAgent(notes: AdminReviewNote[]): string {
  const pending = notes.filter((n) => n.status === 'pendiente' || n.status === 'en_plan');
  if (pending.length === 0) {
    return 'No hay observaciones pendientes en el Bloc de Revisión del Administrador.';
  }

  const lines: string[] = [
    'Revisa estas observaciones del Bloc de Revisión del ERP y créame un PLAN para validar antes de modificar cualquier archivo:',
    '',
  ];

  pending.forEach((n, idx) => {
    const dt = new Date(n.createdAt).toLocaleString('es-SV', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
    lines.push(
      `${idx + 1}. [${PRIORITY_TEXT[n.priority]} · ${CATEGORY_TEXT[n.category]}] **${n.moduleLabel}** (\`${n.route}\` · ${n.deviceInfo} · ${dt} · ID: ${n.id})`
    );
    lines.push(`   ${n.note}`);
    lines.push('');
  });

  return lines.join('\n').trim();
}
