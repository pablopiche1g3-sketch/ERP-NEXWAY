-- ============================================================================
-- NEXWAY ERP — Etapa 1: Blindaje Crítico de Seguridad, Auditoría e Integridad Contable
-- Fecha: 2026-12-27
-- Idempotente y seguro para correr en SQL Editor de Supabase por cliente.
-- ============================================================================

-- 1. Habilitar RLS en public.schema_version (solo lectura autenticados, escritura service_role)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'schema_version'
  ) THEN
    EXECUTE 'ALTER TABLE public.schema_version ENABLE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS "schema_version_read_authenticated" ON public.schema_version';
    EXECUTE 'CREATE POLICY "schema_version_read_authenticated" ON public.schema_version FOR SELECT TO authenticated USING (true)';
  END IF;
END $$;

-- 2. Reforzar RLS en system_config para proteger preassigned_roles y accounting_closed_periods
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'system_config'
  ) THEN
    EXECUTE 'ALTER TABLE public.system_config ENABLE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS "system_config_block_sensitive_write_etapa1" ON public.system_config';
    EXECUTE $pol$
      CREATE POLICY "system_config_block_sensitive_write_etapa1"
      ON public.system_config
      AS RESTRICTIVE
      FOR ALL
      TO authenticated
      USING (
        key NOT IN (
          'hacienda_fiscal_tenants_vault',
          'hacienda_fiscal_tenants_meta',
          'gmail_oauth_connection',
          'preassigned_roles'
        )
        OR EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id::text = auth.uid()::text
            AND lower(coalesce(p.role, '')) IN ('admin', 'administrador', 'gerencia', 'gerente', 'superadmin', 'super_admin')
        )
      )
      WITH CHECK (
        key NOT IN (
          'hacienda_fiscal_tenants_vault',
          'hacienda_fiscal_tenants_meta',
          'gmail_oauth_connection',
          'preassigned_roles',
          'accounting_closed_periods',
          'credit_override_settings',
          'erp_audit_trail'
        )
        OR EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id::text = auth.uid()::text
            AND lower(coalesce(p.role, '')) IN ('admin', 'administrador', 'gerencia', 'gerente', 'superadmin', 'super_admin')
        )
      )
    $pol$;
  END IF;
END $$;

-- 3. Columna de enlace de reversa formal en public.journal
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'journal'
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'journal' AND column_name = 'reverses_journal_id'
    ) THEN
      ALTER TABLE public.journal ADD COLUMN reverses_journal_id text NULL;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'journal' AND column_name = 'cost_center_id'
    ) THEN
      ALTER TABLE public.journal ADD COLUMN cost_center_id text NULL;
    END IF;
  END IF;
END $$;

-- 4. Triggers de INMUTABILIDAD en public.journal y public.journal_lines
-- Bloquea UPDATE y DELETE directos para usuarios authenticated/anon; las correcciones deben hacerse mediante contra-asiento (reversa).
CREATE OR REPLACE FUNCTION public.fn_prevent_journal_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') OR coalesce(auth.role(), '') IN ('authenticated', 'anon') THEN
    RAISE EXCEPTION 'PARTIDA_INMUTABLE: Los asientos contables no pueden editarse ni eliminarse. Registra un contra-asiento de reversa.';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'journal') THEN
    DROP TRIGGER IF EXISTS trg_journal_immutable ON public.journal;
    CREATE TRIGGER trg_journal_immutable
      BEFORE UPDATE OR DELETE ON public.journal
      FOR EACH ROW
      EXECUTE FUNCTION public.fn_prevent_journal_mutation();
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'journal_lines') THEN
    DROP TRIGGER IF EXISTS trg_journal_lines_immutable ON public.journal_lines;
    CREATE TRIGGER trg_journal_lines_immutable
      BEFORE UPDATE OR DELETE ON public.journal_lines
      FOR EACH ROW
      EXECUTE FUNCTION public.fn_prevent_journal_mutation();
  END IF;
END $$;

-- 5. Trigger transversal de BLOQUEO DE PERÍODO CONTABLE CERRADO (sales, purchases, kardex, journal)
CREATE OR REPLACE FUNCTION public.fn_guard_closed_accounting_period()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ts timestamptz;
  v_period text;
  v_closed jsonb;
BEGIN
  v_ts := COALESCE(NEW.created_at, now());
  v_period := to_char(v_ts AT TIME ZONE 'UTC', 'YYYY-MM');

  SELECT value INTO v_closed
  FROM public.system_config
  WHERE key = 'accounting_closed_periods'
  LIMIT 1;

  IF v_closed IS NOT NULL AND (v_closed ? v_period) AND (v_closed -> v_period) IS NOT NULL AND (v_closed -> v_period)::text <> 'false' AND (v_closed -> v_period)::text <> 'null' THEN
    RAISE EXCEPTION 'PERIODO_CERRADO: El período contable % está cerrado y bloqueado contra nuevos registros en %.', v_period, TG_TABLE_NAME;
  END IF;

  RETURN NEW;
END;
$$;

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['journal', 'sales', 'purchases', 'kardex'] LOOP
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = tbl) THEN
      EXECUTE format('DROP TRIGGER IF EXISTS trg_guard_closed_period_%I ON public.%I', tbl, tbl);
      EXECUTE format(
        'CREATE TRIGGER trg_guard_closed_period_%I BEFORE INSERT ON public.%I FOR EACH ROW EXECUTE FUNCTION public.fn_guard_closed_accounting_period()',
        tbl, tbl
      );
    END IF;
  END LOOP;
END $$;

-- 6. Actualizar fn_post_double_entry_atomic con soporte para cost_center_id y reverses_journal_id
DROP FUNCTION IF EXISTS public.fn_post_double_entry_atomic(text, numeric, text, uuid, jsonb, timestamptz);

CREATE OR REPLACE FUNCTION public.fn_post_double_entry_atomic(
  p_description text,
  p_amount numeric,
  p_type text DEFAULT 'Avanzado',
  p_branch_id uuid DEFAULT NULL,
  p_lines jsonb DEFAULT '[]'::jsonb,
  p_created_at timestamptz DEFAULT now(),
  p_cost_center_id text DEFAULT NULL,
  p_reverses_journal_id text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_period text;
  v_closed jsonb;
  v_total_debit numeric := 0;
  v_total_credit numeric := 0;
  v_journal_id uuid;
  v_line jsonb;
BEGIN
  v_period := to_char(COALESCE(p_created_at, now()) AT TIME ZONE 'UTC', 'YYYY-MM');

  SELECT value INTO v_closed
  FROM public.system_config
  WHERE key = 'accounting_closed_periods'
  LIMIT 1;

  IF v_closed IS NOT NULL AND (v_closed ? v_period) AND (v_closed -> v_period)::text NOT IN ('false', 'null') THEN
    RAISE EXCEPTION 'PERIODO_CERRADO: El período contable % está cerrado.', v_period;
  END IF;

  IF jsonb_typeof(p_lines) = 'array' AND jsonb_array_length(p_lines) > 0 THEN
    FOR v_line IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
      v_total_debit := v_total_debit + COALESCE((v_line->>'debit')::numeric, 0);
      v_total_credit := v_total_credit + COALESCE((v_line->>'credit')::numeric, 0);
    END LOOP;

    IF abs(v_total_debit - v_total_credit) > 0.02 THEN
      RAISE EXCEPTION 'PARTIDA_DESCUADRADA: Debe (%) <> Haber (%)', v_total_debit, v_total_credit;
    END IF;
  END IF;

  INSERT INTO public.journal (description, amount, type, branch_id, cost_center_id, reverses_journal_id, created_at)
  VALUES (p_description, COALESCE(p_amount, v_total_debit), COALESCE(p_type, 'Avanzado'), p_branch_id, p_cost_center_id, p_reverses_journal_id, COALESCE(p_created_at, now()))
  RETURNING id INTO v_journal_id;

  IF jsonb_typeof(p_lines) = 'array' AND jsonb_array_length(p_lines) > 0 THEN
    INSERT INTO public.journal_lines (journal_id, account_code, debit, credit)
    SELECT
      v_journal_id,
      COALESCE(x->>'account_code', '9999'),
      COALESCE((x->>'debit')::numeric, 0),
      COALESCE((x->>'credit')::numeric, 0)
    FROM jsonb_array_elements(p_lines) AS x;
  END IF;

  RETURN jsonb_build_object('ok', true, 'journal_id', v_journal_id);
END;
$$;

-- 7. Registrar migración en public.schema_version
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'schema_version') THEN
    INSERT INTO public.schema_version (version, description)
    VALUES ('20261227_etapa1_critical_hardening', 'RLS schema_version/system_config, inmutabilidad journal, bloqueo periodo cerrado transversal y reversas formales')
    ON CONFLICT (version) DO NOTHING;
  END IF;
END $$;
