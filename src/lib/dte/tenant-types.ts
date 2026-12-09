export type DteTransmissionMode = 'simulator' | 'mh_test' | 'mh_prod';
export type DteAmbiente = '00' | '01';
export type DteTipoDocumento = '01' | '03' | '04' | '05' | '06' | '07' | '11' | '14';
export type DteVaultEnv = 'test' | 'prod';

export const MH_ENDPOINTS = {
  mh_test: 'https://apitest.dtes.mh.gob.sv',
  mh_prod: 'https://api.dtes.mh.gob.sv',
} as const;

export const HACIENDA_TENANTS_META_KEY = 'hacienda_fiscal_tenants_meta';
export const HACIENDA_TENANTS_VAULT_KEY = 'hacienda_fiscal_tenants_vault';

export interface FiscalTenantPublicMeta {
  id: string;
  label: string;
  isDefault?: boolean;
  mode: DteTransmissionMode;
  ambiente: DteAmbiente;
  normativa: 'v2.0';
  autoTransmit: boolean;
  simulatorBaseUrl: string;
  customSignerUrl?: string;

  // Datos fiscales del Emisor (Multi-tenant)
  companyName: string;
  commercialName: string;
  nit: string;
  nrc: string;
  codActividad: string;
  descActividad: string;
  tipoEstablecimiento: string;
  departamento: string;
  municipio: string;
  address: string;
  phone: string;
  email: string;
  codEstableMH: string;
  codPuntoVentaMH: string;

  // Estado seguro de credenciales por ambiente (sin exponer secretos)
  testApiUser: string;
  hasTestApiPassword: boolean;
  hasTestCert: boolean;
  testCertFileName?: string | null;
  hasTestCertPassword: boolean;
  testLastAuthAt?: string | null;
  testLastAuthOk?: boolean;

  prodApiUser: string;
  hasProdApiPassword: boolean;
  hasProdCert: boolean;
  prodCertFileName?: string | null;
  hasProdCertPassword: boolean;
  prodLastAuthAt?: string | null;
  prodLastAuthOk?: boolean;

  updatedAt: string;
}

export interface FiscalTenantEnvVaultSecrets {
  apiUser?: string;
  apiPasswordEnc?: string;
  certFileName?: string | null;
  certContentEnc?: string;
  certPasswordEnc?: string;
  cachedTokenEnc?: string;
  tokenExpiresAt?: string | null;
  lastAuthAt?: string | null;
  lastAuthOk?: boolean;
}

export interface FiscalTenantVaultSecrets {
  tenantId: string;
  test: FiscalTenantEnvVaultSecrets;
  prod: FiscalTenantEnvVaultSecrets;
}

export interface FiscalTenantsMetaPayload {
  activeTenantId: string;
  tenants: FiscalTenantPublicMeta[];
}

export interface FiscalTenantUpsertInput {
  id?: string;
  label?: string;
  mode?: DteTransmissionMode;
  autoTransmit?: boolean;
  simulatorBaseUrl?: string;
  customSignerUrl?: string;
  companyName?: string;
  commercialName?: string;
  nit?: string;
  nrc?: string;
  codActividad?: string;
  descActividad?: string;
  tipoEstablecimiento?: string;
  departamento?: string;
  municipio?: string;
  address?: string;
  phone?: string;
  email?: string;
  codEstableMH?: string;
  codPuntoVentaMH?: string;

  // Credenciales opcionales (si se dejan vacías se conservan las existentes en bóveda)
  testApiUser?: string;
  testApiPassword?: string;
  testCertFileName?: string;
  testCertContent?: string;
  testCertPassword?: string;

  prodApiUser?: string;
  prodApiPassword?: string;
  prodCertFileName?: string;
  prodCertContent?: string;
  prodCertPassword?: string;
}

export function resolveAmbienteForMode(mode: DteTransmissionMode): DteAmbiente {
  return mode === 'mh_prod' ? '01' : '00';
}

export function resolveVaultEnvForMode(mode: DteTransmissionMode): DteVaultEnv {
  return mode === 'mh_prod' ? 'prod' : 'test';
}

export function cleanFiscalDigits(val?: string | null): string {
  return (val || '').replace(/[^0-9]/g, '');
}
