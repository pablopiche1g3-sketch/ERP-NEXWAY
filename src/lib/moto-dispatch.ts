import { supabase } from '@/supabase/client';
import { parseCoordsFromText, type SellerRouteStop } from '@/components/CrmMap';

export const MOTO_ROUTES_CONFIG_KEY = 'erp_moto_routes_state';
export const MOTO_HISTORY_CONFIG_KEY = 'erp_moto_routes_history';

export type MotoPriorityLevel = 'URGENTE' | 'ALTA' | 'NORMAL';
export type DriverLiveStatus = 'DISPONIBLE' | 'EN_RUTA' | 'EN_DILIGENCIA' | 'REGRESANDO';
export type MotoActivityCategory =
  | 'ENTREGA'
  | 'RETIRO_PROVEEDOR'
  | 'COBRO_QUEDAN'
  | 'BANCO_TRAMITE'
  | 'OTRO';

export const DRIVER_STATUS_META: Record<
  DriverLiveStatus,
  { label: string; short: string; badgeClass: string; dotClass: string }
> = {
  DISPONIBLE: {
    label: 'Disponible en tienda',
    short: 'Disponible',
    badgeClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35',
    dotClass: 'bg-emerald-500',
  },
  EN_RUTA: {
    label: 'En ruta entregando',
    short: 'En ruta',
    badgeClass: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/35',
    dotClass: 'bg-sky-500',
  },
  EN_DILIGENCIA: {
    label: 'En diligencia / trámite',
    short: 'Diligencia',
    badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35',
    dotClass: 'bg-amber-500',
  },
  REGRESANDO: {
    label: 'Regresando a tienda',
    short: 'Regresando',
    badgeClass: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/35',
    dotClass: 'bg-indigo-500',
  },
};

export const ACTIVITY_CATEGORY_META: Record<
  MotoActivityCategory,
  { label: string; emoji: string }
> = {
  ENTREGA: { label: 'Entrega', emoji: '📦' },
  RETIRO_PROVEEDOR: { label: 'Retiro proveedor', emoji: '🏭' },
  COBRO_QUEDAN: { label: 'Cobro / Quedan', emoji: '💵' },
  BANCO_TRAMITE: { label: 'Banco / Trámite', emoji: '🏦' },
  OTRO: { label: 'Otra actividad', emoji: '📝' },
};

export interface MotoDriverActivity {
  id: string;
  motoId: string;
  motoName: string;
  category: MotoActivityCategory;
  description: string;
  status: 'EN_CURSO' | 'COMPLETADO';
  createdBy?: string;
  createdAt: string;
  completedAt?: string;
}

export interface MotoCashSettlementRecord {
  id: string;
  receiptCode: string;
  motoId: string;
  motoName: string;
  motoPlate?: string;
  expectedAmount: number;
  amountReceived: number;
  difference: number;
  cashierLabel: string;
  cashierEmail?: string;
  receivedAt: string;
  notes?: string;
  stopsCount: number;
  invoiceCorrelatives: string[];
}

export interface MotoUnit {
  id: string;
  name: string;
  vehicleType?: 'MOTO' | 'VEHICULO';
  plate?: string;
  phone?: string;
  driverEmail?: string;
  liveStatus?: DriverLiveStatus;
  currentActivity?: string;
  statusUpdatedAt?: string;
  statusUpdatedBy?: string;
  lastArrivalAt?: string;
  lastCashReceivedAmount?: number;
  lastCashReceivedBy?: string;
}

export interface MotoRouteStop {
  id: string;
  motoId: string;
  customerId?: string;
  customerName: string;
  address: string;
  phone?: string;
  lat: number;
  lng: number;
  notes?: string;
  /** Compatibilidad hacia atrás: true equivale a priority === 'URGENTE' */
  urgent: boolean;
  /** Nivel de prioridad visual en mapa y listado */
  priority?: MotoPriorityLevel;
  /** Orden manual explícito asignado por el encargado */
  sortOrder?: number;
  /** Referencia de factura/DTE de origen cuando viene del POS */
  invoiceCorrelative?: string;
  invoiceTotal?: number;
  source?: 'MANUAL' | 'POS_INVOICE';
  /** Indica si el motociclista/motorista ya va en camino hacia esta parada */
  inTransit?: boolean;
  inTransitAt?: string;
  delivered: boolean;
  deliveredAt?: string;
  /** Persona que recibió o constancia de factura firmada */
  receivedBy?: string;
  /** Constancia de liquidación de dinero recibida en Caja */
  cashSettledAt?: string;
  cashSettledBy?: string;
  cashSettlementReceipt?: string;
  createdAt: string;
}

export interface MotoRouteHistoryStop {
  id: string;
  customerId?: string;
  customerName: string;
  address: string;
  lat: number;
  lng: number;
  priority: MotoPriorityLevel;
  invoiceCorrelative?: string;
  invoiceTotal?: number;
  notes?: string;
  delivered: boolean;
  createdAt: string;
  deliveredAt?: string;
  receivedBy?: string;
  deliveryMinutes?: number | null;
}

export interface MotoRouteHistoryEntry {
  id: string;
  dateStr: string;
  closedAt: string;
  motoId: string;
  motoName: string;
  motoPlate?: string;
  originLabel: string;
  originCoords?: { lat: number; lng: number } | null;
  totalStops: number;
  deliveredStops: number;
  urgentStops: number;
  totalInvoiceAmount: number;
  estimatedKm: number;
  estimatedMinutes: number;
  avgDeliveryMinutes?: number | null;
  stops: MotoRouteHistoryStop[];
}

export interface MotoRoutesPersistedState {
  units: MotoUnit[];
  stops: MotoRouteStop[];
  activities?: MotoDriverActivity[];
  settlements?: MotoCashSettlementRecord[];
}

export function resolveStopPriority(stop: Pick<MotoRouteStop, 'priority' | 'urgent'>): MotoPriorityLevel {
  if (stop.priority === 'URGENTE' || stop.priority === 'ALTA' || stop.priority === 'NORMAL') {
    return stop.priority;
  }
  return stop.urgent ? 'URGENTE' : 'NORMAL';
}

export function priorityRank(level: MotoPriorityLevel): number {
  if (level === 'URGENTE') return 0;
  if (level === 'ALTA') return 1;
  return 2;
}

/**
 * Carga el estado actual de unidades y paradas de motociclistas desde Supabase (con respaldo localStorage).
 */
export async function loadMotoRoutesState(): Promise<MotoRoutesPersistedState> {
  let localState: MotoRoutesPersistedState = { units: [], stops: [], activities: [], settlements: [] };
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(MOTO_ROUTES_CONFIG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        localState = {
          units: Array.isArray(parsed?.units) ? parsed.units : [],
          stops: Array.isArray(parsed?.stops) ? parsed.stops : [],
          activities: Array.isArray(parsed?.activities) ? parsed.activities : [],
          settlements: Array.isArray(parsed?.settlements) ? parsed.settlements : [],
        };
      }
    } catch {}
  }

  try {
    const { data } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', MOTO_ROUTES_CONFIG_KEY)
      .maybeSingle();

    if (data?.value && typeof data.value === 'object') {
      const val = data.value as Partial<MotoRoutesPersistedState>;
      return {
        units: Array.isArray(val.units) ? val.units : localState.units,
        stops: Array.isArray(val.stops) ? val.stops : localState.stops,
        activities: Array.isArray(val.activities) ? val.activities : localState.activities || [],
        settlements: Array.isArray(val.settlements) ? val.settlements : localState.settlements || [],
      };
    }
  } catch {}

  return localState;
}

/**
 * Suscripción en tiempo real (Supabase Realtime + evento local) para sincronizar
 * Cajero (POS) y Motociclista/Motorista (CRM) al instante entre PC y teléfonos.
 */
export function subscribeMotoRoutesRealtime(
  onUpdate: (state?: MotoRoutesPersistedState) => void
): () => void {
  const onLocal = () => onUpdate();
  if (typeof window !== 'undefined') {
    window.addEventListener('nexway:moto-routes-updated', onLocal);
  }

  const channel = supabase
    .channel(`moto_routes_sync_${Math.random().toString(36).slice(2, 8)}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'system_config',
        filter: `key=eq.${MOTO_ROUTES_CONFIG_KEY}`,
      },
      (payload: any) => {
        const val = payload?.new?.value;
        if (val && typeof val === 'object') {
          const normalized: MotoRoutesPersistedState = {
            units: Array.isArray(val.units) ? val.units : [],
            stops: Array.isArray(val.stops) ? val.stops : [],
            activities: Array.isArray(val.activities) ? val.activities : [],
            settlements: Array.isArray(val.settlements) ? val.settlements : [],
          };
          try {
            localStorage.setItem(MOTO_ROUTES_CONFIG_KEY, JSON.stringify(normalized));
          } catch {}
          onUpdate(normalized);
        } else {
          onUpdate();
        }
      }
    )
    .subscribe();

  return () => {
    if (typeof window !== 'undefined') {
      window.removeEventListener('nexway:moto-routes-updated', onLocal);
    }
    supabase.removeChannel(channel);
  };
}

/**
 * Guarda unidades y paradas de motociclistas en localStorage y Supabase system_config ({ key, value }).
 */
export async function saveMotoRoutesState(state: MotoRoutesPersistedState): Promise<void> {
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(MOTO_ROUTES_CONFIG_KEY, JSON.stringify(state));
      window.dispatchEvent(new Event('nexway:moto-routes-updated'));
    } catch {}
  }
  const { error } = await supabase
    .from('system_config')
    .upsert({ key: MOTO_ROUTES_CONFIG_KEY, value: state }, { onConflict: 'key' });
  if (error) {
    console.error('Error guardando erp_moto_routes_state:', error);
  }
}

/**
 * Carga el historial de jornadas/recorridos de motociclistas (sin GPS, basado en facturas y entregas).
 */
export async function loadMotoRoutesHistory(): Promise<MotoRouteHistoryEntry[]> {
  let localEntries: MotoRouteHistoryEntry[] = [];
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(MOTO_HISTORY_CONFIG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) localEntries = parsed;
      }
    } catch {}
  }

  try {
    const { data } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', MOTO_HISTORY_CONFIG_KEY)
      .maybeSingle();

    if (Array.isArray(data?.value)) {
      return data.value as MotoRouteHistoryEntry[];
    }
  } catch {}

  return localEntries;
}

/**
 * Guarda el historial de jornadas de motociclistas en localStorage y Supabase system_config ({ key, value }).
 * Conserva las últimas 180 jornadas para mantener la carga rápida.
 */
export async function saveMotoRoutesHistory(entries: MotoRouteHistoryEntry[]): Promise<void> {
  const trimmed = (entries || []).slice(0, 180);
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(MOTO_HISTORY_CONFIG_KEY, JSON.stringify(trimmed));
    } catch {}
  }
  const { error } = await supabase
    .from('system_config')
    .upsert({ key: MOTO_HISTORY_CONFIG_KEY, value: trimmed }, { onConflict: 'key' });
  if (error) {
    console.error('Error guardando erp_moto_routes_history:', error);
  }
}

/**
 * Resuelve las coordenadas GPS de un cliente buscando en:
 * 1) Su objeto extendido (lat/lng o maps_url/gps_coords)
 * 2) Metadatos extendidos en system_config (customers_extended_metadata)
 * 3) Pines guardados en crm_seller_routes
 */
export async function resolveCustomerGpsCoords(params: {
  customerId?: string | null;
  customerName?: string | null;
  customerObject?: any;
  existingSellerStops?: SellerRouteStop[];
}): Promise<{ lat: number; lng: number } | null> {
  const { customerId, customerName, customerObject, existingSellerStops } = params;

  // 1. Directamente en el objeto cliente
  if (customerObject) {
    const lat = Number(customerObject.lat);
    const lng = Number(customerObject.lng);
    if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
      return { lat, lng };
    }
    const parsedFromUrl = parseCoordsFromText(
      customerObject.maps_url || customerObject.gps_coords || customerObject.address || ''
    );
    if (parsedFromUrl) return parsedFromUrl;
  }

  // 2. Buscar en pines ya pasados en memoria
  const nameLower = (customerName || '').trim().toLowerCase();
  if (Array.isArray(existingSellerStops) && existingSellerStops.length > 0) {
    const hit = existingSellerStops.find(
      (s) =>
        s.type !== 'BRANCH' &&
        ((customerId && s.customerId === customerId) ||
          (nameLower && s.name.trim().toLowerCase() === nameLower))
    );
    if (hit) return { lat: hit.lat, lng: hit.lng };
  }

  // 3. Consultar en Supabase (customers_extended_metadata y crm_seller_routes)
  try {
    const [metaRes, routesRes] = await Promise.all([
      supabase.from('system_config').select('value').eq('key', 'customers_extended_metadata').maybeSingle(),
      supabase.from('system_config').select('value').eq('key', 'crm_seller_routes').maybeSingle(),
    ]);

    if (customerId && metaRes?.data?.value && typeof metaRes.data.value === 'object') {
      const m = (metaRes.data.value as Record<string, any>)[customerId];
      if (m) {
        const lat = Number(m.lat);
        const lng = Number(m.lng);
        if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
          return { lat, lng };
        }
        const parsed = parseCoordsFromText(m.maps_url || m.gps_coords || '');
        if (parsed) return parsed;
      }
    }

    if (Array.isArray(routesRes?.data?.value)) {
      const pins = routesRes.data.value as SellerRouteStop[];
      const hit = pins.find(
        (s) =>
          s.type !== 'BRANCH' &&
          ((customerId && s.customerId === customerId) ||
            (nameLower && (s.name || '').trim().toLowerCase() === nameLower))
      );
      if (hit) return { lat: hit.lat, lng: hit.lng };
    }
  } catch {}

  return null;
}

/**
 * Envía una factura emitida en POS directamente a la ruta de un motociclista en /crm.
 * Si el cliente no tiene GPS guardado aún, devuelve `needsCoords: true` para informar al cajero.
 */
export async function enqueueInvoiceToMotoRoute(input: {
  correlative: string;
  total: number;
  customerId?: string | null;
  customerName: string;
  customerAddress?: string;
  customerPhone?: string;
  customerObject?: any;
  motoId?: string;
  priority?: MotoPriorityLevel;
  notes?: string;
}): Promise<{ ok: boolean; needsCoords?: boolean; motoName?: string; stop?: MotoRouteStop }> {
  const coords = await resolveCustomerGpsCoords({
    customerId: input.customerId,
    customerName: input.customerName,
    customerObject: input.customerObject,
  });

  if (!coords) {
    return { ok: false, needsCoords: true };
  }

  const state = await loadMotoRoutesState();
  let nextUnits = [...state.units];

  // Si aún no existe ninguna unidad configurada, crear una unidad por defecto para no perder el envío
  if (nextUnits.length === 0) {
    nextUnits = [
      {
        id: 'moto-despacho-1',
        name: 'Moto Despacho Principal',
      },
    ];
  }

  const chosenUnit =
    nextUnits.find((u) => u.id === input.motoId) || nextUnits[0];

  const level: MotoPriorityLevel = input.priority || 'NORMAL';

  // Evitar duplicar exactamente la misma factura si ya está en ruta
  const alreadyExists = state.stops.some(
    (s) => s.invoiceCorrelative && s.invoiceCorrelative === input.correlative && !s.delivered
  );
  if (alreadyExists) {
    return { ok: true, motoName: chosenUnit.name };
  }

  const newStop: MotoRouteStop = {
    id: `mstop-inv-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    motoId: chosenUnit.id,
    customerId: input.customerId || undefined,
    customerName: input.customerName.trim(),
    address:
      (input.customerAddress || '').trim() ||
      `GPS: ${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`,
    phone: (input.customerPhone || '').trim() || undefined,
    lat: coords.lat,
    lng: coords.lng,
    notes:
      (input.notes || '').trim() ||
      `Factura ${input.correlative} · $${Number(input.total || 0).toFixed(2)}`,
    urgent: level === 'URGENTE',
    priority: level,
    invoiceCorrelative: input.correlative,
    invoiceTotal: Number(input.total || 0),
    source: 'POS_INVOICE',
    delivered: false,
    createdAt: new Date().toISOString(),
  };

  await saveMotoRoutesState({
    units: nextUnits,
    stops: [...state.stops, newStop],
    activities: state.activities || [],
  });

  return { ok: true, motoName: chosenUnit.name, stop: newStop };
}

/**
 * Solicita la geometría real por carretera al endpoint /api/routing/road (OSRM + fallback).
 */
export async function fetchRoadRoute(
  points: Array<{ lat: number; lng: number }>
): Promise<{
  source: 'osrm' | 'fallback';
  coordinates: [number, number][];
  legs: Array<{ coordinates: [number, number][]; distanceKm: number; durationMin: number }>;
  distanceKm: number;
  durationMin: number;
} | null> {
  if (!points || points.length < 2) return null;
  try {
    const res = await fetch('/api/routing/road', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ points }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.ok) return null;
    return data;
  } catch {
    return null;
  }
}
