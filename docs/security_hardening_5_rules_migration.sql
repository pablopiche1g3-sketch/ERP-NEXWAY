-- ============================================================================
-- NEXWAY ERP — MIGRACIÓN DE BLINDAJE DE SEGURIDAD EN PRODUCCIÓN (5 REGLAS)
-- Ejecutar en Supabase SQL Editor (100% idempotente, sin pérdida de datos)
-- ============================================================================

-- 1. TABLA DE CÓDIGOS OTP DE UN SOLO USO (REGLA 2)
-- Expiración estricta 5-10 min, invalidación al primer uso, bloqueo tras 3-5 intentos
CREATE TABLE IF NOT EXISTS public.security_otps (
  id uuid PRIMARY KEY,
  email text NOT NULL,
  purpose text NOT NULL CHECK (purpose IN ('LOGIN_2FA', 'PASSWORD_RECOVERY', 'SENSITIVE_AUTH')),
  salt text NOT NULL,
  code_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 4,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  invalidated_at timestamptz,
  ip_address text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_security_otps_lookup
  ON public.security_otps (email, purpose, created_at DESC);

ALTER TABLE public.security_otps ENABLE ROW LEVEL SECURITY;

-- Nadie desde el navegador (anon/authenticated) puede leer ni escribir OTPs; solo service_role
DROP POLICY IF EXISTS "security_otps_deny_client" ON public.security_otps;
CREATE POLICY "security_otps_deny_client"
  ON public.security_otps
  FOR ALL
  USING (false)
  WITH CHECK (false);

-- 2. TABLA DE RATE LIMITING POR IP Y CUENTA (REGLA 4)
CREATE TABLE IF NOT EXISTS public.auth_rate_limits (
  bucket_key text PRIMARY KEY,
  action text NOT NULL,
  ip_address text NOT NULL,
  identifier text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  first_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_attempt_at timestamptz NOT NULL DEFAULT now(),
  locked_until timestamptz
);

CREATE INDEX IF NOT EXISTS idx_auth_rate_limits_locked
  ON public.auth_rate_limits (locked_until);

ALTER TABLE public.auth_rate_limits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "auth_rate_limits_deny_client" ON public.auth_rate_limits;
CREATE POLICY "auth_rate_limits_deny_client"
  ON public.auth_rate_limits
  FOR ALL
  USING (false)
  WITH CHECK (false);

-- 3. FUNCIONES AUXILIARES RBAC EN POSTGRESQL (REGLA 1)
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT lower(trim(role)) FROM public.profiles WHERE id::text = auth.uid()::text LIMIT 1),
    'pedidos'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_erp_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.current_user_role() IN ('admin', 'administrador', 'gerencia', 'gerente', 'superadmin', 'super_admin');
$$;

CREATE OR REPLACE FUNCTION public.is_erp_admin_or_supervisor()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.current_user_role() IN (
    'admin', 'administrador', 'gerencia', 'gerente', 'superadmin', 'super_admin', 'encargado', 'supervisor'
  );
$$;

REVOKE ALL ON FUNCTION public.current_user_role() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_user_role() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.is_erp_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_erp_admin() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.is_erp_admin_or_supervisor() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_erp_admin_or_supervisor() TO authenticated, service_role;

-- 3B. Endurecer funciones SECURITY DEFINER preexistentes detectadas por Supabase Security Advisor
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'handle_new_user' AND p.pronargs = 0
  ) THEN
    EXECUTE 'ALTER FUNCTION public.handle_new_user() SET search_path = public';
    EXECUTE 'REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'current_user_tenant_id' AND p.pronargs = 0
  ) THEN
    EXECUTE 'ALTER FUNCTION public.current_user_tenant_id() SET search_path = public';
    EXECUTE 'REVOKE ALL ON FUNCTION public.current_user_tenant_id() FROM PUBLIC, anon';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.current_user_tenant_id() TO authenticated, service_role';
  END IF;
END $$;

-- 4. TRIGGER ANTI-ESCALACIÓN DE PRIVILEGIOS EN public.profiles (REGLA 1)
-- Garantizar columnas requeridas en public.profiles antes del trigger (100% idempotente)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS permissions jsonb DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS tenant_id text DEFAULT 'tenant-principal';

-- Impide que un usuario autenticado modifique su propio rol, permisos o tenant desde la consola del navegador
CREATE OR REPLACE FUNCTION public.prevent_profile_role_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Permitir cambios realizados por el servidor con service_role/postgres o por un ADMIN real
  IF current_setting('request.jwt.claim.role', true) = 'service_role'
     OR current_user IN ('service_role', 'postgres')
     OR public.is_erp_admin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Acceso denegado: no puedes modificar tu propio rol.';
    END IF;
    IF NEW.permissions IS DISTINCT FROM OLD.permissions THEN
      RAISE EXCEPTION 'Acceso denegado: los permisos solo pueden modificarse por un Administrador.';
    END IF;
    IF NEW.tenant_id IS DISTINCT FROM OLD.tenant_id THEN
      RAISE EXCEPTION 'Acceso denegado: no puedes cambiar tu empresa/tenant.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_profile_role_escalation ON public.profiles;
CREATE TRIGGER trg_prevent_profile_role_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_profile_role_escalation();

-- 5. POLÍTICAS RLS ESTRICTAS EN public.profiles (REGLA 1)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Permitir lectura pública de perfiles" ON public.profiles;
DROP POLICY IF EXISTS "Permitir a usuarios actualizar su propio perfil" ON public.profiles;
DROP POLICY IF EXISTS "Permitir a usuarios crear su propio perfil" ON public.profiles;
DROP POLICY IF EXISTS "profiles_select_own_or_supervisor" ON public.profiles;
DROP POLICY IF EXISTS "profiles_update_own_or_admin" ON public.profiles;
DROP POLICY IF EXISTS "profiles_insert_own_or_admin" ON public.profiles;
DROP POLICY IF EXISTS "profiles_delete_admin_only" ON public.profiles;

CREATE POLICY "profiles_select_own_or_supervisor"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (
    auth.uid()::text = id::text
    OR public.is_erp_admin_or_supervisor()
  );

CREATE POLICY "profiles_update_own_or_admin"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (
    auth.uid()::text = id::text
    OR public.is_erp_admin()
  )
  WITH CHECK (
    auth.uid()::text = id::text
    OR public.is_erp_admin()
  );

CREATE POLICY "profiles_insert_own_or_admin"
  ON public.profiles
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid()::text = id::text
    OR public.is_erp_admin()
  );

CREATE POLICY "profiles_delete_admin_only"
  ON public.profiles
  FOR DELETE
  TO authenticated
  USING (public.is_erp_admin());

-- 6. PROTECCIÓN RLS DE CLAVES SENSIBLES EN public.system_config (REGLAS 1 Y 5)
-- Bloquea lectura cliente de bóveda OTP y hashes de PIN maestro; restringe escritura de claves críticas a Admin/Encargado
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'system_config'
  ) THEN
    EXECUTE 'ALTER TABLE public.system_config ENABLE ROW LEVEL SECURITY';

    EXECUTE 'DROP POLICY IF EXISTS "system_config_read_authenticated" ON public.system_config';
    EXECUTE 'DROP POLICY IF EXISTS "system_config_write_authenticated" ON public.system_config';
    EXECUTE 'DROP POLICY IF EXISTS "system_config_update_authenticated" ON public.system_config';
    EXECUTE 'DROP POLICY IF EXISTS "system_config_delete_admin" ON public.system_config';

    EXECUTE $pol$
      CREATE POLICY "system_config_read_authenticated"
        ON public.system_config
        FOR SELECT
        TO authenticated
        USING (
          key NOT IN ('security_otps_server_vault', 'credit_override_settings')
          OR public.is_erp_admin_or_supervisor()
        )
    $pol$;

    EXECUTE $pol$
      CREATE POLICY "system_config_write_authenticated"
        ON public.system_config
        FOR INSERT
        TO authenticated
        WITH CHECK (
          key NOT IN (
            'security_otps_server_vault',
            'credit_override_settings',
            'app_users_registry',
            'preassigned_roles',
            'hacienda_fiscal_config'
          )
          OR public.is_erp_admin_or_supervisor()
        )
    $pol$;

    EXECUTE $pol$
      CREATE POLICY "system_config_update_authenticated"
        ON public.system_config
        FOR UPDATE
        TO authenticated
        USING (
          key NOT IN (
            'security_otps_server_vault',
            'credit_override_settings',
            'app_users_registry',
            'preassigned_roles',
            'hacienda_fiscal_config'
          )
          OR public.is_erp_admin_or_supervisor()
        )
        WITH CHECK (
          key NOT IN (
            'security_otps_server_vault',
            'credit_override_settings',
            'app_users_registry',
            'preassigned_roles',
            'hacienda_fiscal_config'
          )
          OR public.is_erp_admin_or_supervisor()
        )
    $pol$;

    EXECUTE $pol$
      CREATE POLICY "system_config_delete_admin"
        ON public.system_config
        FOR DELETE
        TO authenticated
        USING (public.is_erp_admin())
    $pol$;
  END IF;
END $$;

-- 7. PROTECCIÓN RLS BASE EN TABLAS OPERATIVAS (CERO ACCESO ANÓNIMO)
-- 7A. Tablas maestras y financieras: DELETE restringido a Admin/Supervisor
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'branches',
    'warehouses',
    'inventory',
    'inventory_stock',
    'sales',
    'purchases',
    'journal',
    'suppliers',
    'customers',
    'kardex',
    'daily_closings',
    'credit_notes',
    'debit_notes',
    'quedan',
    'payroll_records',
    'employee_loans',
    'bank_accounts',
    'bank_transactions'
  ]
  LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = tbl
    ) THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);

      EXECUTE format('DROP POLICY IF EXISTS "%s_auth_select" ON public.%I', tbl, tbl);
      EXECUTE format('DROP POLICY IF EXISTS "%s_auth_insert" ON public.%I', tbl, tbl);
      EXECUTE format('DROP POLICY IF EXISTS "%s_auth_update" ON public.%I', tbl, tbl);
      EXECUTE format('DROP POLICY IF EXISTS "%s_admin_delete" ON public.%I', tbl, tbl);

      EXECUTE format(
        'CREATE POLICY "%s_auth_select" ON public.%I FOR SELECT TO authenticated USING (true)',
        tbl, tbl
      );
      EXECUTE format(
        'CREATE POLICY "%s_auth_insert" ON public.%I FOR INSERT TO authenticated WITH CHECK (true)',
        tbl, tbl
      );
      EXECUTE format(
        'CREATE POLICY "%s_auth_update" ON public.%I FOR UPDATE TO authenticated USING (true) WITH CHECK (true)',
        tbl, tbl
      );
      EXECUTE format(
        'CREATE POLICY "%s_admin_delete" ON public.%I FOR DELETE TO authenticated USING (public.is_erp_admin_or_supervisor())',
        tbl, tbl
      );
    END IF;
  END LOOP;
END $$;

-- 7B. Tablas operativas auxiliares: solo usuarios autenticados (sin acceso anon)
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'sales_items',
    'purchase_items',
    'journal_lines',
    'quotations',
    'transfers',
    'traslados_circuito',
    'solicitudes_reabastecimiento',
    'inventario_sucursal',
    'agenda_tasks',
    'cash_registers',
    'internal_orders',
    'supplier_orders',
    'supplier_credit_notes',
    'supplier_mappings',
    'company_mappings',
    'cost_centers',
    'customer_advances',
    'client_credit_scorings',
    'employee_bonuses',
    'institutional_projects',
    'institutional_purchases',
    'institutional_sales',
    'price_lists',
    'price_list_items',
    'plantillas_impresion',
    'nexbot_context_feed'
  ]
  LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = tbl
    ) THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);

      EXECUTE format('DROP POLICY IF EXISTS "%s_auth_all" ON public.%I', tbl, tbl);
      EXECUTE format(
        'CREATE POLICY "%s_auth_all" ON public.%I FOR ALL TO authenticated USING (true) WITH CHECK (true)',
        tbl, tbl
      );
    END IF;
  END LOOP;
END $$;
