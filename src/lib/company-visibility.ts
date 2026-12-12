import { supabase } from '@/supabase/client';

export const COMPANY_VISIBILITY_CONFIG_KEY = 'module_config';
export const COMPANY_VISIBILITY_EVENT = 'nexway:visibility-updated';
const LOCAL_CACHE_KEY = 'nexway_company_visibility_v1';

export type OptionalModuleKey =
  | 'directorio'
  | 'logistica'
  | 'compras'
  | 'finanzas'
  | 'institutional'
  | 'crm'
  | 'accounting';

export type OptionalTabKey =
  | 'traslados'
  | 'bodegas'
  | 'fraccionamiento'
  | 'produccion'
  | 'kardex_valued'
  | 'cotizaciones'
  | 'quedan'
  | 'nomina'
  | 'bancos'
  | 'anticipos'
  | 'rutas_moto'
  | 'promociones_ia';

export interface CompanyVisibilityConfig {
  singleStoreMode: boolean;
  modules: Record<OptionalModuleKey, boolean>;
  tabs: Record<OptionalTabKey, boolean>;
}

export const DEFAULT_COMPANY_VISIBILITY: CompanyVisibilityConfig = {
  singleStoreMode: false,
  modules: {
    directorio: true,
    logistica: true,
    compras: true,
    finanzas: true,
    institutional: true,
    crm: true,
    accounting: true,
  },
  tabs: {
    traslados: true,
    bodegas: true,
    fraccionamiento: true,
    produccion: true,
    kardex_valued: true,
    cotizaciones: true,
    quedan: true,
    nomina: true,
    bancos: true,
    anticipos: true,
    rutas_moto: true,
    promociones_ia: true,
  },
};

export function normalizeCompanyVisibility(raw: any): CompanyVisibilityConfig {
  if (!raw || typeof raw !== 'object') {
    return {
      singleStoreMode: false,
      modules: { ...DEFAULT_COMPANY_VISIBILITY.modules },
      tabs: { ...DEFAULT_COMPANY_VISIBILITY.tabs },
    };
  }

  const singleStoreMode = Boolean(raw.singleStoreMode);
  const rawMods = raw.modules && typeof raw.modules === 'object' ? raw.modules : {};
  const rawTabs = raw.tabs && typeof raw.tabs === 'object' ? raw.tabs : {};

  // Compatibilidad con claves heredadas de module_config (transfers, quotations, quedan, institutional)
  const legacyInstitutional = typeof raw.institutional === 'boolean' ? raw.institutional : undefined;
  const legacyTransfers = typeof raw.transfers === 'boolean' ? raw.transfers : undefined;
  const legacyQuotations = typeof raw.quotations === 'boolean' ? raw.quotations : undefined;
  const legacyQuedan = typeof raw.quedan === 'boolean' ? raw.quedan : undefined;

  return {
    singleStoreMode,
    modules: {
      directorio: rawMods.directorio !== false,
      logistica: rawMods.logistica !== false,
      compras: rawMods.compras !== false,
      finanzas: rawMods.finanzas !== false,
      institutional:
        typeof rawMods.institutional === 'boolean'
          ? rawMods.institutional
          : legacyInstitutional !== false,
      crm: rawMods.crm !== false,
      accounting: rawMods.accounting !== false,
    },
    tabs: {
      traslados:
        typeof rawTabs.traslados === 'boolean'
          ? rawTabs.traslados
          : legacyTransfers !== false,
      bodegas: rawTabs.bodegas !== false,
      fraccionamiento: rawTabs.fraccionamiento !== false,
      produccion: rawTabs.produccion !== false,
      kardex_valued: rawTabs.kardex_valued !== false,
      cotizaciones:
        typeof rawTabs.cotizaciones === 'boolean'
          ? rawTabs.cotizaciones
          : legacyQuotations !== false,
      quedan:
        typeof rawTabs.quedan === 'boolean'
          ? rawTabs.quedan
          : legacyQuedan !== false,
      nomina: rawTabs.nomina !== false,
      bancos: rawTabs.bancos !== false,
      anticipos: rawTabs.anticipos !== false,
      rutas_moto: rawTabs.rutas_moto !== false,
      promociones_ia: rawTabs.promociones_ia !== false,
    },
  };
}

export function applySingleStorePreset(
  prev: CompanyVisibilityConfig,
  enabled: boolean
): CompanyVisibilityConfig {
  return {
    ...prev,
    singleStoreMode: enabled,
    tabs: {
      ...prev.tabs,
      traslados: !enabled,
    },
  };
}

export function isCompanyModuleVisible(
  cfg: CompanyVisibilityConfig,
  moduleIdOrRoute: string
): boolean {
  const norm = String(moduleIdOrRoute || '').replace(/^\//, '').toLowerCase().trim();
  // Core obligatorio: nunca permitir bloquear Inicio, Facturación ni Gerencia
  if (!norm || norm === 'billing' || norm === 'management' || norm === 'superadmin') {
    return true;
  }
  if (norm in cfg.modules) {
    return cfg.modules[norm as OptionalModuleKey] !== false;
  }
  return true;
}

export function isCompanyTabVisible(
  cfg: CompanyVisibilityConfig,
  tabId: string
): boolean {
  const norm = String(tabId || '').toLowerCase().trim();
  if (norm === 'traslados' || norm === 'transfers') {
    if (cfg.singleStoreMode) return false;
    return cfg.tabs.traslados !== false;
  }
  if (norm === 'kardex-valued' || norm === 'kardex_valued') {
    return cfg.tabs.kardex_valued !== false;
  }
  if (norm === 'rutas-moto' || norm === 'rutas_moto' || norm === 'motociclistas') {
    return cfg.tabs.rutas_moto !== false;
  }
  if (norm === 'promociones-ia' || norm === 'promociones_ia' || norm === 'promociones') {
    return cfg.tabs.promociones_ia !== false;
  }
  if (norm in cfg.tabs) {
    return cfg.tabs[norm as OptionalTabKey] !== false;
  }
  return true;
}

export function readCachedCompanyVisibility(): CompanyVisibilityConfig {
  if (typeof window === 'undefined') return DEFAULT_COMPANY_VISIBILITY;
  try {
    const raw = window.localStorage.getItem(LOCAL_CACHE_KEY);
    if (!raw) return DEFAULT_COMPANY_VISIBILITY;
    return normalizeCompanyVisibility(JSON.parse(raw));
  } catch {
    return DEFAULT_COMPANY_VISIBILITY;
  }
}

export async function loadCompanyVisibilityFromSupabase(): Promise<CompanyVisibilityConfig> {
  try {
    const { data, error } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', COMPANY_VISIBILITY_CONFIG_KEY)
      .maybeSingle();

    if (error || !data?.value) {
      return readCachedCompanyVisibility();
    }
    const normalized = normalizeCompanyVisibility(data.value);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(normalized));
      } catch {
        // ignore
      }
    }
    return normalized;
  } catch {
    return readCachedCompanyVisibility();
  }
}

export async function saveCompanyVisibilityToSupabase(
  cfg: CompanyVisibilityConfig
): Promise<{ ok: boolean; error?: string }> {
  const normalized = normalizeCompanyVisibility(cfg);
  // Mantener también claves heredadas sincronizadas por compatibilidad
  const payload = {
    ...normalized,
    transfers: !normalized.singleStoreMode && normalized.tabs.traslados,
    quotations: normalized.tabs.cotizaciones,
    quedan: normalized.tabs.quedan,
    institutional: normalized.modules.institutional,
    orders: normalized.modules.compras,
    management: true,
  };

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(normalized));
    } catch {
      // ignore
    }
  }

  // Regla AGENTS.md: upsert únicamente con { key, value } (sin updated_at)
  const { error } = await supabase
    .from('system_config')
    .upsert({ key: COMPANY_VISIBILITY_CONFIG_KEY, value: payload }, { onConflict: 'key' });

  if (error) {
    return { ok: false, error: error.message };
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(COMPANY_VISIBILITY_EVENT));
  }
  return { ok: true };
}
