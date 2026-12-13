-- ============================================================================
-- ERP-NEXWAY — FLUJO OFICIAL DE PEDIDOS Y COMPRAS CON RESPALDO
-- Hojas de Pedido Independientes (Bodega / Sala de Ventas) -> OC de Rigor
-- con Aprobación PIN -> Envío Formal PDF (Correo/WhatsApp) -> Cruce 3 Vías
-- ============================================================================
-- Script idempotente (seguro de ejecutar en Supabase SQL Editor sin borrar datos).

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Helper seguro de Tenant para RLS (cast explícito text en profiles.id vs auth.uid)
CREATE OR REPLACE FUNCTION public.current_user_tenant_id()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT COALESCE(
    (
      SELECT NULLIF(TRIM(p.permissions->>'tenant_id'), '')
      FROM public.profiles p
      WHERE p.id::text = auth.uid()::text
      LIMIT 1
    ),
    'tenant-principal'
  );
$$;

-- ============================================================================
-- 1. HOJAS DE PEDIDO POR ÁREA (BODEGA vs SALA_VENTAS)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.purchase_requisitions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL DEFAULT 'tenant-principal',
  sucursal_id text,
  warehouse_id text,
  code text NOT NULL UNIQUE,
  origin_area text NOT NULL CHECK (origin_area IN ('BODEGA', 'SALA_VENTAS')),
  status text NOT NULL DEFAULT 'ABIERTA'
    CHECK (status IN ('ABIERTA', 'PARCIAL_OC', 'EN_OC', 'CERRADA')),
  created_by text NOT NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_pr_tenant_area ON public.purchase_requisitions(tenant_id, origin_area, status);

CREATE TABLE IF NOT EXISTS public.purchase_requisition_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL DEFAULT 'tenant-principal',
  requisition_id uuid NOT NULL REFERENCES public.purchase_requisitions(id) ON DELETE CASCADE,
  origin_area text NOT NULL CHECK (origin_area IN ('BODEGA', 'SALA_VENTAS')),
  sucursal_id text,
  supplier_id uuid REFERENCES public.suppliers(id) ON DELETE SET NULL,
  supplier_name text NOT NULL,
  product_sku text NOT NULL,
  product_name text NOT NULL,
  presentation text NOT NULL DEFAULT 'Unidad',
  current_stock numeric(12, 2) NOT NULL DEFAULT 0,
  requested_qty numeric(12, 2) NOT NULL CHECK (requested_qty > 0),
  estimated_unit_cost numeric(12, 4) NOT NULL DEFAULT 0,
  priority text NOT NULL DEFAULT 'NORMAL' CHECK (priority IN ('NORMAL', 'URGENTE')),
  note text,
  status text NOT NULL DEFAULT 'PENDIENTE'
    CHECK (status IN ('PENDIENTE', 'EN_OC', 'ENVIADA', 'RECIBIDA_PARCIAL', 'RECIBIDA', 'CANCELADA')),
  linked_po_id uuid,
  linked_po_number text,
  requested_by text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_pri_tenant_supplier ON public.purchase_requisition_items(tenant_id, supplier_name, status);
CREATE INDEX IF NOT EXISTS idx_pri_origin_status ON public.purchase_requisition_items(origin_area, status);
CREATE INDEX IF NOT EXISTS idx_pri_linked_po ON public.purchase_requisition_items(linked_po_id);

-- ============================================================================
-- 2. ÓRDENES DE COMPRA "DE RIGOR" CON APROBACIÓN PIN Y DESPACHO FORMAL
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.purchase_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL DEFAULT 'tenant-principal',
  sucursal_id text,
  po_number text NOT NULL UNIQUE,
  supplier_id uuid REFERENCES public.suppliers(id) ON DELETE SET NULL,
  supplier_name text NOT NULL,
  supplier_nit text,
  supplier_email text,
  supplier_phone text,
  destination_warehouse text NOT NULL,
  origin_scope text NOT NULL DEFAULT 'CONSOLIDADA'
    CHECK (origin_scope IN ('BODEGA', 'SALA_VENTAS', 'CONSOLIDADA')),
  payment_terms text NOT NULL DEFAULT 'Crédito 30 días',
  expected_date date,
  subtotal numeric(12, 2) NOT NULL DEFAULT 0,
  iva numeric(12, 2) NOT NULL DEFAULT 0,
  total numeric(12, 2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'BORRADOR'
    CHECK (status IN ('BORRADOR', 'APROBADA', 'ENVIADA', 'RECIBIDA_PARCIAL', 'RECIBIDA', 'CANCELADA')),
  approved_by text,
  approved_at timestamptz,
  sent_channel text CHECK (sent_channel IN ('EMAIL', 'WHATSAPP', 'AMBOS')),
  sent_at timestamptz,
  sent_by text,
  has_discrepancy boolean NOT NULL DEFAULT false,
  discrepancy_summary text,
  linked_purchase_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  notes text,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_po_tenant_status ON public.purchase_orders(tenant_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_po_supplier ON public.purchase_orders(supplier_name);

CREATE TABLE IF NOT EXISTS public.purchase_order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL DEFAULT 'tenant-principal',
  po_id uuid NOT NULL REFERENCES public.purchase_orders(id) ON DELETE CASCADE,
  sku text NOT NULL,
  description text NOT NULL,
  presentation text NOT NULL DEFAULT 'Unidad',
  qty_bodega numeric(12, 2) NOT NULL DEFAULT 0,
  qty_sala numeric(12, 2) NOT NULL DEFAULT 0,
  ordered_qty numeric(12, 2) NOT NULL CHECK (ordered_qty > 0),
  agreed_unit_cost numeric(12, 4) NOT NULL DEFAULT 0,
  received_qty numeric(12, 2) NOT NULL DEFAULT 0,
  dte_unit_cost numeric(12, 4),
  discrepancy_flag boolean NOT NULL DEFAULT false,
  discrepancy_note text,
  requisition_item_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_poi_po_id ON public.purchase_order_items(po_id);
CREATE INDEX IF NOT EXISTS idx_poi_sku ON public.purchase_order_items(sku);

-- FK diferida en purchase_requisition_items -> purchase_orders
DO $$ BEGIN
  ALTER TABLE public.purchase_requisition_items
    ADD CONSTRAINT fk_pri_linked_po
    FOREIGN KEY (linked_po_id) REFERENCES public.purchase_orders(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ============================================================================
-- 3. EXTENSIONES COMPATIBLES EN TABLAS EXISTENTES (purchases / inventory)
-- ============================================================================
ALTER TABLE public.purchases ADD COLUMN IF NOT EXISTS linked_po_id uuid;
ALTER TABLE public.purchases ADD COLUMN IF NOT EXISTS po_number text;
ALTER TABLE public.purchases ADD COLUMN IF NOT EXISTS no_po_override_by text;
ALTER TABLE public.purchases ADD COLUMN IF NOT EXISTS no_po_override_reason text;
ALTER TABLE public.purchases ADD COLUMN IF NOT EXISTS has_discrepancy boolean DEFAULT false;

ALTER TABLE public.inventory ADD COLUMN IF NOT EXISTS default_supplier_id uuid;
ALTER TABLE public.inventory ADD COLUMN IF NOT EXISTS default_supplier_name text;

-- ============================================================================
-- 4. SEGURIDAD RLS ESTRICTA POR TENANT_ID
-- ============================================================================
ALTER TABLE public.purchase_requisitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_requisition_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_order_items ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  DROP POLICY IF EXISTS "rls_pr_tenant" ON public.purchase_requisitions;
  CREATE POLICY "rls_pr_tenant" ON public.purchase_requisitions
    FOR ALL TO authenticated
    USING (tenant_id = public.current_user_tenant_id())
    WITH CHECK (tenant_id = public.current_user_tenant_id());
END $$;

DO $$ BEGIN
  DROP POLICY IF EXISTS "rls_pri_tenant" ON public.purchase_requisition_items;
  CREATE POLICY "rls_pri_tenant" ON public.purchase_requisition_items
    FOR ALL TO authenticated
    USING (tenant_id = public.current_user_tenant_id())
    WITH CHECK (tenant_id = public.current_user_tenant_id());
END $$;

DO $$ BEGIN
  DROP POLICY IF EXISTS "rls_po_tenant" ON public.purchase_orders;
  CREATE POLICY "rls_po_tenant" ON public.purchase_orders
    FOR ALL TO authenticated
    USING (tenant_id = public.current_user_tenant_id())
    WITH CHECK (tenant_id = public.current_user_tenant_id());
END $$;

DO $$ BEGIN
  DROP POLICY IF EXISTS "rls_poi_tenant" ON public.purchase_order_items;
  CREATE POLICY "rls_poi_tenant" ON public.purchase_order_items
    FOR ALL TO authenticated
    USING (tenant_id = public.current_user_tenant_id())
    WITH CHECK (tenant_id = public.current_user_tenant_id());
END $$;

-- Habilitar Realtime para sincronización viva entre Bodega, Sala de Ventas y Compras
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.purchase_requisitions; EXCEPTION WHEN OTHERS THEN NULL; END $$;
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.purchase_requisition_items; EXCEPTION WHEN OTHERS THEN NULL; END $$;
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.purchase_orders; EXCEPTION WHEN OTHERS THEN NULL; END $$;
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.purchase_order_items; EXCEPTION WHEN OTHERS THEN NULL; END $$;
