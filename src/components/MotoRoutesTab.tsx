'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bike,
  Car,
  Check,
  CheckCircle2,
  Clock,
  MapPin,
  MessageSquare,
  Navigation,
  Phone,
  Plus,
  RotateCcw,
  Route,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { supabase } from '@/supabase/client';
import {
  calculateDistanceKm,
  parseCoordsFromText,
  type SellerRouteStop,
} from '@/components/CrmMap';

export const MOTO_ROUTES_CONFIG_KEY = 'erp_moto_routes_state';

export interface MotoUnit {
  id: string;
  name: string;
  plate?: string;
  phone?: string;
  driverEmail?: string;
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
  urgent: boolean;
  delivered: boolean;
  deliveredAt?: string;
  createdAt: string;
}

interface MotoRoutesPersistedState {
  units: MotoUnit[];
  stops: MotoRouteStop[];
}

interface MotoRoutesTabProps {
  customers: { id: string; name: string; phone?: string; address?: string }[];
  sellers: { id: string; full_name: string; email: string; role?: string }[];
  existingStops: SellerRouteStop[];
  userLocation: { lat: number; lng: number } | null;
  originLabel?: string;
  toast: any;
}

const LEGACY_MOCK_UNIT_IDS = new Set(['moto-1', 'moto-2']);

export default function MotoRoutesTab({
  customers,
  sellers,
  existingStops,
  userLocation,
  originLabel,
  toast,
}: MotoRoutesTabProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);
  const layersRef = useRef<any[]>([]);

  const realMotoUsers = useMemo<MotoUnit[]>(() => {
    return (sellers || [])
      .filter((s) => {
        const r = String(s.role || '').toLowerCase();
        return r.includes('moto') || r.includes('reparto') || r.includes('entreg') || r.includes('ruta');
      })
      .map((s) => ({
        id: `usr-moto-${s.id}`,
        name: s.full_name || s.email,
        driverEmail: s.email,
      }));
  }, [sellers]);

  const [units, setUnits] = useState<MotoUnit[]>([]);
  const [stops, setStops] = useState<MotoRouteStop[]>([]);
  const [selectedMotoId, setSelectedMotoId] = useState<string>('');
  const [focusedStopId, setFocusedStopId] = useState<string | null>(null);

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
  const [draftUrgent, setDraftUrgent] = useState(false);
  const [draftCoordsInput, setDraftCoordsInput] = useState('');
  const [draftCoords, setDraftCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [pickingOnMap, setPickingOnMap] = useState(false);

  // Cargar rutas de motociclistas desde Supabase system_config (sin motos fantasma)
  useEffect(() => {
    let active = true;
    const filterRealUnits = (rawUnits: MotoUnit[] | undefined, rawStops: MotoRouteStop[]) => {
      const cleaned = (Array.isArray(rawUnits) ? rawUnits : []).filter((u) => {
        if (!u?.id) return false;
        // Ignorar motos ficticias heredadas si no tienen conductor asignado ni paradas activas
        if (LEGACY_MOCK_UNIT_IDS.has(u.id) && !u.driverEmail) {
          const hasStops = rawStops.some((st) => st.motoId === u.id);
          return hasStops;
        }
        return true;
      });
      const byId = new Map<string, MotoUnit>();
      realMotoUsers.forEach((u) => byId.set(u.id, u));
      cleaned.forEach((u) => byId.set(u.id, u));
      return Array.from(byId.values());
    };

    const loadState = async () => {
      let currentStops: MotoRouteStop[] = [];
      try {
        const localRaw = localStorage.getItem(MOTO_ROUTES_CONFIG_KEY);
        if (localRaw && active) {
          const parsed = JSON.parse(localRaw) as MotoRoutesPersistedState;
          currentStops = Array.isArray(parsed?.stops) ? parsed.stops : [];
          const merged = filterRealUnits(parsed?.units, currentStops);
          setUnits(merged);
          setSelectedMotoId(merged[0]?.id || '');
          setStops(currentStops);
        }
      } catch {
        // Ignorar cache local corrupto
      }

      const { data } = await supabase
        .from('system_config')
        .select('value')
        .eq('key', MOTO_ROUTES_CONFIG_KEY)
        .maybeSingle();

      if (active && data?.value && typeof data.value === 'object') {
        const val = data.value as Partial<MotoRoutesPersistedState>;
        const remoteStops = Array.isArray(val.stops) ? val.stops : [];
        const merged = filterRealUnits(val.units, remoteStops);
        setUnits(merged);
        setSelectedMotoId((prev) => (merged.some((u) => u.id === prev) ? prev : merged[0]?.id || ''));
        setStops(remoteStops);
      } else if (active) {
        const merged = filterRealUnits([], currentStops);
        setUnits(merged);
        setSelectedMotoId((prev) => (merged.some((u) => u.id === prev) ? prev : merged[0]?.id || ''));
      }
    };
    loadState();
    return () => {
      active = false;
    };
  }, [realMotoUsers]);

  const persistState = async (nextUnits: MotoUnit[], nextStops: MotoRouteStop[]) => {
    setUnits(nextUnits);
    setStops(nextStops);
    const payload: MotoRoutesPersistedState = { units: nextUnits, stops: nextStops };
    try {
      localStorage.setItem(MOTO_ROUTES_CONFIG_KEY, JSON.stringify(payload));
    } catch {
      // Ignorar si almacenamiento local no disponible
    }
    const { error } = await supabase
      .from('system_config')
      .upsert({ key: MOTO_ROUTES_CONFIG_KEY, value: payload }, { onConflict: 'key' });
    if (error) {
      console.error('Error guardando rutas de motociclistas:', error);
    }
  };

  // Unidad activa (null si todavía no hay motociclista designado)
  const activeUnit = useMemo<MotoUnit | null>(
    () => units.find((u) => u.id === selectedMotoId) || units[0] || null,
    [units, selectedMotoId]
  );

  // Paradas del motociclista seleccionado ordenadas: Urgentes pendientes primero -> Normales pendientes -> Entregados
  const motoStops = useMemo(() => {
    const filtered = selectedMotoId === 'all' ? stops : stops.filter((s) => s.motoId === selectedMotoId);
    return [...filtered].sort((a, b) => {
      if (a.delivered !== b.delivered) return a.delivered ? 1 : -1;
      if (a.urgent !== b.urgent) return a.urgent ? -1 : 1;
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    });
  }, [stops, selectedMotoId]);

  const urgentPendingCount = useMemo(
    () => motoStops.filter((s) => s.urgent && !s.delivered).length,
    [motoStops]
  );
  const deliveredCount = useMemo(() => motoStops.filter((s) => s.delivered).length, [motoStops]);

  // Calcular distancia total del trayecto (Origen -> paradas en orden) y tiempo estimado
  const routeStats = useMemo(() => {
    let totalKm = 0;
    let completedKm = 0;
    let prev: { lat: number; lng: number } | null = userLocation
      ? { lat: userLocation.lat, lng: userLocation.lng }
      : null;

    motoStops.forEach((st) => {
      if (prev) {
        const leg = calculateDistanceKm(prev.lat, prev.lng, st.lat, st.lng);
        totalKm += leg;
        if (st.delivered) completedKm += leg;
      }
      prev = { lat: st.lat, lng: st.lng };
    });

    const estMinutes = Math.round((totalKm / 26) * 60 + motoStops.filter((s) => !s.delivered).length * 6);
    const progressPct = motoStops.length > 0 ? Math.round((deliveredCount / motoStops.length) * 100) : 0;

    return {
      totalKm: Number(totalKm.toFixed(1)),
      completedKm: Number(completedKm.toFixed(1)),
      estMinutes,
      progressPct,
    };
  }, [motoStops, userLocation, deliveredCount]);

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

  const handleSelectDirectoryClient = (c: { id: string; name: string; phone?: string; address?: string }) => {
    setDraftCustomerId(c.id);
    setDraftName(c.name);
    setDraftAddress(c.address || '');
    setDraftPhone(c.phone || '');
    setClientQuery(c.name);
    setShowClientDropdown(false);

    // Si ya tiene pin guardado en el mapa de vendedores, reutilizamos sus coordenadas automáticamente
    const knownPin = existingStops.find(
      (s) =>
        s.type !== 'BRANCH' &&
        (s.customerId === c.id || s.name.toLowerCase() === c.name.toLowerCase())
    );
    if (knownPin) {
      setDraftCoords({ lat: knownPin.lat, lng: knownPin.lng });
      setDraftCoordsInput(`${knownPin.lat.toFixed(6)}, ${knownPin.lng.toFixed(6)}`);
      if (mapInstanceRef.current) {
        mapInstanceRef.current.flyTo([knownPin.lat, knownPin.lng], 15, { duration: 0.6 });
      }
      toast({
        title: 'Ubicación encontrada en mapa 📍',
        description: `Se cargaron las coordenadas guardadas de ${c.name}.`,
      });
    } else {
      setDraftCoords(null);
      setDraftCoordsInput('');
      setPickingOnMap(true);
    }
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
      setPickingOnMap(true);
      return;
    }

    if (!units.length) {
      toast({
        variant: 'destructive',
        title: 'Sin motociclista asignado',
        description: 'Primero asigna un usuario con puesto Motociclista en Gerencia o agrega una unidad con conductor.',
      });
      setShowAddUnit(true);
      return;
    }

    const targetMotoId = selectedMotoId === 'all' || !selectedMotoId ? units[0].id : selectedMotoId;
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
      urgent: draftUrgent,
      delivered: false,
      createdAt: new Date().toISOString(),
    };

    const nextStops = [...stops, newStop];
    await persistState(units, nextStops);

    setClientQuery('');
    setDraftCustomerId(undefined);
    setDraftName('');
    setDraftAddress('');
    setDraftPhone('');
    setDraftNotes('');
    setDraftUrgent(false);
    setDraftCoords(null);
    setDraftCoordsInput('');
    setPickingOnMap(false);
    setFocusedStopId(newStop.id);

    toast({
      title: newStop.urgent ? '🚨 Entrega URGENTE asignada' : 'Cliente asignado a la moto ✓',
      description: `${newStop.customerName} fue agregado a la ruta de ${activeUnit?.name || 'Unidad asignada'}.`,
    });
  };

  const handleToggleUrgent = async (stopId: string) => {
    const nextStops = stops.map((s) => (s.id === stopId ? { ...s, urgent: !s.urgent } : s));
    await persistState(units, nextStops);
  };

  const handleToggleDelivered = async (stopId: string) => {
    const nextStops = stops.map((s) =>
      s.id === stopId
        ? { ...s, delivered: !s.delivered, deliveredAt: !s.delivered ? new Date().toISOString() : undefined }
        : s
    );
    await persistState(units, nextStops);
  };

  const handleDeleteStop = async (stopId: string) => {
    const nextStops = stops.filter((s) => s.id !== stopId);
    await persistState(units, nextStops);
    toast({ title: 'Parada removida', description: 'Se quitó el cliente de la ruta de motocicleta.' });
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
      plate: newUnitPlate.trim().toUpperCase() || undefined,
      phone: newUnitPhone.trim() || undefined,
    };
    const nextUnits = [...units, created];
    await persistState(nextUnits, stops);
    setSelectedMotoId(created.id);
    setNewUnitName('');
    setNewUnitPlate('');
    setNewUnitPhone('');
    setShowAddUnit(false);
    toast({ title: 'Motocicleta registrada', description: `Se agregó "${created.name}" a la flota.` });
  };

  const handleOpenFullGoogleRoute = () => {
    const pending = motoStops.filter((s) => !s.delivered);
    const targets = pending.length > 0 ? pending : motoStops;
    if (targets.length === 0) {
      toast({ variant: 'destructive', title: 'Sin paradas', description: 'Agrega clientes a esta moto primero.' });
      return;
    }
    const originParam = userLocation ? `&origin=${userLocation.lat},${userLocation.lng}` : '';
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
    const lines = [
      `*RUTA DE ENTREGAS — ${activeUnit?.name || 'Unidad asignada'}*`,
      `Recorrido estimado: ${routeStats.totalKm} km (${pending.length} parada(s) pendiente(s))`,
      '',
      ...pending.map((st, idx) => {
        const tag = st.urgent ? '🚨 *URGENTE* ' : '';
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

  // Centrar mapa cuando se selecciona una tarjeta
  useEffect(() => {
    if (!focusedStopId || !mapInstanceRef.current) return;
    const found = motoStops.find((s) => s.id === focusedStopId);
    if (found) {
      mapInstanceRef.current.flyTo([found.lat, found.lng], 15, { duration: 0.65 });
    }
  }, [focusedStopId, motoStops]);

  // Renderizado del Mapa de Recorrido en Líneas Rojas con Leaflet
  useEffect(() => {
    if (typeof window === 'undefined' || !mapContainerRef.current) return;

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

      const L = (window as any).L;
      if (!L) return;

      if (!mapInstanceRef.current && mapContainerRef.current) {
        const center: [number, number] = userLocation
          ? [userLocation.lat, userLocation.lng]
          : motoStops[0]
          ? [motoStops[0].lat, motoStops[0].lng]
          : [13.6929, -89.2182];

        const map = L.map(mapContainerRef.current, {
          center,
          zoom: 13,
          zoomControl: true,
        });

        // Mapa limpio de alto contraste para destacar los trazos rojos de recorrido
        L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
          maxZoom: 19,
          attribution: '© OpenStreetMap © CARTO | NexWay ERP Recorrido',
        }).addTo(map);

        mapInstanceRef.current = map;
      }

      const map = mapInstanceRef.current;
      if (!map) return;

      map.off('click');
      map.on('click', (e: any) => {
        if (pickingOnMap) {
          setDraftCoords({ lat: e.latlng.lat, lng: e.latlng.lng });
          setDraftCoordsInput(`${e.latlng.lat.toFixed(6)}, ${e.latlng.lng.toFixed(6)}`);
          setPickingOnMap(false);
        }
      });

      // Limpiar capas anteriores
      layersRef.current.forEach((layer) => layer.remove());
      layersRef.current = [];

      const boundsPoints: [number, number][] = [];

      // 1. Pin de Origen / Base de Salida
      if (userLocation) {
        const originIcon = L.divIcon({
          className: 'moto-origin-marker',
          html: `<div style="background:#059669;width:32px;height:32px;border-radius:50%;border:3px solid white;box-shadow:0 4px 12px rgba(0,0,0,0.45);display:flex;align-items:center;justify-content:center;font-size:15px;">🏪</div>`,
          iconSize: [32, 32],
          iconAnchor: [16, 16],
        });
        const m = L.marker([userLocation.lat, userLocation.lng], { icon: originIcon })
          .addTo(map)
          .bindTooltip(`Base de Salida: ${originLabel || 'Sucursal / GPS'}`, { direction: 'top', offset: [0, -14] });
        layersRef.current.push(m);
        boundsPoints.push([userLocation.lat, userLocation.lng]);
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
          .bindTooltip(draftName ? `Nuevo punto: ${draftName}` : 'Nuevo punto seleccionado', { direction: 'top' });
        layersRef.current.push(dm);
      }

      // 3. Agrupar paradas por motocicleta para dibujar trazados de recorrido en líneas rojas
      const groupedByMoto: Record<string, MotoRouteStop[]> = {};
      motoStops.forEach((st) => {
        if (!groupedByMoto[st.motoId]) groupedByMoto[st.motoId] = [];
        groupedByMoto[st.motoId].push(st);
      });

      const redPalette = ['#ef4444', '#dc2626', '#f43f5e', '#b91c1c'];

      Object.entries(groupedByMoto).forEach(([motoId, list], groupIdx) => {
        const lineColor = redPalette[groupIdx % redPalette.length];
        const completedTrack: [number, number][] = [];
        const pendingTrack: [number, number][] = [];

        if (userLocation) {
          completedTrack.push([userLocation.lat, userLocation.lng]);
          pendingTrack.push([userLocation.lat, userLocation.lng]);
        }

        const deliveredList = list.filter((s) => s.delivered);
        const pendingList = list.filter((s) => !s.delivered);

        deliveredList.forEach((s) => {
          completedTrack.push([s.lat, s.lng]);
          boundsPoints.push([s.lat, s.lng]);
        });

        // El tramo pendiente continúa desde el último punto entregado (o desde origen)
        if (deliveredList.length > 0) {
          const lastDone = deliveredList[deliveredList.length - 1];
          pendingTrack.length = 0;
          pendingTrack.push([lastDone.lat, lastDone.lng]);
        }

        pendingList.forEach((s) => {
          pendingTrack.push([s.lat, s.lng]);
          boundsPoints.push([s.lat, s.lng]);
        });

        // Trazo sólido rojo brillante + aura para el recorrido ya completado
        if (completedTrack.length >= 2) {
          const glow = L.polyline(completedTrack, {
            color: '#ef4444',
            weight: 11,
            opacity: 0.22,
            lineCap: 'round',
            lineJoin: 'round',
          }).addTo(map);
          const solid = L.polyline(completedTrack, {
            color: lineColor,
            weight: 5,
            opacity: 0.95,
            lineCap: 'round',
            lineJoin: 'round',
          }).addTo(map);
          layersRef.current.push(glow, solid);
        }

        // Trazo rojo vibrante para la ruta asignada pendiente
        if (pendingTrack.length >= 2) {
          const glowPending = L.polyline(pendingTrack, {
            color: '#f87171',
            weight: 9,
            opacity: 0.18,
            lineCap: 'round',
            lineJoin: 'round',
          }).addTo(map);
          const plannedLine = L.polyline(pendingTrack, {
            color: lineColor,
            weight: 4,
            opacity: 0.9,
            dashArray: '10, 7',
            lineCap: 'round',
            lineJoin: 'round',
          }).addTo(map);
          layersRef.current.push(glowPending, plannedLine);
        }

        // 4. Dibujar marcadores numerados, entregados y alertas de URGENCIA
        list.forEach((st, idx) => {
          let html = '';
          if (st.delivered) {
            html = `<div style="background:#10b981;width:30px;height:30px;border-radius:50%;border:3px solid white;box-shadow:0 4px 10px rgba(0,0,0,0.4);display:flex;align-items:center;justify-content:center;color:white;font-weight:900;font-size:13px;">✓</div>`;
          } else if (st.urgent) {
            html = `<div style="position:relative;width:36px;height:36px;display:flex;align-items:center;justify-content:center;">
                      <span style="position:absolute;width:44px;height:44px;border-radius:50%;background:rgba(239,68,68,0.45);animation:ping 1.2s cubic-bezier(0,0,0.2,1) infinite;"></span>
                      <span style="position:relative;background:#dc2626;width:34px;height:34px;border-radius:50%;border:3px solid #fef08a;box-shadow:0 4px 14px rgba(220,38,38,0.75);display:flex;align-items:center;justify-content:center;color:white;font-weight:900;font-size:14px;">🚨</span>
                    </div>`;
          } else {
            html = `<div style="background:#dc2626;width:30px;height:30px;border-radius:50%;border:3px solid white;box-shadow:0 4px 10px rgba(220,38,38,0.5);display:flex;align-items:center;justify-content:center;color:white;font-weight:900;font-size:11px;font-family:sans-serif;">${idx + 1}</div>`;
          }

          const icon = L.divIcon({
            className: 'moto-stop-marker',
            html,
            iconSize: st.urgent && !st.delivered ? [36, 36] : [30, 30],
            iconAnchor: st.urgent && !st.delivered ? [18, 18] : [15, 15],
          });

          const unitName = units.find((u) => u.id === st.motoId)?.name || 'Moto';
          const badgeTxt = st.urgent && !st.delivered ? '🚨 URGENTE · ' : st.delivered ? '✓ ENTREGADO · ' : '';
          const marker = L.marker([st.lat, st.lng], { icon })
            .addTo(map)
            .bindTooltip(`${badgeTxt}${idx + 1}. ${st.customerName} (${unitName})`, {
              direction: 'top',
              offset: [0, -16],
            });

          marker.on('click', () => setFocusedStopId(st.id));
          layersRef.current.push(marker);
        });
      });

      // Ajustar vista si hay puntos y no estamos en modo captura manual
      if (boundsPoints.length >= 2 && !pickingOnMap && !focusedStopId) {
        try {
          map.fitBounds(boundsPoints, { padding: [45, 45], maxZoom: 15 });
        } catch {
          // Ignorar bounds inválidos
        }
      }
    };

    renderMap();
  }, [motoStops, units, userLocation, originLabel, pickingOnMap, draftCoords, draftName, focusedStopId]);

  return (
    <div className="space-y-4">
      {/* Barra Superior de Flota de Motocicletas + Resumen Visual de Recorrido */}
      <div className="bg-card border border-border rounded-2xl p-4 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="p-2 rounded-xl bg-red-500/15 text-red-600 dark:text-red-400">
              <Bike size={18} />
            </div>
            <div>
              <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground block">
                Monitoreo y Planificación de Rutas (Sin rastreo GPS en vivo)
              </span>
              <div className="flex flex-wrap items-center gap-2 mt-0.5">
                {units.length === 0 ? (
                  <span className="text-xs font-semibold text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/30 px-3 py-1.5 rounded-xl">
                    Sin motociclista designado — crea un usuario con puesto Motociclista o agrega una unidad
                  </span>
                ) : (
                  <Select value={selectedMotoId || 'all'} onValueChange={setSelectedMotoId}>
                    <SelectTrigger className="w-60 h-9 text-xs font-bold rounded-xl">
                      <SelectValue placeholder="Seleccionar unidad..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all" className="text-xs font-bold">
                        Todas las Unidades ({units.length})
                      </SelectItem>
                      {units.map((u) => (
                        <SelectItem key={u.id} value={u.id} className="text-xs font-semibold">
                          🏍️ {u.name} {u.plate ? `(${u.plate})` : ''}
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
                  <Plus size={13} /> Asignar Moto
                </Button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              onClick={handleShareRouteWhatsApp}
              className="h-9 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
            >
              <MessageSquare size={13} /> Enviar Ruta al Motorista
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleOpenFullGoogleRoute}
              className="h-9 rounded-xl text-xs font-bold bg-red-600 hover:bg-red-700 text-white gap-1.5"
            >
              <Navigation size={13} /> Abrir Recorrido GPS
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleResetMotoDay}
              className="h-9 rounded-xl text-xs font-bold gap-1"
              title="Reiniciar entregas del día"
            >
              <RotateCcw size={13} /> Reiniciar
            </Button>
          </div>
        </div>

        {/* Formulario inline rápido para agregar nueva motocicleta */}
        {showAddUnit && (
          <div className="p-3 rounded-xl bg-muted/40 border border-border flex flex-wrap items-center gap-2">
            <Input
              placeholder="Nombre motorista o unidad (Ej. Carlos · Moto 3)"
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
              Guardar Moto
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setShowAddUnit(false)} className="h-8 text-xs">
              Cancelar
            </Button>
          </div>
        )}

        {/* Métricas de Recorrido Visual */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3 rounded-xl bg-red-50/70 dark:bg-red-950/25 border border-red-200/70 dark:border-red-900/50">
            <span className="text-[10px] font-black uppercase text-red-600 dark:text-red-400 flex items-center gap-1">
              <Route size={12} /> Distancia Total Trazo
            </span>
            <p className="text-xl font-black text-foreground mt-0.5">{routeStats.totalKm} km</p>
            <p className="text-[10px] text-muted-foreground">Recorrido completado: {routeStats.completedKm} km</p>
          </div>

          <div className="p-3 rounded-xl bg-muted/40 border border-border">
            <span className="text-[10px] font-black uppercase text-muted-foreground flex items-center gap-1">
              <CheckCircle2 size={12} className="text-emerald-500" /> Entregas de Hoy
            </span>
            <p className="text-xl font-black text-foreground mt-0.5">
              {deliveredCount} <span className="text-xs font-bold text-muted-foreground">/ {motoStops.length}</span>
            </p>
            <div className="h-1.5 w-full rounded-full bg-muted mt-1.5 overflow-hidden">
              <div className="h-full bg-red-600 transition-all" style={{ width: `${routeStats.progressPct}%` }} />
            </div>
          </div>

          <div className="p-3 rounded-xl bg-muted/40 border border-border">
            <span className="text-[10px] font-black uppercase text-muted-foreground flex items-center gap-1">
              <Clock size={12} className="text-sky-500" /> Tiempo Estimado
            </span>
            <p className="text-xl font-black text-foreground mt-0.5">{routeStats.estMinutes} min</p>
            <p className="text-[10px] text-muted-foreground">Ritmo urbano promedio en moto</p>
          </div>

          <div
            className={`p-3 rounded-xl border ${
              urgentPendingCount > 0
                ? 'bg-red-600 text-white border-red-600 shadow-md shadow-red-600/20'
                : 'bg-muted/40 border-border text-foreground'
            }`}
          >
            <span className={`text-[10px] font-black uppercase flex items-center gap-1 ${urgentPendingCount > 0 ? 'text-yellow-200' : 'text-muted-foreground'}`}>
              <AlertTriangle size={12} /> Entregas Urgentes
            </span>
            <p className="text-xl font-black mt-0.5">{urgentPendingCount}</p>
            <p className={`text-[10px] ${urgentPendingCount > 0 ? 'text-white/90' : 'text-muted-foreground'}`}>
              {urgentPendingCount > 0 ? 'Atención prioritaria inmediata' : 'Sin urgencias pendientes'}
            </p>
          </div>
        </div>
      </div>

      {/* Alerta destacada si existen urgencias activas */}
      {urgentPendingCount > 0 && (
        <div className="p-3.5 rounded-2xl bg-red-600/10 border-2 border-red-500/60 flex flex-wrap items-center justify-between gap-2 animate-in fade-in">
          <div className="flex items-center gap-2.5 text-red-700 dark:text-red-300">
            <span className="text-lg">🚨</span>
            <div>
              <p className="text-xs font-black uppercase">
                Atención: {urgentPendingCount} entrega(s) marcada(s) como URGENTE
              </p>
              <p className="text-[11px] opacity-90">
                Aparecen al principio del listado y resaltadas con baliza roja pulsante en el mapa de recorrido.
              </p>
            </div>
          </div>
          <Badge className="bg-red-600 text-white font-black text-[10px] px-2.5">PRIORIDAD MÁXIMA</Badge>
        </div>
      )}

      {/* Cuerpo Principal: Panel Izquierdo (Asignar + Lista de Clientes) + Mapa de Recorrido en Líneas Rojas */}
      <div className="flex flex-col lg:flex-row gap-4 lg:h-[680px]">
        {/* Panel Izquierdo */}
        <div className="w-full lg:w-[38%] flex flex-col gap-3 lg:h-full">
          {/* Caja compacta para asignar cliente del directorio a la moto */}
          <div className="bg-card border border-border rounded-2xl p-3.5 shadow-sm space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-black uppercase tracking-wider text-foreground flex items-center gap-1.5">
                <Plus size={14} className="text-red-600" /> Asignar Cliente a {selectedMotoId === 'all' ? (activeUnit?.name || 'Unidad') : (activeUnit?.name || 'Unidad')}
              </h4>
              <button
                type="button"
                onClick={() => setPickingOnMap((v) => !v)}
                className={`text-[10px] font-black px-2 py-1 rounded-lg border transition-all ${
                  pickingOnMap
                    ? 'bg-amber-500 text-slate-950 border-amber-500'
                    : 'bg-muted text-foreground border-border hover:border-red-500'
                }`}
              >
                {pickingOnMap ? '📍 Toca el mapa...' : '📍 Elegir en Mapa'}
              </button>
            </div>

            {/* Buscador del directorio */}
            <div className="relative">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Buscar cliente en el directorio..."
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
                    const hasSavedPin = existingStops.some(
                      (s) => s.type !== 'BRANCH' && (s.customerId === c.id || s.name.toLowerCase() === c.name.toLowerCase())
                    );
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
                placeholder="Nota (Ej. Entregar factura)"
                value={draftNotes}
                onChange={(e) => setDraftNotes(e.target.value)}
                className="h-8 text-[11px] rounded-xl"
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-0.5">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <Switch checked={draftUrgent} onCheckedChange={setDraftUrgent} />
                <span className={`text-[11px] font-black ${draftUrgent ? 'text-red-600 dark:text-red-400' : 'text-muted-foreground'}`}>
                  🚨 Marcar como Urgencia
                </span>
              </label>

              <Button
                type="button"
                size="sm"
                onClick={handleAddStop}
                disabled={!draftName.trim()}
                className={`h-8 px-3 rounded-xl text-xs font-bold text-white gap-1 ${
                  draftUrgent ? 'bg-red-600 hover:bg-red-700' : 'bg-slate-900 hover:bg-slate-800 dark:bg-red-600 dark:hover:bg-red-700'
                }`}
              >
                <Check size={13} /> Agregar
              </Button>
            </div>
          </div>

          {/* Lista "Estos son tus clientes asignados" */}
          <div className="bg-card border border-border rounded-2xl p-3.5 shadow-sm flex-1 flex flex-col min-h-[260px] overflow-hidden">
            <div className="flex items-center justify-between border-b border-border pb-2 mb-2.5">
              <h4 className="text-xs font-black uppercase tracking-wider text-foreground">
                Tus Clientes Asignados ({motoStops.length})
              </h4>
              <span className="text-[10px] font-bold text-red-600 dark:text-red-400">
                Línea Roja = Recorrido
              </span>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {motoStops.length === 0 ? (
                <div className="text-center py-10 text-xs text-muted-foreground space-y-1">
                  <Bike size={24} className="mx-auto text-muted-foreground/50" />
                  <p className="font-bold">Sin clientes asignados aún</p>
                  <p className="text-[11px]">
                    Busca un cliente arriba, toca el mapa y arma la ruta en línea roja del motociclista.
                  </p>
                </div>
              ) : (
                motoStops.map((st, idx) => {
                  const unitLabel = units.find((u) => u.id === st.motoId)?.name;
                  const originParam = userLocation ? `&origin=${userLocation.lat},${userLocation.lng}` : '';
                  const distKm = userLocation
                    ? calculateDistanceKm(userLocation.lat, userLocation.lng, st.lat, st.lng)
                    : null;

                  return (
                    <div
                      key={st.id}
                      onClick={() => setFocusedStopId(st.id)}
                      className={`p-3 rounded-xl border transition-all cursor-pointer space-y-2 ${
                        st.delivered
                          ? 'bg-emerald-500/10 border-emerald-500/40'
                          : st.urgent
                          ? 'bg-red-500/10 border-2 border-red-500 shadow-sm'
                          : focusedStopId === st.id
                          ? 'bg-red-500/5 border-red-400'
                          : 'bg-muted/30 border-border hover:border-red-400/60'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-6 h-6 rounded-full text-[11px] font-black flex items-center justify-center shrink-0 text-white ${
                              st.delivered ? 'bg-emerald-600' : 'bg-red-600'
                            }`}
                          >
                            {st.delivered ? '✓' : st.urgent ? '🚨' : idx + 1}
                          </span>
                          <div className="min-w-0">
                            <p
                              className={`text-xs font-black truncate ${
                                st.delivered ? 'line-through text-emerald-700 dark:text-emerald-300' : 'text-foreground'
                              }`}
                            >
                              {st.customerName}
                            </p>
                            {selectedMotoId === 'all' && unitLabel && (
                              <span className="text-[10px] font-bold text-red-600 dark:text-red-400">
                                🏍️ {unitLabel}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                          {!st.delivered && (
                            <button
                              type="button"
                              onClick={() => handleToggleUrgent(st.id)}
                              className={`text-[9px] font-black px-2 py-0.5 rounded-full border transition-colors ${
                                st.urgent
                                  ? 'bg-red-600 text-white border-red-600'
                                  : 'bg-background text-muted-foreground border-border hover:border-red-500 hover:text-red-600'
                              }`}
                            >
                              {st.urgent ? '🚨 URGENTE' : 'Urgencia'}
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

                      <div className="pl-8 text-[10px] text-muted-foreground space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate">📍 {st.address}</span>
                          {distKm !== null && (
                            <span className="font-mono font-black text-red-600 dark:text-red-400 shrink-0">
                              {distKm < 1 ? `${Math.round(distKm * 1000)} m` : `${distKm.toFixed(1)} km`}
                            </span>
                          )}
                        </div>
                        {st.notes && <p className="italic text-foreground/85">“{st.notes}”</p>}
                        {st.delivered && st.deliveredAt && (
                          <p className="text-emerald-600 dark:text-emerald-400 font-bold">
                            Completado a las {new Date(st.deliveredAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </p>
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

        {/* Panel Derecho: Mapa de Recorrido Visual en Líneas Rojas */}
        <div className="w-full lg:w-[62%] h-[440px] lg:h-full rounded-2xl overflow-hidden border border-border shadow-sm relative bg-slate-950">
          {pickingOnMap && (
            <div className="absolute top-3 left-14 right-3 z-20 bg-amber-500 text-slate-950 px-3 py-2 rounded-xl text-xs font-black shadow-lg flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <MapPin size={14} /> Toca el mapa donde se ubica {draftName || 'el cliente'}
              </span>
              <button type="button" onClick={() => setPickingOnMap(false)} className="underline text-[11px]">
                Cancelar
              </button>
            </div>
          )}

          {/* Leyenda visual compacta del mapa de recorrido */}
          <div className="absolute bottom-3 left-3 z-20 bg-slate-900/90 backdrop-blur-md text-white px-3 py-2 rounded-xl border border-white/10 shadow-lg flex flex-wrap items-center gap-3 text-[10px] font-bold">
            <span className="flex items-center gap-1.5">
              <span className="w-4 h-1 rounded-full bg-red-500 inline-block" /> Recorrido completado
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-4 h-0.5 border-t-2 border-dashed border-red-400 inline-block" /> Ruta pendiente
            </span>
            <span className="flex items-center gap-1">🚨 Urgencia</span>
            <span className="flex items-center gap-1">✅ Entregado</span>
          </div>

          <div ref={mapContainerRef} className="w-full h-full z-10 min-h-[420px]" />
        </div>
      </div>
    </div>
  );
}
