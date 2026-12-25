'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import { supabase } from '@/supabase/client';
import { User } from '@supabase/supabase-js';
import { isAdminEmail } from '@/lib/admin-emails';

const FULL_MODULE_LIST = [
  'billing', 'accounting', 'crm', 'management', 'finanzas', 'rrhh', 'directorio', 'logistica', 'compras', 'institutional'
];

export const ROLE_PERMISSIONS: Record<string, string[]> = {
  admin: FULL_MODULE_LIST,
  administrador: FULL_MODULE_LIST,
  gerencia: FULL_MODULE_LIST,
  gerente: FULL_MODULE_LIST,
  encargado: FULL_MODULE_LIST,
  sub_encargado: [
    'crm', 'directorio', 'logistica', 'compras', 'management'
  ],
  bodeguero: [
    'logistica', 'compras', 'management'
  ],
  cajero: [
    'billing', 'compras', 'directorio', 'management'
  ],
  vendedor: [
    'billing', 'crm', 'compras', 'directorio', 'management'
  ],
  motociclista: [
    'logistica', 'compras', 'management'
  ],
  pedidos: [
    'compras', 'management'
  ]
};

export function isAdminRole(role?: string | null): boolean {
  const r = (role || '').toLowerCase().trim();
  return r === 'admin' || r === 'administrador' || r === 'gerencia' || r === 'gerente' || r === 'superadmin';
}

export function isSupervisorOrAdmin(role?: string | null): boolean {
  if (isAdminRole(role)) return true;
  const r = (role || '').toLowerCase().trim();
  return r === 'encargado' || r === 'supervisor';
}

export function canViewAllBranches(
  role?: string | null,
  customPermissions?: { modules?: string[]; tabs?: string[]; can_view_all_branches?: boolean } | null
): boolean {
  if (isSupervisorOrAdmin(role)) return true;
  if (customPermissions && customPermissions.can_view_all_branches === true) return true;
  return false;
}

const MODULE_ALIAS_TO_CANONICAL: Record<string, string> = {
  purchases: 'compras',
  orders: 'compras',
  inventory: 'logistica',
  transfers: 'logistica',
  customers: 'directorio',
  suppliers: 'directorio',
  quedan: 'finanzas',
  payroll: 'rrhh',
  nomina: 'rrhh',
  quotations: 'billing',
  documents: 'management',
};

export function hasPermission(
  role: string | null | undefined,
  moduleId: string,
  customPermissions?: { modules: string[]; tabs: string[] } | null
): boolean {
  if (isAdminRole(role)) return true;
  const rawMod = (moduleId || '').toLowerCase().trim();
  const canonicalMod = MODULE_ALIAS_TO_CANONICAL[rawMod] || rawMod;

  if (customPermissions && Array.isArray(customPermissions.modules) && customPermissions.modules.length > 0) {
    const normalizedAllowed = customPermissions.modules.map((m) => {
      const k = (m || '').toLowerCase().trim();
      return MODULE_ALIAS_TO_CANONICAL[k] || k;
    });
    return (
      customPermissions.modules.includes(rawMod) ||
      normalizedAllowed.includes(canonicalMod)
    );
  }
  if (!role) return false;
  const safeRole = role.toLowerCase().trim();
  const allowed = ROLE_PERMISSIONS[safeRole] || ROLE_PERMISSIONS['pedidos'];
  return allowed.includes(rawMod) || allowed.includes(canonicalMod);
}

const DEFAULT_ROLE_TABS: Record<string, string[]> = {
  bodeguero: [
    'logistica_inventario',
    'logistica_fraccionamiento',
    'logistica_produccion',
    'logistica_traslados',
  ],
  motociclista: [
    'logistica_inventario',
    'logistica_traslados',
  ],
  sub_encargado: [
    'logistica_inventario',
    'logistica_fraccionamiento',
    'logistica_produccion',
    'logistica_traslados',
    'logistica_kardex-valued',
  ],
  encargado: [
    'logistica_inventario',
    'logistica_bodegas',
    'logistica_fraccionamiento',
    'logistica_produccion',
    'logistica_traslados',
    'logistica_kardex-valued',
    'logistica_ver_costos_precios',
    'logistica_aprobar_ajustes',
  ],
  compras: [
    'logistica_inventario',
    'logistica_fraccionamiento',
    'logistica_produccion',
    'logistica_traslados',
    'logistica_kardex-valued',
    'logistica_ver_costos_precios',
  ],
};

export function hasTabPermission(
  role: string | null | undefined,
  moduleId: string,
  tabId: string,
  customPermissions?: { modules: string[]; tabs: string[] } | null
): boolean {
  if (isAdminRole(role)) return true;
  const rawMod = (moduleId || '').toLowerCase().trim();
  const canonicalMod = MODULE_ALIAS_TO_CANONICAL[rawMod] || rawMod;
  const rawTab = (tabId || '').toLowerCase().trim();
  const compositeKey = `${canonicalMod}_${rawTab}`;

  // Si el usuario tiene permisos personalizados de pestañas definidos para ESTE módulo, respetar sus casillas
  if (customPermissions && Array.isArray(customPermissions.tabs) && customPermissions.tabs.length > 0) {
    const normalizedTabs = customPermissions.tabs.map((t) => String(t || '').toLowerCase().trim());
    const moduleSpecificTabs = normalizedTabs.filter(
      (t) => t.startsWith(`${canonicalMod}_`) || t.startsWith(`${rawMod}_`)
    );
    if (moduleSpecificTabs.length > 0) {
      return moduleSpecificTabs.includes(compositeKey) || moduleSpecificTabs.includes(`${rawMod}_${rawTab}`);
    }
  }

  // Fallback seguro por rol cuando no hay casillas personalizadas
  if (!role) return false;
  const safeRole = role.toLowerCase().trim();
  const roleDefaults = DEFAULT_ROLE_TABS[safeRole];
  if (roleDefaults) {
    return roleDefaults.includes(compositeKey);
  }
  // Para otros roles con acceso al módulo pero sin preset específico: permitir pestañas operativas básicas, nunca sensibles
  if (rawTab === 'bodegas' || rawTab === 'ver_costos_precios' || rawTab === 'aprobar_ajustes' || rawTab === 'kardex-valued') {
    return false;
  }
  return hasPermission(role, canonicalMod, customPermissions);
}

export function getTenantName(): string | null {
  if (typeof window !== 'undefined') {
    return window.localStorage.getItem('nexway_tenant');
  }
  return null;
}

interface UserContextType {
  user: User | null;
  role: string | null;
  isAdmin: boolean;
  loading: boolean;
  branchId: string | null;
  cashRegisterId: string | null;
  assignedWarehouseId: string | null;
  permissions: {
    modules: string[];
    tabs: string[];
    warehouse_id?: string | null;
  } | null;
}

const UserContext = createContext<UserContextType>({
  user: null,
  role: null,
  isAdmin: false,
  loading: true,
  branchId: null,
  cashRegisterId: null,
  assignedWarehouseId: null,
  permissions: null,
});

export function SupabaseAuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [branchId, setBranchId] = useState<string | null>(null);
  const [cashRegisterId, setCashRegisterId] = useState<string | null>(null);
  const [assignedWarehouseId, setAssignedWarehouseId] = useState<string | null>(null);
  const [permissions, setPermissions] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    let authEventReceived = false;

    // Safety timeout: si Supabase Auth tarda más de 6 segundos en responder, desbloquear loading SIN borrar una sesión válida
    const timeoutId = setTimeout(() => {
      if (mounted && !authEventReceived) {
        console.warn("Supabase Auth tardó en responder. Desbloqueando estado de carga...");
        setLoading(false);
      }
    }, 6000);

    // Obtener sesión inicial sin sobrescribir jamás una sesión ya entregada por onAuthStateChange
    Promise.race([
      supabase.auth.getSession().then((res) => ({ timedOut: false as const, session: res.data?.session || null })),
      new Promise<{ timedOut: true; session: null }>((resolve) =>
        setTimeout(() => resolve({ timedOut: true, session: null }), 5500)
      ),
    ])
      .then(async (result) => {
        clearTimeout(timeoutId);
        if (!mounted) return;
        if (result.timedOut) {
          if (!authEventReceived) {
            try {
              const { data } = await supabase.auth.getUser();
              if (mounted && data?.user) {
                authEventReceived = true;
                handleSession({ user: data.user });
                return;
              }
            } catch {}
            if (mounted && !authEventReceived) setLoading(false);
          }
          return;
        }
        if (!result.session && authEventReceived) {
          return;
        }
        if (!result.session && !authEventReceived) {
          try {
            const { data } = await supabase.auth.getUser();
            if (mounted && data?.user) {
              authEventReceived = true;
              handleSession({ user: data.user });
              return;
            }
          } catch {}
        }
        handleSession(result.session);
      })
      .catch((err) => {
        console.error("Error al obtener sesión de Supabase:", err);
        clearTimeout(timeoutId);
        if (mounted && !authEventReceived) setLoading(false);
      });

    // Escuchar cambios de autenticación
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!mounted) return;
      if (session?.user) {
        authEventReceived = true;
      } else if (event === 'SIGNED_OUT') {
        authEventReceived = false;
      }
      handleSession(session);
    });

    async function handleSession(session: any) {
      const currentUser = session?.user || null;
      setUser(currentUser);

      if (!currentUser) {
        setRole(null);
        setBranchId(null);
        setAssignedWarehouseId(null);
        setPermissions(null);
        try {
          localStorage.removeItem('nexway_offline_profile_cache');
        } catch {}
        setLoading(false);
        return;
      }

      const cleanEmail = currentUser.email?.trim().toLowerCase() || '';
      const userIsAdmin = isAdminEmail(cleanEmail);

      // Cargar rol desde Supabase profiles (con respaldo seguro de perfil no-sensible si no hay red)
      let currentRole = userIsAdmin ? 'admin' : 'pedidos';
      let cachedProfile: any = null;
      try {
        const rawCached = localStorage.getItem('nexway_offline_profile_cache');
        if (rawCached) {
          const parsed = JSON.parse(rawCached);
          if (parsed && parsed.userId === currentUser.id) {
            cachedProfile = parsed;
            if (!userIsAdmin && parsed.role) currentRole = parsed.role;
          }
        }
      } catch {}

      try {
        const { data: profile, error } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', currentUser.id)
          .single();

        if (profile) {
          // Force admin role if it's an admin email, regardless of DB value
          if (userIsAdmin && profile.role !== 'admin') {
            currentRole = 'admin';
            // Update the DB to reflect the correct role
            await supabase.from('profiles').update({ role: 'admin' }).eq('id', currentUser.id);
          } else {
            currentRole = profile.role;
          }
          if (mounted) {
            const effectiveBranchId = profile.branch_id || profile.permissions?.branch_id || null;
            const effectiveStationId = profile.station_id || profile.permissions?.station_id || null;
            const effectiveWarehouseId = !isAdminRole(profile.role)
              ? (profile.permissions?.warehouse_id || null)
              : null;
            setRole(profile.role);
            setBranchId(effectiveBranchId);
            setCashRegisterId(effectiveStationId);
            setAssignedWarehouseId(effectiveWarehouseId);
            setPermissions(profile.permissions || {});

            // Guardar metadatos no-sensibles del perfil para operar /billing y /logistica si se corta el internet
            try {
              localStorage.setItem(
                'nexway_offline_profile_cache',
                JSON.stringify({
                  userId: currentUser.id,
                  role: currentRole,
                  branchId: effectiveBranchId,
                  cashRegisterId: effectiveStationId,
                  assignedWarehouseId: effectiveWarehouseId,
                  permissions: profile.permissions || {},
                })
              );
            } catch {}
            
            // Si el usuario no tiene llave multi-sucursal (solo Admin/Gerencia/Encargado), forzar estrictamente su sucursal asignada
            const multiBranchAllowed = canViewAllBranches(profile.role, profile.permissions);
            if (effectiveBranchId && !multiBranchAllowed) {
              localStorage.setItem('active_branch_id', effectiveBranchId);
            }
            if (effectiveStationId && !multiBranchAllowed) {
              localStorage.setItem('active_cash_register_id', effectiveStationId);
            }
            // Disparar evento para que otras vistas se actualicen reactivamente
            window.dispatchEvent(new Event('branchChanged'));
          }
        } else if (error && error.code === 'PGRST116') {
          // El perfil no existe aún, lo creamos
          await supabase.from('profiles').upsert({
            id: currentUser.id,
            email: cleanEmail,
            role: currentRole
          });
        } else if (cachedProfile && mounted) {
          setBranchId(cachedProfile.branchId || null);
          setCashRegisterId(cachedProfile.cashRegisterId || null);
          setAssignedWarehouseId(cachedProfile.assignedWarehouseId || null);
          setPermissions(cachedProfile.permissions || {});
        }
      } catch (err) {
        console.error("Error cargando perfil de Supabase:", err);
        if (cachedProfile && mounted) {
          setBranchId(cachedProfile.branchId || null);
          setCashRegisterId(cachedProfile.cashRegisterId || null);
          setAssignedWarehouseId(cachedProfile.assignedWarehouseId || null);
          setPermissions(cachedProfile.permissions || {});
        }
      }

      if (mounted) {
        setRole(currentRole);
        setLoading(false);
      }
    }

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const isAdmin = isAdminRole(role);

  return (
    <UserContext.Provider value={{ user, role, isAdmin, loading, branchId, cashRegisterId, assignedWarehouseId, permissions }}>
      {children}
    </UserContext.Provider>
  );
}

export function useUser() {
  return useContext(UserContext);
}
