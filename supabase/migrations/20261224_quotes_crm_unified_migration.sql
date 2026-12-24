-- ============================================================================
-- ERP-NEXWAY — MIGRACIÓN INCREMENTAL UNIFICADA (2026-12-24)
-- 1. Columnas faltantes para Compras (supplier_name) e Institucional (metadatos DTE)
-- 2. Cotizaciones Rápidas + CRM Ejecutivo sobre 1 sola fuente de datos (tenant_id + RLS)
-- 3. Promociones Comerciales, Versionado, Seguimientos y Auditoría Inmutable (audit_logs)
-- 4. Gancho Nivel 3 (churn_probability, close_probability) en customers
-- 100% idempotente, cero borrado de datos existentes.
-- ============================================================================

-- 0. Garantizar helpers base de tenant y RBAC
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS permissions jsonb DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS tenant_id text DEFAULT 'tenant-principal';

CREATE OR REPLACE FUNCTION public.current_user_tenant_id()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (
      SELECT COALESCE(
        NULLIF(TRIM(p.tenant_id::text), ''),
        NULLIF(TRIM(p.permissions->>'tenant_id'), '')
      )
      FROM public.profiles p
      WHERE p.id::text = auth.uid()::text
      LIMIT 1
    ),
    'tenant-principal'
  );
$$;

REVOKE ALL ON FUNCTION public.current_user_tenant_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_user_tenant_id() TO authenticated, service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'is_erp_admin_or_supervisor' AND p.pronargs = 0
  ) THEN
    EXECUTE $fn$
      CREATE FUNCTION public.is_erp_admin_or_supervisor()
      RETURNS boolean
      LANGUAGE sql
      STABLE
      SECURITY DEFINER
      SET search_path = public
      AS $body$
        SELECT COALESCE(
          (SELECT lower(trim(role)) FROM public.profiles WHERE id::text = auth.uid()::text LIMIT 1),
          'pedidos'
        ) IN (
          'admin', 'administrador', 'gerencia', 'gerente', 'superadmin', 'super_admin', 'encargado', 'supervisor'
        );
      $body$;
    $fn$;
    EXECUTE 'REVOKE ALL ON FUNCTION public.is_erp_admin_or_supervisor() FROM PUBLIC, anon';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.is_erp_admin_or_supervisor() TO authenticated, service_role';
  END IF;
END $$;

-- 1. Paridad de columnas en compras y clientes (Obs. #7 + gancho Nivel 3 ML)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'purchases') THEN
    ALTER TABLE public.purchases ADD COLUMN IF NOT EXISTS supplier_name text;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'customers') THEN
    ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS churn_probability numeric(5,4);
    ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS close_probability numeric(5,4);
  END IF;
END $$;

-- 2. Configuración comercial por tenant
CREATE TABLE IF NOT EXISTS public.commercial_settings (
  tenant_id text PRIMARY KEY DEFAULT 'tenant-principal',
  default_quote_validity_days integer NOT NULL DEFAULT 5,
  default_followup_hours integer NOT NULL DEFAULT 48,
  min_margin_pct numeric(6,2) NOT NULL DEFAULT 15.00,
  stagnant_quote_hours integer NOT NULL DEFAULT 72,
  factory_discount_pct numeric(6,2) NOT NULL DEFAULT 12.00,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.commercial_settings (tenant_id)
VALUES ('tenant-principal')
ON CONFLICT (tenant_id) DO NOTHING;

ALTER TABLE public.commercial_settings ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.commercial_settings TO authenticated;

DROP POLICY IF EXISTS "commercial_settings_tenant_select" ON public.commercial_settings;
CREATE POLICY "commercial_settings_tenant_select"
  ON public.commercial_settings FOR SELECT TO authenticated
  USING (tenant_id = public.current_user_tenant_id());

DROP POLICY IF EXISTS "commercial_settings_supervisor_write" ON public.commercial_settings;
CREATE POLICY "commercial_settings_supervisor_write"
  ON public.commercial_settings FOR ALL TO authenticated
  USING (tenant_id = public.current_user_tenant_id() AND public.is_erp_admin_or_supervisor())
  WITH CHECK (tenant_id = public.current_user_tenant_id() AND public.is_erp_admin_or_supervisor());

-- 3. Promociones comerciales vigentes (compartidas entre Cotizaciones y CRM)
CREATE TABLE IF NOT EXISTS public.promociones_comerciales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL DEFAULT 'tenant-principal',
  nombre text NOT NULL,
  tipo text NOT NULL DEFAULT 'DESCUENTO_LINEA' CHECK (tipo IN ('COMBO', 'VOLUMEN', 'FABRICA', 'REACTIVACION', 'DESCUENTO_LINEA')),
  regla_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  descuento_max_pct numeric(6,2) NOT NULL DEFAULT 0.00,
  fecha_inicio timestamptz NOT NULL DEFAULT now(),
  fecha_fin timestamptz,
  activa boolean NOT NULL DEFAULT true,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_promociones_comerciales_tenant_activa
  ON public.promociones_comerciales (tenant_id, activa, fecha_fin);

ALTER TABLE public.promociones_comerciales ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.promociones_comerciales TO authenticated;

DROP POLICY IF EXISTS "promociones_comerciales_tenant_select" ON public.promociones_comerciales;
CREATE POLICY "promociones_comerciales_tenant_select"
  ON public.promociones_comerciales FOR SELECT TO authenticated
  USING (tenant_id = public.current_user_tenant_id());

DROP POLICY IF EXISTS "promociones_comerciales_supervisor_write" ON public.promociones_comerciales;
CREATE POLICY "promociones_comerciales_supervisor_write"
  ON public.promociones_comerciales FOR ALL TO authenticated
  USING (tenant_id = public.current_user_tenant_id() AND public.is_erp_admin_or_supervisor())
  WITH CHECK (tenant_id = public.current_user_tenant_id() AND public.is_erp_admin_or_supervisor());

-- 4. Extender public.quotations existente SIN borrar ni alterar registros previos
ALTER TABLE public.quotations
  ADD COLUMN IF NOT EXISTS tenant_id text NOT NULL DEFAULT 'tenant-principal',
  ADD COLUMN IF NOT EXISTS quote_number text,
  ADD COLUMN IF NOT EXISTS customer_id uuid,
  ADD COLUMN IF NOT EXISTS branch_id text,
  ADD COLUMN IF NOT EXISTS warehouse_id text,
  ADD COLUMN IF NOT EXISTS vendedor_id text,
  ADD COLUMN IF NOT EXISTS vendedor_nombre text,
  ADD COLUMN IF NOT EXISTS estado_comercial text NOT NULL DEFAULT 'BORRADOR',
  ADD COLUMN IF NOT EXISTS version_num integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS fecha_vigencia timestamptz,
  ADD COLUMN IF NOT EXISTS proxima_accion_fecha timestamptz,
  ADD COLUMN IF NOT EXISTS sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS sent_channel text,
  ADD COLUMN IF NOT EXISTS promo_id uuid REFERENCES public.promociones_comerciales(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS is_factory_quote boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS descuento_total_pct numeric(6,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS margen_estimado_pct numeric(6,2),
  ADD COLUMN IF NOT EXISTS override_approved_by text,
  ADD COLUMN IF NOT EXISTS override_approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS motivo_perdida text,
  ADD COLUMN IF NOT EXISTS motivo_perdida_nota text,
  ADD COLUMN IF NOT EXISTS converted_invoice_id text,
  ADD COLUMN IF NOT EXISTS payment_method text,
  ADD COLUMN IF NOT EXISTS credit_days integer,
  ADD COLUMN IF NOT EXISTS notes text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- Backfill no destructivo de estado_comercial sobre cotizaciones legadas
UPDATE public.quotations
SET estado_comercial = CASE
  WHEN upper(coalesce(status, '')) = 'FACTURADA' THEN 'FACTURADA'
  WHEN upper(coalesce(status, '')) = 'PERDIDA' THEN 'PERDIDA'
  WHEN upper(coalesce(status, '')) = 'VENCIDA' THEN 'VENCIDA'
  WHEN upper(coalesce(status, '')) = 'LISTA_PARA_CAJA' THEN 'LISTA_PARA_CAJA'
  WHEN upper(coalesce(status, '')) = 'PENDIENTE' THEN 'LISTA_PARA_CAJA'
  ELSE COALESCE(NULLIF(estado_comercial, ''), 'BORRADOR')
END
WHERE estado_comercial = 'BORRADOR' AND upper(coalesce(status, '')) IN ('FACTURADA', 'PERDIDA', 'VENCIDA', 'LISTA_PARA_CAJA', 'PENDIENTE');

CREATE INDEX IF NOT EXISTS idx_quotations_tenant_estado
  ON public.quotations (tenant_id, estado_comercial, proxima_accion_fecha);

CREATE INDEX IF NOT EXISTS idx_quotations_tenant_vendedor
  ON public.quotations (tenant_id, vendedor_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_quotations_tenant_customer
  ON public.quotations (tenant_id, customer_id);

ALTER TABLE public.quotations ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.quotations TO authenticated;

DROP POLICY IF EXISTS "quotations_auth_all" ON public.quotations;
DROP POLICY IF EXISTS "quotations_tenant_select" ON public.quotations;
DROP POLICY IF EXISTS "quotations_tenant_insert" ON public.quotations;
DROP POLICY IF EXISTS "quotations_tenant_update" ON public.quotations;
DROP POLICY IF EXISTS "quotations_tenant_delete" ON public.quotations;

CREATE POLICY "quotations_tenant_select"
  ON public.quotations FOR SELECT TO authenticated
  USING (tenant_id = public.current_user_tenant_id());

CREATE POLICY "quotations_tenant_insert"
  ON public.quotations FOR INSERT TO authenticated
  WITH CHECK (tenant_id = public.current_user_tenant_id());

CREATE POLICY "quotations_tenant_update"
  ON public.quotations FOR UPDATE TO authenticated
  USING (tenant_id = public.current_user_tenant_id())
  WITH CHECK (tenant_id = public.current_user_tenant_id());

CREATE POLICY "quotations_tenant_delete"
  ON public.quotations FOR DELETE TO authenticated
  USING (tenant_id = public.current_user_tenant_id() AND public.is_erp_admin_or_supervisor());

-- 5. Historial de versiones de cotización (v1 -> v2 -> ...)
CREATE TABLE IF NOT EXISTS public.cotizacion_versiones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL DEFAULT 'tenant-principal',
  cotizacion_id uuid NOT NULL REFERENCES public.quotations(id) ON DELETE CASCADE,
  version_num integer NOT NULL DEFAULT 1,
  items_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  subtotal numeric(12,2) NOT NULL DEFAULT 0.00,
  iva numeric(12,2) NOT NULL DEFAULT 0.00,
  total numeric(12,2) NOT NULL DEFAULT 0.00,
  descuento_total_pct numeric(6,2) NOT NULL DEFAULT 0.00,
  margen_estimado_pct numeric(6,2),
  nota text,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cotizacion_versiones_quote
  ON public.cotizacion_versiones (tenant_id, cotizacion_id, version_num DESC);

ALTER TABLE public.cotizacion_versiones ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON public.cotizacion_versiones TO authenticated;

DROP POLICY IF EXISTS "cotizacion_versiones_tenant_select" ON public.cotizacion_versiones;
CREATE POLICY "cotizacion_versiones_tenant_select"
  ON public.cotizacion_versiones FOR SELECT TO authenticated
  USING (tenant_id = public.current_user_tenant_id());

DROP POLICY IF EXISTS "cotizacion_versiones_tenant_insert" ON public.cotizacion_versiones;
CREATE POLICY "cotizacion_versiones_tenant_insert"
  ON public.cotizacion_versiones FOR INSERT TO authenticated
  WITH CHECK (tenant_id = public.current_user_tenant_id());

-- 6. Bitácora cronológica unificada de seguimientos (Cotizaciones + CRM 360°)
CREATE TABLE IF NOT EXISTS public.cotizacion_seguimientos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL DEFAULT 'tenant-principal',
  cotizacion_id uuid REFERENCES public.quotations(id) ON DELETE CASCADE,
  cliente_id uuid,
  tipo text NOT NULL CHECK (
    tipo IN (
      'CREADA', 'ENVIADA', 'RECORDATORIO', 'LLAMADA', 'WHATSAPP', 'EMAIL',
      'CAMBIO_VERSION', 'APROBACION_PIN', 'REASIGNACION', 'LISTA_CAJA', 'FACTURADA', 'PERDIDA'
    )
  ),
  usuario_id text,
  usuario_nombre text,
  nota text,
  proxima_accion_fecha timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cotizacion_seguimientos_quote
  ON public.cotizacion_seguimientos (tenant_id, cotizacion_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cotizacion_seguimientos_cliente
  ON public.cotizacion_seguimientos (tenant_id, cliente_id, created_at DESC);

ALTER TABLE public.cotizacion_seguimientos ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON public.cotizacion_seguimientos TO authenticated;

DROP POLICY IF EXISTS "cotizacion_seguimientos_tenant_select" ON public.cotizacion_seguimientos;
CREATE POLICY "cotizacion_seguimientos_tenant_select"
  ON public.cotizacion_seguimientos FOR SELECT TO authenticated
  USING (tenant_id = public.current_user_tenant_id());

DROP POLICY IF EXISTS "cotizacion_seguimientos_tenant_insert" ON public.cotizacion_seguimientos;
CREATE POLICY "cotizacion_seguimientos_tenant_insert"
  ON public.cotizacion_seguimientos FOR INSERT TO authenticated
  WITH CHECK (tenant_id = public.current_user_tenant_id());

-- 7. Auditoría Inmutable (solo INSERT para autenticados; SELECT solo Admin/Supervisor; cero UPDATE/DELETE)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL DEFAULT 'tenant-principal',
  entity_type text NOT NULL,
  entity_id text,
  action text NOT NULL,
  antes jsonb,
  despues jsonb,
  motivo text,
  usuario_id text,
  aprobado_por text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_tenant_created
  ON public.audit_logs (tenant_id, created_at DESC);

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
REVOKE UPDATE, DELETE ON public.audit_logs FROM authenticated, anon, PUBLIC;
GRANT SELECT, INSERT ON public.audit_logs TO authenticated;

DROP POLICY IF EXISTS "audit_logs_supervisor_select" ON public.audit_logs;
CREATE POLICY "audit_logs_supervisor_select"
  ON public.audit_logs FOR SELECT TO authenticated
  USING (tenant_id = public.current_user_tenant_id() AND public.is_erp_admin_or_supervisor());

DROP POLICY IF EXISTS "audit_logs_tenant_insert_only" ON public.audit_logs;
CREATE POLICY "audit_logs_tenant_insert_only"
  ON public.audit_logs FOR INSERT TO authenticated
  WITH CHECK (tenant_id = public.current_user_tenant_id());
