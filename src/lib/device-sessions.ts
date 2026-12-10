import { supabase } from '@/supabase/client';

const DEVICE_ID_STORAGE_KEY = 'nexway_device_seat_id_v1';

// Latido silencioso cada 5 minutos mientras la ventana esté abierta
export const DEVICE_HEARTBEAT_INTERVAL_MS = 5 * 60 * 1000;

// Liberación automática tras 3 horas (180 min) si se cierra el navegador o apaga la PC sin dar "Salir"
export const DEVICE_INACTIVITY_TIMEOUT_MS = 3 * 60 * 60 * 1000;

export interface ActiveDeviceSession {
  device_id: string;
  device_label: string;
  user_email: string;
  user_name?: string;
  role?: string;
  claimed_at: string;
  last_seen_at: string;
}

export interface DeviceSeatStatusResponse {
  ok: boolean;
  code?: 'DEVICE_LIMIT_REACHED' | 'TENANT_SUSPENDED' | 'UNAUTHORIZED';
  error?: string;
  exempt?: boolean;
  max_devices: number;
  active_count: number;
  timeout_hours: number;
  current_device_id?: string;
  devices: ActiveDeviceSession[];
}

export function getOrCreateLocalDeviceId(): string {
  if (typeof window === 'undefined') return 'server-device';
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && existing.trim().length >= 8) {
      return existing.trim();
    }
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `dev_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`
        : `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `dev_${Date.now().toString(36)}`;
  }
}

export function detectFriendlyDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Equipo Web';
  const ua = navigator.userAgent || '';
  let os = 'PC';
  if (/iPad/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) {
    os = 'iPad';
  } else if (/iPhone/i.test(ua)) {
    os = 'iPhone';
  } else if (/Android/i.test(ua)) {
    os = /Mobile/i.test(ua) ? 'Android Celular' : 'Tablet Android';
  } else if (/Windows/i.test(ua)) {
    os = 'Windows PC';
  } else if (/Macintosh|Mac OS/i.test(ua)) {
    os = 'Mac';
  } else if (/Linux/i.test(ua)) {
    os = 'Linux PC';
  }

  let browser = 'Navegador';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua) && !/OPR\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua)) browser = 'Safari';

  return `${os} · ${browser}`;
}

async function getAccessToken(): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getSession();
    return data?.session?.access_token || null;
  } catch {
    return null;
  }
}

export async function claimOrHeartbeatDeviceSeat(
  mode: 'claim' | 'heartbeat' = 'claim'
): Promise<DeviceSeatStatusResponse | null> {
  const token = await getAccessToken();
  if (!token) return null;
  const deviceId = getOrCreateLocalDeviceId();
  const deviceLabel = detectFriendlyDeviceLabel();

  const res = await fetch('/api/tenant/devices', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      action: mode,
      device_id: deviceId,
      device_label: deviceLabel,
    }),
  });
  const json = await res.json().catch(() => null);
  if (!json) return null;
  return json as DeviceSeatStatusResponse;
}

export async function releaseCurrentDeviceSeat(): Promise<void> {
  try {
    const token = await getAccessToken();
    if (!token) return;
    const deviceId = getOrCreateLocalDeviceId();
    await fetch('/api/tenant/devices', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        action: 'release',
        device_id: deviceId,
      }),
      keepalive: true,
    });
  } catch {
    // Nunca bloquear el cierre de sesión si falla la red
  }
}

export async function listActiveTenantDevices(): Promise<DeviceSeatStatusResponse | null> {
  const token = await getAccessToken();
  if (!token) return null;
  const res = await fetch('/api/tenant/devices', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
    cache: 'no-store',
  });
  const json = await res.json().catch(() => null);
  return json ? (json as DeviceSeatStatusResponse) : null;
}

export async function kickTenantDeviceSeat(
  targetDeviceId: string,
  adminPin?: string
): Promise<DeviceSeatStatusResponse> {
  const token = await getAccessToken();
  if (!token) {
    return {
      ok: false,
      code: 'UNAUTHORIZED',
      error: 'Sesión no autenticada.',
      max_devices: 10,
      active_count: 0,
      timeout_hours: 3,
      devices: [],
    };
  }
  const res = await fetch('/api/tenant/devices', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      action: 'kick',
      target_device_id: targetDeviceId,
      pin: adminPin?.trim() || undefined,
    }),
  });
  const json = await res.json().catch(() => ({
    ok: false,
    error: 'No se pudo desconectar el dispositivo.',
    max_devices: 10,
    active_count: 0,
    timeout_hours: 3,
    devices: [],
  }));
  return json as DeviceSeatStatusResponse;
}
