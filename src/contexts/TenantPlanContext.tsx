'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase } from '@/supabase/client';
import { useUser } from '@/supabase/use-user';
import {
  DEFAULT_TENANT_ID,
  TenantPlan,
  TenantRecord,
  TenantUsage,
  createDefaultFullPlan,
  getCurrentPeriodYm,
  isModuleEnabledByPlan,
  isTenantOperationBlocked,
} from '@/lib/tenant-plans';
import {
  COMPANY_VISIBILITY_EVENT,
  CompanyVisibilityConfig,
  DEFAULT_COMPANY_VISIBILITY,
  isCompanyModuleVisible,
  isCompanySubTabVisible,
  isCompanyTabVisible,
  loadCompanyVisibilityFromSupabase,
  readCachedCompanyVisibility,
} from '@/lib/company-visibility';

interface TenantPlanContextValue {
  tenant: TenantRecord | null;
  plan: TenantPlan;
  usage: TenantUsage;
  isSuperAdmin: boolean;
  loading: boolean;
  isSuspended: boolean;
  aiEnabled: boolean;
  cloudStorageEnabled: boolean;
  payrollEnabled: boolean;
  isModuleAllowed: (moduleIdOrRoute: string) => boolean;
  isModuleAllowedByPlanOnly: (moduleIdOrRoute: string) => boolean;
  isTabVisible: (tabId: string) => boolean;
  isSubTabVisible: (subTabId: string) => boolean;
  singleStoreMode: boolean;
  companyVisibility: CompanyVisibilityConfig;
  refreshVisibility: () => Promise<void>;
  refreshPlan: () => Promise<void>;
  validateStorageUpload: (fileSizeBytes: number) => Promise<{ ok: boolean; error?: string }>;
}

const DEFAULT_PLAN = createDefaultFullPlan(DEFAULT_TENANT_ID);
const DEFAULT_USAGE: TenantUsage = {
  tenant_id: DEFAULT_TENANT_ID,
  period_ym: getCurrentPeriodYm(),
  ai_requests_count: 0,
  storage_used_mb: 0,
};

const TenantPlanContext = createContext<TenantPlanContextValue>({
  tenant: null,
  plan: DEFAULT_PLAN,
  usage: DEFAULT_USAGE,
  isSuperAdmin: false,
  loading: true,
  isSuspended: false,
  aiEnabled: true,
  cloudStorageEnabled: true,
  payrollEnabled: true,
  isModuleAllowed: () => true,
  isModuleAllowedByPlanOnly: () => true,
  isTabVisible: () => true,
  isSubTabVisible: () => true,
  singleStoreMode: false,
  companyVisibility: DEFAULT_COMPANY_VISIBILITY,
  refreshVisibility: async () => {},
  refreshPlan: async () => {},
  validateStorageUpload: async () => ({ ok: true }),
});

export function TenantPlanProvider({ children }: { children: React.ReactNode }) {
  const { user } = useUser();
  const [tenant, setTenant] = useState<TenantRecord | null>(null);
  const [plan, setPlan] = useState<TenantPlan>(DEFAULT_PLAN);
  const [usage, setUsage] = useState<TenantUsage>(DEFAULT_USAGE);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [companyVisibility, setCompanyVisibility] = useState<CompanyVisibilityConfig>(
    DEFAULT_COMPANY_VISIBILITY
  );

  const refreshVisibility = useCallback(async () => {
    const cfg = await loadCompanyVisibilityFromSupabase();
    setCompanyVisibility(cfg);
  }, []);

  useEffect(() => {
    setCompanyVisibility(readCachedCompanyVisibility());
    if (user) {
      refreshVisibility();
    }
  }, [user, refreshVisibility]);

  useEffect(() => {
    const handler = () => {
      refreshVisibility();
    };
    window.addEventListener(COMPANY_VISIBILITY_EVENT, handler);
    return () => window.removeEventListener(COMPANY_VISIBILITY_EVENT, handler);
  }, [refreshVisibility]);

  const refreshPlan = useCallback(async () => {
    if (!user) {
      setIsSuperAdmin(false);
      setLoading(false);
      return;
    }
    try {
      const { data: sess } = await supabase.auth.getSession();
      const token = sess?.session?.access_token || '';
      const res = await fetch('/api/tenant/plan', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        cache: 'no-store',
      });
      const data = await res.json();
      if (data?.ok && data?.plan) {
        setTenant(data.tenant || null);
        setPlan(data.plan);
        setUsage(data.usage || DEFAULT_USAGE);
        setIsSuperAdmin(Boolean(data.isSuperAdmin));
        if (typeof window !== 'undefined') {
          window.localStorage.setItem(
            'nexway_cloud_storage_enabled',
            String(Boolean(data.plan.cloud_storage_enabled))
          );
        }
      }
    } catch (err) {
      console.error('Error cargando plan del tenant:', err);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    refreshPlan();
  }, [refreshPlan]);

  useEffect(() => {
    const handler = () => {
      refreshPlan();
    };
    window.addEventListener('nexway:tenant-plan-updated', handler);
    return () => window.removeEventListener('nexway:tenant-plan-updated', handler);
  }, [refreshPlan]);

  const validateStorageUpload = useCallback(
    async (fileSizeBytes: number): Promise<{ ok: boolean; error?: string }> => {
      if (!plan.cloud_storage_enabled) {
        return {
          ok: false,
          error:
            'El almacenamiento de archivos en la nube está disponible en Plan Full o con el Plus Almacenamiento activado.',
        };
      }
      try {
        const { data: sess } = await supabase.auth.getSession();
        const token = sess?.session?.access_token || '';
        const res = await fetch('/api/tenant/storage-check', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ fileSizeBytes }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.ok) {
          return { ok: false, error: data?.error || 'Cuota de almacenamiento excedida.' };
        }
        if (data.usage) {
          setUsage(data.usage);
        }
        return { ok: true };
      } catch (err: any) {
        return { ok: false, error: err?.message || 'Error validando cuota de almacenamiento.' };
      }
    },
    [plan.cloud_storage_enabled]
  );

  const isModuleAllowedByPlanOnly = useCallback(
    (moduleIdOrRoute: string) => isModuleEnabledByPlan(plan, moduleIdOrRoute),
    [plan]
  );

  const isModuleAllowed = useCallback(
    (moduleIdOrRoute: string) => {
      if (isSuperAdmin) return true;
      return (
        isModuleEnabledByPlan(plan, moduleIdOrRoute) &&
        isCompanyModuleVisible(companyVisibility, moduleIdOrRoute)
      );
    },
    [isSuperAdmin, plan, companyVisibility]
  );

  const isTabVisible = useCallback(
    (tabId: string) => {
      if (isSuperAdmin) return true;
      return isCompanyTabVisible(companyVisibility, tabId);
    },
    [isSuperAdmin, companyVisibility]
  );

  const isSubTabVisible = useCallback(
    (subTabId: string) => {
      if (isSuperAdmin) return true;
      return isCompanySubTabVisible(companyVisibility, subTabId);
    },
    [isSuperAdmin, companyVisibility]
  );

  return (
    <TenantPlanContext.Provider
      value={{
        tenant,
        plan,
        usage,
        isSuperAdmin,
        loading,
        isSuspended: isTenantOperationBlocked(plan),
        aiEnabled: Boolean(plan.ai_enabled),
        cloudStorageEnabled: Boolean(plan.cloud_storage_enabled),
        payrollEnabled: Boolean(plan.payroll_enabled),
        isModuleAllowed,
        isModuleAllowedByPlanOnly,
        isTabVisible,
        isSubTabVisible,
        singleStoreMode: Boolean(companyVisibility.singleStoreMode),
        companyVisibility,
        refreshVisibility,
        refreshPlan,
        validateStorageUpload,
      }}
    >
      {children}
    </TenantPlanContext.Provider>
  );
}

export function useTenantPlan() {
  return useContext(TenantPlanContext);
}
