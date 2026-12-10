-- ============================================================================
-- ERP-NEXWAY — MIGRACIÓN MULTI-TENANT: PLANES, FEATURE FLAGS, CUOTAS IA/STORAGE
-- ============================================================================
-- Script idempotente (IF NOT EXISTS / ON CONFLICT DO NOTHING).
-- Ejecutar en el SQL Editor de Supabase sin afectar los datos actuales.

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. TABLA DE EMPRESAS / TENANTS
CREATE TABLE IF NOT EXISTS public.tenants (
  id text PRIMARY KEY,
  name text NOT NULL,
  commercial_name text,
  nit text,
  owner_email text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 2. TABLA DE PLANES Y FEATURE FLAGS POR EMPRESA (1 por tenant)
CREATE TABLE IF NOT EXISTS public.tenant_plans (
  tenant_id text PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  plan_code text NOT NULL DEFAULT 'FULL'
    CHECK (plan_code IN ('COMERCIAL', 'FULL', 'CUSTOM')),
  status text NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE', 'TRIAL', 'PAST_DUE', 'SUSPENDED')),
  expires_at timestamptz,

  -- Interruptores de Plus (costos variables)
  ai_enabled boolean NOT NULL DEFAULT true,
  cloud_storage_enabled boolean NOT NULL DEFAULT true,

  -- Interruptores de Módulos (Core siempre activo: billing, logistica, compras, directorio)
  finanzas_enabled boolean NOT NULL DEFAULT true,
  crm_enabled boolean NOT NULL DEFAULT true,
  accounting_enabled boolean NOT NULL DEFAULT true,
  payroll_enabled boolean NOT NULL DEFAULT true,
  institutional_enabled boolean NOT NULL DEFAULT true,

  -- Cuotas y límites
  ai_monthly_limit integer NOT NULL DEFAULT 500 CHECK (ai_monthly_limit >= 0),
  storage_limit_mb integer NOT NULL DEFAULT 5000 CHECK (storage_limit_mb >= 0),
  max_branches integer NOT NULL DEFAULT 10 CHECK (max_branches >= 1),
  max_users integer NOT NULL DEFAULT 25 CHECK (max_users >= 1),
  max_devices integer NOT NULL DEFAULT 15 CHECK (max_devices >= 1),

  updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.tenant_plans
  ADD COLUMN IF NOT EXISTS max_devices integer NOT NULL DEFAULT 15;

-- 3. TABLA DE CONSUMO MENSUAL POR EMPRESA (YYYY-MM)
CREATE TABLE IF NOT EXISTS public.tenant_usage (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id text NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  period_ym text NOT NULL,
  ai_requests_count integer NOT NULL DEFAULT 0 CHECK (ai_requests_count >= 0),
  storage_used_mb numeric(12, 2) NOT NULL DEFAULT 0.00 CHECK (storage_used_mb >= 0),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT unique_tenant_usage_period UNIQUE (tenant_id, period_ym)
);

CREATE INDEX IF NOT EXISTS idx_tenant_usage_tenant_period
  ON public.tenant_usage (tenant_id, period_ym);

-- 4. EXTENDER public.profiles CON tenant_id (compatibilidad total con usuarios actuales)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS tenant_id text DEFAULT 'tenant-principal';

UPDATE public.profiles
  SET tenant_id = 'tenant-principal'
  WHERE tenant_id IS NULL OR trim(tenant_id) = '';

-- 5. COMPATIBILIDAD HACIA ATRÁS: EMPRESA PRINCIPAL CON PLAN 'FULL' ACTIVO
INSERT INTO public.tenants (id, name, commercial_name, owner_email)
VALUES (
  'tenant-principal',
  'Empresa Principal ERP-NEXWAY',
  'ERP-NEXWAY Principal',
  'pablopiche1g3@gmail.com'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.tenant_plans (
  tenant_id,
  plan_code,
  status,
  expires_at,
  ai_enabled,
  cloud_storage_enabled,
  finanzas_enabled,
  crm_enabled,
  accounting_enabled,
  payroll_enabled,
  institutional_enabled,
  ai_monthly_limit,
  storage_limit_mb,
  max_branches,
  max_users
)
VALUES (
  'tenant-principal',
  'FULL',
  'ACTIVE',
  NULL,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  1000,
  10000,
  20,
  50
)
ON CONFLICT (tenant_id) DO NOTHING;

INSERT INTO public.tenant_usage (tenant_id, period_ym, ai_requests_count, storage_used_mb)
VALUES (
  'tenant-principal',
  to_char(timezone('utc'::text, now()), 'YYYY-MM'),
  0,
  0.00
)
ON CONFLICT (tenant_id, period_ym) DO NOTHING;

-- 6. ROW LEVEL SECURITY (RLS)
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_usage ENABLE ROW LEVEL SECURITY;

-- Lectura segura: cada usuario autenticado solo puede leer su propio tenant/plan/uso
DO $$ BEGIN
  CREATE POLICY "Users read own tenant" ON public.tenants
    FOR SELECT TO authenticated
    USING (
      id = COALESCE(
        (SELECT p.tenant_id FROM public.profiles p WHERE p.id = auth.uid()::text LIMIT 1),
        'tenant-principal'
      )
    );
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE POLICY "Users read own tenant plan" ON public.tenant_plans
    FOR SELECT TO authenticated
    USING (
      tenant_id = COALESCE(
        (SELECT p.tenant_id FROM public.profiles p WHERE p.id = auth.uid()::text LIMIT 1),
        'tenant-principal'
      )
    );
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE POLICY "Users read own tenant usage" ON public.tenant_usage
    FOR SELECT TO authenticated
    USING (
      tenant_id = COALESCE(
        (SELECT p.tenant_id FROM public.profiles p WHERE p.id = auth.uid()::text LIMIT 1),
        'tenant-principal'
      )
    );
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- Nota: Las escrituras en tenants / tenant_plans / tenant_usage se realizan
-- exclusivamente vía API routes de servidor autenticadas con service_role
-- (que omite RLS), impidiendo que cualquier cliente modifique su propio plan o cuota.
