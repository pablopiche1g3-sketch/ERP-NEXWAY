-- ============================================================================
-- SPRINT 2: TABLA KARDEX + RPCS ATÓMICOS PARA LOS 4 FLUJOS DE PLATA
-- ============================================================================

-- 0. Garantizar tabla public.kardex con RLS activo
CREATE TABLE IF NOT EXISTS public.kardex (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sku TEXT NOT NULL,
  warehouse_id UUID NULL,
  movement_type TEXT NOT NULL DEFAULT 'MOVIMIENTO',
  location TEXT NULL,
  document_ref TEXT NULL,
  qty_in NUMERIC NOT NULL DEFAULT 0,
  qty_out NUMERIC NOT NULL DEFAULT 0,
  balance NUMERIC NOT NULL DEFAULT 0,
  unit_cost NUMERIC NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_kardex_sku_created ON public.kardex (sku, created_at DESC);

ALTER TABLE public.kardex ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS kardex_auth_read ON public.kardex;
DROP POLICY IF EXISTS kardex_auth_insert ON public.kardex;
CREATE POLICY kardex_auth_read ON public.kardex FOR SELECT TO authenticated USING (true);
CREATE POLICY kardex_auth_insert ON public.kardex FOR INSERT TO authenticated WITH CHECK (true);

-- 1. RPC atómico de movimiento de inventario (usado por POS / Compras / Invalidaciones)
CREATE OR REPLACE FUNCTION public.process_inventory_transaction(
  p_sku TEXT,
  p_warehouse_id UUID,
  p_qty_delta NUMERIC,
  p_reason TEXT DEFAULT 'MOVIMIENTO',
  p_reference TEXT DEFAULT NULL,
  p_allow_negative BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_current NUMERIC := 0;
  v_next NUMERIC := 0;
  v_wh_name TEXT := 'Bodega';
BEGIN
  SELECT name INTO v_wh_name FROM public.warehouses WHERE id = p_warehouse_id;

  SELECT quantity INTO v_current
  FROM public.inventory_stock
  WHERE sku = upper(trim(p_sku)) AND warehouse_id = p_warehouse_id
  FOR UPDATE;

  IF NOT FOUND THEN
    v_current := 0;
  END IF;

  v_next := v_current + p_qty_delta;
  IF NOT p_allow_negative AND v_next < -0.0001 THEN
    RAISE EXCEPTION 'STOCK_INSUFICIENTE: SKU % tiene %.2f y se requiere %.2f', p_sku, v_current, abs(p_qty_delta);
  END IF;

  INSERT INTO public.inventory_stock (sku, warehouse_id, quantity)
  VALUES (upper(trim(p_sku)), p_warehouse_id, greatest(0, v_next))
  ON CONFLICT (sku, warehouse_id)
  DO UPDATE SET quantity = greatest(0, v_next);

  INSERT INTO public.kardex (sku, warehouse_id, movement_type, location, document_ref, qty_in, qty_out, balance, created_at)
  VALUES (
    upper(trim(p_sku)),
    p_warehouse_id,
    p_reason,
    coalesce(v_wh_name, 'Bodega'),
    coalesce(p_reference, p_reason),
    CASE WHEN p_qty_delta > 0 THEN p_qty_delta ELSE 0 END,
    CASE WHEN p_qty_delta < 0 THEN abs(p_qty_delta) ELSE 0 END,
    greatest(0, v_next),
    now()
  );

  RETURN jsonb_build_object(
    'ok', true,
    'sku', upper(trim(p_sku)),
    'previous_qty', v_current,
    'new_qty', greatest(0, v_next)
  );
END;
$$;

-- 2. RPC atómico para asiento contable doble entrada con validación de cuadre y cierre mensual
CREATE OR REPLACE FUNCTION public.fn_post_double_entry_atomic(
  p_description TEXT,
  p_amount NUMERIC,
  p_type TEXT DEFAULT 'Avanzado',
  p_branch_id UUID DEFAULT NULL,
  p_lines JSONB DEFAULT '[]'::JSONB,
  p_created_at TIMESTAMPTZ DEFAULT now()
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_debit NUMERIC := 0;
  v_credit NUMERIC := 0;
  v_period TEXT;
  v_closed JSONB;
  v_journal_id UUID;
BEGIN
  v_period := to_char(coalesce(p_created_at, now()), 'YYYY-MM');
  SELECT value INTO v_closed FROM public.system_config WHERE key = 'accounting_closed_periods';
  IF v_closed IS NOT NULL AND (v_closed ? v_period) THEN
    RAISE EXCEPTION 'PERIODO_CERRADO: El período contable % está cerrado.', v_period;
  END IF;

  SELECT
    coalesce(sum((elem->>'debit')::NUMERIC), 0),
    coalesce(sum((elem->>'credit')::NUMERIC), 0)
  INTO v_debit, v_credit
  FROM jsonb_array_elements(coalesce(p_lines, '[]'::JSONB)) elem;

  IF jsonb_array_length(coalesce(p_lines, '[]'::JSONB)) > 0 AND abs(v_debit - v_credit) > 0.02 THEN
    RAISE EXCEPTION 'PARTIDA_DESCUADRADA: Debe (%) != Haber (%)', v_debit, v_credit;
  END IF;

  INSERT INTO public.journal (description, amount, type, branch_id, created_at)
  VALUES (p_description, p_amount, p_type, p_branch_id, coalesce(p_created_at, now()))
  RETURNING id INTO v_journal_id;

  IF jsonb_array_length(coalesce(p_lines, '[]'::JSONB)) > 0 THEN
    INSERT INTO public.journal_lines (journal_id, account_code, debit, credit)
    SELECT
      v_journal_id,
      elem->>'account_code',
      coalesce((elem->>'debit')::NUMERIC, 0),
      coalesce((elem->>'credit')::NUMERIC, 0)
    FROM jsonb_array_elements(p_lines) elem;
  END IF;

  RETURN jsonb_build_object('ok', true, 'journal_id', v_journal_id);
END;
$$;

-- 3. RPC atómico para cierre de caja (idempotente por fecha para no duplicar asientos en journal)
CREATE OR REPLACE FUNCTION public.fn_close_cash_register_atomic(
  p_date DATE,
  p_cash_total NUMERIC,
  p_expenses_total NUMERIC,
  p_denominations JSONB,
  p_branch_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_already_closed BOOLEAN := FALSE;
BEGIN
  SELECT EXISTS (SELECT 1 FROM public.daily_closings WHERE date = p_date) INTO v_already_closed;

  INSERT INTO public.daily_closings (date, physical_cash_found, expenses, denominations)
  VALUES (p_date, p_cash_total, p_expenses_total, p_denominations)
  ON CONFLICT (date)
  DO UPDATE SET
    physical_cash_found = EXCLUDED.physical_cash_found,
    expenses = EXCLUDED.expenses,
    denominations = EXCLUDED.denominations;

  -- Evitar duplicar asientos en journal si se actualiza el cierre de la misma fecha
  IF NOT v_already_closed THEN
    IF p_cash_total > 0 THEN
      PERFORM public.fn_post_double_entry_atomic(
        'CIERRE DIARIO DE CAJA (' || p_date::TEXT || ')',
        p_cash_total,
        'Ingreso',
        p_branch_id,
        jsonb_build_array(
          jsonb_build_object('account_code', '1101', 'debit', p_cash_total, 'credit', 0),
          jsonb_build_object('account_code', '4101', 'debit', 0, 'credit', p_cash_total)
        ),
        now()
      );
    END IF;
    IF p_expenses_total > 0 THEN
      PERFORM public.fn_post_double_entry_atomic(
        'EGRESOS CIERRE DIARIO DE CAJA (' || p_date::TEXT || ')',
        p_expenses_total,
        'Egreso',
        p_branch_id,
        jsonb_build_array(
          jsonb_build_object('account_code', '6101', 'debit', p_expenses_total, 'credit', 0),
          jsonb_build_object('account_code', '1101', 'debit', 0, 'credit', p_expenses_total)
        ),
        now()
      );
    END IF;
  END IF;

  RETURN jsonb_build_object('ok', true, 'updated_existing', v_already_closed);
END;
$$;

INSERT INTO public.schema_version (version, description)
VALUES ('20261227_sprint2_atomic_money_flows', 'Kardex table + atomic RPCs for inventory/kardex, balanced double-entry journal & idempotent cash closing')
ON CONFLICT (version) DO NOTHING;
