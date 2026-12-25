import { supabase } from '@/supabase/client';

export const COMPANY_VISIBILITY_CONFIG_KEY = 'module_config';
export const COMPANY_VISIBILITY_EVENT = 'nexway:visibility-updated';
const LOCAL_CACHE_KEY = 'nexway_company_visibility_v1';

export type OptionalModuleKey =
  | 'billing'
  | 'directorio'
  | 'logistica'
  | 'compras'
  | 'finanzas'
  | 'rrhh'
  | 'institutional'
  | 'crm'
  | 'accounting';

export type OptionalTabKey =
  // Logística
  | 'inventario'
  | 'bodegas'
  | 'fraccionamiento'
  | 'produccion'
  | 'traslados'
  | 'kardex_valued'
  | 'hoja_pedido'
  | 'descargos_dte'
  // Facturación / POS
  | 'billing_facturacion'
  | 'billing_historial'
  | 'billing_ajustes'
  | 'billing_arqueo'
  | 'billing_creditos'
  | 'cotizaciones'
  // Compras
  | 'compras_registro'
  | 'compras_ordenes'
  | 'compras_bandeja_dte'
  // Finanzas
  | 'finanzas_cxc'
  | 'finanzas_cxp'
  | 'quedan'
  | 'nomina'
  | 'bancos'
  | 'anticipos'
  // CRM
  | 'rutas_moto'
  | 'promociones_ia'
  // Contabilidad
  | 'contab_diario'
  | 'contab_libros_iva'
  | 'contab_centro_mh';

export type OptionalSubTabKey =
  | 'logistica_existencias'
  | 'logistica_catalogo'
  | 'logistica_toma_fisica'
  | 'logistica_combos'
  | 'logistica_vinculacion_codigos'
  | 'logistica_descargo_correo'
  | 'logistica_descargo_manual'
  | 'billing_conteo_rutinario'
  | 'billing_precio_especial'
  | 'finanzas_remesas';

export interface CompanyVisibilityConfig {
  singleStoreMode: boolean;
  inventoryOnlyMode?: boolean;
  modules: Record<OptionalModuleKey, boolean>;
  tabs: Record<OptionalTabKey, boolean>;
  subtabs: Record<OptionalSubTabKey, boolean>;
}

export interface VisibilityTreeSubTab {
  key: OptionalSubTabKey;
  label: string;
  desc: string;
}

export interface VisibilityTreeTab {
  key: OptionalTabKey;
  label: string;
  desc: string;
  subtabs?: VisibilityTreeSubTab[];
}

export interface VisibilityTreeModule {
  key: OptionalModuleKey;
  label: string;
  desc: string;
  tabs: VisibilityTreeTab[];
}

export const VISIBILITY_TREE: VisibilityTreeModule[] = [
  {
    key: 'billing',
    label: 'Facturación y POS',
    desc: 'Emisión de DTE (CF/CCF), caja, arqueo, cotizaciones y abonos (apagar si usan otro facturador)',
    tabs: [
      {
        key: 'billing_facturacion',
        label: 'Venta / POS',
        desc: 'Punto de venta y cobro rápido',
        subtabs: [
          { key: 'billing_conteo_rutinario', label: 'Conteo Rutinario en Caja', desc: 'Botón de conteo físico rápido en Sala de Ventas' },
          { key: 'billing_precio_especial', label: 'Precios Especiales', desc: 'Listas y precios negociados en caja' },
        ],
      },
      { key: 'billing_historial', label: 'Historial de Facturas', desc: 'Reimpresión, reenvío e invalidación DTE' },
      { key: 'billing_ajustes', label: 'Ajustes y Devoluciones (NC / ND)', desc: 'Notas de crédito, débito y retornos' },
      { key: 'billing_arqueo', label: 'Arqueo / Cierre de Caja', desc: 'Conteo de efectivo, fondo base y remesas' },
      { key: 'billing_creditos', label: 'Créditos y Abonos', desc: 'Cobro de facturas al crédito en caja' },
      { key: 'cotizaciones', label: 'Cotizaciones', desc: 'Proformas y conversión a factura' },
    ],
  },
  {
    key: 'logistica',
    label: 'Logística e Inventario',
    desc: 'Existencias, catálogo, bodegas, producción, traslados, kárdex y descargos DTE externos',
    tabs: [
      {
        key: 'inventario',
        label: '1. Inventario & Catálogo',
        desc: 'Existencias, maestro de productos y toma física',
        subtabs: [
          { key: 'logistica_existencias', label: 'Existencias por Bodega', desc: 'Vista de stock actual y alertas' },
          { key: 'logistica_catalogo', label: 'Catálogo Maestro y Categorías', desc: 'Alta, edición de precios y categorías' },
          { key: 'logistica_toma_fisica', label: 'Toma Física Diaria', desc: 'Conteos cíclicos y ajustes con PIN' },
          { key: 'logistica_combos', label: 'Complementos / Kits', desc: 'Armado de combos de productos' },
          { key: 'logistica_vinculacion_codigos', label: 'Vinculación de Códigos', desc: 'Equivalencias SKU interno ↔ proveedor/externo' },
        ],
      },
      { key: 'bodegas', label: '2. Bodegas, Sucursales y Cajas', desc: 'Administración de almacenes y estaciones' },
      { key: 'fraccionamiento', label: '3. Fraccionamiento & Envasado', desc: 'División de galones y envases' },
      { key: 'produccion', label: '4. Producción & Fórmulas BOM', desc: 'Recetas y manufactura interna' },
      { key: 'traslados', label: '5. Traslados entre Bodegas', desc: 'Ocultar si solo operas 1 sucursal' },
      { key: 'kardex_valued', label: '6. Kardex Valorizado FIFO', desc: 'Movimientos detallados y valuación' },
      { key: 'hoja_pedido', label: '7. Hoja de Pedido (Bodega)', desc: 'Requisiciones internas de reposición' },
      {
        key: 'descargos_dte',
        label: '8. Descargos DTE Externos (JSON)',
        desc: 'Descuento automático por correo, arrastrar JSON/ZIP y manual',
        subtabs: [
          { key: 'logistica_descargo_correo', label: 'Auto-descargo por Correo', desc: 'Recepción automática desde facturador externo' },
          { key: 'logistica_descargo_manual', label: 'Registro Manual de Contingencia', desc: 'Salida manual cuando no llega el JSON' },
        ],
      },
    ],
  },
  {
    key: 'compras',
    label: 'Abastecimiento y Compras',
    desc: 'Registro de compras, órdenes de compra y bandeja DTE de proveedores',
    tabs: [
      { key: 'compras_registro', label: 'Ingreso de Compras', desc: 'Facturas de proveedores y entrada a stock' },
      { key: 'compras_ordenes', label: 'Órdenes de Compra (OC)', desc: 'Ciclo de solicitud, emisión y recepción' },
      { key: 'compras_bandeja_dte', label: 'Bandeja DTE Proveedores', desc: 'Importación automática de JSON recibidos' },
    ],
  },
  {
    key: 'directorio',
    label: 'Directorio Comercial',
    desc: 'Clientes, proveedores, límites de crédito y expedientes',
    tabs: [],
  },
  {
    key: 'finanzas',
    label: 'Finanzas y Créditos',
    desc: 'CXC, CXP, Quedan, bancos, remesas y nómina',
    tabs: [
      {
        key: 'finanzas_cxc',
        label: 'Cuentas por Cobrar (CXC)',
        desc: 'Cartera de clientes, abonos y antigüedad',
        subtabs: [
          { key: 'finanzas_remesas', label: 'Control de Remesas Bancarias', desc: 'Seguimiento de depósitos de cierres' },
        ],
      },
      { key: 'finanzas_cxp', label: 'Cuentas por Pagar (CXP)', desc: 'Saldos con proveedores y programación' },
      { key: 'quedan', label: 'Gestión de Quedan', desc: 'Control de documentos Quedan' },
      { key: 'bancos', label: 'Bancos y Pagos TXT', desc: 'Conciliación bancaria y lotes' },
      { key: 'nomina', label: 'Nómina, Bonos y Anticipos', desc: 'Planilla salarial, ISSS/AFP e ISR' },
      { key: 'anticipos', label: 'Anticipos', desc: 'Control de adelantos a personal/proveedores' },
    ],
  },
  {
    key: 'crm',
    label: 'CRM Comercial',
    desc: 'Agenda, embudo de oportunidades, rutas y promociones',
    tabs: [
      { key: 'rutas_moto', label: 'Mapa de Rutas / Motociclistas', desc: 'Rutas sugeridas e historial de entregas' },
      { key: 'promociones_ia', label: 'Promociones IA', desc: 'Campañas automáticas desde Word/Excel' },
    ],
  },
  {
    key: 'accounting',
    label: 'Contabilidad y Fiscal MH',
    desc: 'Libro diario, balance, libros IVA y centro de certificación MH',
    tabs: [
      { key: 'contab_diario', label: 'Libro Diario y Mayor', desc: 'Partidas dobles y estados financieros' },
      { key: 'contab_libros_iva', label: 'Libros de IVA y Anexos F07', desc: 'Reportes mensuales y CSV Hacienda' },
      { key: 'contab_centro_mh', label: 'Centro DTE / Contingencia MH', desc: 'Sandbox, certificación e invalidaciones' },
    ],
  },
  {
    key: 'rrhh',
    label: 'Recursos Humanos y Planilla SV',
    desc: 'Expedientes 360°, Planilla SV 2026, Costo Patronal, Anticipos y Prestaciones',
    tabs: [],
  },
  {
    key: 'institutional',
    label: 'Ventas Institucionales',
    desc: 'Licitaciones, órdenes de compra gobierno y entregas parciales',
    tabs: [],
  },
];

export const DEFAULT_COMPANY_VISIBILITY: CompanyVisibilityConfig = {
  singleStoreMode: false,
  inventoryOnlyMode: false,
  modules: {
    billing: true,
    directorio: true,
    logistica: true,
    compras: true,
    finanzas: true,
    rrhh: true,
    institutional: true,
    crm: true,
    accounting: true,
  },
  tabs: {
    inventario: true,
    bodegas: true,
    fraccionamiento: true,
    produccion: true,
    traslados: true,
    kardex_valued: true,
    hoja_pedido: true,
    descargos_dte: true,
    billing_facturacion: true,
    billing_historial: true,
    billing_ajustes: true,
    billing_arqueo: true,
    billing_creditos: true,
    cotizaciones: true,
    compras_registro: true,
    compras_ordenes: true,
    compras_bandeja_dte: true,
    finanzas_cxc: true,
    finanzas_cxp: true,
    quedan: true,
    nomina: true,
    bancos: true,
    anticipos: true,
    rutas_moto: true,
    promociones_ia: true,
    contab_diario: true,
    contab_libros_iva: true,
    contab_centro_mh: true,
  },
  subtabs: {
    logistica_existencias: true,
    logistica_catalogo: true,
    logistica_toma_fisica: true,
    logistica_combos: true,
    logistica_vinculacion_codigos: true,
    logistica_descargo_correo: true,
    logistica_descargo_manual: true,
    billing_conteo_rutinario: true,
    billing_precio_especial: true,
    finanzas_remesas: true,
  },
};

export function normalizeCompanyVisibility(raw: any): CompanyVisibilityConfig {
  if (!raw || typeof raw !== 'object') {
    return {
      singleStoreMode: false,
      inventoryOnlyMode: false,
      modules: { ...DEFAULT_COMPANY_VISIBILITY.modules },
      tabs: { ...DEFAULT_COMPANY_VISIBILITY.tabs },
      subtabs: { ...DEFAULT_COMPANY_VISIBILITY.subtabs },
    };
  }

  const singleStoreMode = Boolean(raw.singleStoreMode);
  const inventoryOnlyMode = Boolean(raw.inventoryOnlyMode);
  const rawMods = raw.modules && typeof raw.modules === 'object' ? raw.modules : {};
  const rawTabs = raw.tabs && typeof raw.tabs === 'object' ? raw.tabs : {};
  const rawSubtabs = raw.subtabs && typeof raw.subtabs === 'object' ? raw.subtabs : {};

  // Compatibilidad con claves heredadas de module_config
  const legacyInstitutional = typeof raw.institutional === 'boolean' ? raw.institutional : undefined;
  const legacyTransfers = typeof raw.transfers === 'boolean' ? raw.transfers : undefined;
  const legacyQuotations = typeof raw.quotations === 'boolean' ? raw.quotations : undefined;
  const legacyQuedan = typeof raw.quedan === 'boolean' ? raw.quedan : undefined;
  const legacyBilling = typeof raw.billing === 'boolean' ? raw.billing : undefined;

  return {
    singleStoreMode,
    inventoryOnlyMode,
    modules: {
      billing: typeof rawMods.billing === 'boolean' ? rawMods.billing : legacyBilling !== false,
      directorio: rawMods.directorio !== false,
      logistica: rawMods.logistica !== false,
      compras: rawMods.compras !== false,
      finanzas: rawMods.finanzas !== false,
      rrhh: rawMods.rrhh !== false,
      institutional:
        typeof rawMods.institutional === 'boolean'
          ? rawMods.institutional
          : legacyInstitutional !== false,
      crm: rawMods.crm !== false,
      accounting: rawMods.accounting !== false,
    },
    tabs: {
      inventario: rawTabs.inventario !== false,
      bodegas: rawTabs.bodegas !== false,
      fraccionamiento: rawTabs.fraccionamiento !== false,
      produccion: rawTabs.produccion !== false,
      traslados:
        typeof rawTabs.traslados === 'boolean'
          ? rawTabs.traslados
          : legacyTransfers !== false,
      kardex_valued: rawTabs.kardex_valued !== false,
      hoja_pedido: rawTabs.hoja_pedido !== false,
      descargos_dte: rawTabs.descargos_dte !== false,
      billing_facturacion: rawTabs.billing_facturacion !== false,
      billing_historial: rawTabs.billing_historial !== false,
      billing_ajustes: rawTabs.billing_ajustes !== false,
      billing_arqueo: rawTabs.billing_arqueo !== false,
      billing_creditos: rawTabs.billing_creditos !== false,
      cotizaciones:
        typeof rawTabs.cotizaciones === 'boolean'
          ? rawTabs.cotizaciones
          : legacyQuotations !== false,
      compras_registro: rawTabs.compras_registro !== false,
      compras_ordenes: rawTabs.compras_ordenes !== false,
      compras_bandeja_dte: rawTabs.compras_bandeja_dte !== false,
      finanzas_cxc: rawTabs.finanzas_cxc !== false,
      finanzas_cxp: rawTabs.finanzas_cxp !== false,
      quedan:
        typeof rawTabs.quedan === 'boolean'
          ? rawTabs.quedan
          : legacyQuedan !== false,
      nomina: rawTabs.nomina !== false,
      bancos: rawTabs.bancos !== false,
      anticipos: rawTabs.anticipos !== false,
      rutas_moto: rawTabs.rutas_moto !== false,
      promociones_ia: rawTabs.promociones_ia !== false,
      contab_diario: rawTabs.contab_diario !== false,
      contab_libros_iva: rawTabs.contab_libros_iva !== false,
      contab_centro_mh: rawTabs.contab_centro_mh !== false,
    },
    subtabs: {
      logistica_existencias: rawSubtabs.logistica_existencias !== false,
      logistica_catalogo: rawSubtabs.logistica_catalogo !== false,
      logistica_toma_fisica: rawSubtabs.logistica_toma_fisica !== false,
      logistica_combos: rawSubtabs.logistica_combos !== false,
      logistica_vinculacion_codigos: rawSubtabs.logistica_vinculacion_codigos !== false,
      logistica_descargo_correo: rawSubtabs.logistica_descargo_correo !== false,
      logistica_descargo_manual: rawSubtabs.logistica_descargo_manual !== false,
      billing_conteo_rutinario: rawSubtabs.billing_conteo_rutinario !== false,
      billing_precio_especial: rawSubtabs.billing_precio_especial !== false,
      finanzas_remesas: rawSubtabs.finanzas_remesas !== false,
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
    inventoryOnlyMode: false,
    tabs: {
      ...prev.tabs,
      traslados: !enabled,
    },
  };
}

export function applyInventoryOnlyPreset(
  prev: CompanyVisibilityConfig
): CompanyVisibilityConfig {
  return {
    ...prev,
    singleStoreMode: true,
    inventoryOnlyMode: true,
    modules: {
      ...prev.modules,
      billing: false,
      logistica: true,
      compras: true,
      directorio: true,
    },
    tabs: {
      ...prev.tabs,
      traslados: false,
      descargos_dte: true,
      inventario: true,
      kardex_valued: true,
      hoja_pedido: true,
    },
  };
}

export function isCompanyModuleVisible(
  cfg: CompanyVisibilityConfig,
  moduleIdOrRoute: string
): boolean {
  const norm = String(moduleIdOrRoute || '').replace(/^\//, '').split('/')[0].toLowerCase().trim();
  // Core obligatorio: nunca permitir bloquear Inicio, Gerencia ni SuperAdmin
  if (!norm || norm === 'management' || norm === 'superadmin') {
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
  if (norm === 'hoja-pedido' || norm === 'hoja_pedido') {
    return cfg.tabs.hoja_pedido !== false;
  }
  if (norm === 'descargos-dte' || norm === 'descargos_dte') {
    return cfg.tabs.descargos_dte !== false;
  }
  if (norm === 'rutas-moto' || norm === 'rutas_moto' || norm === 'motociclistas') {
    return cfg.tabs.rutas_moto !== false;
  }
  if (norm === 'promociones-ia' || norm === 'promociones_ia' || norm === 'promociones') {
    return cfg.tabs.promociones_ia !== false;
  }
  if (norm === 'cotizacion' || norm === 'cotizaciones') {
    return cfg.tabs.cotizaciones !== false;
  }
  if (norm === 'facturacion') return cfg.tabs.billing_facturacion !== false;
  if (norm === 'historial') return cfg.tabs.billing_historial !== false;
  if (norm === 'ajustes_devoluciones') return cfg.tabs.billing_ajustes !== false;
  if (norm === 'arqueo') return cfg.tabs.billing_arqueo !== false;
  if (norm === 'creditos') return cfg.tabs.billing_creditos !== false;

  if (norm in cfg.tabs) {
    return cfg.tabs[norm as OptionalTabKey] !== false;
  }
  return true;
}

export function isCompanySubTabVisible(
  cfg: CompanyVisibilityConfig,
  subTabId: string
): boolean {
  const norm = String(subTabId || '').toLowerCase().trim();
  if (norm in cfg.subtabs) {
    return cfg.subtabs[norm as OptionalSubTabKey] !== false;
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

    if (error) {
      return readCachedCompanyVisibility();
    }
    if (!data?.value) {
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.removeItem(LOCAL_CACHE_KEY);
        } catch {
          // ignore
        }
      }
      return DEFAULT_COMPANY_VISIBILITY;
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
    billing: normalized.modules.billing,
    billing_facturacion: normalized.tabs.billing_facturacion,
    billing_historial: normalized.tabs.billing_historial,
    billing_ajustes: normalized.tabs.billing_ajustes,
    billing_arqueo: normalized.tabs.billing_arqueo,
    billing_creditos: normalized.tabs.billing_creditos,
    inventory_existencia: normalized.subtabs.logistica_existencias,
    inventory_maestro: normalized.subtabs.logistica_catalogo,
    inventory_toma_fisica: normalized.subtabs.logistica_toma_fisica,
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
