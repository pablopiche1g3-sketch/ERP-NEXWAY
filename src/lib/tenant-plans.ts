export type PlanCode = 'COMERCIAL' | 'FULL' | 'CUSTOM';
export type TenantPlanStatus = 'ACTIVE' | 'TRIAL' | 'PAST_DUE' | 'SUSPENDED';

export const DEFAULT_TENANT_ID = 'tenant-principal';

export interface TenantRecord {
  id: string;
  name: string;
  commercial_name?: string | null;
  nit?: string | null;
  owner_email?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface TenantPlan {
  tenant_id: string;
  plan_code: PlanCode;
  status: TenantPlanStatus;
  expires_at: string | null;

  // Plus (costos variables)
  ai_enabled: boolean;
  cloud_storage_enabled: boolean;

  // Módulos activables (Core: logistica, compras, directorio, management; billing desactivable en modo Solo Inventario)
  billing_enabled?: boolean;
  finanzas_enabled: boolean;
  crm_enabled: boolean;
  accounting_enabled: boolean;
  payroll_enabled: boolean;
  institutional_enabled: boolean;

  // Cuotas y límites
  ai_monthly_limit: number;
  storage_limit_mb: number;
  max_branches: number;
  max_users: number;
  max_devices: number;

  updated_at?: string;
}

export interface TenantUsage {
  tenant_id: string;
  period_ym: string;
  ai_requests_count: number;
  storage_used_mb: number;
  updated_at?: string;
}

export interface TenantWithPlanAndUsage {
  tenant: TenantRecord;
  plan: TenantPlan;
  usage: TenantUsage;
  usersCount?: number;
  branchesCount?: number;
  activeDevicesCount?: number;
}

export type PlanTemplateFields = Omit<TenantPlan, 'tenant_id' | 'status' | 'expires_at' | 'updated_at'>;

export const PLAN_TEMPLATES: Record<PlanCode, PlanTemplateFields> = {
  COMERCIAL: {
    plan_code: 'COMERCIAL',
    ai_enabled: false,
    cloud_storage_enabled: false,
    billing_enabled: true,
    finanzas_enabled: false,
    crm_enabled: false,
    accounting_enabled: false,
    payroll_enabled: false,
    institutional_enabled: false,
    ai_monthly_limit: 0,
    storage_limit_mb: 0,
    max_branches: 2,
    max_users: 5,
    max_devices: 3,
  },
  FULL: {
    plan_code: 'FULL',
    ai_enabled: true,
    cloud_storage_enabled: true,
    billing_enabled: true,
    finanzas_enabled: true,
    crm_enabled: true,
    accounting_enabled: true,
    payroll_enabled: true,
    institutional_enabled: true,
    ai_monthly_limit: 500,
    storage_limit_mb: 5000,
    max_branches: 10,
    max_users: 25,
    max_devices: 15,
  },
  CUSTOM: {
    plan_code: 'CUSTOM',
    ai_enabled: false,
    cloud_storage_enabled: false,
    billing_enabled: true,
    finanzas_enabled: true,
    crm_enabled: false,
    accounting_enabled: true,
    payroll_enabled: false,
    institutional_enabled: false,
    ai_monthly_limit: 150,
    storage_limit_mb: 1000,
    max_branches: 3,
    max_users: 10,
    max_devices: 10,
  },
};

export function createDefaultFullPlan(tenantId = DEFAULT_TENANT_ID): TenantPlan {
  return {
    tenant_id: tenantId,
    ...PLAN_TEMPLATES.FULL,
    ai_monthly_limit: 1000,
    storage_limit_mb: 10000,
    max_branches: 20,
    max_users: 50,
    max_devices: 25,
    status: 'ACTIVE',
    expires_at: null,
  };
}

export function getCurrentPeriodYm(date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

/**
 * Mapeo de módulos del ERP a flags de TenantPlan.
 * Core (siempre habilitado): billing, logistica, inventory, compras, purchases,
 * directorio, customers, suppliers, management, quotations, transfers, orders.
 */
export function isModuleEnabledByPlan(plan: TenantPlan | null | undefined, moduleIdOrRoute: string): boolean {
  if (!plan) return true;
  const key = (moduleIdOrRoute || '').replace(/^\//, '').split('/')[0].toLowerCase().trim();
  if (!key || key === 'login' || key === 'superadmin') return true;

  switch (key) {
    case 'billing':
      return plan.billing_enabled !== false;
    case 'finanzas':
    case 'quedan':
      return Boolean(plan.finanzas_enabled);
    case 'crm':
      return Boolean(plan.crm_enabled);
    case 'accounting':
      return Boolean(plan.accounting_enabled);
    case 'institutional':
      return Boolean(plan.institutional_enabled);
    case 'payroll':
    case 'nomina':
    case 'rrhh':
      return Boolean(plan.payroll_enabled);
    default:
      // Core siempre activo: billing, logistica, compras, directorio, management, dashboard
      return true;
  }
}

export function isPlanExpired(plan: TenantPlan | null | undefined): boolean {
  if (!plan?.expires_at) return false;
  const expMs = new Date(plan.expires_at).getTime();
  return Number.isFinite(expMs) && expMs < Date.now();
}

export function isTenantOperationBlocked(plan: TenantPlan | null | undefined): boolean {
  if (!plan) return false;
  return plan.status === 'SUSPENDED';
}

export function isPlanEligibleForPaidFeatures(plan: TenantPlan | null | undefined): boolean {
  if (!plan) return true;
  if (plan.status !== 'ACTIVE' && plan.status !== 'TRIAL') return false;
  if (isPlanExpired(plan)) return false;
  return true;
}
