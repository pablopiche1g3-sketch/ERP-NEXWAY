import crypto from 'node:crypto';
import { sha512Hex } from './vault-crypto';

export interface CertValidationResult {
  valid: boolean;
  format: 'mh_xml' | 'pem' | 'unknown';
  nitInCert?: string | null;
  subjectName?: string | null;
  keyLoaded: boolean;
  passwordMatched?: boolean;
  message: string;
}

function toBase64Url(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function extractXmlTag(xml: string, tag: string): string | null {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const m = xml.match(re);
  return m?.[1]?.trim() || null;
}

function extractPrivateKeyBlock(xml: string): {
  encodedKey: string | null;
  storedHash: string | null;
  nit: string | null;
  subjectName: string | null;
} {
  const privSection = extractXmlTag(xml, 'privateKey') || xml;
  // El certificado oficial del MH El Salvador usa la etiqueta <encodied> (con typo oficial) o <encoded>
  const encodedKey =
    extractXmlTag(privSection, 'encodied') ||
    extractXmlTag(privSection, 'encoded') ||
    null;
  const storedHash = extractXmlTag(privSection, 'clave') || null;
  const nit = extractXmlTag(xml, 'nit') || null;
  const subjectName =
    extractXmlTag(xml, 'organizationName') ||
    extractXmlTag(xml, 'commonName') ||
    extractXmlTag(xml, 'nombre') ||
    null;

  return { encodedKey, storedHash, nit, subjectName };
}

function loadPrivateKeyObject(certContent: string, certPassword: string): {
  keyObject: crypto.KeyObject | null;
  validation: CertValidationResult;
} {
  const trimmed = (certContent || '').trim();
  if (!trimmed) {
    return {
      keyObject: null,
      validation: {
        valid: false,
        format: 'unknown',
        keyLoaded: false,
        message: 'No se ha cargado ningún archivo de certificado (.crt).',
      },
    };
  }

  // Caso 1: Formato PEM estándar
  if (trimmed.includes('-----BEGIN')) {
    try {
      const keyObject = crypto.createPrivateKey({
        key: trimmed,
        format: 'pem',
        passphrase: certPassword || undefined,
      });
      return {
        keyObject,
        validation: {
          valid: true,
          format: 'pem',
          keyLoaded: true,
          passwordMatched: true,
          message: 'Certificado PEM cargado y listo para firmar JWS RS512.',
        },
      };
    } catch (err: any) {
      return {
        keyObject: null,
        validation: {
          valid: false,
          format: 'pem',
          keyLoaded: false,
          passwordMatched: false,
          message: `No se pudo abrir la llave PEM: ${err?.message || 'verifica la contraseña privada.'}`,
        },
      };
    }
  }

  // Caso 2: Formato XML oficial del Ministerio de Hacienda de El Salvador (.crt XML)
  if (trimmed.includes('<CertificadoMH') || trimmed.includes('<privateKey')) {
    const { encodedKey, storedHash, nit, subjectName } = extractPrivateKeyBlock(trimmed);

    if (!encodedKey) {
      return {
        keyObject: null,
        validation: {
          valid: false,
          format: 'mh_xml',
          nitInCert: nit,
          subjectName,
          keyLoaded: false,
          message: 'El archivo XML del MH no contiene bloque de llave privada (<encodied>).',
        },
      };
    }

    // Validar contraseña privada contra hash SHA-512 si el certificado incluye <clave>
    let passwordMatched = true;
    if (storedHash) {
      const expectedHash = sha512Hex(certPassword || '').toLowerCase();
      passwordMatched = storedHash.trim().toLowerCase() === expectedHash;
      if (!passwordMatched) {
        return {
          keyObject: null,
          validation: {
            valid: false,
            format: 'mh_xml',
            nitInCert: nit,
            subjectName,
            keyLoaded: false,
            passwordMatched: false,
            message: 'La contraseña privada del certificado .crt del MH no coincide con el hash del archivo.',
          },
        };
      }
    }

    const cleanB64 = encodedKey.replace(/\s+/g, '');
    const derBuf = Buffer.from(cleanB64, 'base64');

    // Intentar PKCS#8 DER (estándar oficial de certificados MH El Salvador) y luego PKCS#1 DER
    for (const type of ['pkcs8', 'pkcs1'] as const) {
      try {
        const keyObject = crypto.createPrivateKey({
          key: derBuf,
          format: 'der',
          type,
        });
        return {
          keyObject,
          validation: {
            valid: true,
            format: 'mh_xml',
            nitInCert: nit,
            subjectName,
            keyLoaded: true,
            passwordMatched: true,
            message: `Certificado XML MH validado correctamente${nit ? ` (NIT ${nit})` : ''}.`,
          },
        };
      } catch {
        // intentar siguiente formato DER
      }
    }

    return {
      keyObject: null,
      validation: {
        valid: false,
        format: 'mh_xml',
        nitInCert: nit,
        subjectName,
        keyLoaded: false,
        passwordMatched,
        message:
          'Se leyó el XML del MH, pero no se pudo decodificar la llave DER. Verifica que el archivo .crt no esté corrupto o configura un firmador externo opcional.',
      },
    };
  }

  return {
    keyObject: null,
    validation: {
      valid: false,
      format: 'unknown',
      keyLoaded: false,
      message: 'Formato de certificado no reconocido. Sube el archivo .crt XML descargado de factura.gob.sv o una llave PEM.',
    },
  };
}

export function validateMhCertificate(
  certContent: string,
  certPassword: string
): CertValidationResult {
  return loadPrivateKeyObject(certContent, certPassword).validation;
}

export async function signDteJsonJws(params: {
  dteJson: Record<string, any>;
  nit: string;
  certContent?: string;
  certPassword?: string;
  customSignerUrl?: string;
}): Promise<{ ok: boolean; jws?: string; signerUsed: 'native' | 'external'; error?: string }> {
  // Ruta 1: Firmador externo opcional (ej. svfe-api-firmador en Docker/VPS)
  if (params.customSignerUrl && params.customSignerUrl.trim()) {
    const url = params.customSignerUrl.trim().replace(/\/+$/, '');
    const endpoint = url.endsWith('/firmardocumento') || url.endsWith('/firmardocumento/')
      ? url
      : `${url}/firmardocumento/`;
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nit: params.nit,
          activo: true,
          passwordPri: params.certPassword || '',
          dteJson: params.dteJson,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.status === 'OK' && typeof data?.body === 'string') {
        return { ok: true, jws: data.body, signerUsed: 'external' };
      }
      return {
        ok: false,
        signerUsed: 'external',
        error: data?.body?.mensaje || data?.message || `Error en firmador externo (HTTP ${res.status}).`,
      };
    } catch (err: any) {
      return {
        ok: false,
        signerUsed: 'external',
        error: `No se pudo contactar al firmador externo: ${err?.message || 'Error de red'}`,
      };
    }
  }

  // Ruta 2: Firmador JWS RS512 Nativo en Node.js
  const { keyObject, validation } = loadPrivateKeyObject(
    params.certContent || '',
    params.certPassword || ''
  );

  if (!keyObject || !validation.valid) {
    return {
      ok: false,
      signerUsed: 'native',
      error: validation.message,
    };
  }

  try {
    const headerB64 = toBase64Url(JSON.stringify({ alg: 'RS512' }));
    const payloadB64 = toBase64Url(JSON.stringify(params.dteJson));
    const signingInput = `${headerB64}.${payloadB64}`;

    const signer = crypto.createSign('RSA-SHA512');
    signer.update(signingInput, 'utf8');
    signer.end();
    const signature = signer.sign(keyObject);
    const sigB64 = toBase64Url(signature);

    return {
      ok: true,
      jws: `${signingInput}.${sigB64}`,
      signerUsed: 'native',
    };
  } catch (err: any) {
    return {
      ok: false,
      signerUsed: 'native',
      error: `Error al firmar el DTE en RS512: ${err?.message || 'Fallo criptográfico'}`,
    };
  }
}
