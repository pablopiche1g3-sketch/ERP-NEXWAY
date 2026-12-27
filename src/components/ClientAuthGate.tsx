'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useUser, ROLE_PERMISSIONS, hasPermission } from '@/supabase/use-user';
import { usePathname, useRouter } from 'next/navigation';
import {
  Crown,
  Loader2,
  Lock,
  PauseCircle,
  ArrowLeft,
  Laptop,
  LogOut,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { Sidebar } from '@/components/Sidebar';
import { NexBotFlotante } from '@/components/NexBotFlotante';
import { BmsProvider } from '@/contexts/BmsContext';
import { InboxProvider } from '@/contexts/InboxContext';
import { GlobalInboxDrawer } from '@/components/GlobalInboxDrawer';
import { TenantPlanProvider, useTenantPlan } from '@/contexts/TenantPlanContext';
import { useDisplayPreferences } from '@/contexts/DisplayPreferencesContext';
import { AgendaWidget } from '@/components/AgendaWidget';
import { TourOverlay } from '@/components/TourOverlay';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { supabase, performSecureLogout } from '@/supabase/client';
import {
  ActiveDeviceSession,
  DEVICE_HEARTBEAT_INTERVAL_MS,
  claimOrHeartbeatDeviceSeat,
  kickTenantDeviceSeat,
  releaseCurrentDeviceSeat,
} from '@/lib/device-sessions';

const ROUTE_TO_MODULE: Record<string, string> = {
  '/billing': 'billing',
  '/accounting': 'accounting',
  '/logistica': 'logistica',
  '/compras': 'compras',
  '/finanzas': 'finanzas',
  '/rrhh': 'rrhh',
  '/directorio': 'directorio',
  '/purchases': 'compras',
  '/suppliers': 'directorio',
  '/quedan': 'finanzas',
  '/quotations': 'billing',
  '/transfers': 'logistica',
  '/orders': 'compras',
  '/customers': 'directorio',
  '/inventory': 'logistica',
  '/institutional': 'institutional',
  '/documents': 'management',
  '/crm': 'crm',
  '/management': 'management',
};

function AuthenticatedAppShell({ children }: { children: React.ReactNode }) {
  const { user, role, isAdmin, permissions } = useUser();
  const {
    tenant,
    plan,
    isSuperAdmin,
    loading: planLoading,
    isSuspended,
    aiEnabled,
    isModuleAllowed,
  } = useTenantPlan();
  const router = useRouter();
  const pathname = usePathname();
  const { sidebarCollapsed, toggleSidebarCollapsed } = useDisplayPreferences();

  // Control de límite de dispositivos simultáneos (max_devices)
  const [deviceBlocked, setDeviceBlocked] = useState(false);
  const [deviceBlockError, setDeviceBlockError] = useState('');
  const [deviceMaxLimit, setDeviceMaxLimit] = useState<number>(10);
  const [activeDevicesList, setActiveDevicesList] = useState<ActiveDeviceSession[]>([]);
  const [retryingDevice, setRetryingDevice] = useState(false);
  const [kickingDeviceId, setKickingDeviceId] = useState<string | null>(null);
  const [kickAdminPin, setKickAdminPin] = useState('');

  const isSuperAdminRoute = pathname === '/superadmin' || pathname.startsWith('/superadmin/');

  const syncDeviceSeat = useCallback(
    async (mode: 'claim' | 'heartbeat') => {
      if (!user || isSuperAdmin) {
        setDeviceBlocked(false);
        return;
      }
      try {
        const res = await claimOrHeartbeatDeviceSeat(mode);
        if (!res) return;
        setDeviceMaxLimit(res.max_devices || plan.max_devices || 10);
        setActiveDevicesList(Array.isArray(res.devices) ? res.devices : []);
        if (!res.ok && res.code === 'DEVICE_LIMIT_REACHED') {
          setDeviceBlocked(true);
          setDeviceBlockError(
            res.error ||
              `Límite de ${res.max_devices} dispositivos simultáneos alcanzado.`
          );
        } else if (res.ok) {
          setDeviceBlocked(false);
          setDeviceBlockError('');
        }
      } catch {
        // En caso de falla momentánea de red, no botar sesiones abiertas
      }
    },
    [user, isSuperAdmin, plan.max_devices]
  );

  useEffect(() => {
    if (!user || planLoading || isSuperAdmin) return;
    syncDeviceSeat('claim');

    const intervalId = setInterval(() => {
      syncDeviceSeat('heartbeat');
    }, DEVICE_HEARTBEAT_INTERVAL_MS);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncDeviceSeat('heartbeat');
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [user, planLoading, isSuperAdmin, syncDeviceSeat]);

  const handleRetryDeviceAccess = async () => {
    setRetryingDevice(true);
    try {
      await syncDeviceSeat('claim');
    } finally {
      setRetryingDevice(false);
    }
  };

  const handleKickRemoteDevice = async (targetDeviceId: string) => {
    setKickingDeviceId(targetDeviceId);
    try {
      const res = await kickTenantDeviceSeat(targetDeviceId, kickAdminPin);
      if (!res.ok) {
        setDeviceBlockError(res.error || 'No se pudo desconectar el equipo.');
        return;
      }
      setActiveDevicesList(res.devices || []);
      setKickAdminPin('');
      // Reclamar inmediatamente el cupo recién liberado
      await syncDeviceSeat('claim');
    } finally {
      setKickingDeviceId(null);
    }
  };

  const handleSignOutBlocked = async () => {
    await releaseCurrentDeviceSeat();
    await performSecureLogout();
    router.push('/login');
  };

  useEffect(() => {
    if (!user || planLoading) return;

    if (isSuperAdminRoute) {
      if (!isSuperAdmin) {
        router.replace('/');
      }
      return;
    }

    if (pathname !== '/' && pathname !== '/login') {
      const matchingRoute = Object.keys(ROUTE_TO_MODULE).find(
        (route) => pathname === route || pathname.startsWith(route + '/')
      );
      const moduleId = matchingRoute ? ROUTE_TO_MODULE[matchingRoute] : null;

      if (moduleId) {
        if (!isAdmin && !hasPermission(role, moduleId, permissions)) {
          router.push('/');
        }
      } else if (!isAdmin) {
        router.push('/');
      }
    }
  }, [user, role, isAdmin, permissions, pathname, router, isSuperAdmin, isSuperAdminRoute, planLoading]);

  if (isSuperAdminRoute) {
    if (planLoading) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
          <Loader2 className="animate-spin text-indigo-600" size={36} />
        </div>
      );
    }
    if (!isSuperAdmin) {
      return null;
    }
  }

  // Bloqueo limpio cuando la empresa está SUSPENDIDA (conservando datos intactos)
  if (!planLoading && isSuspended && !isSuperAdminRoute) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-6">
        <div className="max-w-md w-full rounded-2xl border bg-card p-8 text-center shadow-lg space-y-4">
          <div className="mx-auto h-14 w-14 rounded-2xl bg-amber-100 dark:bg-amber-950/50 text-amber-600 flex items-center justify-center">
            <PauseCircle className="h-8 w-8" />
          </div>
          <h1 className="text-xl font-bold">Suscripción Pausada</h1>
          <p className="text-sm text-muted-foreground">
            El acceso operativo para <strong>{tenant?.name || 'tu empresa'}</strong> se encuentra
            temporalmente suspendido. Todos tus datos contables, inventario e historial se
            conservan intactos.
          </p>
          <p className="text-xs text-muted-foreground">
            Contacta al proveedor de la plataforma para reactivar tu plan ({plan.plan_code}).
          </p>
          {isSuperAdmin && (
            <div className="pt-2">
              <Button asChild className="bg-indigo-600 hover:bg-indigo-700 text-white">
                <Link href="/superadmin">
                  <Crown className="h-4 w-4 mr-2" />
                  Abrir Panel Super Admin
                </Link>
              </Button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Bloqueo limpio cuando se alcanzó el límite máximo de dispositivos simultáneos (max_devices)
  if (deviceBlocked && !isSuperAdmin && !isSuperAdminRoute) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-4 sm:p-6">
        <div className="max-w-xl w-full rounded-2xl border bg-card p-6 sm:p-8 shadow-xl space-y-5">
          <div className="flex items-start gap-3.5">
            <div className="h-12 w-12 rounded-2xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <Laptop className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <h1 className="text-lg font-black text-foreground">
                Límite de Dispositivos Alcanzado ({activeDevicesList.length} / {deviceMaxLimit})
              </h1>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {deviceBlockError ||
                  `Tu plan permite hasta ${deviceMaxLimit} computadoras o tablets conectadas al mismo tiempo. Cierra sesión en otro equipo para entrar aquí de inmediato (los equipos cerrados sin salir se liberan solos en 3 horas).`}
              </p>
            </div>
          </div>

          {!isAdmin && (
            <div className="p-3 rounded-xl bg-muted/40 border border-border flex flex-col sm:flex-row sm:items-center gap-2">
              <span className="text-[11px] font-bold text-muted-foreground shrink-0">
                PIN de Administrador (opcional para liberar un equipo):
              </span>
              <Input
                type="password"
                maxLength={8}
                placeholder="••••"
                value={kickAdminPin}
                onChange={(e) => setKickAdminPin(e.target.value)}
                className="h-8 text-xs font-mono max-w-[130px]"
              />
            </div>
          )}

          <div className="space-y-2">
            <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
              Equipos con sesión activa ahora
            </p>
            <div className="max-h-60 overflow-y-auto divide-y divide-border rounded-xl border border-border bg-muted/20">
              {activeDevicesList.map((dev) => (
                <div
                  key={dev.device_id}
                  className="p-3 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-foreground truncate">{dev.device_label}</div>
                    <div className="text-[10px] text-muted-foreground truncate">
                      {dev.user_name || dev.user_email} · Último pulso:{' '}
                      {new Date(dev.last_seen_at).toLocaleTimeString('es-SV', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                  </div>
                  {(isAdmin || kickAdminPin.trim().length >= 4) && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={kickingDeviceId === dev.device_id}
                      onClick={() => handleKickRemoteDevice(dev.device_id)}
                      className="h-7 px-2.5 text-[11px] font-bold text-rose-600 border-rose-500/30 hover:bg-rose-500/10 gap-1 shrink-0"
                    >
                      {kickingDeviceId === dev.device_id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Trash2 className="h-3 w-3" />
                      )}
                      Desconectar
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={handleSignOutBlocked}
              className="h-9 text-xs font-bold gap-1.5"
            >
              <LogOut className="h-3.5 w-3.5" /> Cerrar sesión aquí
            </Button>
            <Button
              type="button"
              disabled={retryingDevice}
              onClick={handleRetryDeviceAccess}
              className="h-9 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold gap-1.5"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${retryingDevice ? 'animate-spin' : ''}`} />
              Reintentar acceso
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // Double render gate check for non-admin on forbidden subpaths or modules
  if (pathname !== '/' && pathname !== '/login' && !isSuperAdminRoute && !isAdmin) {
    const matchingRoute = Object.keys(ROUTE_TO_MODULE).find(
      (route) => pathname === route || pathname.startsWith(route + '/')
    );
    const moduleId = matchingRoute ? ROUTE_TO_MODULE[matchingRoute] : null;
    const safeRole = role ? role.toLowerCase().trim() : 'pedidos';
    const _allowed = ROLE_PERMISSIONS[safeRole] || ROLE_PERMISSIONS['pedidos'];
    void _allowed;

    if (!moduleId || (!isAdmin && !hasPermission(role, moduleId, permissions))) {
      return null;
    }
  }

  // Protección de ruta por Feature Flag de Plan
  const moduleBlockedByPlan =
    !planLoading &&
    pathname !== '/' &&
    !isSuperAdminRoute &&
    !isModuleAllowed(pathname);

  return (
    <BmsProvider>
      <InboxProvider>
        <div className="flex h-screen w-screen overflow-hidden exec-page-backdrop">
          <Sidebar isCollapsed={sidebarCollapsed} onToggle={toggleSidebarCollapsed} />
          <main className="flex-1 h-full overflow-y-auto no-scrollbar relative">
            {moduleBlockedByPlan ? (
              <div className="min-h-[80vh] flex items-center justify-center p-6">
                <div className="max-w-md w-full rounded-2xl border bg-card p-8 text-center shadow-sm space-y-4">
                  <div className="mx-auto h-12 w-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 flex items-center justify-center">
                    <Lock className="h-6 w-6" />
                  </div>
                  <h2 className="text-lg font-bold">Módulo no incluido en tu Plan {plan.plan_code}</h2>
                  <p className="text-sm text-muted-foreground">
                    Esta sección está disponible en <strong>Plan Full</strong> o activando el módulo
                    como <strong>Plus</strong> en tu suscripción.
                  </p>
                  <div className="pt-1 flex justify-center gap-2">
                    <Button variant="outline" asChild>
                      <Link href="/">
                        <ArrowLeft className="h-4 w-4 mr-2" />
                        Volver al Inicio
                      </Link>
                    </Button>
                    {isSuperAdmin && (
                      <Button asChild className="bg-indigo-600 hover:bg-indigo-700 text-white">
                        <Link href="/superadmin">
                          <Crown className="h-4 w-4 mr-2" />
                          Activar en Super Admin
                        </Link>
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              children
            )}
            <TourOverlay />
            <AgendaWidget />
            <GlobalInboxDrawer />
            {aiEnabled && <NexBotFlotante />}
          </main>
        </div>
      </InboxProvider>
    </BmsProvider>
  );
}

export function ClientAuthGate({ children }: { children: React.ReactNode }) {
  const { user, loading } = useUser();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js')
        .then((reg) => console.log('Service Worker registrado con éxito:', reg.scope))
        .catch((err) => console.error('Error al registrar Service Worker:', err));
    }
  }, []);

  useEffect(() => {
    if (loading) return;
    if (!user && pathname !== '/login') {
      router.push('/login');
    }
  }, [user, loading, pathname, router]);

  if (pathname === '/login') {
    return <>{children}</>;
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-4">
        <div className="flex flex-col items-center gap-4 text-center max-w-sm">
          <Loader2 className="animate-spin text-blue-600 dark:text-blue-400" size={48} />
          <div>
            <p className="text-muted-foreground text-sm font-medium animate-pulse">Cargando perfil...</p>
            <p className="text-[11px] text-slate-400 mt-1">Conectando con la base de datos de Supabase...</p>
          </div>
          <button
            onClick={() => router.push('/login')}
            className="text-xs text-indigo-500 underline font-bold mt-2 hover:text-indigo-400"
          >
            Ir a inicio de sesión
          </button>
        </div>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  return (
    <TenantPlanProvider>
      <AuthenticatedAppShell>{children}</AuthenticatedAppShell>
    </TenantPlanProvider>
  );
}
