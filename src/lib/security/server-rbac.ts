import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import {
  HTTP_ONLY_SESSION_COOKIE,
  createSupabaseServiceClient,
  verifyHttpOnlySessionToken,
} from '@/supabase/server';
import { isAdminEmail } from '@/lib/admin-emails';

export type CanonicalServerRole =
  | 'ADMIN'
  | 'ENCARGADO'
  | 'CAJERO'
  | 'BODEGUERO'
  | 'ATENCION_CLIENTE'
  | 'OPERATIVO';

export interface ServerAuthContext {
  userId: string;
  email: string;
  rawRole: string;
  canonicalRole: CanonicalServerRole;
  isAdmin: boolean;
  isSupervisorOrAdmin: boolean;
  permissions: {
    modules?: string[];
    tabs?: string[];
    status?: string;
    [key: string]: any;
  };
}

export function normalizeServerRole(rawRole?: string | null, email?: string | null): CanonicalServerRole {
  if (email && isAdminEmail(email.toLowerCase().trim())) {
    return 'ADMIN';
  }
  const r = String(rawRole || '').toLowerCase().trim();
  if (['admin', 'administrador', 'gerencia', 'gerente', 'superadmin', 'super_admin'].includes(r)) {
    return 'ADMIN';
  }
  if (['encargado', 'supervisor'].includes(r)) {
    return 'ENCARGADO';
  }
  if (r === 'cajero') {
    return 'CAJERO';
  }
  if (['bodeguero', 'motociclista'].includes(r)) {
    return 'BODEGUERO';
  }
  if (['atencion_cliente', 'vendedor'].includes(r)) {
    return 'ATENCION_CLIENTE';
  }
  return 'OPERATIVO';
}

const SERVER_ROLE_MODULES: Record<CanonicalServerRole, string[]> = {
  ADMIN: ['billing', 'accounting', 'crm', 'management', 'finanzas', 'directorio', 'logistica', 'compras', 'institutional'],
  ENCARGADO: ['billing', 'accounting', 'crm', 'management', 'finanzas', 'directorio', 'logistica', 'compras', 'institutional'],
  CAJERO: ['billing', 'compras', 'directorio', 'management'],
  BODEGUERO: ['logistica', 'compras', 'management'],
  ATENCION_CLIENTE: ['billing', 'crm', 'compras', 'directorio', 'management'],
  OPERATIVO: ['crm', 'directorio', 'logistica', 'compras', 'management'],
};

const MODULE_ALIAS: Record<string, string> = {
  purchases: 'compras',
  orders: 'compras',
  inventory: 'logistica',
  transfers: 'logistica',
  customers: 'directorio',
  suppliers: 'directorio',
  quedan: 'finanzas',
  quotations: 'billing',
  documents: 'management',
};

export function canAccessModuleOnServer(
  ctx: Pick<ServerAuthContext, 'canonicalRole' | 'isAdmin' | 'permissions'>,
  moduleId: string
): boolean {
  if (ctx.isAdmin || ctx.canonicalRole === 'ADMIN' || ctx.canonicalRole === 'ENCARGADO') {
    return true;
  }
  const cleanMod = MODULE_ALIAS[moduleId.toLowerCase().trim()] || moduleId.toLowerCase().trim();
  const customMods = ctx.permissions?.modules;
  if (Array.isArray(customMods) && customMods.length > 0) {
    const normalized = customMods.map((m) => MODULE_ALIAS[String(m || '').toLowerCase()] || String(m || '').toLowerCase());
    return normalized.includes(cleanMod);
  }
  return (SERVER_ROLE_MODULES[ctx.canonicalRole] || []).includes(cleanMod);
}

/**
 * Autentica al usuario en el servidor (API Routes / Server Actions) validando:
 * 1) Bearer JWT contra Supabase Auth (si fue enviado en header Authorization), o
 * 2) Cookies SSR (@supabase/ssr) + cookie HttpOnly firmada en servidor.
 * Nunca confía en roles enviados por el navegador: lee siempre public.profiles con service_role.
 */
export async function resolveServerAuth(
  req: NextRequest
): Promise<{ ok: true; ctx: ServerAuthContext } | { ok: false; status: number; error: string }> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
  const admin = createSupabaseServiceClient();

  if (!supabaseUrl || !supabaseAnonKey) {
    return { ok: false, status: 500, error: 'Servidor de autenticación no configurado.' };
  }

  let authUser: { id: string; email?: string } | null = null;

  // Vía 1: Authorization: Bearer <jwt>
  const authHeader = req.headers.get('authorization') || '';
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    const jwt = authHeader.slice(7).trim();
    if (jwt && admin) {
      const { data, error } = await admin.auth.getUser(jwt);
      if (!error && data?.user) {
        authUser = { id: data.user.id, email: data.user.email };
      }
    }
  }

  // Vía 2: Cookies @supabase/ssr (+ verificación de cookie HttpOnly si está presente)
  if (!authUser) {
    const ssr = createServerClient(supabaseUrl, supabaseAnonKey, {
      cookies: {
        getAll() {
          return req.cookies.getAll();
        },
        setAll() {
          // Solo lectura en verificación de API
        },
      },
    });
    const { data, error } = await ssr.auth.getUser();
    if (!error && data?.user) {
      const rawHttpCookie = req.cookies.get(HTTP_ONLY_SESSION_COOKIE)?.value;
      if (rawHttpCookie) {
        const verified = verifyHttpOnlySessionToken(rawHttpCookie);
        if (!verified || verified.uid !== data.user.id) {
          return { ok: false, status: 401, error: 'Sesión HttpOnly expirada o inválida. Inicia sesión nuevamente.' };
        }
      }
      authUser = { id: data.user.id, email: data.user.email };
    }
  }

  if (!authUser) {
    return { ok: false, status: 401, error: 'No autenticado. Inicia sesión para continuar.' };
  }

  const email = (authUser.email || '').toLowerCase().trim();
  let rawRole = isAdminEmail(email) ? 'admin' : 'pedidos';
  let permissions: Record<string, any> = {};

  if (admin) {
    const { data: profile } = await admin
      .from('profiles')
      .select('role, permissions')
      .eq('id', authUser.id)
      .maybeSingle();

    if (profile) {
      rawRole = isAdminEmail(email) ? 'admin' : String(profile.role || 'pedidos').toLowerCase();
      permissions =
        profile.permissions && typeof profile.permissions === 'object' ? profile.permissions : {};
    }
  }

  const statusUpper = String(permissions.status || 'ACTIVO').toUpperCase();
  if (statusUpper === 'INACTIVO' || statusUpper === 'SUSPENDED') {
    return { ok: false, status: 403, error: 'Tu cuenta se encuentra desactivada.' };
  }

  const canonicalRole = normalizeServerRole(rawRole, email);
  const isAdmin = canonicalRole === 'ADMIN';
  const isSupervisorOrAdmin = isAdmin || canonicalRole === 'ENCARGADO';

  return {
    ok: true,
    ctx: {
      userId: authUser.id,
      email,
      rawRole,
      canonicalRole,
      isAdmin,
      isSupervisorOrAdmin,
      permissions,
    },
  };
}

export async function requireServerAuth(
  req: NextRequest
): Promise<{ ok: true; ctx: ServerAuthContext } | { ok: false; response: NextResponse }> {
  const res = await resolveServerAuth(req);
  if (!res.ok) {
    return {
      ok: false,
      response: NextResponse.json({ ok: false, error: res.error }, { status: res.status }),
    };
  }
  return { ok: true, ctx: res.ctx };
}

export async function requireServerRole(
  req: NextRequest,
  allowedRoles: CanonicalServerRole[]
): Promise<{ ok: true; ctx: ServerAuthContext } | { ok: false; response: NextResponse }> {
  const auth = await requireServerAuth(req);
  if (!auth.ok) return auth;

  if (!allowedRoles.includes(auth.ctx.canonicalRole)) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          ok: false,
          error: `Acceso denegado en servidor: se requiere rol ${allowedRoles.join(' o ')}.`,
        },
        { status: 403 }
      ),
    };
  }

  return auth;
}
