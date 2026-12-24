'use client';

import React, { createContext, useContext, useState, useEffect, useMemo, ReactNode } from 'react';
import { supabase } from '@/supabase/client';
import {
  COMPANY_VISIBILITY_EVENT,
  isCompanyTabVisible,
  readCachedCompanyVisibility,
} from '@/lib/company-visibility';
import { loadLinkableSupplySkus, loadProductFractionRules } from '@/lib/product-fraction-rules';
import { loadStandbyExcludedSkuSet } from '@/lib/standby-catalog';
import { loadInternalSupplySkuSet } from '@/lib/internal-supplies';

export const logNexbotEvent = async (modulo: string, tipo_evento: string, payload: any, descripcion: string) => {
  try {
    await supabase.from('nexbot_context_feed').insert({
      modulo,
      tipo_evento,
      payload_datos: payload,
      descripcion_natural: descripcion
    });
  } catch (error) {
    console.error('Error logging to nexbot_context_feed:', error);
  }
};
export interface CriticalProductItem {
  sku: string;
  name: string;
  currentStock: number;
  reorderPoint: number;
  suggestedOrderQty: number;
  unitCost: number;
  price: number;
  estimatedTotal: number;
  supplierName: string;
  priority: 'URGENTE' | 'ALTA' | 'MEDIA';
  isOutOfStockGlobal?: boolean;
  outOfStockWarehouses?: string[];
  availableInWarehouses?: Array<{ id: string; name: string; qty: number }>;
  activeOrderCode?: string | null;
}

export interface StagnantProductItem {
  sku: string;
  name: string;
  stock: number;
  unitCost: number;
  price: number;
  tiedCapital: number;
}

export interface PendingOrderDetail {
  id: string;
  code: string;
  supplierName: string;
  destinationWarehouse: string;
  itemsCount: number;
  itemsPreview: string[];
  total: number;
}

export interface GuideTask {
  id: string;
  title: string;
  description: string;
  category: 'setup' | 'operations' | 'opportunities';
  status: 'pending' | 'completed' | 'info';
  priority?: 'URGENTE' | 'ALTA' | 'NORMAL';
  badgeText?: string;
  itemsPreview?: string[];
  actionLabel?: string;
  actionPath?: string;
  secondaryActionLabel?: string;
  secondaryActionPath?: string;
  /** Roles a los que aplica esta tarea táctica (ej. ['admin','encargado','cajero']) */
  targetRoles?: string[];
  /** Etiqueta corta del módulo destino (ej. 'Facturación', 'Traslados', 'Compras') */
  moduleLabel?: string;
  /** ISO timestamp de cuándo se detectó por primera vez este pendiente */
  detectedAt?: string;
}

const ADMIN_SUPERVISOR_ROLES = new Set([
  'admin',
  'administrador',
  'gerencia',
  'gerente',
  'superadmin',
  'super_admin',
  'encargado',
  'supervisor',
]);

/**
 * Determina si una tarea del BMS corresponde al rol activo sin duplicar lógica.
 * Los roles ADMIN / GERENCIA / ENCARGADO ven todas las alertas operativas.
 */
export function isBmsTaskVisibleForRole(
  task: GuideTask,
  role?: string | null,
  isAdmin?: boolean
): boolean {
  const normalizedRole = String(role || '').toLowerCase().trim();
  if (isAdmin || ADMIN_SUPERVISOR_ROLES.has(normalizedRole)) {
    return true;
  }
  if (!task.targetRoles || task.targetRoles.length === 0) {
    return true;
  }
  return task.targetRoles.some((r) => r.toLowerCase().trim() === normalizedRole);
}

const BMS_FIRST_SEEN_STORAGE_KEY = 'nexway_bms_task_first_seen_v1';

function resolveDetectedTimestamps(tasksList: GuideTask[]): GuideTask[] {
  const nowIso = new Date().toISOString();
  if (typeof window === 'undefined') {
    return tasksList.map((t) => ({ ...t, detectedAt: t.detectedAt || nowIso }));
  }

  let stored: Record<string, string> = {};
  try {
    const raw = window.localStorage.getItem(BMS_FIRST_SEEN_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') stored = parsed;
    }
  } catch {
    stored = {};
  }

  const nextStored: Record<string, string> = {};
  const enriched = tasksList.map((t) => {
    const sigKey = `${t.id}::${t.status}::${t.badgeText || ''}`;
    const existingTs = stored[sigKey] || t.detectedAt || nowIso;
    nextStored[sigKey] = existingTs;
    return { ...t, detectedAt: existingTs };
  });

  try {
    window.localStorage.setItem(BMS_FIRST_SEEN_STORAGE_KEY, JSON.stringify(nextStored));
  } catch {
    // ignore storage quota errors
  }

  return enriched;
}

export interface ActiveTransferSummary {
  id: string;
  correlativo: string;
  origen: string;
  destino: string;
  estado: string;
  itemsCount: number;
  itemsSummary: string;
}

export interface BmsStats {
  branchesCount: number;
  productsCount: number;
  zeroStockProductsCount: number;
  outOfStockCount: number;
  zeroStockNames?: string;
  stagnantProductsCount: number;
  stagnantCapitalTotal?: number;
  estimatedRestockCost?: number;
  todaySalesCount?: number;
  todaySalesTotal?: number;
  hasSalesToday: boolean;
  hasClosingToday: boolean;
  crmTasksCount: number;
  pendingOrdersCount: number;
  pendingTransfersCount: number;
  inTransitTransfersCount: number;
  bmsRestockRequestsCount?: number;
  bmsRestockRequestsList?: any[];
  activeTransfersList?: ActiveTransferSummary[];
  outOfStockProductsList?: CriticalProductItem[];
  criticalProductsList?: CriticalProductItem[];
  stagnantProductsList?: StagnantProductItem[];
  pendingOrdersDetails?: PendingOrderDetail[];
}

export interface MapLocation {
  id: string;
  name: string;
  lat: number;
  lng: number;
  type: 'VIP' | 'BRANCH' | 'DELIVERY';
  balance?: number;
  address?: string;
}

export interface MapWaypoint {
  order: number;
  lat: number;
  lng: number;
  name: string;
  invoiceCorrelative?: string;
  amount?: number;
  paymentMethod?: string;
  timestamp?: string;
  customerName?: string;
}

export interface MapRoute {
  id: string;
  driverName?: string;
  driverEmail?: string;
  date?: string;
  path: { lat: number; lng: number }[];
  waypoints?: MapWaypoint[];
  totalDistanceKm?: number;
  totalBilled?: number;
  status: 'ACTIVE' | 'PENDING' | 'COMPLETED';
}

export interface MapData {
  locations: MapLocation[];
  routes: MapRoute[];
  densityAlert: string | null;
}

interface BmsContextType {
  stats: BmsStats;
  tasks: GuideTask[];
  loading: boolean;
  auditSystem: () => Promise<void>;
  processChange: (_total: number, _paid: number) => void;
  triggerArqueoAlert: (_difference: number) => void;
  requestChange: () => void;
  confirmChange: () => void;
  // Guide Mode State
  isGuideActive: boolean;
  targetElementId: string | null;
  guideMessage: string | null;
  startGuide: (_targetId: string, _message: string) => void;
  stopGuide: () => void;
  // Map Data
  mapData: MapData;
  setMapData: React.Dispatch<React.SetStateAction<MapData>>;
  // Fecha Operativa del Sistema (avanza al día siguiente al cerrar el día)
  operatingDateIso: string;
  operatingDateLabel: string;
  isOperatingDateAdvanced: boolean;
}

const defaultStats: BmsStats = {
  branchesCount: 0,
  productsCount: 0,
  zeroStockProductsCount: 0,
  outOfStockCount: 0,
  zeroStockNames: '',
  stagnantProductsCount: 0,
  stagnantCapitalTotal: 0,
  estimatedRestockCost: 0,
  todaySalesCount: 0,
  todaySalesTotal: 0,
  hasSalesToday: false,
  hasClosingToday: false,
  crmTasksCount: 0,
  pendingOrdersCount: 0,
  pendingTransfersCount: 0,
  inTransitTransfersCount: 0,
  bmsRestockRequestsCount: 0,
  bmsRestockRequestsList: [],
  activeTransfersList: [],
  outOfStockProductsList: [],
  criticalProductsList: [],
  stagnantProductsList: [],
  pendingOrdersDetails: []
};

const defaultMapData: MapData = {
  locations: [
    { id: 'b1', name: 'Sucursal Matriz', lat: 13.7029, lng: -89.2082, type: 'BRANCH' },
    { id: 'b2', name: 'Sucursal Norte', lat: 13.6829, lng: -89.2282, type: 'BRANCH' },
    { id: 'c1', name: 'Cliente Alfa (VIP)', lat: 13.6850, lng: -89.2250, type: 'VIP', balance: 1500 },
    { id: 'c2', name: 'Distribuidora Beta', lat: 13.6810, lng: -89.2290, type: 'VIP', balance: 3200 },
    { id: 'd1', name: 'Entrega Express A', lat: 13.6880, lng: -89.2210, type: 'DELIVERY', balance: 150 },
    { id: 'd2', name: 'Entrega Express B', lat: 13.6800, lng: -89.2300, type: 'DELIVERY', balance: 400 },
  ],
  routes: [
    { id: 'r1', status: 'ACTIVE', path: [{ lat: 13.7029, lng: -89.2082 }, { lat: 13.6850, lng: -89.2250 }] }
  ],
  densityAlert: 'Detecté varias entregas pendientes en la misma zona para esta tarde. Sugiero consolidar la carga en un solo viaje para ahorrar costos de combustible y optimizar el tiempo del conductor.'
};

const BmsContext = createContext<BmsContextType>({
  stats: defaultStats,
  tasks: [],
  loading: true,
  auditSystem: async () => {},
  processChange: () => {},
  triggerArqueoAlert: () => {},
  requestChange: () => {},
  confirmChange: () => {},
  isGuideActive: false,
  targetElementId: null,
  guideMessage: null,
  startGuide: () => {},
  stopGuide: () => {},
  mapData: defaultMapData,
  setMapData: () => {},
  operatingDateIso: new Date().toISOString().slice(0, 10),
  operatingDateLabel: '',
  isOperatingDateAdvanced: false,
});

export const useBms = () => useContext(BmsContext);

export function BmsProvider({ children }: { children: ReactNode }) {
  const [stats, setStats] = useState<BmsStats>(defaultStats);
  const [loading, setLoading] = useState(true);
  const [mapData, setMapData] = useState<MapData>(defaultMapData);
  const [operatingDateIso, setOperatingDateIso] = useState<string>(() => {
    const n = new Date();
    return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
  });
  const [isOperatingDateAdvanced, setIsOperatingDateAdvanced] = useState(false);
  
  // Custom tasks for alerts
  const [customTasks, setCustomTasks] = useState<GuideTask[]>([]);
  const [bmsRestockQueue, setBmsRestockQueue] = useState<any[]>([]);

  // Smart Change Control State (In-Memory Simulator)
  // Smart Change Control State (In-Memory Simulator)
  const [inventoryQuarters, setInventoryQuarters] = useState(20); // $5 in coras
  const [inventoryOnes, setInventoryOnes] = useState(10); // $10 in $1 bills
  const [changeRequested, setChangeRequested] = useState(false);

  // Guide Mode State
  const [isGuideActive, setIsGuideActive] = useState(false);
  const [targetElementId, setTargetElementId] = useState<string | null>(null);
  const [guideMessage, setGuideMessage] = useState<string | null>(null);

  const startGuide = (targetId: string, message: string) => {
    setTargetElementId(targetId);
    setGuideMessage(message);
    setIsGuideActive(true);
  };

  const stopGuide = () => {
    setIsGuideActive(false);
    setTimeout(() => {
      setTargetElementId(null);
      setGuideMessage(null);
    }, 500); // Wait for transition
  };

  const triggerArqueoAlert = (difference: number) => {
    const alertId = 'alert_arqueo_ciego';
    setCustomTasks(prev => {
      if (prev.find(t => t.id === alertId)) return prev;
      return [...prev, {
        id: alertId,
        title: 'Descuadre Detectado',
        description: `La auditoría a ciegas falló por una diferencia de $${Math.abs(difference).toFixed(2)}. ${difference < 0 ? '(Faltante)' : '(Sobrante)'}. Contacta a tu supervisor.`,
        category: 'operations',
        status: 'pending',
        priority: 'URGENTE',
        moduleLabel: 'Facturación',
        actionLabel: 'Revisar Arqueo',
        actionPath: '/billing',
        targetRoles: ['admin', 'encargado', 'cajero'],
        detectedAt: new Date().toISOString(),
      }];
    });
  };

  const requestChange = () => setChangeRequested(true);
  const confirmChange = () => {
    setInventoryQuarters(prev => prev + 40); // add $10 in quarters
    setInventoryOnes(prev => prev + 10); // add $10 in ones
    setChangeRequested(false);
  };

  const processChange = (total: number, paid: number) => {
    if (paid <= total) return;
    let change = paid - total;
    
    // Greedy algorithm for simulating change
    // We only care about $1 and $0.25 to decrement them.
    let onesUsed = 0;
    let quartersUsed = 0;

    // Remove larger bills mentally ($20, $10, $5)
    change = change % 5;
    
    // Calculate $1
    onesUsed = Math.floor(change / 1);
    change = change - (onesUsed * 1);
    
    // Calculate quarters
    quartersUsed = Math.floor(change / 0.25);

    if (onesUsed > 0) setInventoryOnes(prev => Math.max(0, prev - onesUsed));
    if (quartersUsed > 0) setInventoryQuarters(prev => Math.max(0, prev - quartersUsed));
  };

  const auditSystem = async () => {
    setLoading(true);
    try {
      const nowLocal = new Date();
      const todayLocalIso = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, '0')}-${String(nowLocal.getDate()).padStart(2, '0')}`;
      const todayStr = todayLocalIso;
      const limitDate = new Date();
      limitDate.setDate(limitDate.getDate() - 30);

      // Ejecutar usuario + todas las consultas de lectura del BMS EN PARALELO (en vez de 12+ secuenciales)
      const [
        authRes,
        branchesRes,
        warehousesRes,
        invRes,
        stockRes,
        supRes,
        ordersRes,
        salesTodayRes,
        closingTodayRes,
        sales30dRes,
        circuitTransfersRes,
        legacyTransfersRes,
        restockCfgRes,
        customersRes
      ] = await Promise.all([
        supabase.auth.getUser(),
        supabase.from('branches').select('id, name'),
        supabase.from('warehouses').select('id, name'),
        supabase.from('inventory').select('sku, name, category, product_type, cost, price, reorder_point, min_stock, max_stock, is_service, default_supplier_name'),
        supabase.from('inventory_stock').select('sku, warehouse_id, quantity'),
        supabase.from('suppliers').select('name').limit(1),
        supabase.from('supplier_orders').select('*').in('status', ['PENDIENTE', 'ENVIADA']).order('created_at', { ascending: false }).limit(25),
        supabase.from('sales').select('id, total').neq('status', 'CANCELADA').gte('created_at', todayStr),
        supabase.from('daily_closings').select('id, date, created_at').order('date', { ascending: false }).limit(1),
        supabase.from('sales_items').select('sku, sales!inner(created_at, status)').neq('sales.status', 'CANCELADA').gte('sales.created_at', limitDate.toISOString()).limit(500),
        supabase.from('traslados_circuito').select('id, correlativo, origen_nombre, destino_nombre, estado, items, total_items, created_at').in('estado', ['SOLICITADO', 'EN_PICKING', 'DESPACHADO']).order('created_at', { ascending: false }).limit(50),
        supabase.from('transfers').select('id, status').limit(100),
        supabase.from('system_config').select('value').eq('key', 'bms_restock_requests').maybeSingle(),
        supabase.from('customers').select('id, name, credit_limit').order('created_at', { ascending: false }).limit(20)
      ]);

      const user = authRes.data?.user;
      let pendingCrmTasks = 0;
      if (user?.email) {
        const { count } = await supabase
          .from('crm_tasks')
          .select('*', { count: 'exact', head: true })
          .eq('assigned_to', user.email)
          .eq('status', 'PENDIENTE');
        pendingCrmTasks = count || 0;
      }

      const realBranches = branchesRes.data || [];
      const branchesCount = realBranches.length;
      const allInventory = invRes.data || [];
      const productsCount = allInventory.length;
      const allStockRows = stockRes.data || [];
      const fallbackSupplierName = supRes.data?.[0]?.name || 'PROVEEDOR PRINCIPAL';
      const pendingOrdersRaw = ordersRes.data || [];
      const salesToday = salesTodayRes.data || [];
      const closingToday = closingTodayRes.data || [];
      const sales30d = sales30dRes.data || [];
      const realCustomers = customersRes.data || [];

      // Consolidar existencias por SKU (normalizado) y por bodega para detectar quiebres globales Y locales
      const whNameById: Record<string, string> = {};
      (warehousesRes?.data || []).forEach((w: any) => {
        if (w?.id) whNameById[String(w.id)] = String(w.name || 'Bodega');
      });

      const skuStockMap: Record<string, number> = {};
      const skuByWhMap: Record<string, Record<string, number>> = {};
      allStockRows.forEach((st: any) => {
        if (!st?.sku) return;
        const skuKey = String(st.sku).trim().toUpperCase();
        const qty = parseFloat(st.quantity) || 0;
        skuStockMap[skuKey] = (skuStockMap[skuKey] || 0) + qty;
        if (st.warehouse_id) {
          if (!skuByWhMap[skuKey]) skuByWhMap[skuKey] = {};
          const whId = String(st.warehouse_id);
          skuByWhMap[skuKey][whId] = (skuByWhMap[skuKey][whId] || 0) + qty;
        }
      });

      // Mapear SKUs que ya tienen una orden activa (PENDIENTE o ENVIADA) — mostrar etiqueta informativa SIN ocultar agotados
      const skuActiveOrderMap: Record<string, string> = {};
      (ordersRes.data || []).forEach((po: any) => {
        const code = String(po?.code || 'OC-ACTIVA');
        if (Array.isArray(po?.items)) {
          po.items.forEach((it: any) => {
            if (it?.sku) {
              const k = String(it.sku).trim().toUpperCase();
              if (!skuActiveOrderMap[k]) skuActiveOrderMap[k] = code;
            }
          });
        }
      });

      // Construir lista detallada de productos críticos / por pedir (excluyendo servicios y códigos creados en producción interna)
      const isManufacturedSku = (prod: any) => {
        const skuUp = String(prod?.sku || '').trim().toUpperCase();
        const catNorm = String(prod?.category || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        const typeNorm = String(prod?.product_type || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (
          skuUp.startsWith('PROD-') ||
          skuUp.startsWith('MIX-') ||
          skuUp.startsWith('FORM-') ||
          skuUp.startsWith('REC-')
        ) return true;
        if (
          catNorm.includes('produccion') ||
          catNorm.includes('fabricado') ||
          catNorm.includes('formula') ||
          catNorm.includes('mezcla') ||
          catNorm.includes('fraccionado') ||
          catNorm.includes('insumo') ||
          catNorm.includes('envase') ||
          catNorm.includes('interno') ||
          typeNorm.includes('produccion') ||
          typeNorm.includes('fabricado') ||
          typeNorm.includes('formula') ||
          typeNorm.includes('interno')
        ) return true;
        return false;
      };

      const [standbyExcludedSkus, internalSupplySkus] = await Promise.all([
        loadStandbyExcludedSkuSet().catch(() => new Set<string>()),
        loadInternalSupplySkuSet().catch(() => new Set<string>()),
      ]);

      const criticalProductsList: CriticalProductItem[] = [];
      const outOfStockProductsList: CriticalProductItem[] = [];

      allInventory.forEach((prod: any) => {
        if (!prod?.sku || prod.is_service || isManufacturedSku(prod)) return;
        const skuUpper = String(prod.sku).trim().toUpperCase();
        if (standbyExcludedSkus.has(skuUpper) || internalSupplySkus.has(skuUpper)) return;

        const currentStock = skuStockMap[skuUpper] ?? 0;
        const byWh = skuByWhMap[skuUpper] || {};
        const outWhNames: string[] = [];
        const availWhList: Array<{ id: string; name: string; qty: number }> = [];

        Object.entries(byWh).forEach(([whId, qty]) => {
          const whName = whNameById[whId] || 'Bodega';
          if (qty <= 0) {
            outWhNames.push(whName);
          } else {
            availWhList.push({ id: whId, name: whName, qty: Number(qty.toFixed(2)) });
          }
        });

        const isOutOfStockGlobal = currentStock <= 0;
        const isOutInSomeWarehouse = outWhNames.length > 0;
        const explicitReorder = Math.max(parseFloat(prod.reorder_point) || 0, parseFloat(prod.min_stock) || 0);
        const effectiveThreshold = explicitReorder > 0 ? explicitReorder : 0;
        const activeOrderCode = skuActiveOrderMap[skuUpper] || null;

        if (isOutOfStockGlobal || isOutInSomeWarehouse || currentStock <= effectiveThreshold) {
          const maxStock = parseFloat(prod.max_stock) || 0;
          const suggestedOrderQty = maxStock > currentStock ? (maxStock - currentStock) : Math.max(6, ((explicitReorder || 2) * 3) - currentStock);
          const unitCost = parseFloat(prod.cost) > 0
            ? parseFloat(prod.cost)
            : parseFloat(((parseFloat(prod.price) || 10) * 0.65).toFixed(2));
          const estimatedTotal = parseFloat((suggestedOrderQty * unitCost).toFixed(2));
          const priority: 'URGENTE' | 'ALTA' | 'MEDIA' =
            isOutOfStockGlobal ? 'URGENTE' : (isOutInSomeWarehouse || currentStock <= 1) ? 'ALTA' : 'MEDIA';

          const itemObj: CriticalProductItem = {
            sku: prod.sku,
            name: prod.name || prod.sku,
            currentStock: Number(currentStock.toFixed(2)),
            reorderPoint: effectiveThreshold,
            suggestedOrderQty: Math.max(1, Math.ceil(suggestedOrderQty)),
            unitCost,
            price: parseFloat(prod.price) || 0,
            estimatedTotal,
            supplierName: prod.default_supplier_name || fallbackSupplierName,
            priority,
            isOutOfStockGlobal,
            outOfStockWarehouses: isOutOfStockGlobal
              ? (outWhNames.length > 0 ? outWhNames : ['Todas las bodegas'])
              : outWhNames,
            availableInWarehouses: availWhList,
            activeOrderCode,
          };

          criticalProductsList.push(itemObj);
          if (isOutOfStockGlobal || isOutInSomeWarehouse) {
            outOfStockProductsList.push(itemObj);
          }
        }
      });

      // Ordenar primero los agotados globales (0 stock), luego agotados en alguna bodega, luego stock bajo
      const sortCritical = (a: CriticalProductItem, b: CriticalProductItem) => {
        if (Boolean(a.isOutOfStockGlobal) !== Boolean(b.isOutOfStockGlobal)) {
          return a.isOutOfStockGlobal ? -1 : 1;
        }
        return a.currentStock - b.currentStock;
      };
      criticalProductsList.sort(sortCritical);
      outOfStockProductsList.sort(sortCritical);

      const lowStockProducts = criticalProductsList.length;
      const outOfStockCount = outOfStockProductsList.length;
      const estimatedRestockCost = criticalProductsList.reduce((acc, it) => acc + it.estimatedTotal, 0);
      const zeroStockNamesStr = criticalProductsList
        .slice(0, 4)
        .map(it => `[${it.sku}] ${it.name} (Stock: ${it.currentStock}, Pedir: +${it.suggestedOrderQty})`)
        .join(' • ');

      // Procesar órdenes pendientes a proveedor (solo las que siguen PENDIENTE de solicitar/autorizar)
      const onlyPendingOrders = pendingOrdersRaw.filter((po: any) => (po.status || '').toUpperCase() === 'PENDIENTE');
      const pendingOrdersDetails: PendingOrderDetail[] = onlyPendingOrders.map((po: any) => {
        const itemsArr = Array.isArray(po.items) ? po.items : [];
        const calcTotal = parseFloat(po.total) > 0
          ? parseFloat(po.total)
          : itemsArr.reduce((sum: number, it: any) => sum + ((parseFloat(it.quantity) || 1) * (parseFloat(it.cost) || parseFloat(it.price) || 12)), 0);
        return {
          id: po.id,
          code: po.code || 'ORD-PEND',
          supplierName: po.supplier_name || fallbackSupplierName,
          destinationWarehouse: po.destination_warehouse || 'CASA MATRIZ',
          itemsCount: itemsArr.length,
          itemsPreview: itemsArr.slice(0, 4).map((it: any) => `[${it.sku}] ${it.name || it.sku} (${it.quantity || 1} uds)`),
          total: parseFloat(calcTotal.toFixed(2))
        };
      });

      let pendingOrdersCount = pendingOrdersDetails.length;

      const todaySalesCount = salesToday.length;
      const todaySalesTotal = salesToday.reduce((acc, s: any) => acc + (parseFloat(s.total) || 0), 0);

      const soldSkuSet = new Set<string>();
      sales30d.forEach((row: any) => {
        if (row?.sku) soldSkuSet.add(row.sku);
      });

      const [linkableSkus, fractionRulesMap] = await Promise.all([
        loadLinkableSupplySkus().catch(() => []),
        loadProductFractionRules().catch(() => ({} as Record<string, any>)),
      ]);
      const linkedSupplySet = new Set<string>(linkableSkus.map((s) => String(s).trim().toUpperCase()));
      Object.values(fractionRulesMap || {}).forEach((rule: any) => {
        if (rule?.defaultSupplies?.packageSku) linkedSupplySet.add(String(rule.defaultSupplies.packageSku).trim().toUpperCase());
        if (rule?.defaultSupplies?.capSku) linkedSupplySet.add(String(rule.defaultSupplies.capSku).trim().toUpperCase());
        if (rule?.defaultSupplies?.extraSku) linkedSupplySet.add(String(rule.defaultSupplies.extraSku).trim().toUpperCase());
        (rule?.enabledFractions || []).forEach((f: any) => {
          if (f?.fixedSupplies?.packageSku) linkedSupplySet.add(String(f.fixedSupplies.packageSku).trim().toUpperCase());
          if (f?.fixedSupplies?.capSku) linkedSupplySet.add(String(f.fixedSupplies.capSku).trim().toUpperCase());
          if (f?.fixedSupplies?.extraSku) linkedSupplySet.add(String(f.fixedSupplies.extraSku).trim().toUpperCase());
        });
      });

      const stagnantProductsList: StagnantProductItem[] = [];
      allInventory.forEach((p: any) => {
        if (!p?.sku || p.is_service) return;
        const skuUp = String(p.sku).trim().toUpperCase();
        if (linkedSupplySet.has(skuUp) || isManufacturedSku(p) || standbyExcludedSkus.has(skuUp)) return;
        const catNorm = String(p.category || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        const typeNorm = String(p.product_type || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (catNorm.includes('insumo') || catNorm.includes('envase') || typeNorm.includes('insumo') || typeNorm.includes('envase')) return;

        const stockVal = skuStockMap[skuUp] || 0;
        if (stockVal >= 1 && !soldSkuSet.has(p.sku)) {
          const unitPrice = parseFloat(p.price) || 0;
          const unitCost = parseFloat(p.cost) || parseFloat((unitPrice * 0.65).toFixed(2));
          const tiedCapital = parseFloat((stockVal * (unitPrice || unitCost || 15)).toFixed(2));
          stagnantProductsList.push({
            sku: p.sku,
            name: p.name || p.sku,
            stock: stockVal,
            unitCost,
            price: unitPrice,
            tiedCapital
          });
        }
      });

      stagnantProductsList.sort((a, b) => b.tiedCapital - a.tiedCapital);
      const stagnantCount = stagnantProductsList.length;
      const stagnantCapitalTotal = stagnantProductsList.reduce((acc, it) => acc + it.tiedCapital, 0);

      // 6.5 Auditar traslados entre tiendas (traslados_circuito + respaldo local + tabla legacy transfers)
      let pendingTransfers = 0;
      let inTransitTransfers = 0;
      const activeTransfersList: ActiveTransferSummary[] = [];
      try {
        let circuitRows: any[] = Array.isArray(circuitTransfersRes?.data) ? circuitTransfersRes.data : [];
        if (circuitRows.length === 0 && typeof window !== 'undefined') {
          const localTr = localStorage.getItem('nexway_circuit_transfers');
          if (localTr) {
            const parsed = JSON.parse(localTr);
            if (Array.isArray(parsed)) {
              circuitRows = parsed.filter((t: any) =>
                ['SOLICITADO', 'EN_PICKING', 'DESPACHADO'].includes(String(t?.estado || '').toUpperCase())
              );
            }
          }
        }

        if (circuitRows.length > 0) {
          circuitRows.forEach((t: any) => {
            const st = String(t?.estado || '').toUpperCase();
            if (st === 'SOLICITADO' || st === 'EN_PICKING') pendingTransfers++;
            if (st === 'DESPACHADO') inTransitTransfers++;
            const itemsArr = Array.isArray(t?.items) ? t.items : [];
            const totalUnits =
              Number(t?.total_items || 0) ||
              itemsArr.reduce((sum: number, it: any) => sum + (Number(it?.cantidad_solicitada || it?.cantidad || 0) || 0), 0);
            const firstItems = itemsArr
              .slice(0, 2)
              .map((it: any) => `${it?.nombre || it?.sku || 'Ítem'} (${it?.cantidad_solicitada || it?.cantidad || 1})`)
              .join(', ');
            activeTransfersList.push({
              id: String(t?.id || t?.correlativo || Math.random()),
              correlativo: String(t?.correlativo || 'TRA-PEND'),
              origen: String(t?.origen_nombre || 'Bodega Origen'),
              destino: String(t?.destino_nombre || 'Tienda Destino'),
              estado: st,
              itemsCount: totalUnits || itemsArr.length || 1,
              itemsSummary: firstItems || `${itemsArr.length || 1} línea(s)`,
            });
          });
        } else {
          const trData = legacyTransfersRes?.data;
          if (trData && trData.length > 0) {
            pendingTransfers = trData.filter((t: any) => t.status === 'PETICION' || t.status === 'SOLICITADO' || t.status === 'EN_PICKING').length;
            inTransitTransfers = trData.filter((t: any) => t.status === 'ENVIADO' || t.status === 'DESPACHADO').length;
          }
        }
      } catch {}

      // 6.6 Cargar solicitudes de reabastecimiento enviadas al BMS desde Traslados (Global todas las tiendas)
      let reqList: any[] = [];
      try {
        reqList = Array.isArray(restockCfgRes?.data?.value)
          ? restockCfgRes.data.value.filter((r: any) => r && r.status !== 'completed')
          : [];
        setBmsRestockQueue(reqList);
      } catch {}

      const extraRestockEstimated = reqList.reduce((acc, r: any) => acc + (Number(r?.total_estimado || 0) || 0), 0);

      // Calcular fecha operativa: si hoy (o un día >= hoy) ya fue cerrado en daily_closings, avanzar automáticamente a último cierre + 1 día
      const latestClosingRow: any = closingToday[0] || null;
      const latestClosingDateStr = latestClosingRow?.date ? String(latestClosingRow.date).slice(0, 10) : '';
      const closedTodayOrAhead = Boolean(latestClosingDateStr && latestClosingDateStr >= todayLocalIso);
      if (closedTodayOrAhead) {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(latestClosingDateStr);
        if (m) {
          const nextD = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + 1);
          const nextIso = `${nextD.getFullYear()}-${String(nextD.getMonth() + 1).padStart(2, '0')}-${String(nextD.getDate()).padStart(2, '0')}`;
          setOperatingDateIso(nextIso);
          setIsOperatingDateAdvanced(nextIso > todayLocalIso);
        }
      } else {
        setOperatingDateIso(todayLocalIso);
        setIsOperatingDateAdvanced(false);
      }

      setStats({
        branchesCount: branchesCount || 0,
        productsCount: productsCount || allInventory.length,
        zeroStockProductsCount: lowStockProducts,
        outOfStockCount,
        zeroStockNames: zeroStockNamesStr,
        stagnantProductsCount: stagnantCount,
        stagnantCapitalTotal: parseFloat(stagnantCapitalTotal.toFixed(2)),
        estimatedRestockCost: parseFloat((estimatedRestockCost + extraRestockEstimated).toFixed(2)),
        todaySalesCount,
        todaySalesTotal: parseFloat(todaySalesTotal.toFixed(2)),
        hasSalesToday: todaySalesCount > 0,
        hasClosingToday: closedTodayOrAhead,
        crmTasksCount: pendingCrmTasks,
        pendingOrdersCount: pendingOrdersCount,
        pendingTransfersCount: pendingTransfers,
        inTransitTransfersCount: inTransitTransfers,
        bmsRestockRequestsCount: reqList.length,
        bmsRestockRequestsList: reqList,
        activeTransfersList,
        outOfStockProductsList,
        criticalProductsList,
        stagnantProductsList,
        pendingOrdersDetails
      });

      // 7. Mapear clientes y sucursales reales (ya cargados en paralelo)
      const newLocations: MapLocation[] = [];
      (realBranches || []).forEach((b, idx) => {
        newLocations.push({
          id: b.id,
          name: b.name,
          lat: 13.7029 - (idx * 0.02),
          lng: -89.2082 - (idx * 0.02),
          type: 'BRANCH'
        });
      });

      if (realCustomers) {
        realCustomers.forEach((c, idx) => {
          const lat = 13.68 + (Math.random() * 0.06 - 0.03);
          const lng = -89.22 + (Math.random() * 0.06 - 0.03);
          const type = (idx % 3 === 0) ? 'DELIVERY' : 'VIP';
          newLocations.push({
            id: c.id,
            name: c.name,
            lat,
            lng,
            type,
            balance: c.credit_limit || 0
          });
        });
      }

      setMapData({
        locations: newLocations.length > 0 ? newLocations : defaultMapData.locations,
        routes: defaultMapData.routes,
        densityAlert: defaultMapData.densityAlert
      });

    } catch (error) {
      console.error('Error al auditar el BMS:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    auditSystem();
    const handleRefresh = () => {
      auditSystem();
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('bms-restock-updated', handleRefresh);
      window.addEventListener('branchChanged', handleRefresh);
      window.addEventListener('nexway:bms-sync', handleRefresh);
      window.addEventListener('nexway:inventory-updated', handleRefresh);
      window.addEventListener(COMPANY_VISIBILITY_EVENT, handleRefresh);
    }
    const interval = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        auditSystem();
      }
    }, 15 * 60 * 1000);
    return () => {
      clearInterval(interval);
      if (typeof window !== 'undefined') {
        window.removeEventListener('bms-restock-updated', handleRefresh);
        window.removeEventListener('branchChanged', handleRefresh);
        window.removeEventListener('nexway:bms-sync', handleRefresh);
        window.removeEventListener('nexway:inventory-updated', handleRefresh);
        window.removeEventListener(COMPANY_VISIBILITY_EVENT, handleRefresh);
      }
    };
  }, []);

  // Generar tareas y pasos lógicos dinámicos basados en la auditoría (El motor del BMS)
  const tasks = useMemo<GuideTask[]>(() => {
    const list: GuideTask[] = [];

    // --- CATEGORÍA 1: ABASTECIMIENTO & PRODUCTOS POR PEDIR (SETUP / STOCK) ---
    if (bmsRestockQueue.length > 0) {
      const totalEstimated = bmsRestockQueue.reduce((s, r) => s + Number(r.total_estimado || 0), 0);
      list.push({
        id: 'setup_bms_restock_queue',
        title: `Solicitudes de Reabastecimiento en BMS (${bmsRestockQueue.length})`,
        description: `Enviadas desde Logística → Traslados (Reabastecer) para seguimiento de compra o traslado. Total estimado: $${totalEstimated.toFixed(2)}.`,
        category: 'setup',
        status: 'pending',
        priority: 'URGENTE',
        moduleLabel: 'Compras',
        targetRoles: ['admin', 'encargado', 'bodeguero', 'sub_encargado', 'pedidos'],
        badgeText: `${bmsRestockQueue.length} PEDIDOS BMS`,
        itemsPreview: bmsRestockQueue.slice(0, 6).map(
          (r: any) => `[${r.sku}] ${r.producto_nombre} (${r.sucursal_nombre}) ➔ Pedir: +${r.cantidad_sugerida} uds`
        ),
        actionLabel: 'Generar Orden de Compra',
        actionPath: '/compras?tab=ordenes',
        secondaryActionLabel: 'Ver en Traslados',
        secondaryActionPath: '/logistica?tab=traslados',
      });
    }

    if ((stats.criticalProductsList || []).length > 0) {
      const critList = stats.criticalProductsList || [];
      const outList = stats.outOfStockProductsList || critList.filter((c) => c.currentStock <= 0);
      const urgentCount = outList.length;
      list.push({
        id: 'setup_critical_restock',
        title: urgentCount > 0 ? `Productos Sin Existencias / Por Pedir (${urgentCount} en 0 · ${critList.length} total)` : `Productos por Pedir (${critList.length} SKUs)`,
        description: `Se detectaron ${urgentCount} producto(s) agotados (0 stock global o en bodega) y ${Math.max(0, critList.length - urgentCount)} en nivel bajo. Reposición estimada: $${(stats.estimatedRestockCost || 0).toFixed(2)}.`,
        category: 'setup',
        status: 'pending',
        priority: urgentCount > 0 ? 'URGENTE' : 'ALTA',
        moduleLabel: 'Compras',
        targetRoles: ['admin', 'encargado', 'bodeguero', 'cajero', 'sub_encargado', 'pedidos', 'vendedor'],
        badgeText: urgentCount > 0 ? `${urgentCount} SIN EXIST.` : 'REORDEN',
        itemsPreview: critList.slice(0, 5).map(
          c => `[${c.sku}] ${c.name} • Stock: ${c.currentStock}${c.outOfStockWarehouses?.length ? ` (0 en ${c.outOfStockWarehouses[0]})` : ''} ➔ Pedir: +${c.suggestedOrderQty} uds`
        ),
        actionLabel: 'Generar Pedido a Proveedor',
        actionPath: '/compras?tab=ordenes',
        secondaryActionLabel: 'Solicitar Traslado',
        secondaryActionPath: '/logistica?tab=traslados'
      });
    }

    if (stats.branchesCount === 0) {
      list.push({
        id: 'setup_branch',
        title: 'Registrar Primera Sucursal',
        description: 'No se detectan sucursales activas en el sistema. Es obligatorio tener al menos una.',
        category: 'setup',
        status: 'pending',
        priority: 'URGENTE',
        moduleLabel: 'Gerencia',
        targetRoles: ['admin', 'encargado'],
        actionLabel: 'Ir a Gerencia',
        actionPath: '/management?tab=sucursales'
      });
    } else {
      list.push({
        id: 'setup_branch_done',
        title: 'Sucursales y Catálogo Activos',
        description: `Operando con ${stats.branchesCount} sucursal(es) y ${stats.productsCount} producto(s) registrados en catálogo maestro.`,
        category: 'setup',
        status: 'completed',
        priority: 'NORMAL',
        moduleLabel: 'Inventario',
        targetRoles: ['admin', 'encargado', 'bodeguero', 'sub_encargado'],
        actionLabel: 'Ver Catálogo',
        actionPath: '/logistica?tab=inventario'
      });
    }

    // --- CATEGORÍA 2: OPERACIONES DIARIAS, PEDIDOS Y CAJA ---
    if (stats.pendingOrdersCount > 0) {
      const ordersDetails = stats.pendingOrdersDetails || [];
      const totalOrdersValue = ordersDetails.reduce((s, o) => s + o.total, 0);
      list.push({
        id: 'ops_pending_orders',
        title: `Órdenes de Compra por Autorizar (${stats.pendingOrdersCount})`,
        description: `NexBot preparó ${stats.pendingOrdersCount} orden(es) de abastecimiento para proveedor por un valor estimado de $${totalOrdersValue.toFixed(2)}.`,
        category: 'operations',
        status: 'pending',
        priority: 'ALTA',
        moduleLabel: 'Compras',
        targetRoles: ['admin', 'encargado', 'sub_encargado', 'pedidos'],
        badgeText: `$${totalOrdersValue.toFixed(2)}`,
        itemsPreview: ordersDetails.slice(0, 3).flatMap(o => [
          `📄 ${o.code} — ${o.supplierName} (${o.itemsCount} ítems • $${o.total.toFixed(2)})`,
          ...o.itemsPreview.slice(0, 2).map(it => `   ↳ ${it}`)
        ]),
        actionLabel: 'Revisar y Autorizar Pedidos',
        actionPath: '/compras?tab=ordenes',
        secondaryActionLabel: 'Registrar Compra DTE',
        secondaryActionPath: '/compras?tab=registro'
      });
    }

    const transfersVisible = isCompanyTabVisible(readCachedCompanyVisibility(), 'traslados');

    if (transfersVisible && stats.pendingTransfersCount > 0) {
      const pendingTrList = (stats.activeTransfersList || []).filter(
        t => t.estado === 'SOLICITADO' || t.estado === 'EN_PICKING'
      );
      list.push({
        id: 'ops_pending_transfers',
        title: `Solicitudes de Traslado entre Tiendas (${stats.pendingTransfersCount})`,
        description: 'Solicitudes enviadas entre sucursales en espera de preparación (picking) y despacho.',
        category: 'operations',
        status: 'pending',
        priority: 'ALTA',
        moduleLabel: 'Traslados',
        targetRoles: ['admin', 'encargado', 'bodeguero', 'motociclista', 'sub_encargado'],
        badgeText: `${stats.pendingTransfersCount} SOLICITUD(ES)`,
        itemsPreview: pendingTrList.slice(0, 5).map(
          t => `[${t.correlativo}] ${t.origen} ➔ ${t.destino} • ${t.itemsSummary} (${t.estado})`
        ),
        actionLabel: 'Atender Solicitudes',
        actionPath: '/logistica?tab=traslados'
      });
    }

    if (transfersVisible && stats.inTransitTransfersCount > 0) {
      const transitTrList = (stats.activeTransfersList || []).filter(t => t.estado === 'DESPACHADO');
      list.push({
        id: 'ops_intransit_transfers',
        title: `Mercadería en Tránsito entre Tiendas (${stats.inTransitTransfersCount})`,
        description: 'Traslados ya despachados esperando confirmación de recepción en la tienda destino.',
        category: 'operations',
        status: 'pending',
        priority: 'URGENTE',
        moduleLabel: 'Traslados',
        targetRoles: ['admin', 'encargado', 'bodeguero', 'motociclista', 'cajero', 'sub_encargado'],
        badgeText: `${stats.inTransitTransfersCount} EN RUTA`,
        itemsPreview: transitTrList.slice(0, 5).map(
          t => `[${t.correlativo}] ${t.origen} ➔ ${t.destino} • ${t.itemsSummary}`
        ),
        actionLabel: 'Confirmar Recepción',
        actionPath: '/logistica?tab=traslados'
      });
    }

    if (!stats.hasSalesToday) {
      list.push({
        id: 'ops_first_sale',
        title: 'Terminal POS Lista — Sin Ventas Hoy',
        description: 'La jornada está abierta pero aún no se han emitido facturas DTE (CF/CCF) en el turno actual.',
        category: 'operations',
        status: 'info',
        priority: 'NORMAL',
        moduleLabel: 'Facturación',
        targetRoles: ['admin', 'encargado', 'cajero', 'vendedor', 'atencion_cliente'],
        badgeText: '$0.00 HOY',
        actionLabel: 'Abrir Punto de Venta (POS)',
        actionPath: '/billing',
        secondaryActionLabel: 'Ver Cotizaciones',
        secondaryActionPath: '/crm'
      });
    } else {
      list.push({
        id: 'ops_sale_done',
        title: `Ventas del Día Activas (${stats.todaySalesCount} DTE)`,
        description: `Facturación acumulada hoy: $${(stats.todaySalesTotal || 0).toFixed(2)}.`,
        category: 'operations',
        status: 'completed',
        priority: 'NORMAL',
        moduleLabel: 'Facturación',
        targetRoles: ['admin', 'encargado', 'cajero', 'vendedor', 'atencion_cliente'],
        badgeText: `$${(stats.todaySalesTotal || 0).toFixed(2)}`,
        actionLabel: 'Ir a Facturación',
        actionPath: '/billing'
      });
    }

    if (stats.hasSalesToday && !stats.hasClosingToday) {
      list.push({
        id: 'ops_pending_closing',
        title: 'Arqueo y Cierre de Turno Pendiente',
        description: `Se registran ${stats.todaySalesCount} venta(s) por $${(stats.todaySalesTotal || 0).toFixed(2)} sin cierre de caja formalizado hoy.`,
        category: 'operations',
        status: 'pending',
        priority: 'ALTA',
        moduleLabel: 'Facturación',
        targetRoles: ['admin', 'encargado', 'cajero'],
        actionLabel: 'Ejecutar Arqueo de Caja',
        actionPath: '/billing',
        secondaryActionLabel: 'Auditoría Contable',
        secondaryActionPath: '/accounting'
      });
    }

    if (stats.crmTasksCount > 0) {
      list.push({
        id: 'ops_crm_tasks',
        title: `Seguimientos Comerciales CRM (${stats.crmTasksCount})`,
        description: `Tienes ${stats.crmTasksCount} gestión(es) de clientes pendientes de contacto hoy.`,
        category: 'operations',
        status: 'pending',
        priority: 'ALTA',
        moduleLabel: 'CRM',
        targetRoles: ['admin', 'encargado', 'vendedor', 'atencion_cliente', 'sub_encargado'],
        actionLabel: 'Abrir Embudo CRM',
        actionPath: '/crm'
      });
    }

    // --- CATEGORÍA 3: OPORTUNIDADES COMERCIALES & ROTACIÓN DE CAPITAL ---
    if (stats.stagnantProductsCount > 0) {
      const stagList = stats.stagnantProductsList || [];
      list.push({
        id: 'opp_stagnant',
        title: `Priorizar Rotación de Stock Estancado (${stats.stagnantProductsCount} SKUs)`,
        description: `Capital inmovilizado sin ventas en 30 días: $${(stats.stagnantCapitalTotal || 0).toFixed(2)}. Impulsa su salida en sala de ventas o crea combos.`,
        category: 'opportunities',
        status: 'pending',
        priority: 'NORMAL',
        moduleLabel: 'Inventario',
        targetRoles: ['admin', 'encargado', 'bodeguero', 'vendedor', 'sub_encargado'],
        badgeText: `$${(stats.stagnantCapitalTotal || 0).toFixed(2)} RETENIDO`,
        itemsPreview: stagList.slice(0, 5).map(
          s => `[${s.sku}] ${s.name} • ${s.stock} uds estancadas (Valor: $${s.tiedCapital.toFixed(2)})`
        ),
        actionLabel: 'Dar Prioridad en Foco de Venta',
        actionPath: '/crm',
        secondaryActionLabel: 'Ajustar Precio / Promo',
        secondaryActionPath: '/logistica?tab=inventario'
      });
    }

    // --- ALERTA DE SENCILLO (BMS SMART CHANGE) ---
    const quartersAmount = inventoryQuarters * 0.25;
    const onesAmount = inventoryOnes * 1;
    
    if (quartersAmount < 2.00 || onesAmount < 5.00) {
      const issue = quartersAmount < 2.00 ? 'monedas de a cora' : 'billetes de a $1';
      const amount = quartersAmount < 2.00 ? quartersAmount : onesAmount;
      
      list.push({
        id: 'alert_smart_change',
        title: 'Alerta de Sencillo en Caja',
        description: `Quedan $${amount.toFixed(2)} en ${issue}. Solicita cambio de $10.00 al supervisor.`,
        category: 'operations',
        status: changeRequested ? 'completed' : 'pending',
        priority: 'URGENTE',
        moduleLabel: 'Facturación',
        targetRoles: ['admin', 'encargado', 'cajero'],
        actionLabel: changeRequested ? 'Confirmar Ingreso' : 'Solicitar Cambio',
        actionPath: '/billing'
      });
    }

    // Append any custom tasks (like Arqueo Ciego alert) y resolver tiempos de detección
    return resolveDetectedTimestamps([...list, ...customTasks]);
  }, [stats, customTasks, bmsRestockQueue, inventoryQuarters, inventoryOnes, changeRequested]);

  const operatingDateLabel = useMemo(() => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(operatingDateIso);
    if (!m) return operatingDateIso;
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return d.toLocaleDateString('es-SV', { weekday: 'long', day: '2-digit', month: 'short', year: 'numeric' });
  }, [operatingDateIso]);

  return (
    <BmsContext.Provider value={{ 
      stats, tasks, loading, auditSystem, 
      processChange, triggerArqueoAlert, requestChange, confirmChange,
      isGuideActive, targetElementId, guideMessage, startGuide, stopGuide,
      mapData, setMapData,
      operatingDateIso, operatingDateLabel, isOperatingDateAdvanced
    }}>
      {children}
    </BmsContext.Provider>
  );
}
