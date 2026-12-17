-- ============================================================================
-- Migración: Modo Solo Inventario + Descargo Automático por DTE JSON Externo
-- Fecha: 2026-12-17
-- ============================================================================

-- 1. Interruptor billing_enabled en tenant_plans (default true para compatibilidad)
ALTER TABLE public.tenant_plans
  ADD COLUMN IF NOT EXISTS billing_enabled boolean NOT NULL DEFAULT true;

-- 2. Tabla de historial auditable de descargos por venta externa (DTE JSON)
CREATE TABLE IF NOT EXISTS public.external_sale_dte_logs (
  id text PRIMARY KEY,
  tenant_id text NOT NULL DEFAULT 'tenant-principal',
  source text NOT NULL DEFAULT 'DRAG_DROP' CHECK (source IN ('AUTO_EMAIL', 'DRAG_DROP', 'MANUAL', 'API')),
  direction text NOT NULL DEFAULT 'OUTBOUND_SALE' CHECK (direction IN ('OUTBOUND_SALE', 'RETURN_NC', 'INVALIDATION')),
  tipo_dte text NOT NULL DEFAULT '01',
  codigo_generacion text,
  numero_control text,
  fecha_emision text,
  customer_name text,
  customer_nit text,
  warehouse_id text,
  warehouse_name text,
  status text NOT NULL DEFAULT 'PENDIENTE_CONFIRMACION' CHECK (
    status IN (
      'DESCONTADO',
      'REINGRESADO',
      'REQUIERE_MAPEO',
      'STOCK_INSUFICIENTE',
      'PENDIENTE_CONFIRMACION',
      'DUPLICADO',
      'OMITIDO_SIN_ALMACEN',
      'REVERTIDO'
    )
  ),
  total_amount numeric NOT NULL DEFAULT 0,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  payload_json jsonb,
  email_from text,
  error_detail text,
  processed_by text,
  processed_at timestamptz,
  reverted_at timestamptz,
  reverted_by text,
  revert_reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_external_sale_dte_logs_tenant_codgen
  ON public.external_sale_dte_logs (tenant_id, codigo_generacion)
  WHERE codigo_generacion IS NOT NULL AND codigo_generacion <> '';

CREATE INDEX IF NOT EXISTS idx_external_sale_dte_logs_tenant_created
  ON public.external_sale_dte_logs (tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_external_sale_dte_logs_status
  ON public.external_sale_dte_logs (tenant_id, status);

ALTER TABLE public.external_sale_dte_logs ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.external_sale_dte_logs TO authenticated;

DROP POLICY IF EXISTS "external_sale_dte_logs_auth_select" ON public.external_sale_dte_logs;
CREATE POLICY "external_sale_dte_logs_auth_select"
  ON public.external_sale_dte_logs FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "external_sale_dte_logs_auth_insert" ON public.external_sale_dte_logs;
CREATE POLICY "external_sale_dte_logs_auth_insert"
  ON public.external_sale_dte_logs FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "external_sale_dte_logs_auth_update" ON public.external_sale_dte_logs;
CREATE POLICY "external_sale_dte_logs_auth_update"
  ON public.external_sale_dte_logs FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "external_sale_dte_logs_admin_delete" ON public.external_sale_dte_logs;
CREATE POLICY "external_sale_dte_logs_admin_delete"
  ON public.external_sale_dte_logs FOR DELETE TO authenticated USING (is_erp_admin_or_supervisor());

-- 3. Tabla de mapeo persistente de códigos externos <-> SKU interno
CREATE TABLE IF NOT EXISTS public.external_sku_mappings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL DEFAULT 'tenant-principal',
  external_code text NOT NULL,
  external_name text,
  internal_sku text,
  unit_factor numeric NOT NULL DEFAULT 1,
  ignore_stock boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_external_sku_mappings_tenant_code
  ON public.external_sku_mappings (tenant_id, external_code);

ALTER TABLE public.external_sku_mappings ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.external_sku_mappings TO authenticated;

DROP POLICY IF EXISTS "external_sku_mappings_auth_select" ON public.external_sku_mappings;
CREATE POLICY "external_sku_mappings_auth_select"
  ON public.external_sku_mappings FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "external_sku_mappings_auth_insert" ON public.external_sku_mappings;
CREATE POLICY "external_sku_mappings_auth_insert"
  ON public.external_sku_mappings FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "external_sku_mappings_auth_update" ON public.external_sku_mappings;
CREATE POLICY "external_sku_mappings_auth_update"
  ON public.external_sku_mappings FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "external_sku_mappings_admin_delete" ON public.external_sku_mappings;
CREATE POLICY "external_sku_mappings_admin_delete"
  ON public.external_sku_mappings FOR DELETE TO authenticated USING (is_erp_admin_or_supervisor());
