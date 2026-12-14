import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import {
  clearHttpOnlySessionCookie,
  createSupabaseServiceClient,
} from '@/supabase/server';

export async function POST(req: NextRequest) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
  const forwardedProto = (req.headers.get('x-forwarded-proto') || '').split(',')[0].trim().toLowerCase();
  const isHttps = forwardedProto === 'https' || req.nextUrl.protocol === 'https:';
  const pendingCookies: Array<{ name: string; value: string; options?: any }> = [];

  try {
    if (supabaseUrl && supabaseAnonKey) {
      const supabaseSsr = createServerClient(supabaseUrl, supabaseAnonKey, {
        cookies: {
          getAll() {
            return req.cookies.getAll();
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach((c) => pendingCookies.push(c));
          },
        },
      });

      const {
        data: { session },
      } = await supabaseSsr.auth.getSession();

      // Revocar sesión globalmente en el servidor de Supabase Auth
      await supabaseSsr.auth.signOut({ scope: 'global' });

      if (session?.access_token) {
        const admin = createSupabaseServiceClient();
        if (admin) {
          try {
            await admin.auth.admin.signOut(session.access_token, 'global');
          } catch {
            // ignore if already revoked
          }
        }
      }
    }
  } catch {
    // Asegurar limpieza de cookies aunque Supabase devuelva sesión ya expirada
  }

  const res = NextResponse.json({ ok: true });

  // Aplicar borrado de cookies emitidas por @supabase/ssr
  pendingCookies.forEach(({ name, value, options }) => {
    res.cookies.set(name, value, {
      ...options,
      path: '/',
      sameSite: 'lax',
      secure: isHttps,
      maxAge: 0,
    });
  });

  // Asegurar limpieza de cualquier cookie sb-* residual
  req.cookies.getAll().forEach((c) => {
    if (c.name.startsWith('sb-')) {
      res.cookies.set(c.name, '', {
        path: '/',
        sameSite: 'lax',
        secure: isHttps,
        maxAge: 0,
      });
    }
  });

  // Limpiar cookie HttpOnly firmada del servidor
  clearHttpOnlySessionCookie(res, isHttps);

  return res;
}
