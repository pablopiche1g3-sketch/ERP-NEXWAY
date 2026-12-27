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

/**
 * Por política estricta de seguridad, los PINs se almacenan únicamente con hash unidireccional scrypt.
 * El cifrado reversible fue retirado; en caso de olvido el Administrador debe asignar un nuevo PIN.
 */
export function encryptPinForAdminVault(_rawPin: string): string {
  return '';
}

export function decryptPinFromAdminVault(_cipherText?: string | null): string | null {
  return null;
}
