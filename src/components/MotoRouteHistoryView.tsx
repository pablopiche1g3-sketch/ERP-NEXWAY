'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bike,
  Calendar,
  CheckCircle2,
  Clock,
  DollarSign,
  Fuel,
  History,
  Loader2,
  Map as MapIcon,
  Receipt,
  Route,
  Search,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  fetchRoadRoute,
  type MotoRouteHistoryEntry,
  type MotoUnit,
} from '@/lib/moto-dispatch';

interface MotoRouteHistoryViewProps {
  history: MotoRouteHistoryEntry[];
  units: MotoUnit[];
  onDeleteEntry: (entryId: string) => void;
}

export default function MotoRouteHistoryView({
  history,
  units,
  onDeleteEntry,
}: MotoRouteHistoryViewProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);
  const layersRef = useRef<any[]>([]);

  const [filterMotoId, setFilterMotoId] = useState<string>('all');
  const [rangeDays, setRangeDays] = useState<'7' | '30' | 'all'>('30');
  const [query, setQuery] = useState<string>('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobilePane, setMobilePane] = useState<'lista' | 'mapa'>('lista');
  const [loadingMap, setLoadingMap] = useState(false);

  const filteredHistory = useMemo(() => {
    const now = Date.now();
    const maxAgeMs =
      rangeDays === '7'
        ? 7 * 24 * 60 * 60 * 1000
        : rangeDays === '30'
        ? 30 * 24 * 60 * 60 * 1000
        : Infinity;
    const q = query.trim().toLowerCase();

    return (history || []).filter((entry) => {
      if (filterMotoId !== 'all' && entry.motoId !== filterMotoId) return false;
      const ts = new Date(entry.closedAt || entry.dateStr).getTime();
      if (Number.isFinite(ts) && now - ts > maxAgeMs) return false;

      if (!q) return true;
      const hitHeader =
        entry.dateStr.toLowerCase().includes(q) ||
        entry.motoName.toLowerCase().includes(q) ||
        (entry.motoPlate || '').toLowerCase().includes(q);
      if (hitHeader) return true;

      return (entry.stops || []).some(
        (s) =>
          s.customerName.toLowerCase().includes(q) ||
          (s.invoiceCorrelative || '').toLowerCase().includes(q) ||
          (s.receivedBy || '').toLowerCase().includes(q) ||
          (s.address || '').toLowerCase().includes(q)
      );
    });
  }, [history, filterMotoId, rangeDays, query]);

  const selectedEntry = useMemo<MotoRouteHistoryEntry | null>(() => {
    if (filteredHistory.length === 0) return null;
    return filteredHistory.find((e) => e.id === selectedId) || filteredHistory[0];
  }, [filteredHistory, selectedId]);

  // KPIs acumulados del período filtrado (base para gasolina, cumplimiento y entregas)
  const kpis = useMemo(() => {
    let totalDelivered = 0;
    let totalStops = 0;
    let totalKm = 0;
    let totalAmount = 0;
    const avgSamples: number[] = [];

    filteredHistory.forEach((e) => {
      totalDelivered += Number(e.deliveredStops || 0);
      totalStops += Number(e.totalStops || 0);
      totalKm += Number(e.estimatedKm || 0);
      totalAmount += Number(e.totalInvoiceAmount || 0);
      if (typeof e.avgDeliveryMinutes === 'number' && e.avgDeliveryMinutes > 0) {
        avgSamples.push(e.avgDeliveryMinutes);
      }
    });

    const pct = totalStops > 0 ? Math.round((totalDelivered / totalStops) * 100) : 0;
    const avgMin =
      avgSamples.length > 0
        ? Math.round(avgSamples.reduce((a, b) => a + b, 0) / avgSamples.length)
        : null;

    return {
      jornadas: filteredHistory.length,
      totalDelivered,
      totalStops,
      pct,
      totalKm: Number(totalKm.toFixed(1)),
      totalAmount: Number(totalAmount.toFixed(2)),
      avgMin,
    };
  }, [filteredHistory]);

  // Asegurar redimensionado al cambiar de vista en móvil
  useEffect(() => {
    if (mobilePane === 'mapa' && mapInstanceRef.current) {
      setTimeout(() => {
        try {
          mapInstanceRef.current?.invalidateSize();
        } catch {}
      }, 120);
    }
  }, [mobilePane]);

  // Reproducir el recorrido histórico de la jornada seleccionada sobre calles reales
  useEffect(() => {
    if (typeof window === 'undefined' || !mapContainerRef.current) return;
    let cancelled = false;

    const renderHistoryMap = async () => {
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
        const defaultCenter: [number, number] = selectedEntry?.originCoords
          ? [selectedEntry.originCoords.lat, selectedEntry.originCoords.lng]
          : selectedEntry?.stops?.[0]
          ? [selectedEntry.stops[0].lat, selectedEntry.stops[0].lng]
          : [13.6929, -89.2182];

        const map = L.map(mapContainerRef.current, {
          center: defaultCenter,
          zoom: 13,
          zoomControl: true,
        });

        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          subdomains: ['a', 'b', 'c'],
          attribution: '© OpenStreetMap | Historial NexWay ERP',
        }).addTo(map);

        mapInstanceRef.current = map;
      }

      const map = mapInstanceRef.current;
      if (!map) return;

      layersRef.current.forEach((layer) => layer.remove());
      layersRef.current = [];

      if (!selectedEntry) return;

      const boundsPoints: [number, number][] = [];
      const waypoints: Array<{ lat: number; lng: number }> = [];

      if (selectedEntry.originCoords) {
        const { lat, lng } = selectedEntry.originCoords;
        const originIcon = L.divIcon({
          className: 'hist-origin-marker',
          html: `<div style="background:#059669;width:34px;height:34px;border-radius:50%;border:3px solid white;box-shadow:0 4px 12px rgba(0,0,0,0.45);display:flex;align-items:center;justify-content:center;font-size:15px;">🏪</div>`,
          iconSize: [34, 34],
          iconAnchor: [17, 17],
        });
        const om = L.marker([lat, lng], { icon: originIcon })
          .addTo(map)
          .bindTooltip(`🏪 Salida: ${selectedEntry.originLabel}`, { direction: 'top', offset: [0, -14] });
        layersRef.current.push(om);
        boundsPoints.push([lat, lng]);
        waypoints.push({ lat, lng });
      }

      const stopsList = selectedEntry.stops || [];
      stopsList.forEach((st, idx) => {
        const bg = st.delivered ? '#10b981' : '#64748b';
        const icon = L.divIcon({
          className: 'hist-stop-marker',
          html: `<div style="background:${bg};width:30px;height:30px;border-radius:50%;border:3px solid white;box-shadow:0 3px 10px rgba(0,0,0,0.4);display:flex;align-items:center;justify-content:center;color:white;font-weight:900;font-size:11px;font-family:sans-serif;">${st.delivered ? idx + 1 : '×'}</div>`,
          iconSize: [30, 30],
          iconAnchor: [15, 15],
        });

        const timeTxt = st.deliveredAt
          ? ` · ${new Date(st.deliveredAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
          : ' · No entregado';
        const invTxt = st.invoiceCorrelative ? ` (${st.invoiceCorrelative})` : '';
        const recTxt = st.receivedBy ? ` · Recibió: ${st.receivedBy}` : '';
        const m = L.marker([st.lat, st.lng], { icon })
          .addTo(map)
          .bindTooltip(`${idx + 1}. ${st.customerName}${invTxt}${timeTxt}${recTxt}`, {
            direction: 'top',
            offset: [0, -14],
          });
        layersRef.current.push(m);
        boundsPoints.push([st.lat, st.lng]);
        waypoints.push({ lat: st.lat, lng: st.lng });
      });

      if (boundsPoints.length >= 2) {
        try {
          map.fitBounds(boundsPoints, { padding: [45, 45], maxZoom: 15 });
        } catch {}
      } else if (boundsPoints.length === 1) {
        map.setView(boundsPoints[0], 15);
      }

      if (waypoints.length >= 2) {
        setLoadingMap(true);
        const road = await fetchRoadRoute(waypoints);
        if (cancelled) return;
        setLoadingMap(false);

        if (road && road.legs.length > 0) {
          road.legs.forEach((leg, legIdx) => {
            const target = selectedEntry.originCoords ? stopsList[legIdx] : stopsList[legIdx + 1];
            if (!leg.coordinates || leg.coordinates.length < 2) return;
            const delivered = target ? target.delivered : true;
            const color = delivered ? '#10b981' : '#94a3b8';

            const glow = L.polyline(leg.coordinates, {
              color,
              weight: 9,
              opacity: 0.2,
              lineCap: 'round',
              lineJoin: 'round',
            }).addTo(map);
            const line = L.polyline(leg.coordinates, {
              color,
              weight: 4.5,
              opacity: 0.92,
              dashArray: delivered ? undefined : '7, 7',
              lineCap: 'round',
              lineJoin: 'round',
            })
              .addTo(map)
              .bindTooltip(
                `${target ? target.customerName : 'Tramo'}: ${leg.distanceKm} km (~${leg.durationMin} min por calle)`,
                { sticky: true }
              );
            layersRef.current.push(glow, line);
          });
        }
      }
    };

    renderHistoryMap();
    return () => {
      cancelled = true;
    };
  }, [selectedEntry]);

  const unitOptions = useMemo(() => {
    const map = new Map<string, string>();
    units.forEach((u) => map.set(u.id, u.name));
    history.forEach((h) => {
      if (!map.has(h.motoId)) map.set(h.motoId, h.motoName);
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [units, history]);

  return (
    <div className="space-y-4">
      {/* Filtros + KPIs acumulados del Historial sin GPS */}
      <div className="bg-card border border-border rounded-2xl p-4 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <History size={18} />
            </div>
            <div>
              <h3 className="text-xs font-black uppercase tracking-wider text-foreground">
                Bitácora e Historial de Recorridos (Basado en Facturas)
              </h3>
              <p className="text-[11px] text-muted-foreground">
                Consulta dónde fueron tus motociclistas por fecha, facturas entregadas, tiempos y km sugeridos para control de combustible.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select value={filterMotoId} onValueChange={setFilterMotoId}>
              <SelectTrigger className="w-48 h-9 text-xs font-bold rounded-xl">
                <SelectValue placeholder="Todas las motos" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="text-xs font-bold">
                  Todas las Motos
                </SelectItem>
                {unitOptions.map((u) => (
                  <SelectItem key={u.id} value={u.id} className="text-xs">
                    🏍️ {u.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <div className="flex items-center bg-muted/50 border border-border rounded-xl p-0.5">
              {(
                [
                  { id: '7', label: '7 días' },
                  { id: '30', label: '30 días' },
                  { id: 'all', label: 'Todo' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRangeDays(opt.id)}
                  className={`px-2.5 h-8 rounded-lg text-[11px] font-bold transition-colors ${
                    rangeDays === opt.id
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="relative w-52">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Buscar cliente, factura..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="h-9 pl-8 text-xs rounded-xl"
              />
            </div>
          </div>
        </div>

        {/* 4 KPIs ejecutivos */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3 rounded-xl bg-muted/40 border border-border">
            <span className="text-[10px] font-black uppercase text-muted-foreground flex items-center gap-1">
              <Calendar size={12} className="text-indigo-500" /> Jornadas Archivadas
            </span>
            <p className="text-xl font-black text-foreground mt-0.5">{kpis.jornadas}</p>
            <p className="text-[10px] text-muted-foreground">
              {kpis.avgMin ? `Promedio ${kpis.avgMin} min/entrega` : 'Historial por cierre diario'}
            </p>
          </div>

          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
            <span className="text-[10px] font-black uppercase text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
              <CheckCircle2 size={12} /> Entregas Completadas
            </span>
            <p className="text-xl font-black text-foreground mt-0.5">
              {kpis.totalDelivered}{' '}
              <span className="text-xs font-bold text-muted-foreground">/ {kpis.totalStops} ({kpis.pct}%)</span>
            </p>
            <p className="text-[10px] text-muted-foreground">Cumplimiento de facturas asignadas</p>
          </div>

          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30">
            <span className="text-[10px] font-black uppercase text-amber-700 dark:text-amber-400 flex items-center gap-1">
              <Fuel size={12} /> Km Estimados (Gasolina)
            </span>
            <p className="text-xl font-black text-foreground mt-0.5">{kpis.totalKm} km</p>
            <p className="text-[10px] text-muted-foreground">Referencia vial acumulada</p>
          </div>

          <div className="p-3 rounded-xl bg-muted/40 border border-border">
            <span className="text-[10px] font-black uppercase text-muted-foreground flex items-center gap-1">
              <DollarSign size={12} className="text-emerald-500" /> Monto Despachado
            </span>
            <p className="text-xl font-black font-mono text-foreground mt-0.5">
              ${kpis.totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
            <p className="text-[10px] text-muted-foreground">Valor en facturas enviadas por moto</p>
          </div>
        </div>
      </div>

      {filteredHistory.length === 0 ? (
        <div className="bg-card border border-dashed border-border rounded-2xl p-10 text-center space-y-2">
          <History size={28} className="mx-auto text-muted-foreground/50" />
          <p className="text-sm font-black text-foreground">Sin jornadas archivadas todavía</p>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            Al terminar las entregas del día en <strong>Ruta Activa de Hoy</strong>, presiona{' '}
            <strong>“Cerrar Jornada”</strong> para guardar el recorrido en esta bitácora y poder consultarlo en el mapa cuando quieras.
          </p>
        </div>
      ) : (
        <>
          {/* Switch móvil */}
          <div className="grid grid-cols-2 gap-2 lg:hidden">
            <Button
              type="button"
              size="sm"
              variant={mobilePane === 'lista' ? 'default' : 'outline'}
              onClick={() => setMobilePane('lista')}
              className={`h-10 rounded-xl text-xs font-black gap-1.5 ${
                mobilePane === 'lista' ? 'bg-indigo-600 text-white' : ''
              }`}
            >
              <History size={14} /> Jornadas ({filteredHistory.length})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={mobilePane === 'mapa' ? 'default' : 'outline'}
              onClick={() => setMobilePane('mapa')}
              className={`h-10 rounded-xl text-xs font-black gap-1.5 ${
                mobilePane === 'mapa' ? 'bg-emerald-600 text-white' : ''
              }`}
            >
              <MapIcon size={14} /> Ver Recorrido en Mapa
            </Button>
          </div>

          <div className="flex flex-col lg:flex-row gap-4 lg:h-[640px]">
            {/* Columna Izquierda: Lista de Jornadas + Detalle de Facturas */}
            <div
              className={`w-full lg:w-[44%] flex-col gap-3 lg:h-full ${
                mobilePane === 'lista' ? 'flex' : 'hidden lg:flex'
              }`}
            >
              <div className="bg-card border border-border rounded-2xl p-3.5 shadow-sm flex-1 flex flex-col overflow-hidden">
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-border">
                  <span className="text-xs font-black uppercase text-foreground">
                    Jornadas Guardadas ({filteredHistory.length})
                  </span>
                  <span className="text-[10px] text-muted-foreground">Toca una para revivir su mapa</span>
                </div>

                <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
                  {filteredHistory.map((entry) => {
                    const isSelected = selectedEntry?.id === entry.id;
                    return (
                      <div
                        key={entry.id}
                        onClick={() => setSelectedId(entry.id)}
                        className={`p-3 rounded-xl border transition-all cursor-pointer space-y-2 ${
                          isSelected
                            ? 'bg-emerald-500/10 border-emerald-500/60 shadow-sm'
                            : 'bg-muted/25 border-border hover:border-emerald-500/40'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge variant="outline" className="text-[10px] font-mono font-black">
                                📅 {entry.dateStr}
                              </Badge>
                              <span className="text-xs font-black text-foreground truncate flex items-center gap-1">
                                <Bike size={12} className="text-red-500 shrink-0" /> {entry.motoName}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 mt-1 text-[10.5px] text-muted-foreground">
                              <span className="font-bold text-emerald-600 dark:text-emerald-400">
                                ✓ {entry.deliveredStops}/{entry.totalStops} entregas
                              </span>
                              <span>·</span>
                              <span className="font-mono font-bold">🛣️ {entry.estimatedKm} km</span>
                              {entry.totalInvoiceAmount > 0 && (
                                <>
                                  <span>·</span>
                                  <span className="font-mono font-bold text-foreground">
                                    ${entry.totalInvoiceAmount.toFixed(2)}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setSelectedId(entry.id);
                                setMobilePane('mapa');
                              }}
                              className="h-6 px-2 text-[10px] font-bold rounded-lg lg:hidden"
                            >
                              Mapa
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => onDeleteEntry(entry.id)}
                              className="h-6 w-6 p-0 text-muted-foreground hover:text-rose-500 rounded-lg"
                              title="Eliminar jornada del historial"
                            >
                              <Trash2 size={12} />
                            </Button>
                          </div>
                        </div>

                        {/* Detalle de paradas cuando está seleccionada */}
                        {isSelected && (
                          <div className="pt-2 border-t border-border/60 space-y-1.5">
                            {(entry.stops || []).map((st, idx) => (
                              <div
                                key={st.id}
                                className="p-2 rounded-lg bg-background/80 border border-border/60 text-[10.5px] space-y-0.5"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-bold text-foreground truncate">
                                    {idx + 1}. {st.customerName}
                                  </span>
                                  <span
                                    className={`text-[9.5px] font-black shrink-0 ${
                                      st.delivered
                                        ? 'text-emerald-600 dark:text-emerald-400'
                                        : 'text-muted-foreground'
                                    }`}
                                  >
                                    {st.delivered ? '✓ Entregado' : 'Pendiente'}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-muted-foreground">
                                  {st.invoiceCorrelative && (
                                    <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400 flex items-center gap-0.5">
                                      <Receipt size={10} /> {st.invoiceCorrelative}
                                      {st.invoiceTotal ? ` ($${Number(st.invoiceTotal).toFixed(2)})` : ''}
                                    </span>
                                  )}
                                  {st.deliveredAt && (
                                    <span className="flex items-center gap-0.5">
                                      <Clock size={10} />{' '}
                                      {new Date(st.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                      {' → '}
                                      {new Date(st.deliveredAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                      {typeof st.deliveryMinutes === 'number' ? ` (${st.deliveryMinutes}m)` : ''}
                                    </span>
                                  )}
                                </div>
                                {st.receivedBy && (
                                  <p className="text-[10px] text-emerald-700 dark:text-emerald-300 font-semibold flex items-center gap-1">
                                    <UserCheck size={10} /> Recibió: {st.receivedBy}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Columna Derecha: Mapa que revive la ruta del día seleccionado */}
            <div
              className={`w-full lg:w-[56%] h-[480px] lg:h-full rounded-2xl overflow-hidden border border-border shadow-sm relative bg-slate-950 ${
                mobilePane === 'mapa' ? 'block' : 'hidden lg:block'
              }`}
            >
              {selectedEntry && (
                <div className="absolute top-3 right-3 z-20 bg-slate-900/90 backdrop-blur-md text-white px-3 py-1.5 rounded-xl border border-white/10 shadow-lg text-[10px] font-bold flex items-center gap-2">
                  {loadingMap && <Loader2 size={11} className="animate-spin text-emerald-400" />}
                  <span>
                    📅 {selectedEntry.dateStr} · {selectedEntry.motoName} · {selectedEntry.estimatedKm} km
                  </span>
                </div>
              )}

              <div className="absolute bottom-3 left-3 z-20 bg-slate-900/90 backdrop-blur-md text-white px-3 py-2 rounded-xl border border-white/10 shadow-lg flex flex-wrap items-center gap-3 text-[10px] font-bold">
                <span className="flex items-center gap-1.5">
                  <span className="w-3.5 h-1 rounded-full bg-emerald-500 inline-block" /> Ruta entregada (por calles)
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-3.5 h-0.5 border-t-2 border-dashed border-slate-400 inline-block" /> No entregado
                </span>
                <span className="flex items-center gap-1">🏪 Tienda salida</span>
              </div>

              <div ref={mapContainerRef} className="w-full h-full z-10 min-h-[440px]" />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
