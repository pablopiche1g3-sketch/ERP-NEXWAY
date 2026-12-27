import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseAnonKey =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  '';
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 12; // 12 horas

/**
 * Purga de forma proactiva cualquier token JWT o credencial legada que versiones
 * anteriores hubieran almacenado en localStorage o sessionStorage (Regla 3).
 */
export function purgeLegacyClientCredentialStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    const forbiddenExact = [
      'nexway_local_session',
      'nexway_app_users',
      'supabase.auth.token',
    ];
    forbiddenExact.forEach((k) => {
      window.localStorage.removeItem(k);
      window.sessionStorage.removeItem(k);
    });

    for (let i = window.localStorage.length - 1; i >= 0; i--) {
      const key = window.localStorage.key(i);
      if (key && /^sb-.*-auth-token/i.test(key)) {
        window.localStorage.removeItem(key);
      }
    }
    for (let i = window.sessionStorage.length - 1; i >= 0; i--) {
      const key = window.sessionStorage.key(i);
      if (key && /^sb-.*-auth-token/i.test(key)) {
        window.sessionStorage.removeItem(key);
      }
    }
  } catch {
    // ignore storage access errors
  }
}

function createSupabaseBrowser(): SupabaseClient | null {
  if (!supabaseUrl || !supabaseUrl.startsWith('http') || !supabaseAnonKey) return null;

  if (typeof window !== 'undefined') {
    purgeLegacyClientCredentialStorage();
  }

  const isHttps =
    typeof window !== 'undefined'
      ? window.location.protocol === 'https:'
      : process.env.NODE_ENV === 'production';
  return createBrowserClient(supabaseUrl, supabaseAnonKey, {
    cookieOptions: {
      path: '/',
      sameSite: 'lax',
      secure: isHttps,
      maxAge: SESSION_MAX_AGE_SECONDS,
    },
  });
}

const realClient = createSupabaseBrowser();

function createMockClient(): SupabaseClient {
  const response = Promise.resolve({ data: null, error: null });
  const chain: any = {
    select: () => chain,
    order: () => chain,
    eq: () => chain,
    neq: () => chain,
    in: () => chain,
    gt: () => chain,
    lt: () => chain,
    ilike: () => chain,
    is: () => chain,
    range: () => chain,
    limit: () => chain,
    maybeSingle: () => response,
    single: () => response,
    insert: () => response,
    upsert: () => response,
    update: () => chain,
    delete: () => chain,
  };

  const authMock = {
    getSession: () => Promise.resolve({ data: { session: null }, error: null }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    signOut: () => Promise.resolve({ error: null }),
    getUser: () => Promise.resolve({ data: { user: null }, error: null }),
    signInWithPassword: () =>
      Promise.resolve({ data: { user: null, session: null }, error: { message: 'Supabase no configurado' } }),
    signUp: () =>
      Promise.resolve({ data: { user: null, session: null }, error: { message: 'Supabase no configurado' } }),
  };

  return new Proxy({} as any, {
    get(_target, prop: string) {
      if (prop === 'auth') return authMock;
      if (prop === 'from') return () => chain;
      if (prop === 'channel') return () => ({ on: () => ({}), subscribe: () => ({}), unsubscribe: () => {} });
      if (prop === 'removeChannel') return () => {};
      return () => response;
    },
  });
}

export const supabase: SupabaseClient = realClient || createMockClient();

/**
 * Cierra la sesión revocando tokens en el servidor, limpiando cookies HttpOnly/SSR
 * y purgando cualquier residuo local.
 */
export async function performSecureLogout(): Promise<void> {
  try {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
  } catch {
    // ignore network errors during logout
  }
  try {
    await supabase.auth.signOut();
  } catch {
    // ignore
  }
  purgeLegacyClientCredentialStorage();
}
