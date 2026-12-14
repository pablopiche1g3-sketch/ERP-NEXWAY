import { createClient } from '@supabase/supabase-js';
import type { NextRequest } from 'next/server';

export type RateLimitAction = 'LOGIN' | 'OTP_REQUEST' | 'OTP_VERIFY' | 'PASSWORD_RECOVER' | 'PIN_VERIFY';

interface MemoryBucket {
  attempts: number;
  firstAttemptAt: number;
  lockedUntil: number;
}

declare global {
  // eslint-disable-next-line no-var
  var __nexwayRateLimitStore: Map<string, MemoryBucket> | undefined;
}

function getMemoryStore(): Map<string, MemoryBucket> {
  if (!globalThis.__nexwayRateLimitStore) {
    globalThis.__nexwayRateLimitStore = new Map<string, MemoryBucket>();
  }
  return globalThis.__nexwayRateLimitStore;
}

function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export function getClientIp(req: NextRequest | Request): string {
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) {
    const first = fwd.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp.slice(0, 64);
  return '127.0.0.1';
}

/**
 * Calcula duración de bloqueo temporal progresivo (en ms) según intentos fallidos acumulados.
 * Política PyME práctica: evita bots sin bloquear a un cajero que teclea mal varias veces.
 * - < 10 fallos: sin bloqueo
 * - 10..14 fallos: 2 minutos
 * - 15..19 fallos: 10 minutos
 * - >= 20 fallos: 30 minutos
 */
function computeProgressiveLockMs(attempts: number): number {
  if (attempts >= 20) return 30 * 60 * 1000;
  if (attempts >= 15) return 10 * 60 * 1000;
  if (attempts >= 10) return 2 * 60 * 1000;
  return 0;
}

const WINDOW_RESET_MS = 30 * 60 * 1000; // Ventana deslizante de 30 min

async function checkSingleBucket(bucketKey: string): Promise<{ allowed: boolean; retryAfterSec: number }> {
  const now = Date.now();
  const mem = getMemoryStore();
  const existingMem = mem.get(bucketKey);
  if (existingMem && existingMem.lockedUntil > now) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((existingMem.lockedUntil - now) / 1000)),
    };
  }

  const admin = getAdminClient();
  if (admin) {
    try {
      const { data, error } = await admin
        .from('auth_rate_limits')
        .select('attempts, first_attempt_at, locked_until')
        .eq('bucket_key', bucketKey)
        .maybeSingle();

      if (!error && data?.locked_until) {
        const lockMs = new Date(data.locked_until).getTime();
        if (lockMs > now) {
          mem.set(bucketKey, {
            attempts: Number(data.attempts || 5),
            firstAttemptAt: data.first_attempt_at ? new Date(data.first_attempt_at).getTime() : now,
            lockedUntil: lockMs,
          });
          return {
            allowed: false,
            retryAfterSec: Math.max(1, Math.ceil((lockMs - now) / 1000)),
          };
        }
      }
    } catch {
      // Fallback silencioso a memoria si la tabla SQL aún no ha sido creada
    }
  }

  return { allowed: true, retryAfterSec: 0 };
}

async function incrementSingleBucket(bucketKey: string, action: RateLimitAction, ip: string, identifier: string) {
  const now = Date.now();
  const mem = getMemoryStore();
  const cur = mem.get(bucketKey);

  let nextAttempts = 1;
  let firstAttemptAt = now;

  if (cur && now - cur.firstAttemptAt < WINDOW_RESET_MS) {
    nextAttempts = cur.attempts + 1;
    firstAttemptAt = cur.firstAttemptAt;
  }

  const lockDuration = computeProgressiveLockMs(nextAttempts);
  const lockedUntil = lockDuration > 0 ? now + lockDuration : 0;

  mem.set(bucketKey, { attempts: nextAttempts, firstAttemptAt, lockedUntil });

  const admin = getAdminClient();
  if (admin) {
    try {
      const { data } = await admin
        .from('auth_rate_limits')
        .select('attempts, first_attempt_at')
        .eq('bucket_key', bucketKey)
        .maybeSingle();

      if (data) {
        const dbFirst = data.first_attempt_at ? new Date(data.first_attempt_at).getTime() : now;
        const withinWindow = now - dbFirst < WINDOW_RESET_MS;
        nextAttempts = withinWindow ? Math.max(nextAttempts, Number(data.attempts || 0) + 1) : 1;
        firstAttemptAt = withinWindow ? dbFirst : now;
      }

      const dbLockDuration = computeProgressiveLockMs(nextAttempts);
      const dbLockedUntilIso = dbLockDuration > 0 ? new Date(now + dbLockDuration).toISOString() : null;

      await admin.from('auth_rate_limits').upsert(
        {
          bucket_key: bucketKey,
          action,
          ip_address: ip,
          identifier,
          attempts: nextAttempts,
          first_attempt_at: new Date(firstAttemptAt).toISOString(),
          last_attempt_at: new Date(now).toISOString(),
          locked_until: dbLockedUntilIso,
        },
        { onConflict: 'bucket_key' }
      );
    } catch {
      // ignore if SQL migration pending
    }
  }
}

/**
 * Verifica simultáneamente límite por IP y por cuenta/identificador (Regla 4).
 */
export async function checkRateLimit(params: {
  req: NextRequest | Request;
  action: RateLimitAction;
  identifier?: string | null;
}): Promise<{ allowed: boolean; retryAfterSec: number; message?: string }> {
  const ip = getClientIp(params.req);
  const cleanId = String(params.identifier || '').toLowerCase().trim();

  const ipBucket = `${params.action}:ip:${ip}`;
  const ipRes = await checkSingleBucket(ipBucket);
  if (!ipRes.allowed) {
    const mins = Math.max(1, Math.ceil(ipRes.retryAfterSec / 60));
    return {
      allowed: false,
      retryAfterSec: ipRes.retryAfterSec,
      message: `Demasiados intentos desde esta conexión. Intenta nuevamente en ${mins} minuto(s).`,
    };
  }

  if (cleanId) {
    const idBucket = `${params.action}:id:${cleanId}`;
    const idRes = await checkSingleBucket(idBucket);
    if (!idRes.allowed) {
      const mins = Math.max(1, Math.ceil(idRes.retryAfterSec / 60));
      return {
        allowed: false,
        retryAfterSec: idRes.retryAfterSec,
        message: `Cuenta protegida temporalmente por múltiples intentos fallidos. Espera ${mins} minuto(s).`,
      };
    }
  }

  return { allowed: true, retryAfterSec: 0 };
}

export async function recordRateLimitFailure(params: {
  req: NextRequest | Request;
  action: RateLimitAction;
  identifier?: string | null;
}): Promise<void> {
  const ip = getClientIp(params.req);
  const cleanId = String(params.identifier || '').toLowerCase().trim();

  await incrementSingleBucket(`${params.action}:ip:${ip}`, params.action, ip, cleanId || ip);
  if (cleanId) {
    await incrementSingleBucket(`${params.action}:id:${cleanId}`, params.action, ip, cleanId);
  }
}

export async function clearRateLimit(params: {
  req: NextRequest | Request;
  action: RateLimitAction;
  identifier?: string | null;
}): Promise<void> {
  const ip = getClientIp(params.req);
  const cleanId = String(params.identifier || '').toLowerCase().trim();
  const keys = [`${params.action}:ip:${ip}`];
  if (cleanId) keys.push(`${params.action}:id:${cleanId}`);

  const mem = getMemoryStore();
  keys.forEach((k) => mem.delete(k));

  const admin = getAdminClient();
  if (admin) {
    try {
      await admin.from('auth_rate_limits').delete().in('bucket_key', keys);
    } catch {
      // ignore
    }
  }
}
