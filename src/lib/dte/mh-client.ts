import {
  DteVaultEnv,
  FiscalTenantPublicMeta,
  FiscalTenantVaultSecrets,
  MH_ENDPOINTS,
  cleanFiscalDigits,
  resolveAmbienteForMode,
  resolveVaultEnvForMode,
} from './tenant-types';
import { decryptSecret } from './vault-crypto';
import { signDteJsonJws, validateMhCertificate } from './mh-signer';
import { updateTenantTokenCacheServer } from './tenant-store';

export interface MhAuthResult {
  ok: boolean;
  token?: string;
  fromCache?: boolean;
  endpoint: string;
  message: string;
  raw?: any;
}

export interface MhTransmissionResult {
  ok: boolean;
  httpStatus?: number;
  estado: 'PROCESADO' | 'RECHAZADO' | 'ERROR';
  selloRecibido: string | null;
  codigoGeneracion: string | null;
  numeroControl: string | null;
  fhaRecibido: string | null;
  codigoMsg: string | null;
  descripcionMsg: string | null;
  observaciones: string[];
  signedJws?: string | null;
  dteJson: any;
  modeUsed: 'simulator' | 'mh_test' | 'mh_prod';
  rawResponse?: any;
}

export function getMhBaseUrl(mode: 'mh_test' | 'mh_prod'): string {
  return mode === 'mh_prod' ? MH_ENDPOINTS.mh_prod : MH_ENDPOINTS.mh_test;
}

export async function authenticateWithMh(params: {
  tenant: FiscalTenantPublicMeta;
  secrets: FiscalTenantVaultSecrets;
  env: DteVaultEnv;
  forceRefresh?: boolean;
}): Promise<MhAuthResult> {
  const mode = params.env === 'prod' ? 'mh_prod' : 'mh_test';
  const baseUrl = getMhBaseUrl(mode);
  const endpoint = `${baseUrl}/seguridad/auth`;
  const envSecrets = params.secrets[params.env] || {};

  const apiUser = cleanFiscalDigits(envSecrets.apiUser || params.tenant.nit);
  const apiPassword = decryptSecret(envSecrets.apiPasswordEnc);

  if (!apiUser || !apiPassword) {
    return {
      ok: false,
      endpoint,
      message: `Faltan credenciales API de Hacienda (${params.env === 'prod' ? 'Producción' : 'Pruebas'}) en la bóveda de esta empresa.`,
    };
  }

  // Usar token en caché si aún tiene al menos 15 minutos de vida útil
  if (!params.forceRefresh && envSecrets.cachedTokenEnc && envSecrets.tokenExpiresAt) {
    const expMs = new Date(envSecrets.tokenExpiresAt).getTime();
    if (Number.isFinite(expMs) && expMs - Date.now() > 15 * 60 * 1000) {
      const cached = decryptSecret(envSecrets.cachedTokenEnc);
      if (cached) {
        return {
          ok: true,
          token: cached,
          fromCache: true,
          endpoint,
          message: 'Token JWT activo en caché.',
        };
      }
    }
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const formBody = new URLSearchParams();
    formBody.set('user', apiUser);
    formBody.set('pwd', apiPassword);

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'ERP-NEXWAY-DTE-v2/2.0',
      },
      body: formBody.toString(),
      signal: controller.signal,
    });

    const data = await res.json().catch(() => null);
    const token: string | undefined = data?.body?.token || data?.token;

    if (res.ok && data?.status === 'OK' && token) {
      const normalizedToken = token.startsWith('Bearer ') ? token : `Bearer ${token}`;
      // MH Pruebas dura ~48h, Producción ~24h; guardamos margen seguro de 20h
      const expiresAt = new Date(Date.now() + 20 * 3600 * 1000).toISOString();
      await updateTenantTokenCacheServer({
        tenantId: params.tenant.id,
        env: params.env,
        token: normalizedToken,
        expiresAt,
        authOk: true,
      });
      return {
        ok: true,
        token: normalizedToken,
        fromCache: false,
        endpoint,
        message: 'Autenticación exitosa con el Ministerio de Hacienda.',
        raw: data,
      };
    }

    await updateTenantTokenCacheServer({
      tenantId: params.tenant.id,
      env: params.env,
      token: null,
      authOk: false,
    });

    return {
      ok: false,
      endpoint,
      message:
        data?.body?.descripcionMsg ||
        data?.body?.message ||
        data?.message ||
        `Hacienda rechazó la autenticación (HTTP ${res.status}).`,
      raw: data,
    };
  } catch (err: any) {
    return {
      ok: false,
      endpoint,
      message:
        err?.name === 'AbortError'
          ? 'Tiempo de espera agotado al autenticar con Hacienda (15s).'
          : `Error de red al autenticar con Hacienda: ${err?.message || 'Sin conexión'}`,
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function runPreFlightDiagnostics(params: {
  tenant: FiscalTenantPublicMeta;
  secrets: FiscalTenantVaultSecrets;
  env: DteVaultEnv;
}) {
  const envSecrets = params.secrets[params.env] || {};
  const certContent = decryptSecret(envSecrets.certContentEnc);
  const certPassword = decryptSecret(envSecrets.certPasswordEnc);

  const certCheck = params.tenant.customSignerUrl
    ? {
        valid: true,
        format: 'mh_xml' as const,
        keyLoaded: true,
        message: `Firmador externo configurado (${params.tenant.customSignerUrl}).`,
      }
    : validateMhCertificate(certContent, certPassword);

  const authCheck = await authenticateWithMh({
    tenant: params.tenant,
    secrets: params.secrets,
    env: params.env,
    forceRefresh: true,
  });

  return {
    ok: certCheck.valid && authCheck.ok,
    certCheck,
    authCheck: {
      ok: authCheck.ok,
      endpoint: authCheck.endpoint,
      message: authCheck.message,
      fromCache: authCheck.fromCache,
    },
  };
}

export async function transmitOfficialDocument(params: {
  tenant: FiscalTenantPublicMeta;
  secrets: FiscalTenantVaultSecrets;
  payloadType: 'dte' | 'invalidation' | 'contingency';
  documentJson: Record<string, any>;
  idEnvio?: number;
}): Promise<MhTransmissionResult> {
  const mode = params.tenant.mode === 'mh_prod' ? 'mh_prod' : 'mh_test';
  const env: DteVaultEnv = resolveVaultEnvForMode(mode);
  const ambiente = resolveAmbienteForMode(mode);
  const baseUrl = getMhBaseUrl(mode);
  const envSecrets = params.secrets[env] || {};

  const certContent = decryptSecret(envSecrets.certContentEnc);
  const certPassword = decryptSecret(envSecrets.certPasswordEnc);

  // 1. Firmar JWS
  const signRes = await signDteJsonJws({
    dteJson: params.documentJson,
    nit: cleanFiscalDigits(params.tenant.nit),
    certContent,
    certPassword,
    customSignerUrl: params.tenant.customSignerUrl,
  });

  if (!signRes.ok || !signRes.jws) {
    return {
      ok: false,
      estado: 'ERROR',
      selloRecibido: null,
      codigoGeneracion: params.documentJson?.identificacion?.codigoGeneracion || null,
      numeroControl: params.documentJson?.identificacion?.numeroControl || null,
      fhaRecibido: null,
      codigoMsg: 'SIGN_ERR',
      descripcionMsg: signRes.error || 'No se pudo firmar el documento.',
      observaciones: [signRes.error || 'Verifica el certificado .crt y contraseña privada en Bóveda.'],
      signedJws: null,
      dteJson: params.documentJson,
      modeUsed: mode,
    };
  }

  // 2. Autenticar (con caché + 1 reintento si devuelve 401)
  let auth = await authenticateWithMh({
    tenant: params.tenant,
    secrets: params.secrets,
    env,
  });

  if (!auth.ok || !auth.token) {
    return {
      ok: false,
      estado: 'ERROR',
      selloRecibido: null,
      codigoGeneracion: params.documentJson?.identificacion?.codigoGeneracion || null,
      numeroControl: params.documentJson?.identificacion?.numeroControl || null,
      fhaRecibido: null,
      codigoMsg: 'AUTH_ERR',
      descripcionMsg: auth.message,
      observaciones: [auth.message],
      signedJws: signRes.jws,
      dteJson: params.documentJson,
      modeUsed: mode,
    };
  }

  const endpoint =
    params.payloadType === 'invalidation'
      ? `${baseUrl}/fesv/anulardte`
      : params.payloadType === 'contingency'
      ? `${baseUrl}/fesv/contingencia`
      : `${baseUrl}/fesv/recepciondte`;

  const requestBody =
    params.payloadType === 'invalidation'
      ? {
          ambiente,
          idEnvio: params.idEnvio || 1,
          version: Number(params.documentJson?.identificacion?.version) || 2,
          documento: signRes.jws,
        }
      : params.payloadType === 'contingency'
      ? {
          nit: cleanFiscalDigits(params.tenant.nit),
          documento: signRes.jws,
        }
      : {
          ambiente,
          idEnvio: params.idEnvio || 1,
          version: Number(params.documentJson?.identificacion?.version) || 1,
          tipoDte: params.documentJson?.identificacion?.tipoDte || '01',
          documento: signRes.jws,
          codigoGeneracion: params.documentJson?.identificacion?.codigoGeneracion,
        };

  const sendWithToken = async (token: string) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: token,
          'User-Agent': 'ERP-NEXWAY-DTE-v2/2.0',
        },
        body: JSON.stringify(requestBody),
        signal: controller.signal,
      });
      const data = await res.json().catch(() => null);
      return { res, data };
    } finally {
      clearTimeout(timeout);
    }
  };

  try {
    let { res, data } = await sendWithToken(auth.token);

    // Reintentar una vez si el token en caché expiró (HTTP 401)
    if (res.status === 401 && auth.fromCache) {
      auth = await authenticateWithMh({
        tenant: params.tenant,
        secrets: params.secrets,
        env,
        forceRefresh: true,
      });
      if (auth.ok && auth.token) {
        ({ res, data } = await sendWithToken(auth.token));
      }
    }

    if (!data) {
      return {
        ok: false,
        httpStatus: res.status,
        estado: 'ERROR',
        selloRecibido: null,
        codigoGeneracion: params.documentJson?.identificacion?.codigoGeneracion || null,
        numeroControl: params.documentJson?.identificacion?.numeroControl || null,
        fhaRecibido: null,
        codigoMsg: String(res.status),
        descripcionMsg: `Respuesta vacía o no JSON de Hacienda (HTTP ${res.status}).`,
        observaciones: [`Endpoint: ${endpoint}`],
        signedJws: signRes.jws,
        dteJson: params.documentJson,
        modeUsed: mode,
      };
    }

    const rawEstado = (data.estado || '').toString().toUpperCase();
    const isOk =
      rawEstado === 'PROCESADO' ||
      rawEstado === 'RECIBIDO' ||
      Boolean(data.selloRecibido && res.ok);

    return {
      ok: isOk,
      httpStatus: res.status,
      estado: isOk ? 'PROCESADO' : 'RECHAZADO',
      selloRecibido: data.selloRecibido || null,
      codigoGeneracion:
        data.codigoGeneracion || params.documentJson?.identificacion?.codigoGeneracion || null,
      numeroControl: params.documentJson?.identificacion?.numeroControl || null,
      fhaRecibido: data.fhProcesamiento || data.fhaRecibido || null,
      codigoMsg: data.codigoMsg || null,
      descripcionMsg: data.descripcionMsg || null,
      observaciones: Array.isArray(data.observaciones) ? data.observaciones : [],
      signedJws: signRes.jws,
      dteJson: params.documentJson,
      modeUsed: mode,
      rawResponse: data,
    };
  } catch (err: any) {
    return {
      ok: false,
      estado: 'ERROR',
      selloRecibido: null,
      codigoGeneracion: params.documentJson?.identificacion?.codigoGeneracion || null,
      numeroControl: params.documentJson?.identificacion?.numeroControl || null,
      fhaRecibido: null,
      codigoMsg: 'NET_ERR',
      descripcionMsg:
        err?.name === 'AbortError'
          ? 'Tiempo de espera agotado conectando con Hacienda (20s).'
          : err?.message || 'Error de conexión con Hacienda.',
      observaciones: [err?.message || 'Error de red'],
      signedJws: signRes.jws,
      dteJson: params.documentJson,
      modeUsed: mode,
    };
  }
}
