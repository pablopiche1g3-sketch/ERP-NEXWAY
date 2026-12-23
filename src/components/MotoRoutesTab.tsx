'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bike,
  Car,
  Check,
  CheckCircle2,
  Clock,
  Crosshair,
  History,
  Loader2,
  Map as MapIcon,
  MapPin,
  MessageSquare,
  Navigation,
  Phone,
  Plus,
  Receipt,
  RefreshCw,
  RotateCcw,
  Route,
  Save,
  Search,
  Sparkles,
  Store,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { supabase } from '@/supabase/client';
import { useUser } from '@/supabase/use-user';
import {
  calculateDistanceKm,
  parseCoordsFromText,
  type SellerRouteStop,
} from '@/components/CrmMap';
import {
  ACTIVITY_CATEGORY_META,
  DRIVER_STATUS_META,
  MOTO_ROUTES_CONFIG_KEY,
  fetchRoadRoute,
  loadMotoRoutesHistory,
  priorityRank,
  resolveStopPriority,
  saveMotoRoutesHistory,
  subscribeMotoRoutesRealtime,
  type DriverLiveStatus,
  type MotoActivityCategory,
  type MotoDriverActivity,
  type MotoPriorityLevel,
  type MotoRouteHistoryEntry,
  type MotoRouteStop,
  type MotoRoutesPersistedState,
  type MotoUnit,
} from '@/lib/moto-dispatch';
import MotoRouteHistoryView from '@/components/MotoRouteHistoryView';

export { MOTO_ROUTES_CONFIG_KEY };
export type { MotoUnit, MotoRouteStop, MotoPriorityLevel };

interface CustomerWithGps {
  id: string;
  name: string;
  phone?: string;
  address?: string;
  lat?: number | null;
  lng?: number | null;
  maps_url?: string | null;
}

interface TodayInvoiceCandidate {
  id: string;
  correlative: string;
  customerId?: string | null;
  customerName: string;
  total: number;
  createdAt: string;
  matchedCustomer?: CustomerWithGps;
  coords: { lat: number; lng: number } | null;
}

interface MotoRoutesTabProps {
  customers: CustomerWithGps[];
  sellers: { id: string; full_name: string; email: string; role?: string }[];
  existingStops: SellerRouteStop[];
  userLocation: { lat: number; lng: number } | null;
  originLabel?: string;
  onSetManualOrigin?: (coords: { lat: number; lng: number }, label?: string) => void;
  onRequestGps?: () => void;
  gpsLoading?: boolean;
  toast: any;
}

const LEGACY_MOCK_UNIT_IDS = new Set(['moto-1', 'moto-2']);

const PRIORITY_META: Record<
  MotoPriorityLevel,
  { label: string; short: string; color: string; bgBadge: string; cardBorder: string }
> = {
  URGENTE: {
    label: '🚨 Urgente',
    short: 'Urgente',
    color: '#dc2626',
    bgBadge: 'bg-red-600 text-white border-red-600',
    cardBorder: 'bg-red-500/10 border-2 border-red-500 shadow-sm',
  },
  ALTA: {
    label: '🟠 Prioridad Alta',
    short: 'Alta',
    color: '#d97706',
    bgBadge: 'bg-amber-500 text-slate-950 border-amber-500',
    cardBorder: 'bg-amber-500/10 border border-amber-500/50',
  },
  NORMAL: {
    label: '🔵 Normal',
    short: 'Normal',
    color: '#2563eb',
    bgBadge: 'bg-blue-600 text-white border-blue-600',
    cardBorder: 'bg-muted/30 border-border hover:border-blue-400/60',
  },
};

export default function MotoRoutesTab({
  customers,
  sellers,
  existingStops,
  userLocation,
  originLabel,
  onSetManualOrigin,
  onRequestGps,
  gpsLoading = false,
  toast,
}: MotoRoutesTabProps) {
  const { user, role } = useUser();
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);
  const layersRef = useRef<any[]>([]);

  const realMotoUsers = useMemo<MotoUnit[]>(() => {
    return (sellers || [])
      .filter((s) => {
        const r = String(s.role || '').toLowerCase();
        return (
          r.includes('moto') ||
          r.includes('motorista') ||
          r.includes('chofer') ||
          r.includes('conductor') ||
          r.includes('reparto') ||
          r.includes('entreg') ||
          r.includes('ruta')
        );
      })
      .map((s) => {
        const r = String(s.role || '').toLowerCase();
        return {
          id: `usr-moto-${s.id}`,
          name: s.full_name || s.email,
          vehicleType: r.includes('motorista') || r.includes('chofer') || r.includes('conductor') ? 'VEHICULO' : 'MOTO',
          driverEmail: s.email,
        };
      });
  }, [sellers]);

  const branchPins = useMemo(
    () => (existingStops || []).filter((s) => s.type === 'BRANCH'),
    [existingStops]
  );

  // Origen efectivo: userLocation -> primer pin de sucursal -> San Salvador por defecto
  const effectiveOrigin = useMemo<{ lat: number; lng: number } | null>(() => {
    if (userLocation) return userLocation;
    if (branchPins.length > 0) return { lat: branchPins[0].lat, lng: branchPins[0].lng };
    return null;
  }, [userLocation, branchPins]);

  const effectiveOriginLabel = useMemo(() => {
    if (userLocation) return originLabel || 'Tienda / Base de Salida';
    if (branchPins.length > 0) return branchPins[0].name;
    return 'Sin tienda fijada';
  }, [userLocation, originLabel, branchPins]);

  const [units, setUnits] = useState<MotoUnit[]>([]);
  const [stops, setStops] = useState<MotoRouteStop[]>([]);
  const [activities, setActivities] = useState<MotoDriverActivity[]>([]);
  const [historyEntries, setHistoryEntries] = useState<MotoRouteHistoryEntry[]>([]);
  const [subView, setSubView] = useState<'active' | 'history'>('active');
  const [selectedMotoId, setSelectedMotoId] = useState<string>('');
  const [focusedStopId, setFocusedStopId] = useState<string | null>(null);
  const [mobileView, setMobileView] = useState<'mapa' | 'lista'>('mapa');
  const [newActivityText, setNewActivityText] = useState('');
  const [newActivityCategory, setNewActivityCategory] = useState<MotoActivityCategory>('RETIRO_PROVEEDOR');
  const [newUnitVehicleType, setNewUnitVehicleType] = useState<'MOTO' | 'VEHICULO'>('MOTO');

  useEffect(() => {
    loadMotoRoutesHistory()
      .then((list) => setHistoryEntries(list))
      .catch(() => {});
  }, []);

  // Limpiar instancia Leaflet al cambiar a vista de historial para remontar limpio al volver
  useEffect(() => {
    if (subView !== 'active' && mapInstanceRef.current) {
      try {
        mapInstanceRef.current.remove();
      } catch {}
      mapInstanceRef.current = null;
      layersRef.current = [];
    }
  }, [subView]);

  // Métricas reales por carretera devueltas por OSRM
  const [roadMetrics, setRoadMetrics] = useState<{
    source: 'osrm' | 'fallback';
    totalKm: number;
    durationMin: number;
    legByStopId: Record<string, { distanceKm: number; durationMin: number }>;
    directFocusedInfo: { stopId: string; distanceKm: number; durationMin: number } | null;
  } | null>(null);
  const [calculatingRoad, setCalculatingRoad] = useState(false);

  // Facturas del día listas para subir a ruta
  const [todayInvoices, setTodayInvoices] = useState<TodayInvoiceCandidate[]>([]);
  const [loadingInvoices, setLoadingInvoices] = useState(false);
  const [showInvoicesDrawer, setShowInvoicesDrawer] = useState(true);

  // Estado para agregar nueva unidad / motociclista
  const [showAddUnit, setShowAddUnit] = useState(false);
  const [newUnitName, setNewUnitName] = useState('');
  const [newUnitPlate, setNewUnitPlate] = useState('');
  const [newUnitPhone, setNewUnitPhone] = useState('');

  // Buscador de cliente para asignar parada al motociclista
  const [clientQuery, setClientQuery] = useState('');
  const [showClientDropdown, setShowClientDropdown] = useState(false);
  const [draftCustomerId, setDraftCustomerId] = useState<string | undefined>(undefined);
  const [draftName, setDraftName] = useState('');
  const [draftAddress, setDraftAddress] = useState('');
  const [draftPhone, setDraftPhone] = useState('');
  const [draftNotes, setDraftNotes] = useState('');
  const [draftPriority, setDraftPriority] = useState<MotoPriorityLevel>('NORMAL');
  const [draftInvoiceCorrelative, setDraftInvoiceCorrelative] = useState<string | undefined>(undefined);
  const [draftInvoiceTotal, setDraftInvoiceTotal] = useState<number | undefined>(undefined);
  const [draftCoordsInput, setDraftCoordsInput] = useState('');
  const [draftCoords, setDraftCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [pickingMode, setPickingMode] = useState<'none' | 'client' | 'store'>('none');

  // Helper para resolver GPS de un cliente ya registrado (Directorio o Mapa Vendedores)
  const getKnownCoordsForCustomer = (c?: CustomerWithGps | null, fallbackName?: string) => {
    if (c) {
      if (typeof c.lat === 'number' && typeof c.lng === 'number' && Number.isFinite(c.lat) && Number.isFinite(c.lng)) {
        return { lat: c.lat, lng: c.lng };
      }
      const parsed = parseCoordsFromText(c.maps_url || c.address || '');
      if (parsed) return parsed;
    }
    const nameKey = (c?.name || fallbackName || '').trim().toLowerCase();
    const knownPin = existingStops.find(
      (s) =>
        s.type !== 'BRANCH' &&
        ((c?.id && s.customerId === c.id) || (nameKey && s.name.trim().toLowerCase() === nameKey))
    );
    if (knownPin) return { lat: knownPin.lat, lng: knownPin.lng };
    return null;
  };

  // Guardar ubicación GPS en el Directorio (customers_extended_metadata) para que la próxima factura ya la tenga lista
  const saveGpsToCustomerDirectory = async (customerId: string, coords: { lat: number; lng: number }) => {
    try {
      let currentMeta: Record<string, any> = {};
      if (typeof window !== 'undefined') {
        const raw = localStorage.getItem('nexway_customers_extended_meta');
        if (raw) currentMeta = JSON.parse(raw);
      }
      const { data: metaRow } = await supabase
        .from('system_config')
        .select('value')
        .eq('key', 'customers_extended_metadata')
        .maybeSingle();
      if (metaRow?.value && typeof metaRow.value === 'object') {
        currentMeta = { ...currentMeta, ...metaRow.value };
      }
      currentMeta[customerId] = {
        ...(currentMeta[customerId] || {}),
        lat: coords.lat,
        lng: coords.lng,
        maps_url: `${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)}`,
      };
      if (typeof window !== 'undefined') {
        localStorage.setItem('nexway_customers_extended_meta', JSON.stringify(currentMeta));
      }
      await supabase
        .from('system_config')
        .upsert({ key: 'customers_extended_metadata', value: currentMeta }, { onConflict: 'key' });
    } catch {}
  };

  // Cargar rutas de motociclistas desde Supabase system_config + escuchar actualizaciones desde POS
  useEffect(() => {
    let active = true;
    const filterRealUnits = (rawUnits: MotoUnit[] | undefined, rawStops: MotoRouteStop[]) => {
      const cleaned = (Array.isArray(rawUnits) ? rawUnits : []).filter((u) => {
        if (!u?.id) return false;
        if (LEGACY_MOCK_UNIT_IDS.has(u.id) && !u.driverEmail) {
          return rawStops.some((st) => st.motoId === u.id);
        }
        return true;
      });
      const byId = new Map<string, MotoUnit>();
      realMotoUsers.forEach((u) => byId.set(u.id, u));
      cleaned.forEach((u) => byId.set(u.id, u));
      return Array.from(byId.values());
    };

    const applyState = (val?: Partial<MotoRoutesPersistedState>) => {
      if (!active || !val) return;
      const remoteStops = Array.isArray(val.stops) ? val.stops : [];
      const remoteActivities = Array.isArray(val.activities) ? val.activities : [];
      const merged = filterRealUnits(val.units, remoteStops);
      setUnits(merged);
      setSelectedMotoId((prev) => (prev && (prev === 'all' || merged.some((u) => u.id === prev)) ? prev : merged[0]?.id || ''));
      setStops(remoteStops);
      setActivities(remoteActivities);
    };

    const loadState = async () => {
      let currentStops: MotoRouteStop[] = [];
      try {
        const localRaw = localStorage.getItem(MOTO_ROUTES_CONFIG_KEY);
        if (localRaw && active) {
          const parsed = JSON.parse(localRaw) as MotoRoutesPersistedState;
          currentStops = Array.isArray(parsed?.stops) ? parsed.stops : [];
          applyState(parsed);
        }
      } catch {}

      const { data } = await supabase
        .from('system_config')
        .select('value')
        .eq('key', MOTO_ROUTES_CONFIG_KEY)
        .maybeSingle();

      if (active && data?.value && typeof data.value === 'object') {
        applyState(data.value as Partial<MotoRoutesPersistedState>);
      } else if (active) {
        const merged = filterRealUnits([], currentStops);
        setUnits(merged);
        setSelectedMotoId((prev) => (prev && (prev === 'all' || merged.some((u) => u.id === prev)) ? prev : merged[0]?.id || ''));
      }
    };

    loadState();
    const unsubscribeRealtime = subscribeMotoRoutesRealtime((incoming) => {
      if (incoming) {
        applyState(incoming);
      } else {
        loadState();
      }
    });
    const pollInterval = setInterval(() => {
      if (document.visibilityState === 'visible') loadState();
    }, 25000);

    return () => {
      active = false;
      clearInterval(pollInterval);
      unsubscribeRealtime();
    };
  }, [realMotoUsers]);

  // Cargar facturas del día de clientes registrados para subirlas a ruta en 1 clic
  const loadTodayInvoices = async () => {
    setLoadingInvoices(true);
    try {
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      const { data, error } = await supabase
        .from('sales')
        .select('id, correlative, customer_id, customer_name, total, status, created_at')
        .neq('status', 'CANCELADA')
        .neq('status', 'ANULADA')
        .gte('created_at', startOfDay.toISOString())
        .order('created_at', { ascending: false })
        .limit(40);

      if (error) throw error;

      const candidates: TodayInvoiceCandidate[] = [];
      (data || []).forEach((s: any) => {
        const rawName = String(s.customer_name || '').trim();
        const isGeneric =
          !rawName ||
          rawName.toLowerCase() === 'consumidor final' ||
          rawName.toLowerCase() === 'cliente general';
        const matchedCustomer = customers.find(
          (c) =>
            (s.customer_id && c.id === s.customer_id) ||
            (!isGeneric && c.name.trim().toLowerCase() === rawName.toLowerCase())
        );
        if (!matchedCustomer && isGeneric) return;

        const coords = getKnownCoordsForCustomer(matchedCustomer, rawName);
        candidates.push({
          id: s.id,
          correlative: s.correlative || String(s.id).slice(0, 8),
          customerId: matchedCustomer?.id || s.customer_id || null,
          customerName: matchedCustomer?.name || rawName,
          total: parseFloat(s.total) || 0,
          createdAt: s.created_at,
          matchedCustomer,
          coords,
        });
      });

      setTodayInvoices(candidates);
    } catch (err) {
      console.warn('No se pudieron cargar facturas del día para despacho:', err);
    } finally {
      setLoadingInvoices(false);
    }
  };

  useEffect(() => {
    loadTodayInvoices();
  }, [customers.length]);

  // Facturas de hoy que aún no están en la ruta actual
  const unassignedTodayInvoices = useMemo(() => {
    const existingCorrelatives = new Set(
      stops.map((s) => s.invoiceCorrelative).filter(Boolean)
    );
    return todayInvoices.filter((inv) => !existingCorrelatives.has(inv.correlative));
  }, [todayInvoices, stops]);

  const persistState = async (
    nextUnits: MotoUnit[],
    nextStops: MotoRouteStop[],
    nextActivities: MotoDriverActivity[] = activities
  ) => {
    setUnits(nextUnits);
    setStops(nextStops);
    setActivities(nextActivities);
    const payload: MotoRoutesPersistedState = {
      units: nextUnits,
      stops: nextStops,
      activities: nextActivities,
    };
    try {
      localStorage.setItem(MOTO_ROUTES_CONFIG_KEY, JSON.stringify(payload));
      window.dispatchEvent(new Event('nexway:moto-routes-updated'));
    } catch {}
    const { error } = await supabase
      .from('system_config')
      .upsert({ key: MOTO_ROUTES_CONFIG_KEY, value: payload }, { onConflict: 'key' });
    if (error) {
      console.error('Error guardando rutas de motociclistas:', error);
    }
  };

  const currentActorLabel = useMemo(() => {
    const emailShort = user?.email ? user.email.split('@')[0] : 'Usuario';
    return role ? `${emailShort} (${role})` : emailShort;
  }, [user, role]);

  const unitActivities = useMemo(() => {
    const filtered =
      selectedMotoId === 'all' || !selectedMotoId
        ? activities
        : activities.filter((a) => a.motoId === selectedMotoId);
    return [...filtered].sort((a, b) => {
      if (a.status !== b.status) return a.status === 'EN_CURSO' ? -1 : 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [activities, selectedMotoId]);

  const handleUpdateUnitStatus = async (unitId: string, liveStatus: DriverLiveStatus, customActivity?: string) => {
    const nowIso = new Date().toISOString();
    const nextUnits = units.map((u) =>
      u.id === unitId
        ? {
            ...u,
            liveStatus,
            currentActivity: customActivity !== undefined ? customActivity : u.currentActivity,
            statusUpdatedAt: nowIso,
            statusUpdatedBy: currentActorLabel,
          }
        : u
    );
    await persistState(nextUnits, stops, activities);
    toast({
      title: `Estado actualizado: ${DRIVER_STATUS_META[liveStatus].short}`,
      description: 'Sincronizado en tiempo real con Caja POS y Gerencia.',
    });
  };

  const handleAddActivity = async (presetText?: string, presetCategory?: MotoActivityCategory) => {
    const text = (presetText ?? newActivityText).trim();
    const category = presetCategory ?? newActivityCategory;
    if (!text) return;
    const targetUnit = activeUnit || units[0];
    if (!targetUnit) {
      toast({
        variant: 'destructive',
        title: 'Registra una unidad primero',
        description: 'Agrega un motociclista o motorista para registrar sus actividades.',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const entry: MotoDriverActivity = {
      id: `mact-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      motoId: targetUnit.id,
      motoName: targetUnit.name,
      category,
      description: text,
      status: 'EN_CURSO',
      createdBy: currentActorLabel,
      createdAt: nowIso,
    };

    const nextStatus: DriverLiveStatus =
      category === 'ENTREGA' ? 'EN_RUTA' : 'EN_DILIGENCIA';
    const nextUnits = units.map((u) =>
      u.id === targetUnit.id
        ? {
            ...u,
            liveStatus: nextStatus,
            currentActivity: `${ACTIVITY_CATEGORY_META[category].emoji} ${text}`,
            statusUpdatedAt: nowIso,
            statusUpdatedBy: currentActorLabel,
          }
        : u
    );

    const nextActivities = [entry, ...activities].slice(0, 80);
    await persistState(nextUnits, stops, nextActivities);
    if (!presetText) setNewActivityText('');
    toast({
      title: 'Actividad registrada en vivo',
      description: `${targetUnit.name}: ${text}`,
    });
  };

  const handleToggleActivityStatus = async (activityId: string) => {
    const nowIso = new Date().toISOString();
    const nextActivities = activities.map((a) =>
      a.id === activityId
        ? {
            ...a,
            status: (a.status === 'EN_CURSO' ? 'COMPLETADO' : 'EN_CURSO') as 'EN_CURSO' | 'COMPLETADO',
            completedAt: a.status === 'EN_CURSO' ? nowIso : undefined,
          }
        : a
    );
    await persistState(units, stops, nextActivities);
  };

  const handleDeleteActivity = async (activityId: string) => {
    const nextActivities = activities.filter((a) => a.id !== activityId);
    await persistState(units, stops, nextActivities);
  };

  const handleToggleInTransit = async (stopId: string) => {
    const targetStop = stops.find((s) => s.id === stopId);
    if (!targetStop || targetStop.delivered) return;
    const nextInTransit = !targetStop.inTransit;
    const nowIso = new Date().toISOString();
    const nextStops = stops.map((s) => {
      if (s.id === stopId) {
        return { ...s, inTransit: nextInTransit, inTransitAt: nextInTransit ? nowIso : undefined };
      }
      if (nextInTransit && s.motoId === targetStop.motoId && s.inTransit) {
        return { ...s, inTransit: false };
      }
      return s;
    });
    const nextUnits = nextInTransit
      ? units.map((u) =>
          u.id === targetStop.motoId
            ? {
                ...u,
                liveStatus: 'EN_RUTA' as DriverLiveStatus,
                currentActivity: `🛵 En camino a ${targetStop.customerName}`,
                statusUpdatedAt: nowIso,
                statusUpdatedBy: currentActorLabel,
              }
            : u
        )
      : units;
    await persistState(nextUnits, nextStops, activities);
  };

  const activeUnit = useMemo<MotoUnit | null>(
    () => units.find((u) => u.id === selectedMotoId) || units[0] || null,
    [units, selectedMotoId]
  );

  // Paradas ordenadas: Pendientes primero -> Prioridad (URGENTE > ALTA > NORMAL) -> sortOrder manual -> fecha creación -> Entregados
  const motoStops = useMemo(() => {
    const filtered = selectedMotoId === 'all' ? stops : stops.filter((s) => s.motoId === selectedMotoId);
    return [...filtered].sort((a, b) => {
      if (a.delivered !== b.delivered) return a.delivered ? 1 : -1;
      const pA = priorityRank(resolveStopPriority(a));
      const pB = priorityRank(resolveStopPriority(b));
      if (pA !== pB) return pA - pB;
      const oA = typeof a.sortOrder === 'number' ? a.sortOrder : Number.MAX_SAFE_INTEGER;
      const oB = typeof b.sortOrder === 'number' ? b.sortOrder : Number.MAX_SAFE_INTEGER;
      if (oA !== oB) return oA - oB;
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    });
  }, [stops, selectedMotoId]);

  const urgentPendingCount = useMemo(
    () => motoStops.filter((s) => !s.delivered && resolveStopPriority(s) === 'URGENTE').length,
    [motoStops]
  );
  const highPendingCount = useMemo(
    () => motoStops.filter((s) => !s.delivered && resolveStopPriority(s) === 'ALTA').length,
    [motoStops]
  );
  const deliveredCount = useMemo(() => motoStops.filter((s) => s.delivered).length, [motoStops]);

  // Métricas locales de respaldo (se sustituyen por OSRM real en cuanto llega la respuesta)
  const fallbackRouteStats = useMemo(() => {
    let totalKm = 0;
    let completedKm = 0;
    let prev: { lat: number; lng: number } | null = effectiveOrigin
      ? { lat: effectiveOrigin.lat, lng: effectiveOrigin.lng }
      : null;

    motoStops.forEach((st) => {
      if (prev) {
        const leg = calculateDistanceKm(prev.lat, prev.lng, st.lat, st.lng);
        totalKm += leg;
        if (st.delivered) completedKm += leg;
      }
      prev = { lat: st.lat, lng: st.lng };
    });

    const estMinutes = Math.round((totalKm / 26) * 60 + motoStops.filter((s) => !s.delivered).length * 5);
    const progressPct = motoStops.length > 0 ? Math.round((deliveredCount / motoStops.length) * 100) : 0;

    return {
      totalKm: Number(totalKm.toFixed(1)),
      completedKm: Number(completedKm.toFixed(1)),
      estMinutes,
      progressPct,
    };
  }, [motoStops, effectiveOrigin, deliveredCount]);

  // Coincidencias del directorio para asignación rápida
  const clientMatches = useMemo(() => {
    const q = clientQuery.trim().toLowerCase();
    if (!q) return [];
    return customers
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          (c.phone || '').toLowerCase().includes(q) ||
          (c.address || '').toLowerCase().includes(q)
      )
      .slice(0, 7);
  }, [clientQuery, customers]);

  const handleSelectDirectoryClient = (c: CustomerWithGps) => {
    setDraftCustomerId(c.id);
    setDraftName(c.name);
    setDraftAddress(c.address || '');
    setDraftPhone(c.phone || '');
    setClientQuery(c.name);
    setShowClientDropdown(false);

    const known = getKnownCoordsForCustomer(c);
    if (known) {
      setDraftCoords(known);
      setDraftCoordsInput(`${known.lat.toFixed(6)}, ${known.lng.toFixed(6)}`);
      if (mapInstanceRef.current) {
        mapInstanceRef.current.flyTo([known.lat, known.lng], 15, { duration: 0.6 });
      }
      toast({
        title: 'Ubicación GPS encontrada 📍',
        description: `Se cargaron las coordenadas guardadas de ${c.name}.`,
      });
    } else {
      setDraftCoords(null);
      setDraftCoordsInput('');
      setPickingMode('client');
      setMobileView('mapa');
    }
  };

  // Subir una factura de hoy a la ruta en 1 clic
  const handleAddTodayInvoiceToRoute = async (inv: TodayInvoiceCandidate, priority: MotoPriorityLevel = 'NORMAL') => {
    if (!inv.coords) {
      // Pre-cargar borrador y activar captura en mapa para guardar su ubicación una sola vez
      setDraftCustomerId(inv.customerId || undefined);
      setDraftName(inv.customerName);
      setClientQuery(inv.customerName);
      setDraftAddress(inv.matchedCustomer?.address || '');
      setDraftPhone(inv.matchedCustomer?.phone || '');
      setDraftNotes(`Factura ${inv.correlative} · $${inv.total.toFixed(2)}`);
      setDraftPriority(priority);
      setDraftInvoiceCorrelative(inv.correlative);
      setDraftInvoiceTotal(inv.total);
      setDraftCoords(null);
      setDraftCoordsInput('');
      setPickingMode('client');
      setMobileView('mapa');
      toast({
        title: 'Ubica al cliente en el mapa 📍',
        description: `${inv.customerName} aún no tiene GPS guardado. Toca su ubicación en el mapa y quedará guardada también en el Directorio.`,
      });
      return;
    }

    let nextUnits = [...units];
    if (nextUnits.length === 0) {
      nextUnits = [{ id: 'moto-despacho-1', name: 'Moto Despacho Principal' }];
    }
    const targetMotoId =
      selectedMotoId === 'all' || !selectedMotoId ? nextUnits[0].id : selectedMotoId;

    const newStop: MotoRouteStop = {
      id: `mstop-inv-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      motoId: targetMotoId,
      customerId: inv.customerId || undefined,
      customerName: inv.customerName,
      address: inv.matchedCustomer?.address || `GPS: ${inv.coords.lat.toFixed(5)}, ${inv.coords.lng.toFixed(5)}`,
      phone: inv.matchedCustomer?.phone || undefined,
      lat: inv.coords.lat,
      lng: inv.coords.lng,
      notes: `Factura ${inv.correlative} · $${inv.total.toFixed(2)}`,
      urgent: priority === 'URGENTE',
      priority,
      invoiceCorrelative: inv.correlative,
      invoiceTotal: inv.total,
      source: 'POS_INVOICE',
      delivered: false,
      createdAt: new Date().toISOString(),
    };

    await persistState(nextUnits, [...stops, newStop]);
    if (!selectedMotoId) setSelectedMotoId(targetMotoId);
    setFocusedStopId(newStop.id);
    setMobileView('mapa');
    toast({
      title: '🛣️ Línea sugerida generada',
      description: `Factura ${inv.correlative} (${inv.customerName}) agregada a la ruta con prioridad ${PRIORITY_META[priority].short}.`,
    });
  };

  const handleAddStop = async () => {
    if (!draftName.trim()) {
      toast({ variant: 'destructive', title: 'Falta el cliente', description: 'Selecciona o escribe el nombre del cliente.' });
      return;
    }
    if (!draftCoords) {
      toast({
        variant: 'destructive',
        title: 'Falta ubicación en el mapa',
        description: 'Toca un punto del mapa o pega un enlace de Google Maps para ubicar la entrega.',
      });
      setPickingMode('client');
      setMobileView('mapa');
      return;
    }

    let nextUnits = [...units];
    if (nextUnits.length === 0) {
      nextUnits = [{ id: 'moto-despacho-1', name: 'Moto Despacho Principal' }];
    }

    const targetMotoId =
      selectedMotoId === 'all' || !selectedMotoId ? nextUnits[0].id : selectedMotoId;

    const newStop: MotoRouteStop = {
      id: `mstop-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      motoId: targetMotoId,
      customerId: draftCustomerId,
      customerName: draftName.trim(),
      address: draftAddress.trim() || `GPS: ${draftCoords.lat.toFixed(5)}, ${draftCoords.lng.toFixed(5)}`,
      phone: draftPhone.trim() || undefined,
      lat: draftCoords.lat,
      lng: draftCoords.lng,
      notes: draftNotes.trim() || undefined,
      urgent: draftPriority === 'URGENTE',
      priority: draftPriority,
      invoiceCorrelative: draftInvoiceCorrelative,
      invoiceTotal: draftInvoiceTotal,
      source: draftInvoiceCorrelative ? 'POS_INVOICE' : 'MANUAL',
      delivered: false,
      createdAt: new Date().toISOString(),
    };

    // Si es un cliente registrado, guardar sus coordenadas en el Directorio para futuros pedidos
    if (draftCustomerId) {
      saveGpsToCustomerDirectory(draftCustomerId, draftCoords).catch(() => {});
    }

    await persistState(nextUnits, [...stops, newStop]);
    if (!selectedMotoId) setSelectedMotoId(targetMotoId);

    setClientQuery('');
    setDraftCustomerId(undefined);
    setDraftName('');
    setDraftAddress('');
    setDraftPhone('');
    setDraftNotes('');
    setDraftPriority('NORMAL');
    setDraftInvoiceCorrelative(undefined);
    setDraftInvoiceTotal(undefined);
    setDraftCoords(null);
    setDraftCoordsInput('');
    setPickingMode('none');
    setFocusedStopId(newStop.id);

    toast({
      title: `Parada agregada (${PRIORITY_META[draftPriority].label})`,
      description: `${newStop.customerName} quedó trazado en la ruta sugerida por carretera.`,
    });
  };

  const handleSetPriority = async (stopId: string, nextLevel: MotoPriorityLevel) => {
    const nextStops = stops.map((s) =>
      s.id === stopId ? { ...s, priority: nextLevel, urgent: nextLevel === 'URGENTE' } : s
    );
    await persistState(units, nextStops);
  };

  const handleMoveStopOrder = async (stopId: string, direction: 'up' | 'down') => {
    const pendingList = motoStops.filter((s) => !s.delivered);
    const currentIndex = pendingList.findIndex((s) => s.id === stopId);
    if (currentIndex === -1) return;
    const targetIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1;
    if (targetIndex < 0 || targetIndex >= pendingList.length) return;

    const currentStop = pendingList[currentIndex];
    const targetStop = pendingList[targetIndex];
    const currentPriority = resolveStopPriority(currentStop);
    const targetPriority = resolveStopPriority(targetStop);

    const reordered = [...pendingList];
    reordered.splice(currentIndex, 1);
    reordered.splice(targetIndex, 0, {
      ...currentStop,
      priority: targetPriority,
      urgent: targetPriority === 'URGENTE',
    });

    const orderMap = new Map<string, { sortOrder: number; priority: MotoPriorityLevel }>();
    reordered.forEach((st, i) => {
      const p = st.id === stopId ? targetPriority : resolveStopPriority(st);
      orderMap.set(st.id, { sortOrder: i, priority: p });
    });

    const nextStops = stops.map((s) => {
      const upd = orderMap.get(s.id);
      if (!upd) return s;
      return {
        ...s,
        sortOrder: upd.sortOrder,
        priority: upd.priority,
        urgent: upd.priority === 'URGENTE',
      };
    });

    await persistState(units, nextStops);
    if (currentPriority !== targetPriority) {
      toast({
        title: 'Prioridad y orden actualizados',
        description: `${currentStop.customerName} pasó a prioridad ${PRIORITY_META[targetPriority].short}.`,
      });
    }
  };

  // Algoritmo de sugerencia óptima: Prioridad (URGENTE -> ALTA -> NORMAL) + Vecino más cercano desde la Tienda
  const handleOptimizeOrder = async () => {
    const pending = motoStops.filter((s) => !s.delivered);
    if (pending.length < 2) {
      toast({ title: 'Nada que reordenar', description: 'Se necesitan al menos 2 paradas pendientes.' });
      return;
    }

    const tiers: MotoPriorityLevel[] = ['URGENTE', 'ALTA', 'NORMAL'];
    let anchor: { lat: number; lng: number } = effectiveOrigin || {
      lat: pending[0].lat,
      lng: pending[0].lng,
    };

    const orderedIds: string[] = [];
    tiers.forEach((tier) => {
      const pool = pending.filter((s) => resolveStopPriority(s) === tier);
      while (pool.length > 0) {
        let bestIdx = 0;
        let bestDist = Infinity;
        pool.forEach((cand, idx) => {
          const d = calculateDistanceKm(anchor.lat, anchor.lng, cand.lat, cand.lng);
          if (d < bestDist) {
            bestDist = d;
            bestIdx = idx;
          }
        });
        const chosen = pool.splice(bestIdx, 1)[0];
        orderedIds.push(chosen.id);
        anchor = { lat: chosen.lat, lng: chosen.lng };
      }
    });

    const rankMap = new Map<string, number>();
    orderedIds.forEach((id, idx) => rankMap.set(id, idx));

    const nextStops = stops.map((s) =>
      rankMap.has(s.id) ? { ...s, sortOrder: rankMap.get(s.id) } : s
    );
    await persistState(units, nextStops);
    toast({
      title: '⚡ Orden óptimo sugerido',
      description: 'Las entregas fueron ordenadas respetando prioridades y la ruta más corta desde la tienda.',
    });
  };

  const handleToggleDelivered = async (stopId: string) => {
    const targetStop = stops.find((s) => s.id === stopId);
    const becomingDelivered = targetStop ? !targetStop.delivered : false;
    const nowIso = new Date().toISOString();
    const nextStops = stops.map((s) =>
      s.id === stopId
        ? {
            ...s,
            delivered: !s.delivered,
            inTransit: false,
            deliveredAt: !s.delivered ? nowIso : undefined,
          }
        : s
    );
    const nextUnits =
      becomingDelivered && targetStop
        ? units.map((u) => {
            if (u.id !== targetStop.motoId) return u;
            const remainingForUnit = nextStops.filter((st) => st.motoId === u.id && !st.delivered).length;
            return {
              ...u,
              liveStatus: (remainingForUnit === 0 ? 'REGRESANDO' : 'EN_RUTA') as DriverLiveStatus,
              currentActivity:
                remainingForUnit === 0
                  ? `✓ Entregó ${targetStop.customerName} (ruta completada)`
                  : `✓ Entregó ${targetStop.customerName} (${remainingForUnit} pend.)`,
              statusUpdatedAt: nowIso,
              statusUpdatedBy: currentActorLabel,
            };
          })
        : units;
    await persistState(nextUnits, nextStops, activities);
  };

  const handleDeleteStop = async (stopId: string) => {
    const nextStops = stops.filter((s) => s.id !== stopId);
    await persistState(units, nextStops);
    if (focusedStopId === stopId) setFocusedStopId(null);
    toast({ title: 'Parada removida', description: 'Se quitó el cliente de la ruta de motocicleta.' });
  };

  const handleUpdateReceivedBy = async (stopId: string, receivedBy: string) => {
    const clean = receivedBy.trim();
    const nextStops = stops.map((s) =>
      s.id === stopId ? { ...s, receivedBy: clean || undefined } : s
    );
    await persistState(units, nextStops);
  };

  const handleCloseAndArchiveDay = async () => {
    if (motoStops.length === 0) {
      toast({
        variant: 'destructive',
        title: 'Sin paradas para archivar',
        description: 'No hay entregas en esta ruta para cerrar la jornada.',
      });
      return;
    }

    const now = new Date();
    const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')}`;

    // Agrupar por motocicleta para crear una bitácora limpia por motorista
    const byMoto = new Map<string, MotoRouteStop[]>();
    motoStops.forEach((st) => {
      const list = byMoto.get(st.motoId) || [];
      list.push(st);
      byMoto.set(st.motoId, list);
    });

    const newEntries: MotoRouteHistoryEntry[] = [];
    byMoto.forEach((list, mId) => {
      const u = units.find((x) => x.id === mId);
      const deliveredList = list.filter((s) => s.delivered);

      // Calcular distancia estimada de esta moto (OSRM legs si existen, o haversine)
      let motoKm = 0;
      let motoMin = 0;
      let prevPt = effectiveOrigin ? { lat: effectiveOrigin.lat, lng: effectiveOrigin.lng } : null;
      list.forEach((s) => {
        const leg = roadMetrics?.legByStopId?.[s.id];
        if (leg) {
          motoKm += leg.distanceKm;
          motoMin += leg.durationMin;
        } else if (prevPt) {
          const d = calculateDistanceKm(prevPt.lat, prevPt.lng, s.lat, s.lng);
          motoKm += d;
          motoMin += Math.max(1, Math.round((d / 26) * 60));
        }
        prevPt = { lat: s.lat, lng: s.lng };
      });

      const deliveryDurations: number[] = [];
      const archivedStops = list.map((s) => {
        let mins: number | null = null;
        if (s.delivered && s.deliveredAt && s.createdAt) {
          const diff = Math.round(
            (new Date(s.deliveredAt).getTime() - new Date(s.createdAt).getTime()) / 60000
          );
          if (Number.isFinite(diff) && diff >= 0 && diff <= 1440) {
            mins = diff;
            deliveryDurations.push(diff);
          }
        }
        return {
          id: s.id,
          customerId: s.customerId,
          customerName: s.customerName,
          address: s.address,
          lat: s.lat,
          lng: s.lng,
          priority: resolveStopPriority(s),
          invoiceCorrelative: s.invoiceCorrelative,
          invoiceTotal: s.invoiceTotal,
          notes: s.notes,
          delivered: s.delivered,
          createdAt: s.createdAt,
          deliveredAt: s.deliveredAt,
          receivedBy: s.receivedBy,
          deliveryMinutes: mins,
        };
      });

      const avgDeliveryMinutes =
        deliveryDurations.length > 0
          ? Math.round(deliveryDurations.reduce((a, b) => a + b, 0) / deliveryDurations.length)
          : null;

      const totalInvoiceAmount = Number(
        list.reduce((sum, s) => sum + (Number(s.invoiceTotal) || 0), 0).toFixed(2)
      );

      newEntries.push({
        id: `mhist-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        dateStr,
        closedAt: now.toISOString(),
        motoId: mId,
        motoName: u?.name || 'Motocicleta',
        motoPlate: u?.plate,
        originLabel: effectiveOriginLabel,
        originCoords: effectiveOrigin,
        totalStops: list.length,
        deliveredStops: deliveredList.length,
        urgentStops: list.filter((s) => resolveStopPriority(s) === 'URGENTE').length,
        totalInvoiceAmount,
        estimatedKm: Number(motoKm.toFixed(1)),
        estimatedMinutes: Math.round(motoMin),
        avgDeliveryMinutes,
        stops: archivedStops,
      });
    });

    const nextHistory = [...newEntries, ...historyEntries];
    setHistoryEntries(nextHistory);
    await saveMotoRoutesHistory(nextHistory);

    // Remover las entregas ya completadas de la ruta activa (las pendientes siguen disponibles si quedaron)
    const archivedDeliveredIds = new Set(
      motoStops.filter((s) => s.delivered).map((s) => s.id)
    );
    const remainingStops =
      archivedDeliveredIds.size > 0
        ? stops.filter((s) => !archivedDeliveredIds.has(s.id))
        : stops.filter((s) => selectedMotoId !== 'all' && s.motoId !== selectedMotoId);

    await persistState(units, remainingStops);

    toast({
      title: '📜 Jornada archivada en el Historial',
      description: `Se guardó el recorrido del ${dateStr} (${newEntries.length} unidad(es)). Ya puedes consultarlo en "Historial de Recorridos".`,
    });
  };

  const handleDeleteHistoryEntry = async (entryId: string) => {
    const next = historyEntries.filter((e) => e.id !== entryId);
    setHistoryEntries(next);
    await saveMotoRoutesHistory(next);
    toast({ title: 'Jornada eliminada del historial' });
  };

  const handleResetMotoDay = async () => {
    const nextStops = stops.map((s) =>
      selectedMotoId === 'all' || s.motoId === selectedMotoId
        ? { ...s, delivered: false, deliveredAt: undefined }
        : s
    );
    await persistState(units, nextStops);
    toast({ title: 'Jornada reiniciada', description: 'Todas las entregas de esta ruta quedaron pendientes.' });
  };

  const handleCreateUnit = async () => {
    if (!newUnitName.trim()) return;
    const created: MotoUnit = {
      id: `moto-${Date.now()}`,
      name: newUnitName.trim(),
      vehicleType: newUnitVehicleType,
      plate: newUnitPlate.trim().toUpperCase() || undefined,
      phone: newUnitPhone.trim() || undefined,
      liveStatus: 'DISPONIBLE',
      statusUpdatedAt: new Date().toISOString(),
      statusUpdatedBy: currentActorLabel,
    };
    const nextUnits = [...units, created];
    await persistState(nextUnits, stops, activities);
    setSelectedMotoId(created.id);
    setNewUnitName('');
    setNewUnitPlate('');
    setNewUnitPhone('');
    setNewUnitVehicleType('MOTO');
    setShowAddUnit(false);
    toast({
      title: newUnitVehicleType === 'VEHICULO' ? 'Motorista / Vehículo registrado' : 'Motociclista registrado',
      description: `Se agregó "${created.name}" a la flota en vivo.`,
    });
  };

  const handleOpenFullGoogleRoute = () => {
    const pending = motoStops.filter((s) => !s.delivered);
    const targets = pending.length > 0 ? pending : motoStops;
    if (targets.length === 0) {
      toast({ variant: 'destructive', title: 'Sin paradas', description: 'Agrega clientes a esta moto primero.' });
      return;
    }
    const originParam = effectiveOrigin ? `&origin=${effectiveOrigin.lat},${effectiveOrigin.lng}` : '';
    const dest = targets[targets.length - 1];
    const waypoints = targets.slice(0, -1).map((t) => `${t.lat},${t.lng}`).join('|');
    const url = `https://www.google.com/maps/dir/?api=1${originParam}&destination=${dest.lat},${dest.lng}${
      waypoints ? `&waypoints=${encodeURIComponent(waypoints)}` : ''
    }&travelmode=driving`;
    window.open(url, '_blank');
  };

  const handleShareRouteWhatsApp = () => {
    const pending = motoStops.filter((s) => !s.delivered);
    if (pending.length === 0) {
      toast({ title: 'Sin entregas pendientes', description: 'No hay paradas pendientes para compartir.' });
      return;
    }
    const kmTxt = roadMetrics ? roadMetrics.totalKm : fallbackRouteStats.totalKm;
    const minTxt = roadMetrics ? roadMetrics.durationMin : fallbackRouteStats.estMinutes;
    const lines = [
      `*RUTA SUGERIDA DE ENTREGAS — ${activeUnit?.name || 'Unidad asignada'}*`,
      `Salida: ${effectiveOriginLabel}`,
      `Recorrido sugerido: ${kmTxt} km · ~${minTxt} min (${pending.length} entrega(s))`,
      '',
      ...pending.map((st, idx) => {
        const p = resolveStopPriority(st);
        const tag = p === 'URGENTE' ? '🚨 *URGENTE* ' : p === 'ALTA' ? '🟠 *ALTA* ' : '';
        const mapsUrl = `https://maps.google.com/?q=${st.lat},${st.lng}`;
        return `${idx + 1}. ${tag}*${st.customerName}*\n   📍 ${st.address}${st.notes ? `\n   📝 ${st.notes}` : ''}\n   🗺️ ${mapsUrl}`;
      }),
    ];
    const phoneDigits = (activeUnit?.phone || '').replace(/[^0-9]/g, '');
    const waUrl = phoneDigits
      ? `https://wa.me/${phoneDigits}?text=${encodeURIComponent(lines.join('\n'))}`
      : `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
    window.open(waUrl, '_blank');
  };

  // Centrar mapa cuando se selecciona una tarjeta (y asegurar resize en móvil)
  useEffect(() => {
    if (mobileView === 'mapa' && mapInstanceRef.current) {
      setTimeout(() => {
        try {
          mapInstanceRef.current?.invalidateSize();
        } catch {}
      }, 120);
    }
  }, [mobileView]);

  useEffect(() => {
    if (!focusedStopId || !mapInstanceRef.current) return;
    const found = motoStops.find((s) => s.id === focusedStopId);
    if (found) {
      mapInstanceRef.current.flyTo([found.lat, found.lng], 15, { duration: 0.65 });
    }
  }, [focusedStopId, motoStops]);

  // Renderizado del Mapa con Trazado Real Sugerido por Carreteras (OSRM) + Prioridades Visuales
  useEffect(() => {
    if (subView !== 'active' || typeof window === 'undefined' || !mapContainerRef.current) return;
    let cancelled = false;

    const renderMap = async () => {
      if (!(window as any).L) {
        if (!document.getElementById('leaflet-css')) {
          const link = document.createElement('link');
          link.id = 'leaflet-css';
          link.rel = 'stylesheet';
          link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
          document.head.appendChild(link);
        }
        await new Promise<void>((resolve) => {
          if (document.getElementById('leaflet-js')) {
            resolve();
            return;
          }
          const script = document.createElement('script');
          script.id = 'leaflet-js';
          script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
          script.onload = () => resolve();
          document.head.appendChild(script);
        });
      }

      if (cancelled) return;
      const L = (window as any).L;
      if (!L) return;

      if (!mapInstanceRef.current && mapContainerRef.current) {
        const center: [number, number] = effectiveOrigin
          ? [effectiveOrigin.lat, effectiveOrigin.lng]
          : motoStops[0]
          ? [motoStops[0].lat, motoStops[0].lng]
          : [13.6929, -89.2182];

        const map = L.map(mapContainerRef.current, {
          center,
          zoom: 13,
          zoomControl: true,
        });

        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          subdomains: ['a', 'b', 'c'],
          attribution: '© OpenStreetMap | NexWay ERP Rutas Sugeridas',
        }).addTo(map);

        mapInstanceRef.current = map;
      }

      const map = mapInstanceRef.current;
      if (!map) return;

      map.off('click');
      map.on('click', (e: any) => {
        if (pickingMode === 'client') {
          setDraftCoords({ lat: e.latlng.lat, lng: e.latlng.lng });
          setDraftCoordsInput(`${e.latlng.lat.toFixed(6)}, ${e.latlng.lng.toFixed(6)}`);
          setPickingMode('none');
        } else if (pickingMode === 'store' && onSetManualOrigin) {
          onSetManualOrigin({ lat: e.latlng.lat, lng: e.latlng.lng }, 'Tienda / Punto de Salida');
          setPickingMode('none');
        }
      });

      // Limpiar capas anteriores
      layersRef.current.forEach((layer) => layer.remove());
      layersRef.current = [];

      const boundsPoints: [number, number][] = [];

      // 1. Pin de la Tienda / Base de Salida
      if (effectiveOrigin) {
        const originIcon = L.divIcon({
          className: 'moto-origin-marker',
          html: `<div style="background:#059669;width:36px;height:36px;border-radius:50%;border:3px solid white;box-shadow:0 4px 14px rgba(5,150,105,0.55);display:flex;align-items:center;justify-content:center;font-size:16px;">🏪</div>`,
          iconSize: [36, 36],
          iconAnchor: [18, 18],
        });
        const m = L.marker([effectiveOrigin.lat, effectiveOrigin.lng], { icon: originIcon })
          .addTo(map)
          .bindTooltip(`🏪 Tienda / Origen: ${effectiveOriginLabel}`, { direction: 'top', offset: [0, -16] });
        layersRef.current.push(m);
        boundsPoints.push([effectiveOrigin.lat, effectiveOrigin.lng]);
      }

      // 2. Pin temporal mientras el usuario selecciona ubicación en el mapa
      if (draftCoords) {
        const draftIcon = L.divIcon({
          className: 'moto-draft-marker',
          html: `<div style="background:#f59e0b;width:28px;height:28px;border-radius:50%;border:3px solid white;box-shadow:0 3px 10px rgba(0,0,0,0.4);display:flex;align-items:center;justify-content:center;color:#111;font-weight:900;font-size:12px;">+</div>`,
          iconSize: [28, 28],
          iconAnchor: [14, 14],
        });
        const dm = L.marker([draftCoords.lat, draftCoords.lng], { icon: draftIcon })
          .addTo(map)
          .bindTooltip(draftName ? `Nuevo cliente: ${draftName}` : 'Nuevo punto seleccionado', { direction: 'top' });
        layersRef.current.push(dm);
        boundsPoints.push([draftCoords.lat, draftCoords.lng]);
      }

      // 3. Agrupar paradas por motocicleta y dibujar marcadores de prioridad inmediatamente
      const groupedByMoto: Record<string, MotoRouteStop[]> = {};
      motoStops.forEach((st) => {
        if (!groupedByMoto[st.motoId]) groupedByMoto[st.motoId] = [];
        groupedByMoto[st.motoId].push(st);
        boundsPoints.push([st.lat, st.lng]);
      });

      Object.entries(groupedByMoto).forEach(([, list]) => {
        // Primero trazo de referencia rápido mientras llega OSRM (para evitar pantalla vacía)
        const quickPts: [number, number][] = [];
        if (effectiveOrigin) quickPts.push([effectiveOrigin.lat, effectiveOrigin.lng]);
        list.forEach((s) => quickPts.push([s.lat, s.lng]));

        // Dibujar marcadores con código de color por prioridad
        list.forEach((st, idx) => {
          const level = resolveStopPriority(st);
          let html = '';
          if (st.delivered) {
            html = `<div style="background:#10b981;width:30px;height:30px;border-radius:50%;border:3px solid white;box-shadow:0 4px 10px rgba(16,185,129,0.45);display:flex;align-items:center;justify-content:center;color:white;font-weight:900;font-size:13px;">✓</div>`;
          } else if (level === 'URGENTE') {
            html = `<div style="position:relative;width:36px;height:36px;display:flex;align-items:center;justify-content:center;">
                      <span style="position:absolute;width:44px;height:44px;border-radius:50%;background:rgba(239,68,68,0.45);animation:ping 1.2s cubic-bezier(0,0,0.2,1) infinite;"></span>
                      <span style="position:relative;background:#dc2626;width:34px;height:34px;border-radius:50%;border:3px solid #fef08a;box-shadow:0 4px 14px rgba(220,38,38,0.75);display:flex;align-items:center;justify-content:center;color:white;font-weight:900;font-size:12px;">${idx + 1}</span>
                    </div>`;
          } else if (level === 'ALTA') {
            html = `<div style="background:#d97706;width:32px;height:32px;border-radius:50%;border:3px solid white;box-shadow:0 4px 12px rgba(217,119,6,0.55);display:flex;align-items:center;justify-content:center;color:white;font-weight:900;font-size:11px;font-family:sans-serif;">${idx + 1}</div>`;
          } else {
            html = `<div style="background:#2563eb;width:30px;height:30px;border-radius:50%;border:3px solid white;box-shadow:0 4px 10px rgba(37,99,235,0.5);display:flex;align-items:center;justify-content:center;color:white;font-weight:900;font-size:11px;font-family:sans-serif;">${idx + 1}</div>`;
          }

          const icon = L.divIcon({
            className: 'moto-stop-marker',
            html,
            iconSize: level === 'URGENTE' && !st.delivered ? [36, 36] : [30, 30],
            iconAnchor: level === 'URGENTE' && !st.delivered ? [18, 18] : [15, 15],
          });

          const unitName = units.find((u) => u.id === st.motoId)?.name || 'Moto';
          const badgeTxt = st.delivered
            ? '✓ ENTREGADO · '
            : level === 'URGENTE'
            ? '🚨 URGENTE · '
            : level === 'ALTA'
            ? '🟠 ALTA · '
            : '🔵 NORMAL · ';
          const invTxt = st.invoiceCorrelative ? ` · ${st.invoiceCorrelative}` : '';
          const marker = L.marker([st.lat, st.lng], { icon })
            .addTo(map)
            .bindTooltip(`${badgeTxt}${idx + 1}. ${st.customerName}${invTxt} (${unitName})`, {
              direction: 'top',
              offset: [0, -16],
            });

          marker.on('click', () => setFocusedStopId(st.id));
          layersRef.current.push(marker);
        });
      });

      if (boundsPoints.length >= 2 && pickingMode === 'none' && !focusedStopId) {
        try {
          map.fitBounds(boundsPoints, { padding: [45, 45], maxZoom: 15 });
        } catch {}
      }

      // 4. Consultar rutas reales por carretera (OSRM) por cada unidad y dibujar tramo a tramo con color de prioridad
      const motoEntries = Object.entries(groupedByMoto);
      if (motoEntries.length === 0) {
        setRoadMetrics(null);
        return;
      }

      setCalculatingRoad(true);
      let grandKm = 0;
      let grandMin = 0;
      let resolvedSource: 'osrm' | 'fallback' = 'fallback';
      const legByStopId: Record<string, { distanceKm: number; durationMin: number }> = {};

      for (const [, list] of motoEntries) {
        const deliveredList = list.filter((s) => s.delivered);
        const pendingList = list.filter((s) => !s.delivered);
        const orderedAll = [...deliveredList, ...pendingList];

        const waypoints: Array<{ lat: number; lng: number }> = [];
        if (effectiveOrigin) {
          waypoints.push({ lat: effectiveOrigin.lat, lng: effectiveOrigin.lng });
        }
        orderedAll.forEach((s) => waypoints.push({ lat: s.lat, lng: s.lng }));

        if (waypoints.length < 2) continue;

        const road = await fetchRoadRoute(waypoints);
        if (cancelled) return;

        if (road && road.legs.length > 0) {
          if (road.source === 'osrm') resolvedSource = 'osrm';
          grandKm += road.distanceKm;
          grandMin += road.durationMin;

          road.legs.forEach((leg, legIdx) => {
            // Si hay origen, leg 0 va de Origen -> orderedAll[0]; si no hay origen, leg 0 va de orderedAll[0] -> orderedAll[1]
            const targetStop = effectiveOrigin ? orderedAll[legIdx] : orderedAll[legIdx + 1];
            if (!targetStop || !leg.coordinates || leg.coordinates.length < 2) return;

            legByStopId[targetStop.id] = {
              distanceKm: leg.distanceKm,
              durationMin: leg.durationMin,
            };

            const pLevel = resolveStopPriority(targetStop);
            const strokeColor = targetStop.delivered
              ? '#10b981'
              : pLevel === 'URGENTE'
              ? '#dc2626'
              : pLevel === 'ALTA'
              ? '#f59e0b'
              : '#2563eb';

            // Aura luminosa suave debajo de la calle para máxima legibilidad
            const halo = L.polyline(leg.coordinates, {
              color: strokeColor,
              weight: targetStop.delivered ? 9 : pLevel === 'URGENTE' ? 11 : 9,
              opacity: 0.2,
              lineCap: 'round',
              lineJoin: 'round',
            }).addTo(map);

            const roadLine = L.polyline(leg.coordinates, {
              color: strokeColor,
              weight: targetStop.delivered ? 4.5 : pLevel === 'URGENTE' ? 5.5 : 4.5,
              opacity: targetStop.delivered ? 0.85 : 0.95,
              dashArray: road.source === 'fallback' ? '9, 7' : targetStop.delivered ? undefined : undefined,
              lineCap: 'round',
              lineJoin: 'round',
            })
              .addTo(map)
              .bindTooltip(
                `${targetStop.delivered ? '✓ Entregado' : PRIORITY_META[pLevel].label} → ${targetStop.customerName}: ${leg.distanceKm} km (~${leg.durationMin} min por carretera)`,
                { sticky: true }
              );

            layersRef.current.push(halo, roadLine);
          });
        }
      }

      // 5. Si hay un cliente seleccionado (focusedStopId) y hay tienda de origen, trazar además su línea directa sugerida Tienda -> Cliente
      let directFocusedInfo: { stopId: string; distanceKm: number; durationMin: number } | null = null;
      if (focusedStopId && effectiveOrigin) {
        const focused = motoStops.find((s) => s.id === focusedStopId);
        if (focused) {
          const direct = await fetchRoadRoute([
            { lat: effectiveOrigin.lat, lng: effectiveOrigin.lng },
            { lat: focused.lat, lng: focused.lng },
          ]);
          if (!cancelled && direct && direct.coordinates.length >= 2) {
            directFocusedInfo = {
              stopId: focused.id,
              distanceKm: direct.distanceKm,
              durationMin: direct.durationMin,
            };
            const focusLine = L.polyline(direct.coordinates, {
              color: '#06b6d4',
              weight: 4,
              opacity: 0.9,
              dashArray: '6, 8',
              lineCap: 'round',
              lineJoin: 'round',
            })
              .addTo(map)
              .bindTooltip(
                `🛣️ Sugerencia directa Tienda → ${focused.customerName}: ${direct.distanceKm} km (~${direct.durationMin} min)`,
                { sticky: true }
              );
            layersRef.current.push(focusLine);
          }
        }
      }

      if (!cancelled) {
        setRoadMetrics({
          source: resolvedSource,
          totalKm: Number(grandKm.toFixed(1)),
          durationMin: Math.round(grandMin + motoStops.filter((s) => !s.delivered).length * 4),
          legByStopId,
          directFocusedInfo,
        });
        setCalculatingRoad(false);
      }
    };

    renderMap();
    return () => {
      cancelled = true;
    };
  }, [subView, motoStops, units, effectiveOrigin, effectiveOriginLabel, pickingMode, draftCoords, draftName, focusedStopId, onSetManualOrigin]);

  const displayTotalKm = roadMetrics ? roadMetrics.totalKm : fallbackRouteStats.totalKm;
  const displayEstMin = roadMetrics ? roadMetrics.durationMin : fallbackRouteStats.estMinutes;

  return (
    <div className="space-y-4">
      {/* Selector superior: Ruta Activa de Hoy vs. Historial de Recorridos */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 bg-card border border-border p-1 rounded-2xl shadow-sm">
          <Button
            type="button"
            size="sm"
            variant={subView === 'active' ? 'default' : 'ghost'}
            onClick={() => setSubView('active')}
            className={`h-8 rounded-xl text-xs font-black gap-1.5 ${
              subView === 'active' ? 'bg-red-600 hover:bg-red-700 text-white' : ''
            }`}
          >
            <Bike size={13} /> Ruta Activa de Hoy ({motoStops.length})
          </Button>
          <Button
            type="button"
            size="sm"
            variant={subView === 'history' ? 'default' : 'ghost'}
            onClick={() => setSubView('history')}
            className={`h-8 rounded-xl text-xs font-black gap-1.5 ${
              subView === 'history' ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : ''
            }`}
          >
            <History size={13} /> Historial de Recorridos ({historyEntries.length})
          </Button>
        </div>

        {subView === 'active' && motoStops.length > 0 && (
          <Button
            type="button"
            size="sm"
            onClick={handleCloseAndArchiveDay}
            className="h-9 rounded-xl text-xs font-black bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5 shadow-sm"
            title="Guarda el recorrido de hoy en la bitácora histórica (km, facturas y tiempos)"
          >
            <Save size={13} /> Cerrar y Archivar Jornada
          </Button>
        )}
      </div>

      {subView === 'history' ? (
        <MotoRouteHistoryView
          history={historyEntries}
          units={units}
          onDeleteEntry={handleDeleteHistoryEntry}
        />
      ) : (
        <>
      {/* Barra Superior de Flota, Tienda de Salida y Controles de Ruta Sugerida */}
      <div className="bg-card border border-border rounded-2xl p-4 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="p-2 rounded-xl bg-red-500/15 text-red-600 dark:text-red-400">
              <Bike size={18} />
            </div>
            <div>
              <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                Rutas Sugeridas por Carretera · Prioridades de Despacho
                {calculatingRoad && <Loader2 size={11} className="animate-spin text-indigo-500" />}
              </span>
              <div className="flex flex-wrap items-center gap-2 mt-0.5">
                {units.length === 0 ? (
                  <span className="text-xs font-semibold text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/30 px-3 py-1.5 rounded-xl">
                    Sin motociclista designado — agrega una unidad para iniciar
                  </span>
                ) : (
                  <Select value={selectedMotoId || 'all'} onValueChange={setSelectedMotoId}>
                    <SelectTrigger className="w-56 h-9 text-xs font-bold rounded-xl">
                      <SelectValue placeholder="Seleccionar unidad..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all" className="text-xs font-bold">
                        Todas las Unidades ({units.length})
                      </SelectItem>
                      {units.map((u) => (
                        <SelectItem key={u.id} value={u.id} className="text-xs font-semibold">
                          {u.vehicleType === 'VEHICULO' ? '🚗' : '🏍️'} {u.name} {u.plate ? `(${u.plate})` : ''}
                          {u.liveStatus ? ` · ${DRIVER_STATUS_META[u.liveStatus].short}` : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setShowAddUnit((v) => !v)}
                  className="h-9 rounded-xl text-xs font-bold gap-1"
                >
                  <Plus size={13} /> Moto / Motorista
                </Button>

                {/* Selector / Fijador de Tienda de Origen */}
                {branchPins.length > 0 && onSetManualOrigin ? (
                  <Select
                    value={
                      branchPins.find(
                        (b) =>
                          effectiveOrigin &&
                          Math.abs(b.lat - effectiveOrigin.lat) < 0.0002 &&
                          Math.abs(b.lng - effectiveOrigin.lng) < 0.0002
                      )?.id || '__custom'
                    }
                    onValueChange={(id) => {
                      const found = branchPins.find((b) => b.id === id);
                      if (found) onSetManualOrigin({ lat: found.lat, lng: found.lng }, found.name);
                    }}
                  >
                    <SelectTrigger className="h-9 w-48 text-xs font-bold rounded-xl border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                      <SelectValue placeholder="Tienda de salida..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__custom" disabled className="text-xs">
                        🏪 Origen: {effectiveOriginLabel}
                      </SelectItem>
                      {branchPins.map((br) => (
                        <SelectItem key={br.id} value={br.id} className="text-xs font-semibold">
                          🏪 {br.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : null}

                {onSetManualOrigin && (
                  <Button
                    type="button"
                    size="sm"
                    variant={pickingMode === 'store' ? 'default' : 'outline'}
                    onClick={() => {
                      setPickingMode((m) => (m === 'store' ? 'none' : 'store'));
                      setMobileView('mapa');
                    }}
                    className={`h-9 rounded-xl text-xs font-bold gap-1 ${
                      pickingMode === 'store'
                        ? 'bg-emerald-600 text-white'
                        : 'border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                    }`}
                    title="Toca el mapa para fijar dónde queda la tienda de salida"
                  >
                    <Store size={13} /> {effectiveOrigin ? 'Mover Tienda' : 'Fijar Tienda'}
                  </Button>
                )}

                {onRequestGps && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={onRequestGps}
                    disabled={gpsLoading}
                    className="h-9 rounded-xl text-xs font-bold gap-1"
                    title="Usar GPS actual como origen"
                  >
                    {gpsLoading ? <Loader2 size={13} className="animate-spin" /> : <Crosshair size={13} />} GPS
                  </Button>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleOptimizeOrder}
              disabled={motoStops.filter((s) => !s.delivered).length < 2}
              className="h-9 rounded-xl text-xs font-bold border-indigo-500/40 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10 gap-1.5"
            >
              <Sparkles size={13} /> Sugerir Orden Óptimo
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleShareRouteWhatsApp}
              className="h-9 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
            >
              <MessageSquare size={13} /> WhatsApp Moto
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleOpenFullGoogleRoute}
              className="h-9 rounded-xl text-xs font-bold bg-red-600 hover:bg-red-700 text-white gap-1.5"
            >
              <Navigation size={13} /> Abrir en Google Maps
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleResetMotoDay}
              className="h-9 rounded-xl text-xs font-bold gap-1"
              title="Reiniciar entregas del día"
            >
              <RotateCcw size={13} />
            </Button>
          </div>
        </div>

        {/* Formulario inline rápido para agregar nueva unidad (Motociclista o Motorista) */}
        {showAddUnit && (
          <div className="p-3 rounded-xl bg-muted/40 border border-border flex flex-wrap items-center gap-2">
            <Select
              value={newUnitVehicleType}
              onValueChange={(v) => setNewUnitVehicleType(v as 'MOTO' | 'VEHICULO')}
            >
              <SelectTrigger className="h-8 text-xs rounded-lg w-36 font-bold">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="MOTO" className="text-xs font-semibold">🏍️ Motociclista</SelectItem>
                <SelectItem value="VEHICULO" className="text-xs font-semibold">🚗 Motorista / Vehículo</SelectItem>
              </SelectContent>
            </Select>
            <Input
              placeholder="Nombre motorista o unidad (Ej. Carlos · Moto 3 / Pick-up)"
              value={newUnitName}
              onChange={(e) => setNewUnitName(e.target.value)}
              className="h-8 text-xs rounded-lg flex-1 min-w-[180px]"
            />
            <Input
              placeholder="Placa (Opcional)"
              value={newUnitPlate}
              onChange={(e) => setNewUnitPlate(e.target.value.toUpperCase())}
              className="h-8 text-xs rounded-lg w-28 uppercase"
            />
            <Input
              placeholder="WhatsApp (Ej. 5037...)"
              value={newUnitPhone}
              onChange={(e) => setNewUnitPhone(e.target.value)}
              className="h-8 text-xs rounded-lg w-36"
            />
            <Button type="button" size="sm" onClick={handleCreateUnit} className="h-8 text-xs font-bold bg-red-600 hover:bg-red-700 text-white rounded-lg">
              Guardar Unidad
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setShowAddUnit(false)} className="h-8 text-xs">
              Cancelar
            </Button>
          </div>
        )}

        {/* Métricas de Recorrido Sugerido por Carretera */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3 rounded-xl bg-red-50/70 dark:bg-red-950/25 border border-red-200/70 dark:border-red-900/50">
            <span className="text-[10px] font-black uppercase text-red-600 dark:text-red-400 flex items-center gap-1">
              <Route size={12} /> {roadMetrics?.source === 'osrm' ? 'Recorrido por Carretera' : 'Distancia Estimada'}
            </span>
            <p className="text-xl font-black text-foreground mt-0.5">{displayTotalKm} km</p>
            <p className="text-[10px] text-muted-foreground truncate">
              Salida: {effectiveOriginLabel}
            </p>
          </div>

          <div className="p-3 rounded-xl bg-muted/40 border border-border">
            <span className="text-[10px] font-black uppercase text-muted-foreground flex items-center gap-1">
              <CheckCircle2 size={12} className="text-emerald-500" /> Entregas de Hoy
            </span>
            <p className="text-xl font-black text-foreground mt-0.5">
              {deliveredCount} <span className="text-xs font-bold text-muted-foreground">/ {motoStops.length}</span>
            </p>
            <div className="h-1.5 w-full rounded-full bg-muted mt-1.5 overflow-hidden">
              <div className="h-full bg-emerald-500 transition-all" style={{ width: `${fallbackRouteStats.progressPct}%` }} />
            </div>
          </div>

          <div className="p-3 rounded-xl bg-muted/40 border border-border">
            <span className="text-[10px] font-black uppercase text-muted-foreground flex items-center gap-1">
              <Clock size={12} className="text-sky-500" /> Tiempo Sugerido
            </span>
            <p className="text-xl font-black text-foreground mt-0.5">{displayEstMin} min</p>
            <p className="text-[10px] text-muted-foreground">
              {roadMetrics?.source === 'osrm' ? 'Calculado sobre calles reales' : 'Estimación urbana promedio'}
            </p>
          </div>

          <div
            className={`p-3 rounded-xl border ${
              urgentPendingCount > 0
                ? 'bg-red-600 text-white border-red-600 shadow-md shadow-red-600/20'
                : highPendingCount > 0
                ? 'bg-amber-500/15 border-amber-500/50 text-foreground'
                : 'bg-muted/40 border-border text-foreground'
            }`}
          >
            <span
              className={`text-[10px] font-black uppercase flex items-center gap-1 ${
                urgentPendingCount > 0 ? 'text-yellow-200' : 'text-muted-foreground'
              }`}
            >
              <AlertTriangle size={12} /> Prioridades Activas
            </span>
            <p className="text-xl font-black mt-0.5">
              {urgentPendingCount} <span className="text-xs font-bold opacity-80">urg. · {highPendingCount} alta</span>
            </p>
            <p className={`text-[10px] ${urgentPendingCount > 0 ? 'text-white/90' : 'text-muted-foreground'}`}>
              {urgentPendingCount > 0 ? 'Líneas rojas al frente de la ruta' : 'Prioridades balanceadas'}
            </p>
          </div>
        </div>
      </div>

      {/* Sincronización en Vivo: Estado del Motociclista/Motorista + Bitácora de lo que anda realizando */}
      {units.length > 0 && (
        <div className="bg-card border border-border rounded-2xl p-4 shadow-sm space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-black text-foreground flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                  Estado y Bitácora en Vivo (Sincronizado con Caja POS)
                </span>
                {activeUnit && (
                  <Badge
                    variant="outline"
                    className={`text-[10px] font-black ${
                      DRIVER_STATUS_META[activeUnit.liveStatus || 'DISPONIBLE'].badgeClass
                    }`}
                  >
                    {activeUnit.vehicleType === 'VEHICULO' ? '🚗' : '🏍️'} {activeUnit.name} ·{' '}
                    {DRIVER_STATUS_META[activeUnit.liveStatus || 'DISPONIBLE'].label}
                  </Badge>
                )}
              </div>
              {activeUnit?.currentActivity && (
                <p className="text-[11px] text-muted-foreground mt-0.5 truncate">
                  Última actividad: <strong className="text-foreground">{activeUnit.currentActivity}</strong>
                  {activeUnit.statusUpdatedAt
                    ? ` · ${new Date(activeUnit.statusUpdatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                    : ''}
                </p>
              )}
            </div>

            {activeUnit && (
              <div className="flex flex-wrap items-center gap-1.5">
                {(['DISPONIBLE', 'EN_RUTA', 'EN_DILIGENCIA', 'REGRESANDO'] as DriverLiveStatus[]).map((stKey) => {
                  const isCurrent = (activeUnit.liveStatus || 'DISPONIBLE') === stKey;
                  return (
                    <button
                      key={stKey}
                      type="button"
                      onClick={() => handleUpdateUnitStatus(activeUnit.id, stKey)}
                      className={`px-2.5 py-1 rounded-full text-[10px] font-black border transition-all ${
                        isCurrent
                          ? DRIVER_STATUS_META[stKey].badgeClass
                          : 'bg-background text-muted-foreground border-border hover:text-foreground'
                      }`}
                    >
                      {DRIVER_STATUS_META[stKey].short}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Registro rápido de actividad / diligencia que anda realizando el motociclista o motorista */}
          <div className="flex flex-col sm:flex-row gap-2 pt-1 border-t border-border/60">
            <Select
              value={newActivityCategory}
              onValueChange={(v) => setNewActivityCategory(v as MotoActivityCategory)}
            >
              <SelectTrigger className="h-8 sm:w-44 text-[11px] font-bold rounded-xl">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(ACTIVITY_CATEGORY_META) as MotoActivityCategory[]).map((cat) => (
                  <SelectItem key={cat} value={cat} className="text-xs font-semibold">
                    {ACTIVITY_CATEGORY_META[cat].emoji} {ACTIVITY_CATEGORY_META[cat].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              value={newActivityText}
              onChange={(e) => setNewActivityText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddActivity();
                }
              }}
              placeholder="Anota qué andas realizando (Ej. Retirando mercadería donde proveedor, dejando Quedan, banco...)"
              className="h-8 text-xs rounded-xl flex-1"
            />
            <Button
              type="button"
              size="sm"
              onClick={() => handleAddActivity()}
              disabled={!newActivityText.trim()}
              className="h-8 px-3 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shrink-0"
            >
              Registrar
            </Button>
          </div>

          {/* Atajos de 1 toque para teléfono */}
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { text: 'Retirando mercadería donde proveedor', cat: 'RETIRO_PROVEEDOR' as MotoActivityCategory },
              { text: 'Gestionando cobro / Quedan', cat: 'COBRO_QUEDAN' as MotoActivityCategory },
              { text: 'Trámite bancario / remesa', cat: 'BANCO_TRAMITE' as MotoActivityCategory },
              { text: 'Combustible / revisión de unidad', cat: 'OTRO' as MotoActivityCategory },
            ].map((q) => (
              <button
                key={q.text}
                type="button"
                onClick={() => handleAddActivity(q.text, q.cat)}
                className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-muted/60 hover:bg-muted text-muted-foreground hover:text-foreground border border-border/70 transition-colors"
              >
                + {ACTIVITY_CATEGORY_META[q.cat].emoji} {q.text}
              </button>
            ))}
          </div>

          {/* Lista organizada de actividades/diligencias del día */}
          {unitActivities.length > 0 && (
            <div className="space-y-1.5 pt-1 max-h-44 overflow-y-auto pr-1">
              {unitActivities.slice(0, 10).map((act) => (
                <div
                  key={act.id}
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs ${
                    act.status === 'COMPLETADO'
                      ? 'bg-emerald-500/5 border-emerald-500/20 opacity-75'
                      : 'bg-muted/30 border-border'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-foreground">
                        {ACTIVITY_CATEGORY_META[act.category]?.emoji || '📝'} {act.description}
                      </span>
                      <span className="text-[10px] font-bold text-muted-foreground">
                        · {act.motoName}
                      </span>
                    </div>
                    <div className="text-[10px] text-muted-foreground">
                      {new Date(act.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      {act.createdBy ? ` · por ${act.createdBy}` : ''}
                      {act.completedAt
                        ? ` · Completado ${new Date(act.completedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                        : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleActivityStatus(act.id)}
                      className={`text-[10px] font-black px-2 py-0.5 rounded-full border transition-colors ${
                        act.status === 'COMPLETADO'
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-background text-muted-foreground border-border hover:border-emerald-500 hover:text-emerald-600'
                      }`}
                    >
                      {act.status === 'COMPLETADO' ? 'LISTO ✓' : 'COMPLETAR'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteActivity(act.id)}
                      className="h-6 w-6 rounded-lg flex items-center justify-center text-muted-foreground hover:text-rose-500"
                      title="Quitar actividad"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Bandeja Rápida: Facturas del Día de Clientes Registrados listas para subir a la ruta */}
      {unassignedTodayInvoices.length > 0 && (
        <div className="bg-card border border-indigo-500/35 rounded-2xl p-3.5 shadow-sm space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowInvoicesDrawer((v) => !v)}
              className="flex items-center gap-2 text-left"
            >
              <div className="p-1.5 rounded-lg bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                <Receipt size={14} />
              </div>
              <div>
                <h4 className="text-xs font-black text-foreground flex items-center gap-2">
                  Facturas de Hoy Listas para Despacho ({unassignedTodayInvoices.length})
                  <Badge className="bg-indigo-600 text-white text-[9px] font-black">Desde POS</Badge>
                </h4>
                <p className="text-[10.5px] text-muted-foreground">
                  Toca una factura para generar su línea sugerida por carretera desde la tienda
                </p>
              </div>
            </button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={loadTodayInvoices}
              disabled={loadingInvoices}
              className="h-7 px-2 text-[10px] font-bold gap-1"
            >
              <RefreshCw size={11} className={loadingInvoices ? 'animate-spin' : ''} /> Actualizar
            </Button>
          </div>

          {showInvoicesDrawer && (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2 pt-1">
              {unassignedTodayInvoices.slice(0, 9).map((inv) => (
                <div
                  key={inv.id}
                  className="p-2.5 rounded-xl border border-border bg-muted/25 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-mono font-black text-indigo-600 dark:text-indigo-400">
                        {inv.correlative}
                      </span>
                      <span className="text-[10px] font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        ${inv.total.toFixed(2)}
                      </span>
                      {inv.coords ? (
                        <span className="text-[9px] font-bold px-1.5 py-0.2 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                          GPS ✓
                        </span>
                      ) : (
                        <span className="text-[9px] font-bold px-1.5 py-0.2 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400">
                          Ubicar
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-bold text-foreground truncate">{inv.customerName}</p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleAddTodayInvoiceToRoute(inv, 'URGENTE')}
                      className="h-7 px-2 text-[10px] font-black border-red-500/40 text-red-600 hover:bg-red-600 hover:text-white rounded-lg"
                      title="Subir como entrega URGENTE"
                    >
                      🚨
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => handleAddTodayInvoiceToRoute(inv, 'NORMAL')}
                      className="h-7 px-2.5 text-[10px] font-black bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg gap-1"
                    >
                      <Plus size={11} /> Ruta
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Switch Rápido Móvil (< lg) para alternar entre Mapa y Lista sin scroll infinito */}
      <div className="grid grid-cols-2 gap-2 lg:hidden">
        <Button
          type="button"
          size="sm"
          variant={mobileView === 'mapa' ? 'default' : 'outline'}
          onClick={() => setMobileView('mapa')}
          className={`h-10 rounded-xl text-xs font-black gap-1.5 ${
            mobileView === 'mapa' ? 'bg-red-600 hover:bg-red-700 text-white' : ''
          }`}
        >
          <MapIcon size={14} /> Ver Mapa y Líneas
        </Button>
        <Button
          type="button"
          size="sm"
          variant={mobileView === 'lista' ? 'default' : 'outline'}
          onClick={() => setMobileView('lista')}
          className={`h-10 rounded-xl text-xs font-black gap-1.5 ${
            mobileView === 'lista' ? 'bg-indigo-600 hover:bg-indigo-700 text-white' : ''
          }`}
        >
          <Route size={14} /> Paradas ({motoStops.length})
        </Button>
      </div>

      {/* Cuerpo Principal: Panel Izquierdo (Asignar + Lista Priorizada) + Mapa de Rutas por Carretera */}
      <div className="flex flex-col lg:flex-row gap-4 lg:h-[700px]">
        {/* Panel Izquierdo */}
        <div
          className={`w-full lg:w-[40%] flex-col gap-3 lg:h-full ${
            mobileView === 'lista' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {/* Caja compacta para asignar cliente del directorio a la moto */}
          <div className="bg-card border border-border rounded-2xl p-3.5 shadow-sm space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-black uppercase tracking-wider text-foreground flex items-center gap-1.5">
                <Plus size={14} className="text-red-600" /> Asignar Cliente a {activeUnit?.name || 'Unidad'}
              </h4>
              <button
                type="button"
                onClick={() => {
                  const next = pickingMode === 'client' ? 'none' : 'client';
                  setPickingMode(next);
                  if (next === 'client') setMobileView('mapa');
                }}
                className={`text-[10px] font-black px-2 py-1 rounded-lg border transition-all ${
                  pickingMode === 'client'
                    ? 'bg-amber-500 text-slate-950 border-amber-500'
                    : 'bg-muted text-foreground border-border hover:border-red-500'
                }`}
              >
                {pickingMode === 'client' ? '📍 Toca el mapa...' : '📍 Elegir en Mapa'}
              </button>
            </div>

            {/* Buscador del directorio */}
            <div className="relative">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Buscar cliente registrado en el directorio..."
                value={clientQuery}
                onFocus={() => setShowClientDropdown(true)}
                onChange={(e) => {
                  const val = e.target.value.toUpperCase();
                  setClientQuery(val);
                  setDraftName(val);
                  setDraftCustomerId(undefined);
                  setShowClientDropdown(true);
                }}
                className="h-9 pl-8 pr-7 text-xs rounded-xl uppercase font-semibold"
              />
              {clientQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setClientQuery('');
                    setDraftName('');
                    setDraftCustomerId(undefined);
                    setDraftInvoiceCorrelative(undefined);
                    setShowClientDropdown(false);
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X size={12} />
                </button>
              )}

              {showClientDropdown && clientMatches.length > 0 && (
                <div className="absolute left-0 right-0 top-10 bg-popover border border-border rounded-xl shadow-xl z-30 max-h-48 overflow-y-auto divide-y divide-border/50">
                  {clientMatches.map((c) => {
                    const hasSavedPin = Boolean(getKnownCoordsForCustomer(c));
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => handleSelectDirectoryClient(c)}
                        className="w-full px-3 py-2 text-left hover:bg-muted/70 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-foreground truncate">{c.name}</p>
                          <p className="text-[10px] text-muted-foreground truncate">
                            {c.address || c.phone || 'Cliente registrado'}
                          </p>
                        </div>
                        {hasSavedPin && (
                          <Badge variant="secondary" className="text-[9px] bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 shrink-0">
                            GPS ✓
                          </Badge>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Input
                placeholder="Pega link Maps o coords"
                value={draftCoordsInput}
                onChange={(e) => {
                  const v = e.target.value;
                  setDraftCoordsInput(v);
                  const parsed = parseCoordsFromText(v);
                  if (parsed) {
                    setDraftCoords(parsed);
                    if (mapInstanceRef.current) {
                      mapInstanceRef.current.flyTo([parsed.lat, parsed.lng], 16, { duration: 0.5 });
                    }
                  }
                }}
                className="h-8 text-[11px] font-mono rounded-xl"
              />
              <Input
                placeholder="Nota (Ej. Entregar DTE)"
                value={draftNotes}
                onChange={(e) => setDraftNotes(e.target.value)}
                className="h-8 text-[11px] rounded-xl"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <div className="flex items-center gap-1">
                {(['URGENTE', 'ALTA', 'NORMAL'] as MotoPriorityLevel[]).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setDraftPriority(lvl)}
                    className={`h-7 px-2 rounded-lg text-[10px] font-black border transition-all ${
                      draftPriority === lvl
                        ? PRIORITY_META[lvl].bgBadge
                        : 'bg-background text-muted-foreground border-border hover:border-foreground/40'
                    }`}
                  >
                    {lvl === 'URGENTE' ? '🚨 Urg.' : lvl === 'ALTA' ? '🟠 Alta' : '🔵 Norm.'}
                  </button>
                ))}
              </div>

              <Button
                type="button"
                size="sm"
                onClick={handleAddStop}
                disabled={!draftName.trim()}
                className="h-8 px-3 rounded-xl text-xs font-bold bg-red-600 hover:bg-red-700 text-white gap-1"
              >
                <Check size={13} /> Agregar
              </Button>
            </div>
          </div>

          {/* Lista Priorizada de Clientes en Ruta */}
          <div className="bg-card border border-border rounded-2xl p-3.5 shadow-sm flex-1 flex flex-col min-h-[280px] overflow-hidden">
            <div className="flex items-center justify-between border-b border-border pb-2 mb-2.5">
              <h4 className="text-xs font-black uppercase tracking-wider text-foreground">
                Entregas Ordenadas ({motoStops.length})
              </h4>
              <span className="text-[10px] font-bold text-muted-foreground">
                🔴 Urg · 🟠 Alta · 🔵 Norm
              </span>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {motoStops.length === 0 ? (
                <div className="text-center py-10 text-xs text-muted-foreground space-y-1">
                  <Bike size={24} className="mx-auto text-muted-foreground/50" />
                  <p className="font-bold">Sin clientes asignados aún</p>
                  <p className="text-[11px]">
                    Sube una factura del día o busca un cliente arriba para trazar su línea sugerida por carretera desde la tienda.
                  </p>
                </div>
              ) : (
                motoStops.map((st, idx) => {
                  const pLevel = resolveStopPriority(st);
                  const unitLabel = units.find((u) => u.id === st.motoId)?.name;
                  const originParam = effectiveOrigin ? `&origin=${effectiveOrigin.lat},${effectiveOrigin.lng}` : '';
                  const legMetric = roadMetrics?.legByStopId?.[st.id];
                  const directKm = effectiveOrigin
                    ? calculateDistanceKm(effectiveOrigin.lat, effectiveOrigin.lng, st.lat, st.lng)
                    : null;
                  const pendingIdx = motoStops.filter((x) => !x.delivered).findIndex((x) => x.id === st.id);
                  const totalPending = motoStops.filter((x) => !x.delivered).length;

                  return (
                    <div
                      key={st.id}
                      onClick={() => {
                        setFocusedStopId(st.id);
                        setMobileView('mapa');
                      }}
                      className={`p-3 rounded-xl border transition-all cursor-pointer space-y-2 ${
                        st.delivered
                          ? 'bg-emerald-500/10 border-emerald-500/40'
                          : focusedStopId === st.id
                          ? 'ring-2 ring-cyan-500/60 ' + PRIORITY_META[pLevel].cardBorder
                          : PRIORITY_META[pLevel].cardBorder
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-6 h-6 rounded-full text-[11px] font-black flex items-center justify-center shrink-0 text-white ${
                              st.delivered
                                ? 'bg-emerald-600'
                                : pLevel === 'URGENTE'
                                ? 'bg-red-600'
                                : pLevel === 'ALTA'
                                ? 'bg-amber-600'
                                : 'bg-blue-600'
                            }`}
                          >
                            {st.delivered ? '✓' : idx + 1}
                          </span>
                          <div className="min-w-0">
                            <p
                              className={`text-xs font-black truncate ${
                                st.delivered ? 'line-through text-emerald-700 dark:text-emerald-300' : 'text-foreground'
                              }`}
                            >
                              {st.customerName}
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {st.invoiceCorrelative && (
                                <span className="text-[9.5px] font-mono font-bold text-indigo-600 dark:text-indigo-400">
                                  🧾 {st.invoiceCorrelative}
                                </span>
                              )}
                              {selectedMotoId === 'all' && unitLabel && (
                                <span className="text-[10px] font-bold text-red-600 dark:text-red-400">
                                  🏍️ {unitLabel}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                          {!st.delivered && (
                            <div className="flex items-center gap-0.5 mr-0.5">
                              <button
                                type="button"
                                disabled={pendingIdx <= 0}
                                onClick={() => handleMoveStopOrder(st.id, 'up')}
                                className="h-5 w-5 rounded border border-border flex items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-30"
                                title="Subir prioridad/orden"
                              >
                                <ArrowUp size={10} />
                              </button>
                              <button
                                type="button"
                                disabled={pendingIdx === -1 || pendingIdx >= totalPending - 1}
                                onClick={() => handleMoveStopOrder(st.id, 'down')}
                                className="h-5 w-5 rounded border border-border flex items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-30"
                                title="Bajar prioridad/orden"
                              >
                                <ArrowDown size={10} />
                              </button>
                            </div>
                          )}
                          {!st.delivered && (
                            <button
                              type="button"
                              onClick={() => handleToggleInTransit(st.id)}
                              className={`text-[9px] font-black px-2 py-0.5 rounded-full border transition-colors ${
                                st.inTransit
                                  ? 'bg-sky-600 text-white border-sky-600'
                                  : 'bg-background text-muted-foreground border-border hover:border-sky-500 hover:text-sky-600'
                              }`}
                              title="Avisar a Caja que ya vas en camino a esta parada"
                            >
                              {st.inTransit ? 'EN CAMINO 🛵' : 'IR'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleToggleDelivered(st.id)}
                            className={`text-[9px] font-black px-2 py-0.5 rounded-full border transition-colors ${
                              st.delivered
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-background text-muted-foreground border-border hover:border-emerald-500 hover:text-emerald-600'
                            }`}
                          >
                            {st.delivered ? 'ENTREGADO ✓' : 'ENTREGAR'}
                          </button>
                        </div>
                      </div>

                      {/* Selector rápido de 3 niveles de prioridad */}
                      {!st.delivered && (
                        <div className="pl-8 flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                          {(['URGENTE', 'ALTA', 'NORMAL'] as MotoPriorityLevel[]).map((lvl) => (
                            <button
                              key={lvl}
                              type="button"
                              onClick={() => handleSetPriority(st.id, lvl)}
                              className={`text-[9px] font-black px-2 py-0.5 rounded-full border transition-colors ${
                                pLevel === lvl
                                  ? PRIORITY_META[lvl].bgBadge
                                  : 'bg-background/70 text-muted-foreground border-border hover:border-foreground/40'
                              }`}
                            >
                              {lvl === 'URGENTE' ? '🚨 Urgente' : lvl === 'ALTA' ? '🟠 Alta' : '🔵 Normal'}
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="pl-8 text-[10px] text-muted-foreground space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate">📍 {st.address}</span>
                          {legMetric ? (
                            <span className="font-mono font-black text-foreground shrink-0">
                              🛣️ {legMetric.distanceKm} km · {legMetric.durationMin}m
                            </span>
                          ) : directKm !== null ? (
                            <span className="font-mono font-black text-muted-foreground shrink-0">
                              {directKm < 1 ? `${Math.round(directKm * 1000)} m` : `${directKm.toFixed(1)} km`}
                            </span>
                          ) : null}
                        </div>
                        {st.notes && <p className="italic text-foreground/85">“{st.notes}”</p>}
                        {st.delivered && st.deliveredAt && (
                          <div className="space-y-1 pt-0.5" onClick={(e) => e.stopPropagation()}>
                            <p className="text-emerald-600 dark:text-emerald-400 font-bold">
                              Completado a las {new Date(st.deliveredAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </p>
                            <div className="flex items-center gap-1.5">
                              <UserCheck size={11} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                              <Input
                                defaultValue={st.receivedBy || ''}
                                placeholder="¿Quién recibió / constancia firmada?"
                                onBlur={(e) => {
                                  if (e.target.value.trim() !== (st.receivedBy || '')) {
                                    handleUpdateReceivedBy(st.id, e.target.value);
                                  }
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    (e.target as HTMLInputElement).blur();
                                  }
                                }}
                                className="h-6 text-[10px] rounded-lg px-2 bg-background/80 border-emerald-500/30"
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      <div
                        className="flex items-center justify-between pl-8 pt-1.5 border-t border-border/50"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              window.open(
                                `https://www.google.com/maps/dir/?api=1${originParam}&destination=${st.lat},${st.lng}&travelmode=driving`,
                                '_blank'
                              )
                            }
                            className="h-6 px-2 text-[9.5px] font-bold text-blue-600 dark:text-blue-400 rounded-lg gap-1"
                          >
                            <Navigation size={10} /> Maps
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => window.open(`https://waze.com/ul?ll=${st.lat},${st.lng}&navigate=yes`, '_blank')}
                            className="h-6 px-2 text-[9.5px] font-bold text-sky-600 dark:text-sky-400 rounded-lg gap-1"
                          >
                            <Car size={10} /> Waze
                          </Button>
                          {st.phone && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => window.open(`https://wa.me/${st.phone!.replace(/[^0-9]/g, '')}`, '_blank')}
                              className="h-6 px-2 text-[9.5px] font-bold text-emerald-600 rounded-lg"
                              title="WhatsApp Cliente"
                            >
                              <Phone size={10} />
                            </Button>
                          )}
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => handleDeleteStop(st.id)}
                          className="h-6 w-6 p-0 text-muted-foreground hover:text-rose-500 rounded-lg"
                          title="Quitar de ruta"
                        >
                          <Trash2 size={12} />
                        </Button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Panel Derecho: Mapa de Rutas Sugeridas por Carretera */}
        <div
          className={`w-full lg:w-[60%] h-[520px] lg:h-full rounded-2xl overflow-hidden border border-border shadow-sm relative bg-slate-950 ${
            mobileView === 'mapa' ? 'block' : 'hidden lg:block'
          }`}
        >
          {/* Banner interactivo de captura en mapa */}
          {pickingMode !== 'none' && (
            <div className="absolute top-3 left-14 right-3 z-20 bg-amber-500 text-slate-950 px-3 py-2 rounded-xl text-xs font-black shadow-lg flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <MapPin size={14} />
                {pickingMode === 'store'
                  ? 'Toca en el mapa dónde está ubicada la Tienda / Punto de Salida'
                  : `Toca en el mapa donde se ubica ${draftName || 'el cliente'}`}
              </span>
              <button type="button" onClick={() => setPickingMode('none')} className="underline text-[11px]">
                Cancelar
              </button>
            </div>
          )}

          {/* Indicador superior discreto de ruta sugerida por carretera */}
          {pickingMode === 'none' && (
            <div className="absolute top-3 right-3 z-20 bg-slate-900/90 backdrop-blur-md text-white px-3 py-1.5 rounded-xl border border-white/10 shadow-lg text-[10px] font-bold flex items-center gap-2">
              <span>🛣️ Ruta sugerida por carretera</span>
              {roadMetrics?.directFocusedInfo && (
                <span className="text-cyan-300 font-mono">
                  · Directo Tienda: {roadMetrics.directFocusedInfo.distanceKm} km ({roadMetrics.directFocusedInfo.durationMin}m)
                </span>
              )}
            </div>
          )}

          {/* Leyenda visual compacta por prioridad */}
          <div className="absolute bottom-3 left-3 right-3 sm:right-auto z-20 bg-slate-900/90 backdrop-blur-md text-white px-3 py-2 rounded-xl border border-white/10 shadow-lg flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-bold">
            <span className="flex items-center gap-1.5">
              <span className="w-3.5 h-1 rounded-full bg-red-500 inline-block" /> Urgente
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3.5 h-1 rounded-full bg-amber-500 inline-block" /> Alta
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3.5 h-1 rounded-full bg-blue-500 inline-block" /> Normal
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3.5 h-1 rounded-full bg-emerald-500 inline-block" /> Entregado
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3.5 h-0.5 border-t-2 border-dashed border-cyan-400 inline-block" /> Directo Tienda
            </span>
          </div>

          <div ref={mapContainerRef} className="w-full h-full z-10 min-h-[460px]" />
        </div>
      </div>
        </>
      )}
    </div>
  );
}
