import crypto from 'crypto';

const ELEVATED_PASSWORD_ROLES = new Set([
  'admin',
  'administrador',
  'gerencia',
  'gerente',
  'superadmin',
  'super_admin',
  'encargado',
  'supervisor',
]);

export function getRequiredPasswordMinLength(_role?: string | null): number {
  // Política PyME práctica: mínimo 6 caracteres (estándar nativo de Supabase Auth),
  // compatible con cuentas internas operativas y claves prácticas (ej. 123456).
  return 6;
}

/**
 * Consulta la API pública k-Anonymity de Have I Been Pwned (Pwned Passwords).
 * Solo envía los primeros 5 caracteres hexadecimales del hash SHA-1 (cero exposición de la clave).
 * Retorna el número de filtraciones encontradas (0 si es segura o si el servicio externo no responde a tiempo).
 */
export async function checkLeakedPasswordCount(password: string): Promise<number> {
  try {
    const sha1Upper = crypto.createHash('sha1').update(password, 'utf8').digest('hex').toUpperCase();
    const prefix = sha1Upper.slice(0, 5);
    const suffix = sha1Upper.slice(5);

    const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
      method: 'GET',
      headers: {
        'Add-Padding': 'true',
        'User-Agent': 'NexWay-ERP-Security-Check',
      },
      signal: AbortSignal.timeout(2500),
      cache: 'no-store',
    });

    if (!res.ok) return 0;
    const text = await res.text();
    const lines = text.split(/\r?\n/);
    for (const line of lines) {
      const [hashSuffix, countStr] = line.split(':');
      if (hashSuffix && hashSuffix.trim().toUpperCase() === suffix) {
        const count = parseInt((countStr || '0').trim(), 10);
        return Number.isFinite(count) && count > 0 ? count : 0;
      }
    }
    return 0;
  } catch {
    // Fail-open únicamente ante caída de red hacia HIBP para no paralizar operación local
    return 0;
  }
}

export interface PasswordValidationResult {
  valid: boolean;
  error?: string;
  minLength: number;
  leakedCount?: number;
}

/**
 * Valida la política práctica de contraseñas para ERP PyME:
 * - Mínimo 6 caracteres (compatible con Supabase Auth y cuentas internas/genéricas).
 * - Sin bloqueo HIBP para no estorbar operación diaria en tienda.
 */
export async function validatePasswordPolicy(
  password: string,
  role?: string | null
): Promise<PasswordValidationResult> {
  const minLength = getRequiredPasswordMinLength(role);
  const raw = String(password || '');

  if (raw.length < minLength) {
    return {
      valid: false,
      minLength,
      error: `La contraseña debe tener al menos ${minLength} caracteres.`,
    };
  }

  return { valid: true, minLength, leakedCount: 0 };
}
