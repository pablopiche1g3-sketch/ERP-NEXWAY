'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useUser, ROLE_PERMISSIONS, hasPermission } from '@/supabase/use-user';
import { usePathname, useRouter } from 'next/navigation';
import { Crown, Loader2, Lock, PauseCircle, ArrowLeft } from 'lucide-react';
import { Sidebar } from '@/components/Sidebar';
import { NexBotFlotante } from '@/components/NexBotFlotante';
import { BmsProvider } from '@/contexts/BmsContext';
import { TenantPlanProvider, useTenantPlan } from '@/contexts/TenantPlanContext';
import { AgendaWidget } from '@/components/AgendaWidget';
import { TourOverlay } from '@/components/TourOverlay';
import { Button } from '@/components/ui/button';

const ROUTE_TO_MODULE: Record<string, string> = {
  '/billing': 'billing',
  '/accounting': 'accounting',
  '/logistica': 'logistica',
  '/compras': 'compras',
  '/finanzas': 'finanzas',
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
  const [isCollapsed, setIsCollapsed] = useState(false);

  const isSuperAdminRoute = pathname === '/superadmin' || pathname.startsWith('/superadmin/');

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
      <div className="flex h-screen w-screen overflow-hidden bg-transparent">
        <Sidebar isCollapsed={isCollapsed} onToggle={() => setIsCollapsed((prev) => !prev)} />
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
          {aiEnabled && <NexBotFlotante />}
        </main>
      </div>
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
