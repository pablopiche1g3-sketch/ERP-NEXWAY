import crypto from 'crypto';
import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import type { NextResponse } from 'next/server';

export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 12; // 12 horas de expiración estricta
export const HTTP_ONLY_SESSION_COOKIE = 'nexway_srv_auth';

function getSessionSigningSecret(): string {
  const secret =
    process.env.SESSION_SIGNING_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    '';
  if (!secret) {
    throw new Error('Falta configurar SESSION_SIGNING_SECRET o SUPABASE_SERVICE_ROLE_KEY en el servidor.');
  }
  return secret;
}

export interface SignedHttpSessionPayload {
  uid: string;
  email: string;
  role: string;
  iat: number;
  exp: number;
}

export function signHttpOnlySessionToken(params: {
  uid: string;
  email: string;
  role: string;
}): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: SignedHttpSessionPayload = {
    uid: params.uid,
    email: params.email.toLowerCase().trim(),
    role: (params.role || 'pedidos').toLowerCase().trim(),
    iat: nowSec,
    exp: nowSec + SESSION_MAX_AGE_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSigningSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyHttpOnlySessionToken(token?: string | null): SignedHttpSessionPayload | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  try {
    const expectedSig = crypto
      .createHmac('sha256', getSessionSigningSecret())
      .update(encoded)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SignedHttpSessionPayload;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!parsed?.uid || !parsed?.exp || parsed.exp <= nowSec) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function attachHttpOnlySessionCookie(
  res: NextResponse,
  params: { uid: string; email: string; role: string },
  secureOverride?: boolean
): void {
  const isSecure = secureOverride ?? process.env.NODE_ENV === 'production';
  const token = signHttpOnlySessionToken(params);
  res.cookies.set(HTTP_ONLY_SESSION_COOKIE, token, {
    httpOnly: true,
    secure: isSecure,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export function clearHttpOnlySessionCookie(res: NextResponse, secureOverride?: boolean): void {
  const isSecure = secureOverride ?? process.env.NODE_ENV === 'production';
  res.cookies.set(HTTP_ONLY_SESSION_COOKIE, '', {
    httpOnly: true,
    secure: isSecure,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

/**
 * Crea un cliente Supabase SSR para Route Handlers y Server Components
 * gestionando cookies con SameSite=Lax, Secure y expiración definida.
 */
export async function createSupabaseServerClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const supabaseAnonKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    '';
  const cookieStore = await cookies();
  const isProd = process.env.NODE_ENV === 'production';

  return createServerClient(supabaseUrl, supabaseAnonKey, {
    cookieOptions: {
      path: '/',
      sameSite: 'lax',
      secure: isProd,
      maxAge: SESSION_MAX_AGE_SECONDS,
    },
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, {
              ...options,
              path: '/',
              sameSite: 'lax',
              secure: isProd,
              maxAge: options?.maxAge ?? SESSION_MAX_AGE_SECONDS,
            });
          });
        } catch {
          // En Server Components de solo lectura el middleware refresca las cookies
        }
      },
    },
  });
}

export function createSupabaseServiceClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!supabaseUrl || !serviceKey) return null;
  return createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
