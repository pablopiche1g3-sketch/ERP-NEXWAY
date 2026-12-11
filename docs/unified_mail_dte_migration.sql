-- ============================================================================
-- ERP-NEXWAY — MIGRACIÓN: SISTEMA INTERNO DE CORREO UNIFICADO (SALIDA + ENTRADA)
-- ============================================================================
-- Proveedor unificado: Resend (Salida transaccional + Inbound Webhook).
-- Script 100% idempotente (IF NOT EXISTS / ON CONFLICT DO NOTHING).
-- Compatible con Multi-Tenant (tenant_id), Planes/Cuotas y Storage opcional.

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. EXTENDER public.tenants CON ALIAS RECEPTOR, REPLY-TO Y MODO DE CORREO
ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS inbound_alias text,
  ADD COLUMN IF NOT EXISTS reply_to_email text,
  ADD COLUMN IF NOT EXISTS mail_mode text NOT NULL DEFAULT 'simulation',
  ADD COLUMN IF NOT EXISTS auto_send_cf_without_email boolean NOT NULL DEFAULT false;

-- Asignar alias único automático a empresas existentes que aún no tengan uno
UPDATE public.tenants
SET inbound_alias = 'compras.' || regexp_replace(lower(COALESCE(NULLIF(trim(id), ''), 'empresa')), '[^a-z0-9]+', '-', 'g')
WHERE inbound_alias IS NULL OR trim(inbound_alias) = '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_tenants_inbound_alias_unique
  ON public.tenants (lower(inbound_alias))
  WHERE inbound_alias IS NOT NULL;

-- 2. EXTENDER public.tenant_plans Y public.tenant_usage CON CUOTAS DE CORREO
ALTER TABLE public.tenant_plans
  ADD COLUMN IF NOT EXISTS mail_monthly_limit integer NOT NULL DEFAULT 500;

UPDATE public.tenant_plans
SET mail_monthly_limit = CASE
  WHEN plan_code = 'FULL' THEN 2500
  WHEN plan_code = 'CUSTOM' THEN 1000
  ELSE 300
END
WHERE mail_monthly_limit IS NULL OR mail_monthly_limit = 500;

ALTER TABLE public.tenant_usage
  ADD COLUMN IF NOT EXISTS emails_sent_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS emails_received_count integer NOT NULL DEFAULT 0;

-- Garantizar columna tenant_id en profiles para políticas RLS
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS tenant_id text DEFAULT 'tenant-principal';

-- 3. TABLA DE AUDITORÍA DE CORREOS SALIENTES (public.mail_logs)
CREATE TABLE IF NOT EXISTS public.mail_logs (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id text NOT NULL DEFAULT 'tenant-principal',
  direction text NOT NULL DEFAULT 'OUTBOUND' CHECK (direction IN ('OUTBOUND', 'INBOUND')),
  doc_category text NOT NULL DEFAULT 'DTE_VENTA' CHECK (doc_category IN (
    'DTE_VENTA', 'COTIZACION', 'ESTADO_CUENTA', 'COMPRA_DTE', 'OTRO'
  )),
  doc_ref text,
  to_email text NOT NULL,
  cc_email text,
  reply_to text,
  subject text NOT NULL,
  provider text NOT NULL DEFAULT 'resend',
  mode text NOT NULL DEFAULT 'simulation' CHECK (mode IN ('simulation', 'live')),
  provider_message_id text,
  status text NOT NULL DEFAULT 'SENT' CHECK (status IN ('SENT', 'SIMULATED', 'FAILED', 'SKIPPED')),
  has_json boolean NOT NULL DEFAULT false,
  has_pdf boolean NOT NULL DEFAULT false,
  error_message text,
  created_by_email text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_mail_logs_tenant_date
  ON public.mail_logs (tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_mail_logs_doc_ref
  ON public.mail_logs (tenant_id, doc_ref);

-- 4. TABLA DE BANDEJA DTE DE COMPRAS (public.dte_inbox)
CREATE TABLE IF NOT EXISTS public.dte_inbox (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id text NOT NULL DEFAULT 'tenant-principal',
  inbound_alias text NOT NULL,
  provider_email_id text,
  from_email text,
  subject text,
  documento_numero text NOT NULL,
  codigo_generacion text NOT NULL,
  tipo_dte text NOT NULL DEFAULT '03',
  fecha_emision text,
  proveedor_nombre text NOT NULL DEFAULT 'Proveedor DTE',
  proveedor_nit text,
  total numeric(14, 2) NOT NULL DEFAULT 0.00,
  items_count integer NOT NULL DEFAULT 0,
  payload_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  json_filename text,
  pdf_filename text,
  pdf_storage_path text,
  pdf_size_bytes integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'PENDIENTE' CHECK (status IN (
    'PENDIENTE', 'INGRESADO', 'DESCARTADO', 'SPAM'
  )),
  linked_purchase_id text,
  received_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  processed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_dte_inbox_tenant_status
  ON public.dte_inbox (tenant_id, status, received_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_dte_inbox_tenant_codgen_unique
  ON public.dte_inbox (tenant_id, codigo_generacion)
  WHERE codigo_generacion IS NOT NULL AND trim(codigo_generacion) <> '';

-- 5. RLS MULTI-TENANT CON CAST SEGURO (profiles.id text = auth.uid()::text)
ALTER TABLE public.mail_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dte_inbox ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "mail_logs_tenant_all" ON public.mail_logs;
CREATE POLICY "mail_logs_tenant_all"
  ON public.mail_logs
  FOR ALL
  TO authenticated
  USING (
    tenant_id::text = COALESCE(
      (SELECT p.tenant_id::text FROM public.profiles p WHERE p.id::text = auth.uid()::text LIMIT 1),
      'tenant-principal'
    )
  )
  WITH CHECK (
    tenant_id::text = COALESCE(
      (SELECT p.tenant_id::text FROM public.profiles p WHERE p.id::text = auth.uid()::text LIMIT 1),
      'tenant-principal'
    )
  );

DROP POLICY IF EXISTS "dte_inbox_tenant_all" ON public.dte_inbox;
CREATE POLICY "dte_inbox_tenant_all"
  ON public.dte_inbox
  FOR ALL
  TO authenticated
  USING (
    tenant_id::text = COALESCE(
      (SELECT p.tenant_id::text FROM public.profiles p WHERE p.id::text = auth.uid()::text LIMIT 1),
      'tenant-principal'
    )
  )
  WITH CHECK (
    tenant_id::text = COALESCE(
      (SELECT p.tenant_id::text FROM public.profiles p WHERE p.id::text = auth.uid()::text LIMIT 1),
      'tenant-principal'
    )
  );

-- 6. BUCKET PRIVADO EN SUPABASE STORAGE PARA PDFs DE PROVEEDORES (SOLO PLAN CON STORAGE)
INSERT INTO storage.buckets (id, name, public)
VALUES ('dte-attachments', 'dte-attachments', false)
ON CONFLICT (id) DO NOTHING;

-- 7. PUBLICAR public.dte_inbox EN SUPABASE REALTIME (IDEMPOTENTE)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'dte_inbox'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.dte_inbox;
  END IF;
END $$;
