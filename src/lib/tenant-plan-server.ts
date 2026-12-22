import { NextRequest } from 'next/server';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  DEFAULT_TENANT_ID,
  PLAN_TEMPLATES,
  PlanCode,
  TenantPlan,
  TenantRecord,
  TenantUsage,
  TenantWithPlanAndUsage,
  createDefaultFullPlan,
  getCurrentPeriodYm,
  isPlanEligibleForPaidFeatures,
  isPlanExpired,
} from './tenant-plans';

const DEFAULT_OWNER_SUPER_ADMIN = 'pablopiche1g3@gmail.com';
const FALLBACK_STORE_KEY = 'nexway_superadmin_tenants_fallback';
const MAX_DEVICES_OVERRIDE_KEY = 'nexway_tenant_max_devices_map';
const DEVICE_SESSIONS_KEY_PREFIX = 'tenant_device_sessions::';
const DEVICE_TIMEOUT_MS = 3 * 60 * 60 * 1000;

async function loadMaxDevicesMap(sb: SupabaseClient): Promise<Record<string, number>> {
  try {
    const { data } = await sb
      .from('system_config')
      .select('value')
      .eq('key', MAX_DEVICES_OVERRIDE_KEY)
      .maybeSingle();
    return data?.value && typeof data.value === 'object' ? (data.value as Record<string, number>) : {};
  } catch {
    return {};
  }
}

async function saveMaxDevicesOverride(sb: SupabaseClient, tenantId: string, maxDevices: number): Promise<void> {
  try {
    const map = await loadMaxDevicesMap(sb);
    map[tenantId] = Math.max(1, Number(maxDevices) || 10);
    await sb
      .from('system_config')
      .upsert({ key: MAX_DEVICES_OVERRIDE_KEY, value: map }, { onConflict: 'key' });
  } catch {
    // ignore
  }
}

function normalizePlanMaxDevices(plan: Partial<TenantPlan>, overrideMap?: Record<string, number>): TenantPlan {
  const planCode = (plan.plan_code || 'FULL') as PlanCode;
  const tpl = PLAN_TEMPLATES[planCode] || PLAN_TEMPLATES.FULL;
  const tid = plan.tenant_id || DEFAULT_TENANT_ID;
  const fromOverride = overrideMap?.[tid];
  const resolvedMaxDevices =
    Number(plan.max_devices) > 0
      ? Number(plan.max_devices)
      : Number(fromOverride) > 0
      ? Number(fromOverride)
      : tid === DEFAULT_TENANT_ID
      ? 25
      : tpl.max_devices;

  return {
    ...createDefaultFullPlan(tid),
    ...plan,
    tenant_id: tid,
    max_devices: Math.max(1, resolvedMaxDevices),
  };
}

async function countActiveDevicesByTenant(sb: SupabaseClient, tenantIds: string[]): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  if (!tenantIds.length) return counts;
  try {
    const keys = tenantIds.map((id) => `${DEVICE_SESSIONS_KEY_PREFIX}${id}`);
    const { data } = await sb.from('system_config').select('key, value').in('key', keys);
    const cutoff = Date.now() - DEVICE_TIMEOUT_MS;
    for (const row of data || []) {
      const tid = String(row.key || '').replace(DEVICE_SESSIONS_KEY_PREFIX, '');
      const list = Array.isArray(row.value) ? row.value : [];
      const active = list.filter((d: any) => {
        const t = d?.last_seen_at ? new Date(d.last_seen_at).getTime() : 0;
        return t >= cutoff;
      });
      counts[tid] = active.length;
    }
  } catch {
    // ignore
  }
  return counts;
}

export function getAdminSupabase(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    '';
  if (!url || !key) {
    throw new Error('Faltan variables de entorno de Supabase en el servidor.');
  }
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

/**
 * Allowlist estricta de Super Admin en servidor.
 * Lee SUPER_ADMIN_EMAILS (separados por coma). Si aún no está definida en env,
 * autoriza únicamente al correo dueño de la plataforma (pablopiche1g3@gmail.com).
 */
export function getSuperAdminEmailsServer(): string[] {
  const raw = (process.env.SUPER_ADMIN_EMAILS || '').trim();
  if (!raw) {
    return [DEFAULT_OWNER_SUPER_ADMIN];
  }
  return raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isSuperAdminEmailServer(email?: string | null): boolean {
  if (!email) return false;
  const clean = email.trim().toLowerCase();
  return getSuperAdminEmailsServer().includes(clean);
}

export async function getRequestAuthUser(req: NextRequest): Promise<{
  id: string;
  email: string;
} | null> {
  const authHeader = req.headers.get('authorization') || '';
  const bearer = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : '';
  if (!bearer) return null;

  try {
    const sb = getAdminSupabase();
    const { data, error } = await sb.auth.getUser(bearer);
    if (error || !data?.user?.email) return null;
    return {
      id: data.user.id,
      email: data.user.email.trim().toLowerCase(),
    };
  } catch {
    return null;
  }
}

function isMissingTableError(err: any): boolean {
  const msg = String(err?.message || err?.details || '').toLowerCase();
  const code = String(err?.code || '');
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('schema cache')
  );
}

interface FallbackStoreShape {
  tenants: Record<string, TenantRecord>;
  plans: Record<string, TenantPlan>;
  usage: Record<string, TenantUsage>; // key = `${tenantId}::${periodYm}`
}

async function loadFallbackStore(sb: SupabaseClient): Promise<FallbackStoreShape> {
  const { data } = await sb
    .from('system_config')
    .select('value')
    .eq('key', FALLBACK_STORE_KEY)
    .maybeSingle();

  const val = (data?.value || {}) as Partial<FallbackStoreShape>;
  const periodYm = getCurrentPeriodYm();
  const tenants: Record<string, TenantRecord> = { ...(val.tenants || {}) };
  const plans: Record<string, TenantPlan> = { ...(val.plans || {}) };
  const usage: Record<string, TenantUsage> = { ...(val.usage || {}) };

  if (!tenants[DEFAULT_TENANT_ID]) {
    tenants[DEFAULT_TENANT_ID] = {
      id: DEFAULT_TENANT_ID,
      name: 'Empresa Principal ERP-NEXWAY',
      commercial_name: 'ERP-NEXWAY Principal',
      owner_email: DEFAULT_OWNER_SUPER_ADMIN,
      created_at: new Date().toISOString(),
    };
  }
  if (!plans[DEFAULT_TENANT_ID]) {
    plans[DEFAULT_TENANT_ID] = createDefaultFullPlan(DEFAULT_TENANT_ID);
  }
  const usageKey = `${DEFAULT_TENANT_ID}::${periodYm}`;
  if (!usage[usageKey]) {
    usage[usageKey] = {
      tenant_id: DEFAULT_TENANT_ID,
      period_ym: periodYm,
      ai_requests_count: 0,
      storage_used_mb: 0,
    };
  }

  return { tenants, plans, usage };
}

async function saveFallbackStore(sb: SupabaseClient, store: FallbackStoreShape): Promise<void> {
  await sb
    .from('system_config')
    .upsert({ key: FALLBACK_STORE_KEY, value: store }, { onConflict: 'key' });
}

export async function resolveTenantIdForUser(userId?: string | null): Promise<string> {
  if (!userId) return DEFAULT_TENANT_ID;
  try {
    const sb = getAdminSupabase();
    const { data, error } = await sb
      .from('profiles')
      .select('tenant_id, permissions')
      .eq('id', userId)
      .maybeSingle();
    if (error) {
      // Si la columna tenant_id aún no fue migrada, probar leer de permissions
      const { data: p2 } = await sb
        .from('profiles')
        .select('permissions')
        .eq('id', userId)
        .maybeSingle();
      const fromPerm = (p2?.permissions as any)?.tenant_id;
      return typeof fromPerm === 'string' && fromPerm.trim() ? fromPerm.trim() : DEFAULT_TENANT_ID;
    }
    const tid = data?.tenant_id || (data?.permissions as any)?.tenant_id;
    return typeof tid === 'string' && tid.trim() ? tid.trim() : DEFAULT_TENANT_ID;
  } catch {
    return DEFAULT_TENANT_ID;
  }
}

export async function getTenantPlanAndUsageServer(tenantIdInput?: string | null): Promise<{
  tenant: TenantRecord;
  plan: TenantPlan;
  usage: TenantUsage;
  usingSqlTables: boolean;
}> {
  const tenantId = (tenantIdInput || DEFAULT_TENANT_ID).trim() || DEFAULT_TENANT_ID;
  const periodYm = getCurrentPeriodYm();
  const sb = getAdminSupabase();

  const [tenantRes, planRes, usageRes, maxDevMap] = await Promise.all([
    sb.from('tenants').select('*').eq('id', tenantId).maybeSingle(),
    sb.from('tenant_plans').select('*').eq('tenant_id', tenantId).maybeSingle(),
    sb
      .from('tenant_usage')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('period_ym', periodYm)
      .maybeSingle(),
    loadMaxDevicesMap(sb),
  ]);

  if (isMissingTableError(planRes.error) || isMissingTableError(tenantRes.error)) {
    const fb = await loadFallbackStore(sb);
    const tenant = fb.tenants[tenantId] || fb.tenants[DEFAULT_TENANT_ID];
    const plan = normalizePlanMaxDevices(
      fb.plans[tenantId] || fb.plans[DEFAULT_TENANT_ID] || createDefaultFullPlan(tenantId),
      maxDevMap
    );
    const usage = fb.usage[`${tenantId}::${periodYm}`] || {
      tenant_id: tenantId,
      period_ym: periodYm,
      ai_requests_count: 0,
      storage_used_mb: 0,
    };
    return { tenant, plan, usage, usingSqlTables: false };
  }

  let tenant: TenantRecord = tenantRes.data || {
    id: tenantId,
    name: tenantId === DEFAULT_TENANT_ID ? 'Empresa Principal ERP-NEXWAY' : tenantId,
    commercial_name: tenantId === DEFAULT_TENANT_ID ? 'ERP-NEXWAY Principal' : tenantId,
  };

  let plan: TenantPlan = normalizePlanMaxDevices(
    planRes.data || createDefaultFullPlan(tenantId),
    maxDevMap
  );

  // Auto-seed principal si la tabla existe pero está vacía
  if (!tenantRes.data && tenantId === DEFAULT_TENANT_ID) {
    await sb.from('tenants').upsert(tenant, { onConflict: 'id' });
  }
  if (!planRes.data && tenantId === DEFAULT_TENANT_ID) {
    const { max_devices: _md, ...sqlPlanSafe } = plan;
    const { error: seedErr } = await sb.from('tenant_plans').upsert(plan, { onConflict: 'tenant_id' });
    if (seedErr) {
      await sb.from('tenant_plans').upsert(sqlPlanSafe, { onConflict: 'tenant_id' });
    }
  }

  let usage: TenantUsage = usageRes.data
    ? {
        tenant_id: usageRes.data.tenant_id,
        period_ym: usageRes.data.period_ym,
        ai_requests_count: Number(usageRes.data.ai_requests_count) || 0,
        storage_used_mb: Number(usageRes.data.storage_used_mb) || 0,
        updated_at: usageRes.data.updated_at,
      }
    : {
        tenant_id: tenantId,
        period_ym: periodYm,
        ai_requests_count: 0,
        storage_used_mb: 0,
      };

  return { tenant, plan, usage, usingSqlTables: true };
}

export async function listAllTenantsWithPlansServer(): Promise<{
  items: TenantWithPlanAndUsage[];
  usingSqlTables: boolean;
}> {
  const sb = getAdminSupabase();
  const periodYm = getCurrentPeriodYm();

  const [tenantsRes, plansRes, usageRes, branchesRes, profilesRes, maxDevMap] = await Promise.all([
    sb.from('tenants').select('*').order('created_at', { ascending: true }),
    sb.from('tenant_plans').select('*'),
    sb.from('tenant_usage').select('*').eq('period_ym', periodYm),
    sb.from('branches').select('id'),
    sb.from('profiles').select('id, tenant_id'),
    loadMaxDevicesMap(sb),
  ]);

  const totalBranches = branchesRes.data?.length || 0;
  const profilesList = profilesRes.data || [];

  if (isMissingTableError(tenantsRes.error) || isMissingTableError(plansRes.error)) {
    const fb = await loadFallbackStore(sb);
    const tenantList = Object.values(fb.tenants);
    const activeDevCounts = await countActiveDevicesByTenant(
      sb,
      tenantList.map((t) => t.id)
    );
    const items: TenantWithPlanAndUsage[] = tenantList.map((t) => {
      const plan = normalizePlanMaxDevices(
        fb.plans[t.id] || createDefaultFullPlan(t.id),
        maxDevMap
      );
      const usage = fb.usage[`${t.id}::${periodYm}`] || {
        tenant_id: t.id,
        period_ym: periodYm,
        ai_requests_count: 0,
        storage_used_mb: 0,
      };
      const usersCount =
        t.id === DEFAULT_TENANT_ID
          ? profilesList.length
          : profilesList.filter((p: any) => p.tenant_id === t.id).length;
      return {
        tenant: t,
        plan,
        usage,
        usersCount,
        branchesCount: t.id === DEFAULT_TENANT_ID ? totalBranches : 0,
        activeDevicesCount: activeDevCounts[t.id] || 0,
      };
    });
    return { items, usingSqlTables: false };
  }

  let tenants: TenantRecord[] = tenantsRes.data || [];
  if (tenants.length === 0) {
    const def = await getTenantPlanAndUsageServer(DEFAULT_TENANT_ID);
    tenants = [def.tenant];
  }

  const activeDevCounts = await countActiveDevicesByTenant(
    sb,
    tenants.map((t) => t.id)
  );

  const plansMap = new Map<string, TenantPlan>();
  for (const p of plansRes.data || []) {
    plansMap.set(p.tenant_id, normalizePlanMaxDevices(p, maxDevMap));
  }
  const usageMap = new Map<string, TenantUsage>();
  for (const u of usageRes.data || []) {
    usageMap.set(u.tenant_id, {
      tenant_id: u.tenant_id,
      period_ym: u.period_ym,
      ai_requests_count: Number(u.ai_requests_count) || 0,
      storage_used_mb: Number(u.storage_used_mb) || 0,
      updated_at: u.updated_at,
    });
  }

  const items: TenantWithPlanAndUsage[] = tenants.map((t) => {
    const plan = plansMap.get(t.id) || normalizePlanMaxDevices(createDefaultFullPlan(t.id), maxDevMap);
    const usage = usageMap.get(t.id) || {
      tenant_id: t.id,
      period_ym: periodYm,
      ai_requests_count: 0,
      storage_used_mb: 0,
    };
    const usersCount = profilesList.filter(
      (p: any) => (p.tenant_id || DEFAULT_TENANT_ID) === t.id
    ).length;
    return {
      tenant: t,
      plan,
      usage,
      usersCount,
      branchesCount: t.id === DEFAULT_TENANT_ID ? totalBranches : 1,
      activeDevicesCount: activeDevCounts[t.id] || 0,
    };
  });

  return { items, usingSqlTables: true };
}

export async function upsertTenantAndPlanServer(params: {
  tenant: Partial<TenantRecord> & { id?: string; name: string };
  plan: Partial<TenantPlan>;
  resetMonthlyAiUsage?: boolean;
}): Promise<{ tenant: TenantRecord; plan: TenantPlan; usingSqlTables: boolean }> {
  const sb = getAdminSupabase();
  const periodYm = getCurrentPeriodYm();
  const tenantId =
    params.tenant.id?.trim() ||
    `emp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;

  const nowIso = new Date().toISOString();
  const tenantRow: TenantRecord = {
    id: tenantId,
    name: params.tenant.name.trim(),
    commercial_name: (params.tenant.commercial_name || params.tenant.name).trim(),
    nit: params.tenant.nit?.trim() || null,
    owner_email: params.tenant.owner_email?.trim().toLowerCase() || null,
    updated_at: nowIso,
  };

  const planCode = (params.plan.plan_code || 'COMERCIAL') as PlanCode;
  const tpl = PLAN_TEMPLATES[planCode] || PLAN_TEMPLATES.COMERCIAL;

  const planRow: TenantPlan = {
    tenant_id: tenantId,
    plan_code: planCode,
    status: params.plan.status || 'ACTIVE',
    expires_at: params.plan.expires_at || null,
    ai_enabled: params.plan.ai_enabled ?? tpl.ai_enabled,
    cloud_storage_enabled: params.plan.cloud_storage_enabled ?? tpl.cloud_storage_enabled,
    billing_enabled: params.plan.billing_enabled ?? tpl.billing_enabled ?? true,
    finanzas_enabled: params.plan.finanzas_enabled ?? tpl.finanzas_enabled,
    crm_enabled: params.plan.crm_enabled ?? tpl.crm_enabled,
    accounting_enabled: params.plan.accounting_enabled ?? tpl.accounting_enabled,
    payroll_enabled: params.plan.payroll_enabled ?? tpl.payroll_enabled,
    institutional_enabled: params.plan.institutional_enabled ?? tpl.institutional_enabled,
    ai_monthly_limit: Math.max(0, Number(params.plan.ai_monthly_limit ?? tpl.ai_monthly_limit) || 0),
    storage_limit_mb: Math.max(0, Number(params.plan.storage_limit_mb ?? tpl.storage_limit_mb) || 0),
    max_branches: Math.max(1, Number(params.plan.max_branches ?? tpl.max_branches) || 1),
    max_users: Math.max(1, Number(params.plan.max_users ?? tpl.max_users) || 1),
    max_devices: Math.max(1, Number(params.plan.max_devices ?? tpl.max_devices) || 1),
    updated_at: nowIso,
  };

  // Siempre respaldar max_devices en system_config por si la columna SQL aún no se migró
  await saveMaxDevicesOverride(sb, tenantId, planRow.max_devices);

  const { error: tErr } = await sb.from('tenants').upsert(tenantRow, { onConflict: 'id' });
  if (isMissingTableError(tErr)) {
    const fb = await loadFallbackStore(sb);
    fb.tenants[tenantId] = {
      ...fb.tenants[tenantId],
      ...tenantRow,
      created_at: fb.tenants[tenantId]?.created_at || nowIso,
    };
    fb.plans[tenantId] = planRow;
    const uKey = `${tenantId}::${periodYm}`;
    if (!fb.usage[uKey] || params.resetMonthlyAiUsage) {
      fb.usage[uKey] = {
        tenant_id: tenantId,
        period_ym: periodYm,
        ai_requests_count: 0,
        storage_used_mb: fb.usage[uKey]?.storage_used_mb || 0,
        updated_at: nowIso,
      };
    }
    await saveFallbackStore(sb, fb);
    return { tenant: fb.tenants[tenantId], plan: planRow, usingSqlTables: false };
  }
  if (tErr) throw tErr;

  const { error: pErr } = await sb
    .from('tenant_plans')
    .upsert(planRow, { onConflict: 'tenant_id' });
  if (pErr) {
    // Fallback si max_devices o billing_enabled aún no existen en public.tenant_plans
    const { max_devices: _md, billing_enabled: _be, ...planRowSafe } = planRow;
    const { error: retryErr } = await sb
      .from('tenant_plans')
      .upsert(planRowSafe, { onConflict: 'tenant_id' });
    if (retryErr) throw retryErr;
  }

  if (params.resetMonthlyAiUsage) {
    await sb
      .from('tenant_usage')
      .upsert(
        {
          tenant_id: tenantId,
          period_ym: periodYm,
          ai_requests_count: 0,
          updated_at: nowIso,
        },
        { onConflict: 'tenant_id,period_ym' }
      );
  }

  return { tenant: tenantRow, plan: planRow, usingSqlTables: true };
}

export interface QuotaCheckResult {
  allowed: boolean;
  code?: 'TENANT_SUSPENDED' | 'PLAN_EXPIRED' | 'PLAN_AI_DISABLED' | 'AI_QUOTA_EXCEEDED' | 'PLAN_STORAGE_DISABLED' | 'STORAGE_QUOTA_EXCEEDED' | 'MAX_USERS_EXCEEDED' | 'MAX_BRANCHES_EXCEEDED';
  message?: string;
  tenantId: string;
  plan: TenantPlan;
  usage: TenantUsage;
}

/**
 * Validación obligatoria en Backend para CUALQUIER llamada a APIs de IA (Gemini).
 * Si pasa, incrementa ai_requests_count en tenant_usage del mes actual.
 */
export async function assertAndConsumeAiQuotaServer(
  req: NextRequest,
  explicitTenantId?: string | null
): Promise<QuotaCheckResult> {
  const authUser = await getRequestAuthUser(req);
  const tenantId =
    explicitTenantId?.trim() ||
    (authUser ? await resolveTenantIdForUser(authUser.id) : DEFAULT_TENANT_ID);

  const { plan, usage, usingSqlTables } = await getTenantPlanAndUsageServer(tenantId);

  if (plan.status === 'SUSPENDED') {
    return {
      allowed: false,
      code: 'TENANT_SUSPENDED',
      message: 'La suscripción de esta empresa está suspendida. Contacta al administrador de la plataforma.',
      tenantId,
      plan,
      usage,
    };
  }

  if (!isPlanEligibleForPaidFeatures(plan)) {
    return {
      allowed: false,
      code: isPlanExpired(plan) ? 'PLAN_EXPIRED' : 'TENANT_SUSPENDED',
      message: isPlanExpired(plan)
        ? 'Tu suscripción ha vencido. Renueva tu plan para continuar usando funciones de IA.'
        : 'Tu suscripción no está activa para ejecutar consultas de IA.',
      tenantId,
      plan,
      usage,
    };
  }

  if (!plan.ai_enabled) {
    return {
      allowed: false,
      code: 'PLAN_AI_DISABLED',
      message:
        'Las funciones de Inteligencia Artificial (NexBot IA / Asistente Contable) están disponibles en Plan Full o con el Plus IA activado.',
      tenantId,
      plan,
      usage,
    };
  }

  if (plan.ai_monthly_limit <= 0 || usage.ai_requests_count >= plan.ai_monthly_limit) {
    return {
      allowed: false,
      code: 'AI_QUOTA_EXCEEDED',
      message: `Has alcanzado tu cuota mensual de IA (${usage.ai_requests_count}/${plan.ai_monthly_limit} consultas). Solicita una ampliación de cuota.`,
      tenantId,
      plan,
      usage,
    };
  }

  // Incrementar contador de uso mensual
  const nextCount = usage.ai_requests_count + 1;
  const nowIso = new Date().toISOString();
  const sb = getAdminSupabase();

  if (usingSqlTables) {
    await sb.from('tenant_usage').upsert(
      {
        tenant_id: tenantId,
        period_ym: usage.period_ym,
        ai_requests_count: nextCount,
        storage_used_mb: usage.storage_used_mb,
        updated_at: nowIso,
      },
      { onConflict: 'tenant_id,period_ym' }
    );
  } else {
    const fb = await loadFallbackStore(sb);
    fb.usage[`${tenantId}::${usage.period_ym}`] = {
      ...usage,
      ai_requests_count: nextCount,
      updated_at: nowIso,
    };
    await saveFallbackStore(sb, fb);
  }

  return {
    allowed: true,
    tenantId,
    plan,
    usage: { ...usage, ai_requests_count: nextCount },
  };
}

/**
 * Validación obligatoria en Backend para subidas / respaldos de archivos en la nube.
 */
export async function assertAndConsumeStorageQuotaServer(
  req: NextRequest,
  fileSizeBytes: number,
  explicitTenantId?: string | null
): Promise<QuotaCheckResult> {
  const authUser = await getRequestAuthUser(req);
  const tenantId =
    explicitTenantId?.trim() ||
    (authUser ? await resolveTenantIdForUser(authUser.id) : DEFAULT_TENANT_ID);

  const { plan, usage, usingSqlTables } = await getTenantPlanAndUsageServer(tenantId);

  if (plan.status === 'SUSPENDED') {
    return {
      allowed: false,
      code: 'TENANT_SUSPENDED',
      message: 'La suscripción de esta empresa está suspendida.',
      tenantId,
      plan,
      usage,
    };
  }

  if (!plan.cloud_storage_enabled) {
    return {
      allowed: false,
      code: 'PLAN_STORAGE_DISABLED',
      message:
        'El almacenamiento de archivos en la nube está disponible en Plan Full o con el Plus Almacenamiento activado. El envío de DTE por correo sigue operando normalmente.',
      tenantId,
      plan,
      usage,
    };
  }

  const deltaMb = Math.max(0.01, Math.round((fileSizeBytes / (1024 * 1024)) * 100) / 100);
  const projectedMb = Math.round((usage.storage_used_mb + deltaMb) * 100) / 100;

  if (plan.storage_limit_mb <= 0 || projectedMb > plan.storage_limit_mb) {
    return {
      allowed: false,
      code: 'STORAGE_QUOTA_EXCEEDED',
      message: `Espacio en nube insuficiente (${usage.storage_used_mb.toFixed(1)} MB usados + ${deltaMb.toFixed(2)} MB > límite de ${plan.storage_limit_mb} MB).`,
      tenantId,
      plan,
      usage,
    };
  }

  const nowIso = new Date().toISOString();
  const sb = getAdminSupabase();

  if (usingSqlTables) {
    await sb.from('tenant_usage').upsert(
      {
        tenant_id: tenantId,
        period_ym: usage.period_ym,
        ai_requests_count: usage.ai_requests_count,
        storage_used_mb: projectedMb,
        updated_at: nowIso,
      },
      { onConflict: 'tenant_id,period_ym' }
    );
  } else {
    const fb = await loadFallbackStore(sb);
    fb.usage[`${tenantId}::${usage.period_ym}`] = {
      ...usage,
      storage_used_mb: projectedMb,
      updated_at: nowIso,
    };
    await saveFallbackStore(sb, fb);
  }

  return {
    allowed: true,
    tenantId,
    plan,
    usage: { ...usage, storage_used_mb: projectedMb },
  };
}

export async function assertResourceLimitServer(
  req: NextRequest,
  resource: 'users' | 'branches',
  explicitTenantId?: string | null
): Promise<QuotaCheckResult> {
  const authUser = await getRequestAuthUser(req);
  const tenantId =
    explicitTenantId?.trim() ||
    (authUser ? await resolveTenantIdForUser(authUser.id) : DEFAULT_TENANT_ID);

  const { plan, usage } = await getTenantPlanAndUsageServer(tenantId);
  const sb = getAdminSupabase();

  if (plan.status === 'SUSPENDED') {
    return {
      allowed: false,
      code: 'TENANT_SUSPENDED',
      message: 'La suscripción de esta empresa está suspendida.',
      tenantId,
      plan,
      usage,
    };
  }

  if (resource === 'users') {
    const { data: profiles } = await sb.from('profiles').select('id, tenant_id');
    const currentCount = (profiles || []).filter(
      (p: any) => (p.tenant_id || DEFAULT_TENANT_ID) === tenantId
    ).length;
    if (currentCount >= plan.max_users) {
      return {
        allowed: false,
        code: 'MAX_USERS_EXCEEDED',
        message: `Límite de usuarios alcanzado para tu plan (${currentCount}/${plan.max_users}). Solicita ampliar tu plan.`,
        tenantId,
        plan,
        usage,
      };
    }
  } else {
    const { data: branches } = await sb.from('branches').select('id');
    const currentCount = branches?.length || 0;
    if (currentCount >= plan.max_branches) {
      return {
        allowed: false,
        code: 'MAX_BRANCHES_EXCEEDED',
        message: `Límite de sucursales alcanzado para tu plan (${currentCount}/${plan.max_branches}). Solicita ampliar tu plan.`,
        tenantId,
        plan,
        usage,
      };
    }
  }

  return { allowed: true, tenantId, plan, usage };
}
