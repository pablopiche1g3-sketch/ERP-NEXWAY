import { NextRequest, NextResponse } from 'next/server';
import {
  getAdminSupabase,
  getRequestAuthUser,
  getTenantPlanAndUsageServer,
  isSuperAdminEmailServer,
  resolveTenantIdForUser,
} from '@/lib/tenant-plan-server';
import { verifyInternalAuthPinServer } from '@/lib/dte/tenant-store';
import {
  ActiveDeviceSession,
  DEVICE_INACTIVITY_TIMEOUT_MS,
} from '@/lib/device-sessions';

export const runtime = 'nodejs';

const DEVICE_SESSIONS_KEY_PREFIX = 'tenant_device_sessions::';
const ADMIN_ROLES = new Set(['admin', 'administrador', 'gerencia', 'gerente', 'superadmin']);

function getSessionsConfigKey(tenantId: string): string {
  return `${DEVICE_SESSIONS_KEY_PREFIX}${tenantId}`;
}

function pruneExpiredSessions(list: unknown): ActiveDeviceSession[] {
  if (!Array.isArray(list)) return [];
  const cutoff = Date.now() - DEVICE_INACTIVITY_TIMEOUT_MS;
  const byId = new Map<string, ActiveDeviceSession>();

  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Partial<ActiveDeviceSession>;
    const id = String(item.device_id || '').trim();
    if (!id) continue;
    const lastMs = item.last_seen_at ? new Date(item.last_seen_at).getTime() : 0;
    if (!lastMs || lastMs < cutoff) continue;
    byId.set(id, {
      device_id: id,
      device_label: String(item.device_label || 'Equipo Web'),
      user_email: String(item.user_email || '').toLowerCase(),
      user_name: item.user_name ? String(item.user_name) : undefined,
      role: item.role ? String(item.role) : undefined,
      claimed_at: item.claimed_at || item.last_seen_at || new Date().toISOString(),
      last_seen_at: item.last_seen_at || new Date().toISOString(),
    });
  }

  return Array.from(byId.values()).sort(
    (a, b) => new Date(b.last_seen_at).getTime() - new Date(a.last_seen_at).getTime()
  );
}

async function loadTenantActiveDevices(tenantId: string): Promise<ActiveDeviceSession[]> {
  const sb = getAdminSupabase();
  const { data } = await sb
    .from('system_config')
    .select('value')
    .eq('key', getSessionsConfigKey(tenantId))
    .maybeSingle();

  return pruneExpiredSessions(data?.value);
}

async function saveTenantActiveDevices(
  tenantId: string,
  devices: ActiveDeviceSession[]
): Promise<void> {
  const sb = getAdminSupabase();
  // Regla AGENTS.md: upsert en public.system_config solo con { key, value }
  await sb
    .from('system_config')
    .upsert(
      { key: getSessionsConfigKey(tenantId), value: devices },
      { onConflict: 'key' }
    );
}

async function getUserProfileInfo(userId: string, email: string): Promise<{
  role: string;
  fullName: string;
}> {
  try {
    const sb = getAdminSupabase();
    const { data } = await sb
      .from('profiles')
      .select('role, permissions')
      .eq('id', userId)
      .maybeSingle();
    const role = String(data?.role || 'usuario').toLowerCase().trim();
    const fullName =
      String((data?.permissions as any)?.full_name || '').trim() ||
      email.split('@')[0];
    return { role, fullName };
  } catch {
    return { role: 'usuario', fullName: email.split('@')[0] };
  }
}

export async function GET(req: NextRequest) {
  try {
    const authUser = await getRequestAuthUser(req);
    if (!authUser) {
      return NextResponse.json(
        { ok: false, code: 'UNAUTHORIZED', error: 'Sesión no autenticada.' },
        { status: 401 }
      );
    }

    const tenantId = await resolveTenantIdForUser(authUser.id);
    const { plan } = await getTenantPlanAndUsageServer(tenantId);
    const devices = await loadTenantActiveDevices(tenantId);
    const maxDevices = Math.max(1, Number(plan.max_devices) || 10);

    return NextResponse.json({
      ok: true,
      exempt: isSuperAdminEmailServer(authUser.email),
      max_devices: maxDevices,
      active_count: devices.length,
      timeout_hours: 3,
      devices,
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'Error consultando dispositivos activos.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const authUser = await getRequestAuthUser(req);
    if (!authUser) {
      return NextResponse.json(
        { ok: false, code: 'UNAUTHORIZED', error: 'Sesión no autenticada.' },
        { status: 401 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || 'claim').toLowerCase();
    const deviceId = String(body?.device_id || '').trim();
    const deviceLabel = String(body?.device_label || 'Equipo Web').trim().slice(0, 80);

    const tenantId = await resolveTenantIdForUser(authUser.id);
    const { plan } = await getTenantPlanAndUsageServer(tenantId);
    const maxDevices = Math.max(1, Number(plan.max_devices) || 10);
    const isSuper = isSuperAdminEmailServer(authUser.email);
    const devices = await loadTenantActiveDevices(tenantId);

    // 1. Liberar dispositivo al cerrar sesión (0 segundos)
    if (action === 'release') {
      if (deviceId) {
        const next = devices.filter((d) => d.device_id !== deviceId);
        if (next.length !== devices.length) {
          await saveTenantActiveDevices(tenantId, next);
        }
        return NextResponse.json({
          ok: true,
          max_devices: maxDevices,
          active_count: next.length,
          timeout_hours: 3,
          devices: next,
        });
      }
      return NextResponse.json({
        ok: true,
        max_devices: maxDevices,
        active_count: devices.length,
        timeout_hours: 3,
        devices,
      });
    }

    // 2. Expulsar remotamente un dispositivo (Admin, Super Admin o con PIN de Supervisor)
    if (action === 'kick') {
      const targetDeviceId = String(body?.target_device_id || '').trim();
      if (!targetDeviceId) {
        return NextResponse.json(
          { ok: false, error: 'Debes indicar el dispositivo a desconectar.' },
          { status: 400 }
        );
      }

      const profile = await getUserProfileInfo(authUser.id, authUser.email);
      let allowedToKick = isSuper || ADMIN_ROLES.has(profile.role);

      if (!allowedToKick && body?.pin) {
        const pinCheck = await verifyInternalAuthPinServer(String(body.pin), authUser.email);
        if (pinCheck.ok) allowedToKick = true;
      }

      if (!allowedToKick) {
        return NextResponse.json(
          {
            ok: false,
            error: 'Solo un Administrador (o con PIN de Supervisor) puede desconectar otro equipo.',
            max_devices: maxDevices,
            active_count: devices.length,
            timeout_hours: 3,
            devices,
          },
          { status: 403 }
        );
      }

      const next = devices.filter((d) => d.device_id !== targetDeviceId);
      await saveTenantActiveDevices(tenantId, next);
      return NextResponse.json({
        ok: true,
        max_devices: maxDevices,
        active_count: next.length,
        timeout_hours: 3,
        devices: next,
      });
    }

    // 3. Reclamar cupo o refrescar latido (claim / heartbeat)
    // Super Admin nunca consume cupo ni es bloqueado para poder dar soporte siempre
    if (isSuper) {
      return NextResponse.json({
        ok: true,
        exempt: true,
        max_devices: maxDevices,
        active_count: devices.length,
        timeout_hours: 3,
        current_device_id: deviceId,
        devices,
      });
    }

    if (!deviceId) {
      return NextResponse.json(
        { ok: false, error: 'Falta identificador de dispositivo.' },
        { status: 400 }
      );
    }

    const nowIso = new Date().toISOString();
    const existingIdx = devices.findIndex((d) => d.device_id === deviceId);
    const profile = await getUserProfileInfo(authUser.id, authUser.email);

    // Si este dispositivo ya tiene cupo activo, refrescar latido (sin sumar otro cupo)
    if (existingIdx >= 0) {
      const updated = [...devices];
      updated[existingIdx] = {
        ...updated[existingIdx],
        device_label: deviceLabel || updated[existingIdx].device_label,
        user_email: authUser.email,
        user_name: profile.fullName,
        role: profile.role,
        last_seen_at: nowIso,
      };
      await saveTenantActiveDevices(tenantId, updated);
      return NextResponse.json({
        ok: true,
        max_devices: maxDevices,
        active_count: updated.length,
        timeout_hours: 3,
        current_device_id: deviceId,
        devices: updated,
      });
    }

    // Si se alcanzó el límite máximo de dispositivos simultáneos -> bloquear dispositivo #N+1
    if (devices.length >= maxDevices) {
      return NextResponse.json(
        {
          ok: false,
          code: 'DEVICE_LIMIT_REACHED',
          error: `Límite de ${maxDevices} dispositivo(s) simultáneos alcanzado (${devices.length}/${maxDevices} en uso). Cierra sesión en otro equipo o solicita a un Administrador liberar un cupo.`,
          max_devices: maxDevices,
          active_count: devices.length,
          timeout_hours: 3,
          current_device_id: deviceId,
          devices,
        },
        { status: 403 }
      );
    }

    // Hay cupo disponible -> registrar nuevo dispositivo
    const next: ActiveDeviceSession[] = [
      {
        device_id: deviceId,
        device_label: deviceLabel,
        user_email: authUser.email,
        user_name: profile.fullName,
        role: profile.role,
        claimed_at: nowIso,
        last_seen_at: nowIso,
      },
      ...devices,
    ];
    await saveTenantActiveDevices(tenantId, next);

    return NextResponse.json({
      ok: true,
      max_devices: maxDevices,
      active_count: next.length,
      timeout_hours: 3,
      current_device_id: deviceId,
      devices: next,
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'Error validando sesión de dispositivo.' },
      { status: 500 }
    );
  }
}
