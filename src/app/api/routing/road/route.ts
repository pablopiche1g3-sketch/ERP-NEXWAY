import { NextRequest, NextResponse } from 'next/server';
import { requireServerAuth } from '@/lib/security/server-rbac';

interface PointInput {
  lat: number;
  lng: number;
}

interface RoadRouteResponse {
  ok: boolean;
  source: 'osrm' | 'fallback';
  /** Coordenadas [lat, lng] completas siguiendo calles y carreteras */
  coordinates: [number, number][];
  /** Geometría [lat, lng][] separada por cada tramo (leg) */
  legs: Array<{
    coordinates: [number, number][];
    distanceKm: number;
    durationMin: number;
  }>;
  distanceKm: number;
  durationMin: number;
}

const ROUTE_CACHE = new Map<string, { expiresAt: number; payload: RoadRouteResponse }>();
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutos

function haversineKm(a: PointInput, b: PointInput): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const x =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((a.lat * Math.PI) / 180) *
      Math.cos((b.lat * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return Number((R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x))).toFixed(2));
}

function buildFallbackRoute(points: PointInput[]): RoadRouteResponse {
  const legs: RoadRouteResponse['legs'] = [];
  let totalKm = 0;
  let totalMin = 0;

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const dist = haversineKm(a, b);
    const min = Math.max(1, Math.round((dist / 26) * 60));
    totalKm += dist;
    totalMin += min;
    legs.push({
      coordinates: [
        [a.lat, a.lng],
        [b.lat, b.lng],
      ],
      distanceKm: dist,
      durationMin: min,
    });
  }

  return {
    ok: true,
    source: 'fallback',
    coordinates: points.map((p) => [p.lat, p.lng]),
    legs,
    distanceKm: Number(totalKm.toFixed(2)),
    durationMin: totalMin,
  };
}

export async function POST(req: NextRequest) {
  const auth = await requireServerAuth(req);
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const rawPoints: unknown = body?.points;

    if (!Array.isArray(rawPoints) || rawPoints.length < 2) {
      return NextResponse.json(
        { ok: false, error: 'Se requieren al menos 2 puntos válidos (origen y destino).' },
        { status: 400 }
      );
    }

    const points: PointInput[] = rawPoints
      .slice(0, 25)
      .map((p: any) => ({ lat: Number(p?.lat), lng: Number(p?.lng) }))
      .filter(
        (p) =>
          Number.isFinite(p.lat) &&
          Number.isFinite(p.lng) &&
          p.lat >= -90 &&
          p.lat <= 90 &&
          p.lng >= -180 &&
          p.lng <= 180
      );

    if (points.length < 2) {
      return NextResponse.json(
        { ok: false, error: 'Coordenadas fuera de rango.' },
        { status: 400 }
      );
    }

    const cacheKey = points.map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`).join('|');
    const cached = ROUTE_CACHE.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return NextResponse.json(cached.payload);
    }

    // OSRM usa orden lon,lat;lon,lat
    const coordPath = points.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(';');
    const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${coordPath}?overview=full&geometries=geojson&steps=true`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7000);

    try {
      const res = await fetch(osrmUrl, {
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'ERP-NEXWAY-Routing/1.0',
        },
        cache: 'no-store',
      });
      clearTimeout(timeout);

      if (!res.ok) {
        const fb = buildFallbackRoute(points);
        return NextResponse.json(fb);
      }

      const data = await res.json();
      const route = data?.routes?.[0];
      if (!route || !Array.isArray(route?.geometry?.coordinates)) {
        const fb = buildFallbackRoute(points);
        return NextResponse.json(fb);
      }

      const fullCoords: [number, number][] = route.geometry.coordinates.map(
        (c: [number, number]) => [c[1], c[0]]
      );

      const legs: RoadRouteResponse['legs'] = (route.legs || []).map((leg: any, idx: number) => {
        const legCoords: [number, number][] = [];
        if (Array.isArray(leg.steps)) {
          leg.steps.forEach((step: any) => {
            if (Array.isArray(step?.geometry?.coordinates)) {
              step.geometry.coordinates.forEach((c: [number, number]) => {
                const pair: [number, number] = [c[1], c[0]];
                const last = legCoords[legCoords.length - 1];
                if (!last || last[0] !== pair[0] || last[1] !== pair[1]) {
                  legCoords.push(pair);
                }
              });
            }
          });
        }
        const fallbackLegCoords: [number, number][] =
          points[idx] && points[idx + 1]
            ? [
                [points[idx].lat, points[idx].lng],
                [points[idx + 1].lat, points[idx + 1].lng],
              ]
            : [];

        return {
          coordinates: legCoords.length >= 2 ? legCoords : fallbackLegCoords,
          distanceKm: Number(((Number(leg.distance) || 0) / 1000).toFixed(2)),
          durationMin: Math.max(1, Math.round((Number(leg.duration) || 0) / 60)),
        };
      });

      const payload: RoadRouteResponse = {
        ok: true,
        source: 'osrm',
        coordinates: fullCoords,
        legs,
        distanceKm: Number(((Number(route.distance) || 0) / 1000).toFixed(2)),
        durationMin: Math.max(1, Math.round((Number(route.duration) || 0) / 60)),
      };

      // Limpiar caché si crece demasiado
      if (ROUTE_CACHE.size > 150) {
        const firstKey = ROUTE_CACHE.keys().next().value;
        if (firstKey) ROUTE_CACHE.delete(firstKey);
      }
      ROUTE_CACHE.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, payload });

      return NextResponse.json(payload);
    } catch {
      clearTimeout(timeout);
      const fb = buildFallbackRoute(points);
      return NextResponse.json(fb);
    }
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'Error calculando ruta por carretera.' },
      { status: 500 }
    );
  }
}
