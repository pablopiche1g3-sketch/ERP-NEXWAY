import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import {
  SESSION_MAX_AGE_SECONDS,
  attachHttpOnlySessionCookie,
  createSupabaseServiceClient,
} from '@/supabase/server';
import { isAdminEmail } from '@/lib/admin-emails';
import {
  checkRateLimit,
  clearRateLimit,
  recordRateLimitFailure,
} from '@/lib/security/rate-limiter';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const rawIdentifier = String(body?.email || '').toLowerCase().trim();
    const password = String(body?.password || '');

    if (!rawIdentifier || !password) {
      return NextResponse.json(
        { ok: false, error: 'Ingresa tu correo/usuario y contraseña.' },
        { status: 400 }
      );
    }

    const cleanEmail = rawIdentifier.includes('@')
      ? rawIdentifier
      : `${rawIdentifier}@nexway.local`;

    // Regla 4: Rate Limiting por IP y por cuenta/correo
    const rl = await checkRateLimit({
      req,
      action: 'LOGIN',
      identifier: cleanEmail,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, error: rl.message, retryAfterSec: rl.retryAfterSec },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
      );
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
    if (!supabaseUrl || !supabaseAnonKey) {
      return NextResponse.json(
        { ok: false, error: 'Configuración de autenticación no disponible.' },
        { status: 500 }
      );
    }

    const forwardedProto = (req.headers.get('x-forwarded-proto') || '').split(',')[0].trim().toLowerCase();
    const isHttps = forwardedProto === 'https' || req.nextUrl.protocol === 'https:';
    const pendingCookies: Array<{ name: string; value: string; options?: any }> = [];

    const supabaseSsr = createServerClient(supabaseUrl, supabaseAnonKey, {
      cookieOptions: {
        path: '/',
        sameSite: 'lax',
        secure: isHttps,
        maxAge: SESSION_MAX_AGE_SECONDS,
      },
      cookies: {
        getAll() {
          return req.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach((c) => pendingCookies.push(c));
        },
      },
    });

    const { data, error } = await supabaseSsr.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });

    if (error || !data?.user || !data?.session) {
      await recordRateLimitFailure({
        req,
        action: 'LOGIN',
        identifier: cleanEmail,
      });
      try {
        const auditAdmin = createSupabaseServiceClient();
        if (auditAdmin) {
          await auditAdmin.from('audit_logs').insert({
            tenant_id: 'tenant-principal',
            entity_type: 'auth_session',
            entity_id: cleanEmail,
            action: 'LOGIN_FAILED',
            antes: null,
            despues: {
              module: 'GERENCIA',
              entity: cleanEmail,
              summary: `Intento fallido de inicio de sesión para ${cleanEmail}.`,
              userEmail: cleanEmail,
              severity: 'WARNING',
            },
            motivo: 'Credenciales inválidas',
            aprobado_por: cleanEmail,
          });
        }
      } catch {
        // non-blocking
      }
      return NextResponse.json(
        { ok: false, error: 'Credenciales inválidas o cuenta no autorizada.' },
        { status: 401 }
      );
    }

    // Verificar en servidor estado activo y rol real del usuario en public.profiles
    const admin = createSupabaseServiceClient();
    let resolvedRole = isAdminEmail(cleanEmail) ? 'admin' : 'pedidos';
    if (admin) {
      const { data: profile } = await admin
        .from('profiles')
        .select('role, permissions')
        .eq('id', data.user.id)
        .maybeSingle();

      const status = String(profile?.permissions?.status || 'ACTIVO').toUpperCase();
      if (status === 'INACTIVO' || status === 'SUSPENDED') {
        await supabaseSsr.auth.signOut();
        return NextResponse.json(
          { ok: false, error: 'Esta cuenta se encuentra suspendida por el administrador.' },
          { status: 403 }
        );
      }

      if (profile?.role) {
        resolvedRole = isAdminEmail(cleanEmail) ? 'admin' : String(profile.role).toLowerCase();
      }
    }

    await clearRateLimit({ req, action: 'LOGIN', identifier: cleanEmail });

    try {
      if (admin) {
        await admin.from('audit_logs').insert({
          tenant_id: 'tenant-principal',
          entity_type: 'auth_session',
          entity_id: data.user.id,
          action: 'LOGIN_SUCCESS',
          antes: null,
          despues: {
            module: 'GERENCIA',
            entity: cleanEmail,
            summary: `Inicio de sesión exitoso (${resolvedRole}).`,
            userEmail: cleanEmail,
            severity: 'INFO',
          },
          motivo: 'Acceso autenticado',
          usuario_id: data.user.id,
          aprobado_por: cleanEmail,
        });
      }
    } catch {
      // non-blocking
    }

    const res = NextResponse.json({
      ok: true,
      user: {
        id: data.user.id,
        email: data.user.email,
        role: resolvedRole,
      },
    });

    // Aplicar cookies SSR de Supabase (SameSite=Lax, Secure en HTTPS, expiración 12h)
    pendingCookies.forEach(({ name, value, options }) => {
      res.cookies.set(name, value, {
        ...options,
        path: '/',
        sameSite: 'lax',
        secure: isHttps,
        maxAge: options?.maxAge ?? SESSION_MAX_AGE_SECONDS,
      });
    });

    // Emitir cookie HttpOnly estricta firmada en servidor (Regla 3)
    attachHttpOnlySessionCookie(
      res,
      {
        uid: data.user.id,
        email: cleanEmail,
        role: resolvedRole,
      },
      isHttps
    );

    return res;
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'Error interno al iniciar sesión.' },
      { status: 500 }
    );
  }
}
