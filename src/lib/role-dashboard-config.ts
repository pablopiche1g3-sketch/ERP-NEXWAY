import { hasPermission, hasTabPermission, isAdminRole } from '@/supabase/use-user';

export type WorkspaceAccent = 'sky' | 'emerald' | 'amber' | 'violet' | 'rose' | 'indigo' | 'cyan' | 'orange' | 'red';

export type RoleActionIconName =
  | 'shopping-cart'
  | 'file-text'
  | 'wallet'
  | 'calculator'
  | 'truck'
  | 'package-check'
  | 'scissors'
  | 'boxes'
  | 'sparkles'
  | 'map-pin'
  | 'bike'
  | 'users'
  | 'clipboard-list'
  | 'bar-chart'
  | 'building'
  | 'calendar-clock'
  | 'arrow-left-right'
  | 'factory'
  | 'shield';

export interface RoleActionItem {
  id: string;
  title: string;
  description: string;
  path: string;
  moduleId: string;
  tabId?: string;
  icon: RoleActionIconName;
  accent: WorkspaceAccent;
  /** Clave opcional para mostrar contador en vivo desde el Asistente Operativo del Puesto */
  liveBadgeKey?:
    | 'quotesReady'
    | 'creditsDue'
    | 'pendingPicking'
    | 'inTransit'
    | 'criticalStock'
    | 'motoUrgent'
    | 'motoPending'
    | 'crmVisits'
    | 'pendingOrders';
  liveBadgeSuffix?: string;
}

export interface RoleProfileDefinition {
  roleKey: string;
  roleLabel: string;
  workspaceTitle: string;
  statusBadge: string;
  statusTone: WorkspaceAccent;
  assistantTitle: string;
  searchPlaceholder: string;
  hidePricesByDefault: boolean;
  primaryActions: RoleActionItem[];
}

export interface ResolvedRoleWorkspace {
  mode: 'executive' | 'role_workspace';
  roleKey: string;
  roleLabel: string;
  workspaceTitle: string;
  statusBadge: string;
  statusTone: WorkspaceAccent;
  assistantTitle: string;
  searchPlaceholder: string;
  hidePricesInQuickSearch: boolean;
  canQuickBillFromSearch: boolean;
  canQuickQuoteFromSearch: boolean;
  primaryActions: RoleActionItem[];
  extraActions: RoleActionItem[];
}

// Catálogo de funciones extra automáticas cuando el administrador asigna módulos adicionales al usuario
const EXTRA_MODULE_FUNCTIONS: RoleActionItem[] = [
  {
    id: 'extra_billing',
    title: 'Facturación POS',
    description: 'Emitir DTE y cobro',
    path: '/billing',
    moduleId: 'billing',
    icon: 'shopping-cart',
    accent: 'sky',
  },
  {
    id: 'extra_compras_registro',
    title: 'Entrada de Compras',
    description: 'Registrar facturas de proveedores',
    path: '/compras',
    moduleId: 'compras',
    icon: 'truck',
    accent: 'emerald',
  },
  {
    id: 'extra_compras_ordenes',
    title: 'Órdenes de Compra',
    description: 'Solicitudes y pedidos a proveedor',
    path: '/compras?tab=ordenes',
    moduleId: 'compras',
    icon: 'clipboard-list',
    accent: 'violet',
  },
  {
    id: 'extra_logistica_traslados',
    title: 'Traslados entre Bodegas',
    description: 'Solicitar o despachar traslados',
    path: '/logistica?tab=traslados',
    moduleId: 'logistica',
    tabId: 'traslados',
    icon: 'arrow-left-right',
    accent: 'amber',
  },
  {
    id: 'extra_logistica_inventario',
    title: 'Consulta de Inventario',
    description: 'Ver stock y ubicaciones',
    path: '/logistica?tab=inventario',
    moduleId: 'logistica',
    tabId: 'inventario',
    icon: 'boxes',
    accent: 'rose',
  },
  {
    id: 'extra_directorio_clientes',
    title: 'Directorio de Clientes',
    description: 'Consultar y registrar clientes',
    path: '/directorio?tab=clientes',
    moduleId: 'directorio',
    icon: 'users',
    accent: 'indigo',
  },
  {
    id: 'extra_crm',
    title: 'CRM Comercial',
    description: 'Seguimiento comercial y rutas',
    path: '/crm',
    moduleId: 'crm',
    icon: 'sparkles',
    accent: 'amber',
  },
  {
    id: 'extra_finanzas',
    title: 'Finanzas, CXC y CXP',
    description: 'Créditos, cobros y quedan',
    path: '/finanzas',
    moduleId: 'finanzas',
    icon: 'calendar-clock',
    accent: 'orange',
  },
  {
    id: 'extra_accounting',
    title: 'Contabilidad y Reportes',
    description: 'Diario, IVA y auditoría',
    path: '/accounting',
    moduleId: 'accounting',
    icon: 'bar-chart',
    accent: 'sky',
  },
  {
    id: 'extra_institutional',
    title: 'Institucional / Licitaciones',
    description: 'Proyectos corporativos',
    path: '/institutional',
    moduleId: 'institutional',
    icon: 'building',
    accent: 'cyan',
  },
];

const ROLE_PROFILES: Record<string, RoleProfileDefinition> = {
  cajero: {
    roleKey: 'cajero',
    roleLabel: 'Cajero',
    workspaceTitle: 'Estación de Caja y Facturación',
    statusBadge: 'PUNTO DE VENTA ACTIVO',
    statusTone: 'emerald',
    assistantTitle: 'ASISTENTE OPERATIVO DE CAJA',
    searchPlaceholder: 'Buscar existencia, precio o escanear código de barras...',
    hidePricesByDefault: false,
    primaryActions: [
      {
        id: 'cajero_pos',
        title: 'Facturación POS / Cobrar',
        description: 'Emitir CF, CCF, Sujeto Excluido y cobro rápido',
        path: '/billing?tab=facturacion',
        moduleId: 'billing',
        icon: 'shopping-cart',
        accent: 'sky',
      },
      {
        id: 'cajero_cotizaciones',
        title: 'Pre-facturas y Cotizaciones',
        description: 'Convertir cotizaciones aprobadas a factura',
        path: '/billing?tab=cotizacion',
        moduleId: 'billing',
        icon: 'file-text',
        accent: 'orange',
        liveBadgeKey: 'quotesReady',
        liveBadgeSuffix: 'activas',
      },
      {
        id: 'cajero_abonos',
        title: 'Cobro de Créditos / Abonos',
        description: 'Registrar abonos y compartir estados de cuenta',
        path: '/billing?tab=creditos',
        moduleId: 'billing',
        icon: 'wallet',
        accent: 'emerald',
        liveBadgeKey: 'creditsDue',
        liveBadgeSuffix: 'pendientes',
      },
      {
        id: 'cajero_arqueo',
        title: 'Arqueo y Corte de Caja',
        description: 'Cuadre de efectivo, tarjeta y cierre de jornada',
        path: '/billing?tab=arqueo',
        moduleId: 'billing',
        icon: 'calculator',
        accent: 'violet',
      },
    ],
  },

  bodeguero: {
    roleKey: 'bodeguero',
    roleLabel: 'Bodeguero',
    workspaceTitle: 'Centro Operativo de Bodega',
    statusBadge: 'MODO OPERATIVO BODEGA',
    statusTone: 'amber',
    assistantTitle: 'ASISTENTE OPERATIVO DE BODEGA',
    searchPlaceholder: 'Consultar ubicación física, SKU o existencias en bodega...',
    hidePricesByDefault: true,
    primaryActions: [
      {
        id: 'bodega_picking',
        title: 'Mesa de Picking & Despacho',
        description: 'Preparar solicitudes de tiendas y autorizar salidas',
        path: '/logistica?tab=traslados&step=despacho',
        moduleId: 'logistica',
        tabId: 'traslados',
        icon: 'truck',
        accent: 'amber',
        liveBadgeKey: 'pendingPicking',
        liveBadgeSuffix: 'pendientes',
      },
      {
        id: 'bodega_recepcion',
        title: 'Recepción de Mercadería',
        description: 'Verificar cargas en tránsito e ingresar stock físico',
        path: '/logistica?tab=traslados&step=recepcion',
        moduleId: 'logistica',
        tabId: 'traslados',
        icon: 'package-check',
        accent: 'emerald',
        liveBadgeKey: 'inTransit',
        liveBadgeSuffix: 'en camino',
      },
      {
        id: 'bodega_fraccionamiento',
        title: 'Fraccionamiento y Envasado',
        description: 'Preparar fracciones 1/4, 1/8 y presentaciones',
        path: '/logistica?tab=fraccionamiento',
        moduleId: 'logistica',
        tabId: 'fraccionamiento',
        icon: 'scissors',
        accent: 'cyan',
      },
      {
        id: 'bodega_inventario',
        title: 'Inventario y Ubicaciones',
        description: 'Conteo físico ciego y ubicación en estantería',
        path: '/logistica?tab=inventario',
        moduleId: 'logistica',
        tabId: 'inventario',
        icon: 'boxes',
        accent: 'rose',
        liveBadgeKey: 'criticalStock',
        liveBadgeSuffix: 'críticos',
      },
    ],
  },

  vendedor: {
    roleKey: 'vendedor',
    roleLabel: 'Vendedor',
    workspaceTitle: 'Estación Comercial y Rutas',
    statusBadge: 'MODO COMERCIAL ACTIVO',
    statusTone: 'indigo',
    assistantTitle: 'ASISTENTE OPERATIVO COMERCIAL',
    searchPlaceholder: 'Consultar stock disponible y precio para cotizar...',
    hidePricesByDefault: false,
    primaryActions: [
      {
        id: 'vend_cotizacion',
        title: 'Nueva Cotización / Pre-factura',
        description: 'Armar presupuestos rápidos con stock en vivo',
        path: '/billing?tab=cotizacion',
        moduleId: 'billing',
        icon: 'file-text',
        accent: 'orange',
        liveBadgeKey: 'quotesReady',
        liveBadgeSuffix: 'activas',
      },
      {
        id: 'vend_crm',
        title: 'Embudo y Agenda CRM',
        description: 'Oportunidades, seguimiento y productos estancados',
        path: '/crm',
        moduleId: 'crm',
        icon: 'sparkles',
        accent: 'amber',
      },
      {
        id: 'vend_mapa',
        title: 'Mapa de Rutas de Visita',
        description: 'Ubicación de clientes y recorrido del día',
        path: '/crm?tab=mapa&subtab=vendedores',
        moduleId: 'crm',
        icon: 'map-pin',
        accent: 'indigo',
        liveBadgeKey: 'crmVisits',
        liveBadgeSuffix: 'por visitar',
      },
      {
        id: 'vend_clientes',
        title: 'Directorio de Clientes',
        description: 'Fichas de clientes, crédito y teléfonos',
        path: '/directorio?tab=clientes',
        moduleId: 'directorio',
        icon: 'users',
        accent: 'sky',
      },
    ],
  },

  motociclista: {
    roleKey: 'motociclista',
    roleLabel: 'Motociclista',
    workspaceTitle: 'Panel de Entregas y Recorrido',
    statusBadge: 'EN RUTA DE ENTREGA',
    statusTone: 'red',
    assistantTitle: 'ASISTENTE OPERATIVO DE RUTA',
    searchPlaceholder: 'Consultar producto o ubicación rápida...',
    hidePricesByDefault: true,
    primaryActions: [
      {
        id: 'moto_ruta',
        title: 'Mi Ruta de Entregas (Mapa Rojo)',
        description: 'Ver clientes asignados hoy y trazo de recorrido',
        path: '/crm?tab=mapa&subtab=motociclistas',
        moduleId: 'crm',
        icon: 'bike',
        accent: 'red',
        liveBadgeKey: 'motoPending',
        liveBadgeSuffix: 'pendientes',
      },
      {
        id: 'moto_urgencias',
        title: 'Entregas Urgentes del Día',
        description: 'Atender clientes marcados con prioridad máxima',
        path: '/crm?tab=mapa&subtab=motociclistas',
        moduleId: 'crm',
        icon: 'map-pin',
        accent: 'rose',
        liveBadgeKey: 'motoUrgent',
        liveBadgeSuffix: 'urgentes',
      },
      {
        id: 'moto_traslados',
        title: 'Traslados en Tránsito',
        description: 'Guías de mercadería entre sucursales',
        path: '/logistica?tab=traslados&step=recepcion',
        moduleId: 'logistica',
        tabId: 'traslados',
        icon: 'truck',
        accent: 'amber',
        liveBadgeKey: 'inTransit',
        liveBadgeSuffix: 'en camino',
      },
      {
        id: 'moto_inventario',
        title: 'Consulta de Existencias',
        description: 'Verificar stock físico y pasillo en bodega',
        path: '/logistica?tab=inventario',
        moduleId: 'logistica',
        tabId: 'inventario',
        icon: 'boxes',
        accent: 'cyan',
      },
    ],
  },

  contador: {
    roleKey: 'contador',
    roleLabel: 'Contador',
    workspaceTitle: 'Estación Contable y Tributaria',
    statusBadge: 'MODO FISCAL MH',
    statusTone: 'sky',
    assistantTitle: 'ASISTENTE OPERATIVO CONTABLE',
    searchPlaceholder: 'Consultar código o existencia de inventario...',
    hidePricesByDefault: false,
    primaryActions: [
      {
        id: 'cont_diario',
        title: 'Libro Diario y Consumos JSON',
        description: 'Partidas contables, caja chica y facturas de consumo',
        path: '/accounting',
        moduleId: 'accounting',
        icon: 'bar-chart',
        accent: 'sky',
      },
      {
        id: 'cont_finanzas',
        title: 'Tesorería, CXC y CXP',
        description: 'Autorización de pagos, quedan y cartera',
        path: '/finanzas',
        moduleId: 'finanzas',
        icon: 'calendar-clock',
        accent: 'amber',
      },
      {
        id: 'cont_compras',
        title: 'Registro de Compras DTE',
        description: 'Verificación de compras CCF y proveedores',
        path: '/compras',
        moduleId: 'compras',
        icon: 'truck',
        accent: 'emerald',
      },
      {
        id: 'cont_clientes',
        title: 'Directorio Fiscal',
        description: 'NIT, NRC y datos tributarios de clientes y proveedores',
        path: '/directorio',
        moduleId: 'directorio',
        icon: 'users',
        accent: 'indigo',
      },
    ],
  },

  sub_encargado: {
    roleKey: 'sub_encargado',
    roleLabel: 'Sub-Encargado',
    workspaceTitle: 'Operación de Sucursal',
    statusBadge: 'SUPERVISIÓN DE TIENDA',
    statusTone: 'indigo',
    assistantTitle: 'ASISTENTE OPERATIVO DE SUCURSAL',
    searchPlaceholder: 'Buscar existencias, SKU o código de barras...',
    hidePricesByDefault: false,
    primaryActions: [
      {
        id: 'sub_traslados',
        title: 'Circuito de Traslados',
        description: 'Solicitudes, despacho y recepción entre bodegas',
        path: '/logistica?tab=traslados',
        moduleId: 'logistica',
        tabId: 'traslados',
        icon: 'arrow-left-right',
        accent: 'amber',
        liveBadgeKey: 'pendingPicking',
        liveBadgeSuffix: 'pendientes',
      },
      {
        id: 'sub_inventario',
        title: 'Inventario & Fraccionamiento',
        description: 'Control de existencias y presentaciones',
        path: '/logistica?tab=inventario',
        moduleId: 'logistica',
        tabId: 'inventario',
        icon: 'boxes',
        accent: 'rose',
        liveBadgeKey: 'criticalStock',
        liveBadgeSuffix: 'críticos',
      },
      {
        id: 'sub_compras',
        title: 'Compras y Órdenes',
        description: 'Abastecimiento e ingreso de mercadería',
        path: '/compras',
        moduleId: 'compras',
        icon: 'truck',
        accent: 'emerald',
      },
      {
        id: 'sub_crm',
        title: 'CRM y Clientes',
        description: 'Seguimiento comercial y directorio',
        path: '/crm',
        moduleId: 'crm',
        icon: 'sparkles',
        accent: 'indigo',
      },
    ],
  },

  pedidos: {
    roleKey: 'pedidos',
    roleLabel: 'Abastecimiento / Pedidos',
    workspaceTitle: 'Gestión de Pedidos y Compras',
    statusBadge: 'ABASTECIMIENTO',
    statusTone: 'emerald',
    assistantTitle: 'ASISTENTE OPERATIVO DE PEDIDOS',
    searchPlaceholder: 'Consultar stock para reabastecer...',
    hidePricesByDefault: false,
    primaryActions: [
      {
        id: 'ped_ordenes',
        title: 'Órdenes de Compra',
        description: 'Generar pedidos y catálogo bajo pedido',
        path: '/compras?tab=ordenes',
        moduleId: 'compras',
        icon: 'clipboard-list',
        accent: 'violet',
        liveBadgeKey: 'pendingOrders',
        liveBadgeSuffix: 'pendientes',
      },
      {
        id: 'ped_registro',
        title: 'Registro de Compras DTE',
        description: 'Ingresar facturas de proveedores y Gmail DTE',
        path: '/compras',
        moduleId: 'compras',
        icon: 'truck',
        accent: 'emerald',
      },
    ],
  },
};

function canUseAction(
  action: RoleActionItem,
  role: string | null | undefined,
  permissions: { modules: string[]; tabs: string[] } | null,
  isModuleAllowed: (moduleId: string) => boolean
): boolean {
  if (!isModuleAllowed(action.moduleId)) return false;
  if (!hasPermission(role, action.moduleId, permissions)) return false;
  if (action.tabId && action.moduleId === 'logistica') {
    return hasTabPermission(role, 'logistica', action.tabId, permissions);
  }
  return true;
}

export function resolveUserWorkspace(params: {
  role: string | null | undefined;
  isAdmin: boolean;
  permissions: { modules: string[]; tabs: string[] } | null;
  isModuleAllowed: (moduleId: string) => boolean;
}): ResolvedRoleWorkspace {
  const { role, isAdmin, permissions, isModuleAllowed } = params;
  const normalizedRole = (role || 'pedidos').toLowerCase().trim();

  if (isAdmin || isAdminRole(normalizedRole)) {
    return {
      mode: 'executive',
      roleKey: 'admin',
      roleLabel: 'Administrador',
      workspaceTitle: 'Centro de operaciones NexWay',
      statusBadge: 'CONTROL EJECUTIVO',
      statusTone: 'sky',
      assistantTitle: 'ASISTENTE OPERATIVO',
      searchPlaceholder: 'Búsqueda rápida de existencia (Nombre, SKU, Código de Barras)...',
      hidePricesInQuickSearch: false,
      canQuickBillFromSearch: true,
      canQuickQuoteFromSearch: true,
      primaryActions: [],
      extraActions: [],
    };
  }

  // Encargado tiene perfil de supervisor si tiene pocos módulos o sub_encargado
  const profileKey =
    normalizedRole === 'encargado'
      ? 'sub_encargado'
      : ROLE_PROFILES[normalizedRole]
      ? normalizedRole
      : 'pedidos';

  const profile = ROLE_PROFILES[profileKey];

  // Filtrar acciones principales del puesto estrictamente por permisos efectivos
  // Nota especial para motociclista: permitir ver su ruta de entregas aunque su rol base no incluya CRM completo
  const primaryActions = profile.primaryActions.filter((act) => {
    if (profileKey === 'motociclista' && act.moduleId === 'crm') {
      return isModuleAllowed('crm');
    }
    return canUseAction(act, role, permissions, isModuleAllowed);
  });

  const coveredModules = new Set(primaryActions.map((a) => a.moduleId));

  // Detectar automáticamente cualquier función/módulo EXTRA habilitado al usuario en Control de Usuarios
  const extraActions = EXTRA_MODULE_FUNCTIONS.filter((extra) => {
    if (coveredModules.has(extra.moduleId)) return false;
    // Evitar duplicar dos extras del mismo módulo si ya agregamos uno (salvo compras que se queda con 1 principal)
    return canUseAction(extra, role, permissions, isModuleAllowed);
  }).filter((item, idx, arr) => arr.findIndex((x) => x.moduleId === item.moduleId) === idx);

  const canSeeLogisticsCosts = hasTabPermission(role, 'logistica', 'ver_costos_precios', permissions);
  const hidePricesInQuickSearch = profile.hidePricesByDefault && !canSeeLogisticsCosts;
  const hasBillingAccess =
    !hidePricesInQuickSearch &&
    isModuleAllowed('billing') &&
    hasPermission(role, 'billing', permissions);
  const customTabsNormalized = Array.isArray(permissions?.tabs)
    ? permissions.tabs.map((t) => String(t || '').toLowerCase().trim())
    : [];
  const hasExplicitBillingTabs = customTabsNormalized.some((t) => t.startsWith('billing_'));
  const canQuickBillFromSearch =
    hasBillingAccess &&
    (hasExplicitBillingTabs
      ? hasTabPermission(role, 'billing', 'facturacion', permissions)
      : profileKey !== 'vendedor' && hasTabPermission(role, 'billing', 'facturacion', permissions));
  const canQuickQuoteFromSearch =
    !hidePricesInQuickSearch &&
    isModuleAllowed('billing') &&
    (hasPermission(role, 'billing', permissions) || hasPermission(role, 'quotations', permissions)) &&
    hasTabPermission(role, 'billing', 'cotizacion', permissions);

  return {
    mode: 'role_workspace',
    roleKey: profile.roleKey,
    roleLabel: normalizedRole === 'encargado' ? 'Encargado de Tienda' : profile.roleLabel,
    workspaceTitle: profile.workspaceTitle,
    statusBadge: profile.statusBadge,
    statusTone: profile.statusTone,
    assistantTitle: profile.assistantTitle,
    searchPlaceholder: profile.searchPlaceholder,
    hidePricesInQuickSearch,
    canQuickBillFromSearch,
    canQuickQuoteFromSearch,
    primaryActions,
    extraActions,
  };
}
