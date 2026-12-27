import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { isAdminEmail } from '@/lib/admin-emails';

const SESSION_MAX_AGE_SECONDS = 60 * 60 * 12;

const PUBLIC_PATHS = ['/login'];
const PUBLIC_API_PREFIXES = [
  '/api/auth/login',
  '/api/auth/logout',
  '/api/auth/otp',
  '/api/auth/recover',
  '/api/mail/inbound', // Webhook entrante verificado por firma Svix/Resend
];

const ROUTE_TO_MODULE: Record<string, string> = {
  '/billing': 'billing',
  '/accounting': 'accounting',
  '/logistica': 'logistica',
  '/compras': 'compras',
  '/finanzas': 'finanzas',
  '/directorio': 'directorio',
  '/purchases': 'compras',
  '/suppliers': 'directorio',
  '/quedan': 'finanzas',
  '/quotations': 'billing',
  '/transfers': 'logistica',
  '/orders': 'compras',
  '/customers': 'directorio',
  '/inventory': 'logistica',
  '/institutional': 'institutional',
  '/documents': 'management',
  '/crm': 'crm',
  '/management': 'management',
};

const ROLE_DEFAULT_MODULES: Record<string, string[]> = {
  admin: ['billing', 'accounting', 'crm', 'management', 'finanzas', 'directorio', 'logistica', 'compras', 'institutional'],
  administrador: ['billing', 'accounting', 'crm', 'management', 'finanzas', 'directorio', 'logistica', 'compras', 'institutional'],
  gerencia: ['billing', 'accounting', 'crm', 'management', 'finanzas', 'directorio', 'logistica', 'compras', 'institutional'],
  gerente: ['billing', 'accounting', 'crm', 'management', 'finanzas', 'directorio', 'logistica', 'compras', 'institutional'],
  encargado: ['billing', 'accounting', 'crm', 'management', 'finanzas', 'directorio', 'logistica', 'compras', 'institutional'],
  sub_encargado: ['crm', 'directorio', 'logistica', 'compras', 'management'],
  bodeguero: ['logistica', 'compras', 'management'],
  cajero: ['billing', 'compras', 'directorio', 'management'],
  vendedor: ['billing', 'crm', 'compras', 'directorio', 'management'],
  atencion_cliente: ['billing', 'crm', 'compras', 'directorio', 'management'],
  motociclista: ['logistica', 'compras', 'management'],
  pedidos: ['compras', 'management'],
};

function isElevatedAdmin(role: string, email: string): boolean {
  if (email && isAdminEmail(email)) return true;
  const r = role.toLowerCase().trim();
  return ['admin', 'administrador', 'gerencia', 'gerente', 'superadmin', 'super_admin'].includes(r);
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Ignorar archivos estáticos, manifest y service worker
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/favicon') ||
    pathname === '/manifest.json' ||
    pathname === '/sw.js' ||
    /\.(svg|png|jpg|jpeg|gif|webp|ico|css|js|woff2?)$/i.test(pathname)
  ) {
    return NextResponse.next();
  }

  // Permitir endpoints públicos de autenticación y webhook firmado
  if (PUBLIC_API_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    return NextResponse.next();
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const supabaseAnonKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    '';
  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.next();
  }

  const forwardedProto = (request.headers.get('x-forwarded-proto') || '').split(',')[0].trim().toLowerCase();
  const isHttps = forwardedProto === 'https' || request.nextUrl.protocol === 'https:';
  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  // Si una llamada a /api/* trae Authorization: Bearer explícito, validamos realmente el JWT en Supabase
  const authHeader = request.headers.get('authorization') || '';
  const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : '';

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookieOptions: {
      path: '/',
      sameSite: 'lax',
      secure: isHttps,
      maxAge: SESSION_MAX_AGE_SECONDS,
    },
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({
          request: {
            headers: request.headers,
          },
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, {
            ...options,
            path: '/',
            sameSite: 'lax',
            secure: isHttps,
            maxAge: options?.maxAge ?? SESSION_MAX_AGE_SECONDS,
          })
        );
      },
    },
  });

  let {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user && bearerToken && pathname.startsWith('/api/')) {
    const bearerRes = await supabase.auth.getUser(bearerToken);
    if (bearerRes.data?.user) {
      user = bearerRes.data.user;
    }
  }

  const isPublicPage = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + '/'));

  if (!user) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json(
        { ok: false, error: 'Sesión requerida. Inicia sesión nuevamente.' },
        { status: 401 }
      );
    }
    if (!isPublicPage) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = '/login';
      return NextResponse.redirect(loginUrl);
    }
    return response;
  }

  // Si ya está autenticado y visita /login, redirigir al inicio
  if (isPublicPage) {
    const homeUrl = request.nextUrl.clone();
    homeUrl.pathname = '/';
    return NextResponse.redirect(homeUrl);
  }

  // Validación RBAC en servidor para rutas de módulos (Regla 1)
  if (!pathname.startsWith('/api/') && pathname !== '/') {
    const email = (user.email || '').toLowerCase().trim();

    if (pathname === '/superadmin' || pathname.startsWith('/superadmin/')) {
      const allowlist = (process.env.SUPER_ADMIN_EMAILS || 'pablopiche1g3@gmail.com')
        .split(',')
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean);
      if (!allowlist.includes(email)) {
        const homeUrl = request.nextUrl.clone();
        homeUrl.pathname = '/';
        return NextResponse.redirect(homeUrl);
      }
      return response;
    }

    const matchedPrefix = Object.keys(ROUTE_TO_MODULE).find(
      (route) => pathname === route || pathname.startsWith(route + '/')
    );

    if (matchedPrefix) {
      const moduleId = ROUTE_TO_MODULE[matchedPrefix];
      const { data: profile } = await supabase
        .from('profiles')
        .select('role, permissions')
        .eq('id', user.id)
        .maybeSingle();

      const role = String(profile?.role || 'pedidos').toLowerCase().trim();
      const perms =
        profile?.permissions && typeof profile.permissions === 'object' ? profile.permissions : {};
      const status = String(perms.status || 'ACTIVO').toUpperCase();

      if (status === 'INACTIVO' || status === 'SUSPENDED') {
        const loginUrl = request.nextUrl.clone();
        loginUrl.pathname = '/login';
        return NextResponse.redirect(loginUrl);
      }

      if (!isElevatedAdmin(role, email) && role !== 'encargado') {
        // Cajero: estrictamente limitado a facturación cuando navega directo por URL
        let allowedModules: string[] = [];
        if (Array.isArray(perms.modules) && perms.modules.length > 0) {
          allowedModules = perms.modules.map((m: any) => String(m || '').toLowerCase().trim());
        } else {
          allowedModules = ROLE_DEFAULT_MODULES[role] || ROLE_DEFAULT_MODULES.pedidos;
        }

        if (!allowedModules.includes(moduleId)) {
          const homeUrl = request.nextUrl.clone();
          homeUrl.pathname = '/';
          return NextResponse.redirect(homeUrl);
        }
      }
    }
  }

  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
