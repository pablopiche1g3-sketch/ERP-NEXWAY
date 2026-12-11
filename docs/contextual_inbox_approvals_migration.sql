-- ============================================================================
-- ERP-NEXWAY — MIGRACIÓN: COMUNICACIÓN CONTEXTUAL Y APROBACIONES ('MI BUZÓN')
-- ============================================================================
-- Script idempotente (IF NOT EXISTS). Solo texto, estados y referencias livianas.
-- Cero uso de Supabase Storage. Multi-Tenant (tenant_id) + Supabase Realtime.

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. HILOS CONTEXTUALES AMARRADOS A DOCUMENTOS / SKUs REALES (SIN CHAT LIBRE)
CREATE TABLE IF NOT EXISTS public.erp_inbox_threads (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id text NOT NULL DEFAULT 'tenant-principal',
  branch_id text,
  warehouse_id text,

  -- Referencia obligatoria al documento o SKU del ERP
  entity_type text NOT NULL CHECK (entity_type IN (
    'TRASLADO', 'PEDIDO_STOCK', 'PRODUCTO_SKU',
    'COMPRA_DTE', 'AJUSTE_INVENTARIO',
    'CXP_PAGO', 'QUEDAN', 'CREDITO_CLIENTE', 'NOTA_CREDITO_DTE'
  )),
  entity_id text NOT NULL,
  entity_label text NOT NULL,
  entity_route text NOT NULL,

  -- Clasificación y enrutamiento por área/rol
  category text NOT NULL CHECK (category IN ('BODEGA', 'CONSULTA', 'APROBACION')),
  priority text NOT NULL DEFAULT 'NORMAL' CHECK (priority IN ('NORMAL', 'ALTA', 'URGENTE')),
  status text NOT NULL DEFAULT 'ABIERTO' CHECK (status IN (
    'ABIERTO', 'EN_PREPARACION', 'LISTO_DESPACHO', 'SIN_STOCK',
    'PENDIENTE_APROBACION', 'CORRECCION_SOLICITADA', 'APROBADO', 'RECHAZADO', 'RESUELTO'
  )),

  -- Creador y destinatario
  created_by_id text,
  created_by_email text NOT NULL,
  created_by_name text NOT NULL,
  target_area text NOT NULL,
  target_user_email text,

  -- Resumen estructurado liviano (monto, proveedor, sku, cliente, motivo, etc.)
  subject text NOT NULL,
  summary_payload jsonb NOT NULL DEFAULT '{}'::jsonb,

  -- SLA de respuesta y trazabilidad de aprobación con PIN interno
  first_response_at timestamptz,
  resolved_at timestamptz,
  resolved_by_email text,
  resolved_by_name text,
  pin_verified boolean NOT NULL DEFAULT false,
  last_message_preview text,
  last_message_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_erp_inbox_threads_tenant_status
  ON public.erp_inbox_threads (tenant_id, status, last_message_at DESC);

CREATE INDEX IF NOT EXISTS idx_erp_inbox_threads_entity
  ON public.erp_inbox_threads (tenant_id, entity_type, entity_id);

CREATE INDEX IF NOT EXISTS idx_erp_inbox_threads_area
  ON public.erp_inbox_threads (tenant_id, target_area, status);

-- 2. MENSAJES Y EVENTOS DE ESTADO DENTRO DE CADA HILO (SOLO TEXTO)
CREATE TABLE IF NOT EXISTS public.erp_inbox_messages (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  thread_id uuid NOT NULL REFERENCES public.erp_inbox_threads(id) ON DELETE CASCADE,
  tenant_id text NOT NULL DEFAULT 'tenant-principal',
  sender_email text NOT NULL,
  sender_name text NOT NULL,
  sender_role text,
  message_type text NOT NULL DEFAULT 'COMMENT' CHECK (message_type IN (
    'COMMENT', 'QUICK_STATUS', 'APPROVAL_ACTION', 'SYSTEM_EVENT'
  )),
  body text NOT NULL,
  action_code text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_erp_inbox_messages_thread
  ON public.erp_inbox_messages (thread_id, created_at ASC);

-- 3. CONTROL DE LECTURA POR USUARIO (CONTADOR EXACTO DE NO LEÍDOS)
CREATE TABLE IF NOT EXISTS public.erp_inbox_reads (
  thread_id uuid NOT NULL REFERENCES public.erp_inbox_threads(id) ON DELETE CASCADE,
  user_email text NOT NULL,
  last_read_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY (thread_id, user_email)
);

-- 4. FEATURE FLAG OPCIONAL EN tenant_plans (ACTIVO POR DEFECTO DESDE PLAN COMERCIAL)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'tenant_plans'
  ) THEN
    ALTER TABLE public.tenant_plans
      ADD COLUMN IF NOT EXISTS inbox_enabled boolean NOT NULL DEFAULT true;
  END IF;
END $$;

-- 5. HABILITAR RLS MULTI-TENANT LIVIANO
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS tenant_id text DEFAULT 'tenant-principal';

ALTER TABLE public.erp_inbox_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_inbox_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_inbox_reads ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "erp_inbox_threads_auth_all" ON public.erp_inbox_threads;
CREATE POLICY "erp_inbox_threads_auth_all"
  ON public.erp_inbox_threads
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

DROP POLICY IF EXISTS "erp_inbox_messages_auth_all" ON public.erp_inbox_messages;
CREATE POLICY "erp_inbox_messages_auth_all"
  ON public.erp_inbox_messages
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

DROP POLICY IF EXISTS "erp_inbox_reads_auth_all" ON public.erp_inbox_reads;
CREATE POLICY "erp_inbox_reads_auth_all"
  ON public.erp_inbox_reads
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- 6. PUBLICAR EN SUPABASE REALTIME (IDEMPOTENTE)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'erp_inbox_threads'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.erp_inbox_threads;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'erp_inbox_messages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.erp_inbox_messages;
  END IF;
END $$;
