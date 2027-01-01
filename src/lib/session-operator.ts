import { supabase } from '@/supabase/client';
import { hasPermission } from '@/supabase/use-user';
import { isAdminEmail } from '@/lib/admin-emails';

const PLATFORM_OWNER_HIDDEN_EMAILS = new Set(['pablopiche1g3@gmail.com']);

/**
 * Identifica cuentas del propietario/proveedor de la plataforma ERP-NEXWAY
 * que deben poder administrar y entrar a /superadmin pero NO deben aparecer
 * como empleados en Nómina, Anticipos, Vendedores POS ni listas operativas.
 */
export function isPlatformOwnerHiddenEmail(email?: string | null): boolean {
  if (!email) return false;
  return PLATFORM_OWNER_HIDDEN_EMAILS.has(email.toLowerCase().trim());
}

/**
 * Devuelve un correo seguro para mostrar en documentos/UI (oculta el correo del propietario de la plataforma).
 */
export function sanitizeVisibleEmail(email?: string | null): string {
  const clean = String(email || '').trim();
  if (!clean || isPlatformOwnerHiddenEmail(clean)) return '';
  return clean;
}

/**
 * Devuelve la etiqueta visible del operador/cajero sin exponer correos internos del propietario.
 */
export function getSafeOperatorLabel(
  email?: string | null,
  fallbackLabel = 'Administración',
  explicitName?: string | null
): string {
  if (explicitName && explicitName.trim() && !isPlatformOwnerHiddenEmail(explicitName)) {
    return explicitName.trim();
  }
  const clean = String(email || '').trim();
  if (!clean || isPlatformOwnerHiddenEmail(clean)) return fallbackLabel;
  return clean;
}

/**
 * Resuelve nombres reales de productos para líneas de ventas/compras usando catálogo en memoria
 * y una consulta batch de respaldo a public.inventory(sku, name), evitando "Producto General" o solo códigos SKU.
 */
export async function resolveCatalogItemNames<T extends { sku?: string | null; name?: string | null; product_name?: string | null; description?: string | null }>(
  items: T[],
  localCatalog?: Array<{ sku?: string | null; name?: string | null; description?: string | null }> | null
): Promise<Map<string, string>> {
  const nameMap = new Map<string, string>();
  const isGenericName = (val?: string | null, sku?: string | null) => {
    const t = String(val || '').trim();
    if (!t) return true;
    const low = t.toLowerCase();
    if (
      low === 'producto' ||
      low === 'producto general' ||
      low === 'producto facturado' ||
      low === 'productos varios según factura' ||
      low === 'productos varios'
    ) {
      return true;
    }
    if (sku && low === String(sku).trim().toLowerCase()) return true;
    return false;
  };

  (localCatalog || []).forEach((p) => {
    const k = String(p?.sku || '').trim().toUpperCase();
    const nm = String(p?.name || p?.description || '').trim();
    if (k && nm && !isGenericName(nm, k)) {
      nameMap.set(k, nm);
    }
  });

  const missingSkus = new Set<string>();
  (items || []).forEach((it) => {
    const k = String(it?.sku || '').trim().toUpperCase();
    const candidate = it?.product_name || it?.description || it?.name;
    if (k && candidate && !isGenericName(candidate, k)) {
      if (!nameMap.has(k)) nameMap.set(k, String(candidate).trim());
    } else if (k && !nameMap.has(k)) {
      missingSkus.add(k);
    }
  });

  if (missingSkus.size > 0) {
    try {
      const skuList = Array.from(missingSkus);
      const { data } = await supabase
        .from('inventory')
        .select('sku, name')
        .in('sku', skuList);
      (data || []).forEach((row: any) => {
        const k = String(row?.sku || '').trim().toUpperCase();
        const nm = String(row?.name || '').trim();
        if (k && nm) nameMap.set(k, nm);
      });
    } catch {
      // Silencioso: conservar lo resuelto localmente
    }
  }

  return nameMap;
}

export interface SystemUserOption {
  id: string;
  full_name: string;
  name: string;
  email: string;
  role: string;
  branch_id?: string | null;
  station_id?: string | null;
  status?: string;
  permissions?: any;
}

export function filterUsersAuthorizedForModule(
  users: SystemUserOption[],
  moduleId: string
): SystemUserOption[] {
  return (users || []).filter((u) => {
    if (!u || isPlatformOwnerHiddenEmail(u.email)) return false;
    return hasPermission(u.role, moduleId, u.permissions || null);
  });
}

function formatUserDisplayName(email: string, explicitName?: string | null): string {
  if (explicitName && explicitName.trim().length > 0 && !explicitName.includes('@')) {
    return explicitName.trim();
  }
  const prefix = (email || '').split('@')[0] || 'Usuario';
  return prefix
    .replace(/[._-]+/g, ' ')
    .replace(/\b\w/g, (l) => l.toUpperCase());
}

export async function fetchSystemAppUsers(): Promise<SystemUserOption[]> {
  const userMap = new Map<string, SystemUserOption>();

  const registerUser = (raw: {
    id?: string;
    email?: string;
    full_name?: string | null;
    name?: string | null;
    role?: string | null;
    branch_id?: string | null;
    station_id?: string | null;
    status?: string | null;
    permissions?: any;
  }) => {
    if (!raw?.email) return;
    const emailLower = raw.email.toLowerCase().trim();
    if (!emailLower || emailLower === 'caja1@nexway.sv' || isPlatformOwnerHiddenEmail(emailLower)) return;

    const status = (raw.status || raw.permissions?.status || 'ACTIVO').toUpperCase();
    if (status === 'INACTIVO') return;

    const existing = userMap.get(emailLower);
    const displayName = formatUserDisplayName(
      raw.email,
      raw.full_name || raw.name || raw.permissions?.full_name || existing?.full_name
    );

    userMap.set(emailLower, {
      id: raw.id || existing?.id || `usr-${emailLower.split('@')[0]}`,
      full_name: displayName,
      name: displayName,
      email: raw.email,
      role: raw.role || existing?.role || 'vendedor',
      branch_id: raw.branch_id ?? existing?.branch_id ?? null,
      station_id: raw.station_id ?? existing?.station_id ?? null,
      status,
      permissions: raw.permissions ?? existing?.permissions ?? null,
    });
  };

  try {
    // 1. Cargar directamente desde public.profiles (200 OK para todos los roles sin disparar 403)
    const { data: profs } = await supabase.from('profiles').select('*');
    if (Array.isArray(profs)) {
      profs.forEach((p: any) => registerUser(p));
    }

    // 2. Consultar endpoint administrativo /api/users/create (GET) para Admin/Encargado/Gerencia/RRHH
    // Incluye isAdminEmail (admin-emails.ts), user_metadata.role, match por id/email y Bearer token para móvil.
    if (typeof window !== 'undefined') {
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        let authUser = sessionData?.session?.user || null;
        const accessToken = sessionData?.session?.access_token || '';
        if (!authUser) {
          const { data: userData } = await supabase.auth.getUser();
          authUser = userData?.user || null;
        }
        const meId = String(authUser?.id || '').trim();
        const meEmail = String(authUser?.email || '').toLowerCase().trim();
        const myProfile = (Array.isArray(profs) ? profs : []).find(
          (p: any) =>
            (meId && String(p?.id || '').trim() === meId) ||
            (meEmail && String(p?.email || '').toLowerCase().trim() === meEmail)
        );
        const myRole = String(
          myProfile?.role || authUser?.user_metadata?.role || authUser?.app_metadata?.role || ''
        )
          .toLowerCase()
          .trim();

        const isExplicitNonAdminRole = [
          'cajero',
          'bodeguero',
          'vendedor',
          'compras',
          'motociclista',
          'atencion_cliente',
        ].includes(myRole);

        const isElevated =
          (Boolean(meEmail) && isAdminEmail(meEmail)) ||
          [
            'admin',
            'administrador',
            'gerente',
            'gerencia',
            'encargado',
            'supervisor',
            'superadmin',
            'super_admin',
            'rrhh',
            'contador',
            'contabilidad',
          ].includes(myRole) ||
          (!isExplicitNonAdminRole && Boolean(authUser) && userMap.size === 0);

        if (isElevated) {
          const reqHeaders: Record<string, string> = {};
          if (accessToken) {
            reqHeaders['Authorization'] = `Bearer ${accessToken}`;
          }
          const res = await fetch('/api/users/create', {
            method: 'GET',
            cache: 'no-store',
            headers: reqHeaders,
          });
          if (res.ok) {
            const json = await res.json();
            if (Array.isArray(json?.users)) {
              json.users.forEach((u: any) => registerUser(u));
            }
          }
        }
      } catch {
        // Ignorar fallo de red y continuar con perfiles ya cargados
      }
    }

    // 3. Cargar desde system_config (app_users_registry y preassigned_roles)
    const { data: cfgRows } = await supabase
      .from('system_config')
      .select('key, value')
      .in('key', ['app_users_registry', 'preassigned_roles']);

    if (Array.isArray(cfgRows)) {
      const regRow = cfgRows.find((r: any) => r.key === 'app_users_registry');
      if (Array.isArray(regRow?.value)) {
        regRow.value.forEach((u: any) => registerUser(u));
      }

      const preRow = cfgRows.find((r: any) => r.key === 'preassigned_roles');
      const preVal = preRow?.value;
      if (Array.isArray(preVal)) {
        preVal.forEach((u: any) => registerUser(u));
      } else if (preVal && typeof preVal === 'object') {
        Object.entries(preVal).forEach(([em, val]: [string, any]) => {
          const parsed = typeof val === 'string' ? { role: val } : val;
          registerUser({
            id: `pre-${em.split('@')[0]}`,
            email: em,
            role: parsed?.role || 'vendedor',
            branch_id: parsed?.branch_id || null,
            station_id: parsed?.station_id || null,
          });
        });
      }
    }
  } catch (err) {
    console.error('Error al cargar usuarios del sistema:', err);
  }

  // Limpiar cualquier copia antigua de usuarios en localStorage (Regla 3: cero credenciales/perfiles en storage local)
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem('nexway_app_users');
    } catch {
      // ignore
    }
  }

  return Array.from(userMap.values());
}
