import crypto from 'crypto';

const PIN_HASH_PREFIX = 'scrypt$';
const SCRYPT_KEYLEN = 64;
const SCRYPT_PARAMS: crypto.ScryptOptions = {
  N: 16384,
  r: 8,
  p: 1,
};

/**
 * Indica si un valor almacenado ya corresponde a un hash seguro scrypt con salt.
 */
export function isHashedPin(value?: string | null): boolean {
  return typeof value === 'string' && value.startsWith(PIN_HASH_PREFIX) && value.split('$').length === 3;
}

/**
 * Genera un hash seguro con salt aleatorio de 16 bytes para PINs internos de autorización
 * o claves de apertura/cierre de turno. Nunca almacena el PIN en texto plano.
 */
export function hashSecurityPin(rawPin: string): string {
  const clean = String(rawPin || '').trim();
  if (clean.length < 4) {
    throw new Error('El PIN interno debe tener al menos 4 caracteres.');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(clean, salt, SCRYPT_KEYLEN, SCRYPT_PARAMS).toString('hex');
  return `${PIN_HASH_PREFIX}${salt}$${derived}`;
}

/**
 * Compara en tiempo constante (timingSafeEqual) un PIN ingresado contra un hash scrypt.
 * Si detecta un PIN legado en texto plano (creado antes del blindaje), valida en tiempo constante
 * y devuelve `needsUpgrade: true` para que el servidor lo reemplace inmediatamente por su hash.
 */
export function verifyHashedOrLegacyPin(
  inputPin: string,
  storedPinOrHash?: string | null
): { match: boolean; needsUpgrade: boolean } {
  const cleanInput = String(inputPin || '').trim();
  const stored = String(storedPinOrHash || '').trim();
  if (cleanInput.length < 4 || !stored) {
    return { match: false, needsUpgrade: false };
  }

  if (isHashedPin(stored)) {
    const parts = stored.split('$');
    const salt = parts[1];
    const expectedHex = parts[2];
    if (!salt || !expectedHex) {
      return { match: false, needsUpgrade: false };
    }
    try {
      const expectedBuf = Buffer.from(expectedHex, 'hex');
      const actualBuf = crypto.scryptSync(cleanInput, salt, expectedBuf.length, SCRYPT_PARAMS);
      if (expectedBuf.length !== actualBuf.length) {
        return { match: false, needsUpgrade: false };
      }
      const ok = crypto.timingSafeEqual(expectedBuf, actualBuf);
      return { match: ok, needsUpgrade: false };
    } catch {
      return { match: false, needsUpgrade: false };
    }
  }

  // Soporte de migración transparente desde PIN legado en texto plano (solo en servidor)
  if (stored.length < 4) {
    return { match: false, needsUpgrade: false };
  }
  const hInput = crypto.createHash('sha256').update(cleanInput).digest();
  const hStored = crypto.createHash('sha256').update(stored).digest();
  const legacyMatch = crypto.timingSafeEqual(hInput, hStored);
  return { match: legacyMatch, needsUpgrade: legacyMatch };
}

const PIN_CIPHER_PREFIX = 'aesgcm$';

function getAdminVaultKey(): Buffer {
  const secret =
    process.env.PIN_VAULT_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    'nexway-erp-admin-pin-vault-key';
  return crypto.createHash('sha256').update(secret).digest();
}

/**
 * Cifra el PIN con AES-256-GCM en servidor para consulta exclusiva de Administración/Gerencia
 * mediante `/api/users/reveal-pin`. Nunca se almacena en texto plano ni se expone en consultas normales.
 */
export function encryptPinForAdminVault(rawPin: string): string {
  const clean = String(rawPin || '').trim();
  if (clean.length < 4) return '';
  const key = getAdminVaultKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(clean, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PIN_CIPHER_PREFIX}${iv.toString('hex')}$${tag.toString('hex')}$${enc.toString('hex')}`;
}

/**
 * Descifra un PIN desde la bóveda AES-256-GCM (solo invocable en rutas de servidor protegidas para Admin/Gerencia).
 */
export function decryptPinFromAdminVault(cipherText?: string | null): string | null {
  const val = String(cipherText || '').trim();
  if (!val || !val.startsWith(PIN_CIPHER_PREFIX)) return null;
  const parts = val.split('$');
  if (parts.length !== 4) return null;
  try {
    const iv = Buffer.from(parts[1], 'hex');
    const tag = Buffer.from(parts[2], 'hex');
    const enc = Buffer.from(parts[3], 'hex');
    const key = getAdminVaultKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const dec = Buffer.concat([decipher.update(enc), decipher.final()]);
    return dec.toString('utf8');
  } catch {
    return null;
  }
}
