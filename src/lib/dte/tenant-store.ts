import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { verifyHashedOrLegacyPin } from '@/lib/security/pin-hash';
import {
  checkRateLimit,
  clearRateLimit,
  recordRateLimitFailure,
} from '@/lib/security/rate-limiter';
import {
  DEFAULT_HACIENDA_SANDBOX_URL,
  HACIENDA_SANDBOX_CONFIG_KEY,
} from '@/lib/hacienda-sandbox';
import {
  FiscalTenantPublicMeta,
  FiscalTenantsMetaPayload,
  FiscalTenantVaultSecrets,
  HACIENDA_TENANTS_META_KEY,
  HACIENDA_TENANTS_VAULT_KEY,
  DteVaultEnv,
  cleanFiscalDigits,
  resolveAmbienteForMode,
} from './tenant-types';
import { encryptSecret } from './vault-crypto';

export function getServerSupabaseClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    '';
  if (!url || !key) {
    throw new Error('Faltan credenciales de Supabase en el servidor.');
  }
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function createDefaultTenantFromLegacy(
  companyProfile: any,
  legacyCfg: any
): FiscalTenantPublicMeta {
  const comp = companyProfile || {};
  const legacy = legacyCfg || {};
  const nit = cleanFiscalDigits(comp.nit) || '';
  const nrc = cleanFiscalDigits(comp.nrc) || '';
  const companyName = (
    comp.razonSocial ||
    comp.company_name ||
    comp.name ||
    'Empresa Emisora Principal'
  ).trim();
  const commercialName = (
    comp.nombreComercial ||
    comp.commercial_name ||
    companyName
  ).trim();
  const distrito = String(comp.distrito || '').trim();
  const rawAddress = String(comp.address || 'San Salvador, El Salvador').trim();
  const fullAddress =
    distrito && !rawAddress.toLowerCase().includes(distrito.toLowerCase())
      ? `${rawAddress}, Distrito de ${distrito}`
      : rawAddress;

  return {
    id: 'tenant-principal',
    label: commercialName || 'Empresa Principal',
    isDefault: true,
    mode: 'simulator',
    ambiente: legacy.ambiente === '01' ? '01' : '00',
    normativa: 'v2.0',
    autoTransmit: legacy.autoTransmit !== false,
    simulatorBaseUrl: legacy.baseUrl || DEFAULT_HACIENDA_SANDBOX_URL,
    customSignerUrl: '',
    companyName,
    commercialName,
    nit,
    nrc,
    codActividad: cleanFiscalDigits(comp.codActividad || comp.cod_actividad) || '46630',
    descActividad: (
      comp.actividadEconomica ||
      comp.desc_actividad ||
      comp.giro ||
      'Actividad comercial general'
    ).trim(),
    tipoEstablecimiento: comp.tipoEstablecimiento || '02',
    departamento: (comp.departmentCode || comp.departamento || '06')
      .toString()
      .padStart(2, '0')
      .slice(0, 2),
    municipio: (comp.municipalityCode || comp.municipio || '23')
      .toString()
      .padStart(2, '0')
      .slice(0, 2),
    address: fullAddress,
    phone: cleanFiscalDigits(comp.telefono || comp.phone) || '',
    email: (comp.correo || comp.email || '').trim(),
    codEstableMH: (comp.codEstableMH || legacy.codEstableMH || 'M001').toUpperCase(),
    codPuntoVentaMH: (comp.codPuntoVentaMH || legacy.codPuntoVentaMH || 'P001').toUpperCase(),
    testApiUser: nit,
    hasTestApiPassword: false,
    hasTestCert: false,
    testCertFileName: null,
    hasTestCertPassword: false,
    testLastAuthAt: null,
    testLastAuthOk: false,
    prodApiUser: nit,
    hasProdApiPassword: false,
    hasProdCert: false,
    prodCertFileName: null,
    hasProdCertPassword: false,
    prodLastAuthAt: null,
    prodLastAuthOk: false,
    updatedAt: new Date().toISOString(),
  };
}

export function hydratePublicMetaFlags(
  meta: FiscalTenantPublicMeta,
  vault?: FiscalTenantVaultSecrets
): FiscalTenantPublicMeta {
  const testV = vault?.test || {};
  const prodV = vault?.prod || {};
  return {
    ...meta,
    normativa: 'v2.0',
    ambiente: resolveAmbienteForMode(meta.mode),
    testApiUser: testV.apiUser || meta.testApiUser || cleanFiscalDigits(meta.nit),
    hasTestApiPassword: Boolean(testV.apiPasswordEnc),
    hasTestCert: Boolean(testV.certContentEnc),
    testCertFileName: testV.certFileName || meta.testCertFileName || null,
    hasTestCertPassword: Boolean(testV.certPasswordEnc),
    testLastAuthAt: testV.lastAuthAt || meta.testLastAuthAt || null,
    testLastAuthOk: Boolean(testV.lastAuthOk),
    prodApiUser: prodV.apiUser || meta.prodApiUser || cleanFiscalDigits(meta.nit),
    hasProdApiPassword: Boolean(prodV.apiPasswordEnc),
    hasProdCert: Boolean(prodV.certContentEnc),
    prodCertFileName: prodV.certFileName || meta.prodCertFileName || null,
    hasProdCertPassword: Boolean(prodV.certPasswordEnc),
    prodLastAuthAt: prodV.lastAuthAt || meta.prodLastAuthAt || null,
    prodLastAuthOk: Boolean(prodV.lastAuthOk),
  };
}

export async function loadTenantsStoreServer(): Promise<{
  activeTenantId: string;
  tenants: FiscalTenantPublicMeta[];
  vault: Record<string, FiscalTenantVaultSecrets>;
}> {
  const sb = getServerSupabaseClient();
  const { data } = await sb
    .from('system_config')
    .select('key, value')
    .in('key', [
      HACIENDA_TENANTS_META_KEY,
      HACIENDA_TENANTS_VAULT_KEY,
      'company_profile',
      HACIENDA_SANDBOX_CONFIG_KEY,
    ]);

  const map = new Map<string, any>();
  for (const row of data || []) {
    map.set(row.key, row.value);
  }

  const rawMeta = map.get(HACIENDA_TENANTS_META_KEY) as FiscalTenantsMetaPayload | undefined;
  const rawVault = (map.get(HACIENDA_TENANTS_VAULT_KEY) || {}) as Record<
    string,
    FiscalTenantVaultSecrets
  >;

  let tenants: FiscalTenantPublicMeta[] = Array.isArray(rawMeta?.tenants)
    ? rawMeta.tenants
    : [];

  if (tenants.length === 0) {
    const bootstrapped = createDefaultTenantFromLegacy(
      map.get('company_profile'),
      map.get(HACIENDA_SANDBOX_CONFIG_KEY)
    );
    tenants = [bootstrapped];
  }

  const hydrated = tenants.map((t) => hydratePublicMetaFlags(t, rawVault[t.id]));
  const activeTenantId =
    rawMeta?.activeTenantId && hydrated.some((t) => t.id === rawMeta.activeTenantId)
      ? rawMeta.activeTenantId
      : hydrated[0].id;

  return {
    activeTenantId,
    tenants: hydrated,
    vault: rawVault,
  };
}

export async function saveTenantsStoreServer(params: {
  activeTenantId: string;
  tenants: FiscalTenantPublicMeta[];
  vault: Record<string, FiscalTenantVaultSecrets>;
}): Promise<void> {
  const sb = getServerSupabaseClient();
  const cleanTenants = params.tenants.map((t) => hydratePublicMetaFlags(t, params.vault[t.id]));
  const metaPayload: FiscalTenantsMetaPayload = {
    activeTenantId: params.activeTenantId,
    tenants: cleanTenants,
  };

  // Upsert estrictamente con { key, value } (system_config no tiene updated_at)
  const { error: metaErr } = await sb.from('system_config').upsert(
    { key: HACIENDA_TENANTS_META_KEY, value: metaPayload },
    { onConflict: 'key' }
  );
  if (metaErr) throw metaErr;

  const { error: vaultErr } = await sb.from('system_config').upsert(
    { key: HACIENDA_TENANTS_VAULT_KEY, value: params.vault },
    { onConflict: 'key' }
  );
  if (vaultErr) throw vaultErr;

  // Sincronizar también la clave legacy hacienda_sandbox_config para compatibilidad con módulos previos
  const active = cleanTenants.find((t) => t.id === params.activeTenantId) || cleanTenants[0];
  if (active) {
    await sb.from('system_config').upsert(
      {
        key: HACIENDA_SANDBOX_CONFIG_KEY,
        value: {
          enabled: true,
          autoTransmit: active.autoTransmit,
          ambiente: active.ambiente,
          baseUrl: active.simulatorBaseUrl || DEFAULT_HACIENDA_SANDBOX_URL,
          codEstableMH: active.codEstableMH || 'M001',
          codPuntoVentaMH: active.codPuntoVentaMH || 'P001',
          mode: active.mode,
          activeTenantId: active.id,
        },
      },
      { onConflict: 'key' }
    );
  }
}

export async function getActiveTenantAndSecretsServer(requestedTenantId?: string | null): Promise<{
  tenant: FiscalTenantPublicMeta;
  secrets: FiscalTenantVaultSecrets;
  store: {
    activeTenantId: string;
    tenants: FiscalTenantPublicMeta[];
    vault: Record<string, FiscalTenantVaultSecrets>;
  };
}> {
  const store = await loadTenantsStoreServer();
  const tenant =
    (requestedTenantId && store.tenants.find((t) => t.id === requestedTenantId)) ||
    store.tenants.find((t) => t.id === store.activeTenantId) ||
    store.tenants[0];
  const secrets: FiscalTenantVaultSecrets = store.vault[tenant.id] || {
    tenantId: tenant.id,
    test: {},
    prod: {},
  };
  return { tenant, secrets, store };
}

export async function updateTenantTokenCacheServer(params: {
  tenantId: string;
  env: DteVaultEnv;
  token?: string | null;
  expiresAt?: string | null;
  authOk: boolean;
}): Promise<void> {
  const store = await loadTenantsStoreServer();
  const prev = store.vault[params.tenantId] || {
    tenantId: params.tenantId,
    test: {},
    prod: {},
  };
  const nowIso = new Date().toISOString();
  const envData = { ...(prev[params.env] || {}) };
  if (params.token) {
    envData.cachedTokenEnc = encryptSecret(params.token);
    envData.tokenExpiresAt = params.expiresAt || new Date(Date.now() + 20 * 3600 * 1000).toISOString();
  } else if (params.token === null) {
    envData.cachedTokenEnc = '';
    envData.tokenExpiresAt = null;
  }
  envData.lastAuthAt = nowIso;
  envData.lastAuthOk = params.authOk;

  store.vault[params.tenantId] = {
    ...prev,
    [params.env]: envData,
  };
  await saveTenantsStoreServer(store);
}

/**
 * Verificación de PIN de autorización interna en servidor (unificada con Gestión de Usuarios y PIN maestro).
 * Obligatoria para cambiar a modo MH Pruebas (00) o MH Producción (01).
 */
export async function verifyInternalAuthPinServer(
  inputPin: string,
  userEmail?: string | null,
  req?: Request | null
): Promise<{ ok: boolean; authorizedBy?: string; reason?: string }> {
  const cleanPin = (inputPin || '').trim();
  if (!cleanPin) {
    return { ok: false, reason: 'Debes ingresar el PIN de autorización interno.' };
  }

  const rlReq = req || new Request('https://internal.nexway.local');
  const rlId = (userEmail || 'internal-admin-pin').trim().toLowerCase();
  const rl = await checkRateLimit({ req: rlReq, action: 'PIN_VERIFY', identifier: rlId });
  if (!rl.allowed) {
    return {
      ok: false,
      reason: rl.message || 'Demasiados intentos de PIN fallidos. Espera unos minutos antes de reintentar.',
    };
  }

  const sb = getServerSupabaseClient();
  const [cfgRes, profilesRes] = await Promise.all([
    sb
      .from('system_config')
      .select('key, value')
      .in('key', ['credit_override_settings', 'app_users_registry']),
    sb.from('profiles').select('email, full_name, role, status, permissions'),
  ]);

  const cfgMap = new Map<string, any>();
  for (const row of cfgRes.data || []) {
    cfgMap.set(row.key, row.value);
  }

  const profiles = profilesRes.data || [];
  const registry: any[] = Array.isArray(cfgMap.get('app_users_registry'))
    ? cfgMap.get('app_users_registry')
    : [];
  const masterPin = (
    cfgMap.get('credit_override_settings')?.managerPinHash ||
    cfgMap.get('credit_override_settings')?.managerPin ||
    ''
  ).toString().trim();

  // 1. Verificar PIN personal del usuario que solicita (con hash scrypt + migración segura)
  if (userEmail) {
    const cleanEmail = userEmail.trim().toLowerCase();
    const prof = profiles.find((p: any) => (p.email || '').toLowerCase() === cleanEmail);
    const profPin = (prof?.permissions?.pin_hash || prof?.permissions?.pin_code || '').toString().trim();
    if (profPin && verifyHashedOrLegacyPin(cleanPin, profPin).match) {
      await clearRateLimit({ req: rlReq, action: 'PIN_VERIFY', identifier: rlId });
      return { ok: true, authorizedBy: prof?.full_name || cleanEmail };
    }
    const reg = registry.find((r: any) => (r.email || '').toLowerCase() === cleanEmail);
    const regPin = (reg?.pin_hash || reg?.pin_code || '').toString().trim();
    if (regPin && verifyHashedOrLegacyPin(cleanPin, regPin).match) {
      await clearRateLimit({ req: rlReq, action: 'PIN_VERIFY', identifier: rlId });
      return { ok: true, authorizedBy: reg?.full_name || cleanEmail };
    }
  }

  // 2. Verificar PIN de cualquier Administrador / Gerencia / Encargado activo
  const privilegedRoles = ['admin', 'administrador', 'gerencia', 'gerente', 'encargado', 'supervisor'];
  for (const p of profiles) {
    const isActive = (p.status || 'Activo').toString().toLowerCase() !== 'inactivo';
    const roleLower = (p.role || '').toString().toLowerCase();
    const pPin = (p.permissions?.pin_hash || p.permissions?.pin_code || '').toString().trim();
    if (isActive && privilegedRoles.some((r) => roleLower.includes(r)) && pPin && verifyHashedOrLegacyPin(cleanPin, pPin).match) {
      await clearRateLimit({ req: rlReq, action: 'PIN_VERIFY', identifier: rlId });
      return { ok: true, authorizedBy: p.full_name || p.email || 'Administrador' };
    }
  }
  for (const r of registry) {
    const isActive = (r.status || 'Activo').toString().toLowerCase() !== 'inactivo';
    const roleLower = (r.role || '').toString().toLowerCase();
    const rPin = (r.pin_hash || r.pin_code || '').toString().trim();
    if (isActive && privilegedRoles.some((pr) => roleLower.includes(pr)) && rPin && verifyHashedOrLegacyPin(cleanPin, rPin).match) {
      await clearRateLimit({ req: rlReq, action: 'PIN_VERIFY', identifier: rlId });
      return { ok: true, authorizedBy: r.full_name || r.email || 'Administrador' };
    }
  }

  // 3. Verificar PIN maestro configurado (hash scrypt o legado)
  if (masterPin && verifyHashedOrLegacyPin(cleanPin, masterPin).match) {
    await clearRateLimit({ req: rlReq, action: 'PIN_VERIFY', identifier: rlId });
    return { ok: true, authorizedBy: 'PIN Maestro Administrativo' };
  }

  await recordRateLimitFailure({ req: rlReq, action: 'PIN_VERIFY', identifier: rlId });
  return {
    ok: false,
    reason: 'PIN de autorización interno incorrecto. Verifica tu PIN en Gerencia → Gestión de Usuarios.',
  };
}
