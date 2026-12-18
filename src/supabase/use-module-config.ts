'use client';

import { useState, useEffect, useMemo } from 'react';
import { supabase } from '@/supabase/client';
import { useUser, ROLE_PERMISSIONS } from '@/supabase/use-user';

export function useModuleConfig() {
  const { role, isAdmin, permissions, loading: loadingUser } = useUser();
  const [globalConfig, setGlobalConfig] = useState<any>(null);
  const [loadingGlobal, setLoadingGlobal] = useState(true);

  useEffect(() => {
    let active = true;

    async function loadConfig() {
      try {
        const { data: row, error } = await supabase
          .from('system_config')
          .select('value')
          .eq('key', 'module_config')
          .maybeSingle();

        if (error) throw error;

        if (active) {
          setGlobalConfig(row?.value || {});
          setLoadingGlobal(false);
        }
      } catch (err) {
        console.error('Error loading module_config:', err);
        if (active) {
          setLoadingGlobal(false);
        }
      }
    }

    loadConfig();

    const channel = supabase
      .channel('module_config_changes')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'system_config', filter: 'key=eq.module_config' },
        (payload: any) => {
          if (active && payload.new) {
            setGlobalConfig(payload.new.value || {});
          }
        }
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, []);

  const mergedConfig = useMemo(() => {
    if (!globalConfig) return null;
    
    const safeRole = role ? role.toLowerCase().trim() : 'pedidos';
    // Si es admin o gerencia, heredan todo el config global
    if (
      isAdmin ||
      safeRole === 'gerencia' ||
      safeRole === 'gerente' ||
      safeRole === 'administrador' ||
      safeRole === 'admin'
    ) {
      return globalConfig;
    }

    const merged = { ...globalConfig };
    const roleModules = ROLE_PERMISSIONS[safeRole] || ROLE_PERMISSIONS['pedidos'];

    // Lista de todos los módulos del sistema (actuales + alias heredados)
    const allModules = [
      'billing', 'accounting', 'orders', 'inventory',
      'purchases', 'suppliers', 'quedan', 'quotations',
      'transfers', 'customers', 'institutional',
      'logistica', 'compras', 'directorio', 'finanzas', 'crm', 'management',
    ];

    const MODULE_ALIASES: Record<string, string[]> = {
      inventory: ['inventory', 'logistica'],
      transfers: ['transfers', 'logistica'],
      purchases: ['purchases', 'compras'],
      orders: ['orders', 'compras'],
      customers: ['customers', 'directorio'],
      suppliers: ['suppliers', 'directorio'],
      quedan: ['quedan', 'finanzas'],
      quotations: ['quotations', 'billing'],
    };

    const hasModuleInList = (list: string[], modId: string) => {
      const aliases = MODULE_ALIASES[modId] || [modId];
      return aliases.some((alias) => list.includes(alias));
    };

    // Pestañas que realmente tienen casillas individuales en MODULE_CATALOG (Control de Usuarios).
    // Nota: inventory_* (existencia, maestro, toma_fisica) son subpestañas de logistica_inventario
    // y se controlan desde Super Admin -> Visibilidad (isSubTabVisible), nunca se apagan por permissions.tabs.
    const allTabs: Record<string, string[]> = {
      billing: ['facturacion', 'historial', 'nota_credito', 'arqueo', 'creditos'],
      accounting: ['diario', 'balance-comprobacion', 'libros_iva', 'mh_forms', 'tributario', 'caja-chica', 'pnl'],
      orders: ['interno', 'externo', 'cargar-codigos'],
    };

    if (permissions && Array.isArray(permissions.modules) && permissions.modules.length > 0) {
      // 1. Validar módulos por permisos individuales (respetando alias modernos -> heredados)
      allModules.forEach(modId => {
        const hasAccess = hasModuleInList(permissions.modules!, modId);
        if (!hasAccess) {
          merged[modId] = false;
        }
      });

      // 2. Validar pestañas individuales SOLO para el módulo que tenga casillas explícitas en permissions.tabs.
      // Si permissions.tabs no tiene ninguna entrada de ese módulo, hereda TODAS sus pestañas y subpestañas activas.
      if (Array.isArray(permissions.tabs) && permissions.tabs.length > 0) {
        const normalizedTabs = permissions.tabs.map((t) => String(t || '').toLowerCase().trim());
        Object.entries(allTabs).forEach(([modId, tabs]) => {
          const hasExplicitForModule = normalizedTabs.some((t) => t.startsWith(`${modId}_`));
          if (!hasExplicitForModule) return;
          tabs.forEach(tabId => {
            const tabKey = `${modId}_${tabId}`;
            const hasAccess = normalizedTabs.includes(tabKey);
            if (!hasAccess) {
              merged[tabKey] = false;
            }
          });
        });
      }
    } else {
      // Si no tiene permisos personalizados configurados, validar según el ROL por defecto
      allModules.forEach(modId => {
        const hasAccess = hasModuleInList(roleModules, modId);
        if (!hasAccess) {
          merged[modId] = false;
        }
      });
    }

    return merged;
  }, [globalConfig, role, isAdmin, permissions]);

  return { config: mergedConfig, loading: loadingGlobal || loadingUser };
}
