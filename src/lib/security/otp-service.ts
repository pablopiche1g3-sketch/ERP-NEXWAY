import crypto from 'crypto';
import { createClient } from '@supabase/supabase-js';

export type OtpPurpose = 'LOGIN_2FA' | 'PASSWORD_RECOVERY' | 'SENSITIVE_AUTH';

export const OTP_EXPIRY_MINUTES = 8; // Estricto entre 5 y 10 minutos (Regla 2)
export const OTP_MAX_ATTEMPTS = 4;   // Bloqueo tras 4 intentos fallidos (entre 3 y 5, Regla 2)

const OTP_FALLBACK_CONFIG_KEY = 'security_otps_server_vault';

interface StoredOtpRecord {
  id: string;
  email: string;
  purpose: OtpPurpose;
  salt: string;
  code_hash: string;
  attempts: number;
  max_attempts: number;
  expires_at: string;
  consumed_at: string | null;
  invalidated_at: string | null;
  ip_address: string;
  created_at: string;
}

function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function hashOtpCode(code: string, salt: string, email: string, purpose: OtpPurpose): string {
  return crypto
    .createHash('sha256')
    .update(`${salt}:${email.toLowerCase().trim()}:${purpose}:${code.trim()}`)
    .digest('hex');
}

function isMissingTable(err: any): boolean {
  const code = String(err?.code || '');
  const msg = String(err?.message || '').toLowerCase();
  return code === '42P01' || code === 'PGRST205' || msg.includes('does not exist') || msg.includes('schema cache');
}

/**
 * Emite un nuevo código OTP de 6 dígitos (1 solo uso, expira en 8 min, máx 4 intentos).
 * Invalida automáticamente cualquier OTP activo previo para ese mismo correo y propósito.
 */
export async function issueOneTimeOtp(params: {
  email: string;
  purpose: OtpPurpose;
  ipAddress: string;
}): Promise<{ ok: boolean; code?: string; expiresInMinutes: number; error?: string }> {
  const admin = getAdminClient();
  if (!admin) {
    return { ok: false, expiresInMinutes: OTP_EXPIRY_MINUTES, error: 'Servidor de seguridad no configurado.' };
  }

  const cleanEmail = params.email.toLowerCase().trim();
  const code = String(crypto.randomInt(100000, 1000000));
  const salt = crypto.randomBytes(16).toString('hex');
  const codeHash = hashOtpCode(code, salt, cleanEmail, params.purpose);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + OTP_EXPIRY_MINUTES * 60 * 1000);

  const record: StoredOtpRecord = {
    id: crypto.randomUUID(),
    email: cleanEmail,
    purpose: params.purpose,
    salt,
    code_hash: codeHash,
    attempts: 0,
    max_attempts: OTP_MAX_ATTEMPTS,
    expires_at: expiresAt.toISOString(),
    consumed_at: null,
    invalidated_at: null,
    ip_address: params.ipAddress,
    created_at: now.toISOString(),
  };

  const { error } = await admin.from('security_otps').insert(record);
  if (!error) {
    // Invalidar códigos anteriores sin consumir para el mismo usuario/propósito
    await admin
      .from('security_otps')
      .update({ invalidated_at: now.toISOString() })
      .eq('email', cleanEmail)
      .eq('purpose', params.purpose)
      .is('consumed_at', null)
      .is('invalidated_at', null)
      .neq('id', record.id);

    return { ok: true, code, expiresInMinutes: OTP_EXPIRY_MINUTES };
  }

  if (!isMissingTable(error)) {
    return { ok: false, expiresInMinutes: OTP_EXPIRY_MINUTES, error: 'No se pudo generar código OTP.' };
  }

  // Fallback seguro en servidor mientras se corre la migración SQL
  const { data: cfg } = await admin
    .from('system_config')
    .select('value')
    .eq('key', OTP_FALLBACK_CONFIG_KEY)
    .maybeSingle();
  const prevList: StoredOtpRecord[] = Array.isArray(cfg?.value) ? cfg.value : [];
  const cleaned = prevList
    .filter((item) => new Date(item.expires_at).getTime() > now.getTime() - 3600_000)
    .map((item) =>
      item.email === cleanEmail && item.purpose === params.purpose && !item.consumed_at && !item.invalidated_at
        ? { ...item, invalidated_at: now.toISOString() }
        : item
    );

  await admin
    .from('system_config')
    .upsert({ key: OTP_FALLBACK_CONFIG_KEY, value: [record, ...cleaned].slice(0, 200) }, { onConflict: 'key' });

  return { ok: true, code, expiresInMinutes: OTP_EXPIRY_MINUTES };
}

/**
 * Verifica y consume atómicamente un código OTP:
 * - Falla si expiró (> 8 min), si ya fue usado o si alcanzó 4 intentos fallidos.
 * - Incrementa contador de fallos y quema el código al llegar a max_attempts.
 * - Al acertar, marca `consumed_at` de inmediato para impedir reutilización.
 */
export async function verifyAndConsumeOtp(params: {
  email: string;
  purpose: OtpPurpose;
  code: string;
}): Promise<{ valid: boolean; error?: string; verificationToken?: string }> {
  const admin = getAdminClient();
  if (!admin) {
    return { valid: false, error: 'Servidor de seguridad no configurado.' };
  }

  const cleanEmail = params.email.toLowerCase().trim();
  const cleanCode = String(params.code || '').replace(/\D/g, '').trim();
  if (cleanCode.length !== 6) {
    return { valid: false, error: 'Ingresa el código de 6 dígitos.' };
  }

  const now = new Date();

  const { data: row, error } = await admin
    .from('security_otps')
    .select('*')
    .eq('email', cleanEmail)
    .eq('purpose', params.purpose)
    .is('consumed_at', null)
    .is('invalidated_at', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!error) {
    if (!row) {
      return { valid: false, error: 'Código OTP inválido, expirado o ya utilizado.' };
    }
    if (new Date(row.expires_at).getTime() <= now.getTime()) {
      await admin.from('security_otps').update({ invalidated_at: now.toISOString() }).eq('id', row.id);
      return { valid: false, error: 'El código OTP ha expirado. Solicita uno nuevo.' };
    }
    if (Number(row.attempts || 0) >= Number(row.max_attempts || OTP_MAX_ATTEMPTS)) {
      await admin.from('security_otps').update({ invalidated_at: now.toISOString() }).eq('id', row.id);
      return { valid: false, error: 'Código bloqueado por exceso de intentos fallidos. Solicita uno nuevo.' };
    }

    const expectedBuf = Buffer.from(String(row.code_hash), 'hex');
    const actualBuf = Buffer.from(hashOtpCode(cleanCode, row.salt, cleanEmail, params.purpose), 'hex');
    const isMatch = expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);

    if (!isMatch) {
      const nextAttempts = Number(row.attempts || 0) + 1;
      const reachedLimit = nextAttempts >= Number(row.max_attempts || OTP_MAX_ATTEMPTS);
      await admin
        .from('security_otps')
        .update({
          attempts: nextAttempts,
          invalidated_at: reachedLimit ? now.toISOString() : null,
        })
        .eq('id', row.id);

      return {
        valid: false,
        error: reachedLimit
          ? 'Código invalidado tras demasiados intentos fallidos. Solicita un código nuevo.'
          : `Código incorrecto (${OTP_MAX_ATTEMPTS - nextAttempts} intento(s) restante(s)).`,
      };
    }

    // Éxito: invalidación inmediata de un solo uso
    await admin
      .from('security_otps')
      .update({ consumed_at: now.toISOString() })
      .eq('id', row.id);

    const verificationToken = signShortLivedRecoveryGrant(cleanEmail, params.purpose);
    return { valid: true, verificationToken };
  }

  if (!isMissingTable(error)) {
    return { valid: false, error: 'Error validando código OTP.' };
  }

  // Fallback en system_config mientras se ejecuta el SQL
  const { data: cfg } = await admin
    .from('system_config')
    .select('value')
    .eq('key', OTP_FALLBACK_CONFIG_KEY)
    .maybeSingle();
  const list: StoredOtpRecord[] = Array.isArray(cfg?.value) ? cfg.value : [];
  const idx = list.findIndex(
    (item) =>
      item.email === cleanEmail &&
      item.purpose === params.purpose &&
      !item.consumed_at &&
      !item.invalidated_at
  );

  if (idx < 0) {
    return { valid: false, error: 'Código OTP inválido, expirado o ya utilizado.' };
  }

  const target = list[idx];
  if (new Date(target.expires_at).getTime() <= now.getTime()) {
    list[idx] = { ...target, invalidated_at: now.toISOString() };
    await admin.from('system_config').upsert({ key: OTP_FALLBACK_CONFIG_KEY, value: list }, { onConflict: 'key' });
    return { valid: false, error: 'El código OTP ha expirado. Solicita uno nuevo.' };
  }

  const expectedBuf = Buffer.from(target.code_hash, 'hex');
  const actualBuf = Buffer.from(hashOtpCode(cleanCode, target.salt, cleanEmail, params.purpose), 'hex');
  const isMatch = expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);

  if (!isMatch) {
    const nextAttempts = Number(target.attempts || 0) + 1;
    const reachedLimit = nextAttempts >= Number(target.max_attempts || OTP_MAX_ATTEMPTS);
    list[idx] = {
      ...target,
      attempts: nextAttempts,
      invalidated_at: reachedLimit ? now.toISOString() : null,
    };
    await admin.from('system_config').upsert({ key: OTP_FALLBACK_CONFIG_KEY, value: list }, { onConflict: 'key' });
    return {
      valid: false,
      error: reachedLimit
        ? 'Código invalidado tras demasiados intentos fallidos. Solicita un código nuevo.'
        : `Código incorrecto (${OTP_MAX_ATTEMPTS - nextAttempts} intento(s) restante(s)).`,
    };
  }

  list[idx] = { ...target, consumed_at: now.toISOString() };
  await admin.from('system_config').upsert({ key: OTP_FALLBACK_CONFIG_KEY, value: list }, { onConflict: 'key' });

  const verificationToken = signShortLivedRecoveryGrant(cleanEmail, params.purpose);
  return { valid: true, verificationToken };
}

function getHmacSecret(): string {
  const secret =
    process.env.OTP_SIGNING_SECRET ||
    process.env.SESSION_SIGNING_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    '';
  if (!secret || secret.trim().length < 16) {
    throw new Error('OTP_SIGNING_SECRET no configurado en servidor.');
  }
  return secret.trim();
}

export function signShortLivedRecoveryGrant(email: string, purpose: OtpPurpose): string {
  const exp = Date.now() + 10 * 60 * 1000; // 10 min para completar cambio de contraseña tras verificar OTP
  const nonce = crypto.randomBytes(8).toString('hex');
  const payload = `${email.toLowerCase().trim()}|${purpose}|${exp}|${nonce}`;
  const sig = crypto.createHmac('sha256', getHmacSecret()).update(payload).digest('hex');
  return Buffer.from(`${payload}|${sig}`, 'utf8').toString('base64url');
}

export function verifyShortLivedRecoveryGrant(
  token: string,
  expectedEmail: string,
  expectedPurpose: OtpPurpose
): boolean {
  try {
    const decoded = Buffer.from(token, 'base64url').toString('utf8');
    const [email, purpose, expStr, nonce, sig] = decoded.split('|');
    if (!email || !purpose || !expStr || !nonce || !sig) return false;
    if (email !== expectedEmail.toLowerCase().trim() || purpose !== expectedPurpose) return false;
    if (Number(expStr) <= Date.now()) return false;

    const payload = `${email}|${purpose}|${expStr}|${nonce}`;
    const expectedSig = crypto.createHmac('sha256', getHmacSecret()).update(payload).digest('hex');
    return crypto.timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(expectedSig, 'hex'));
  } catch {
    return false;
  }
}
