import crypto from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const PREFIX = 'v1';

/**
 * Indicates whether a dedicated DTE_VAULT_SECRET env var is configured.
 * In production, administrators should always configure DTE_VAULT_SECRET in Firebase App Hosting (Secret Manager).
 */
export function isDedicatedVaultKeyConfigured(): boolean {
  return Boolean(process.env.DTE_VAULT_SECRET && process.env.DTE_VAULT_SECRET.trim().length >= 16);
}

function getMasterKey(): Buffer {
  const raw =
    process.env.DTE_VAULT_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    '';
  if (!raw) {
    throw new Error(
      'Falta configurar DTE_VAULT_SECRET (o SUPABASE_SERVICE_ROLE_KEY) en el servidor para operar la bóveda fiscal.'
    );
  }
  return crypto.createHash('sha256').update(raw, 'utf8').digest();
}

export function encryptSecret(plaintext: string): string {
  const clean = (plaintext || '').toString();
  if (!clean) return '';
  const key = getMasterKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(clean, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${PREFIX}:${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptSecret(payload?: string | null): string {
  if (!payload || typeof payload !== 'string') return '';
  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== PREFIX) {
    return '';
  }
  try {
    const [, ivB64, tagB64, dataB64] = parts;
    const key = getMasterKey();
    const iv = Buffer.from(ivB64, 'base64');
    const authTag = Buffer.from(tagB64, 'base64');
    const encrypted = Buffer.from(dataB64, 'base64');
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return '';
  }
}

export function sha512Hex(value: string): string {
  return crypto.createHash('sha512').update(value, 'utf8').digest('hex');
}
