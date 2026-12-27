-- ============================================================================
-- SPRINT 1: ENDURECIMIENTO RLS, PROTECCIÓN DE BÓVEDA FISCAL Y SCHEMA_VERSION
-- ============================================================================

-- 1. Control formal de versiones de migración
CREATE TABLE IF NOT EXISTS public.schema_version (
  version TEXT PRIMARY KEY,
  description TEXT NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Habilitar RLS en las 4 tablas expuestas sin RLS
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'cierre_turnos_log',
    'facturas_proveedores_json',
    'cxc_payments',
    'cxp_payments'
  ]
  LOOP
    IF to_regclass('public.' || tbl) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_auth_read', tbl);
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_auth_write', tbl);
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (true)',
        tbl || '_auth_read',
        tbl
      );
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (true)',
        tbl || '_auth_write',
        tbl
      );
    END IF;
  END LOOP;
END $$;

-- 3. Cerrar acceso anónimo (anon) en app_users y modulos_personalizados
DO $$
BEGIN
  IF to_regclass('public.app_users') IS NOT NULL THEN
    ALTER TABLE public.app_users ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "Allow read access to app_users" ON public.app_users;
    DROP POLICY IF EXISTS "Allow all access to app_users" ON public.app_users;
    DROP POLICY IF EXISTS app_users_authenticated_only ON public.app_users;
    CREATE POLICY app_users_authenticated_only ON public.app_users
      FOR SELECT TO authenticated USING (true);
  END IF;

  IF to_regclass('public.modulos_personalizados') IS NOT NULL THEN
    ALTER TABLE public.modulos_personalizados ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "Permitir lectura de modulos" ON public.modulos_personalizados;
    DROP POLICY IF EXISTS "Permitir insercion de modulos" ON public.modulos_personalizados;
    DROP POLICY IF EXISTS modulos_personalizados_auth_only ON public.modulos_personalizados;
    CREATE POLICY modulos_personalizados_auth_only ON public.modulos_personalizados
      FOR ALL TO authenticated USING (true) WITH CHECK (true);
  END IF;
END $$;

-- 4. Endurecer system_config: bloquear lectura y escritura cliente de bóvedas/secretos sensibles
DO $$
BEGIN
  IF to_regclass('public.system_config') IS NOT NULL THEN
    ALTER TABLE public.system_config ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS system_config_read_authenticated ON public.system_config;
    DROP POLICY IF EXISTS system_config_write_authenticated ON public.system_config;
    DROP POLICY IF EXISTS system_config_update_authenticated ON public.system_config;

    CREATE POLICY system_config_read_authenticated ON public.system_config
      FOR SELECT TO authenticated
      USING (
        key NOT IN (
          'security_otps_server_vault',
          'credit_override_settings',
          'hacienda_fiscal_tenants_vault',
          'hacienda_fiscal_tenants_meta',
          'app_users_registry',
          'gmail_oauth_connection',
          'nexway_superadmin_tenants_fallback'
        )
      );

    CREATE POLICY system_config_write_authenticated ON public.system_config
      FOR INSERT TO authenticated
      WITH CHECK (
        key NOT IN (
          'security_otps_server_vault',
          'credit_override_settings',
          'hacienda_fiscal_config',
          'hacienda_fiscal_tenants_vault',
          'hacienda_fiscal_tenants_meta',
          'app_users_registry',
          'gmail_oauth_connection',
          'nexway_superadmin_tenants_fallback'
        )
      );

    CREATE POLICY system_config_update_authenticated ON public.system_config
      FOR UPDATE TO authenticated
      USING (
        key NOT IN (
          'security_otps_server_vault',
          'credit_override_settings',
          'hacienda_fiscal_config',
          'hacienda_fiscal_tenants_vault',
          'hacienda_fiscal_tenants_meta',
          'app_users_registry',
          'gmail_oauth_connection',
          'nexway_superadmin_tenants_fallback'
        )
      )
      WITH CHECK (
        key NOT IN (
          'security_otps_server_vault',
          'credit_override_settings',
          'hacienda_fiscal_config',
          'hacienda_fiscal_tenants_vault',
          'hacienda_fiscal_tenants_meta',
          'app_users_registry',
          'gmail_oauth_connection',
          'nexway_superadmin_tenants_fallback'
        )
      );
  END IF;
END $$;

-- 5. Trigger BEFORE INSERT anti-escalación de privilegios en public.profiles
CREATE OR REPLACE FUNCTION public.fn_prevent_profile_insert_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  IF auth.role() = 'authenticated' THEN
    IF lower(coalesce(NEW.role, '')) IN ('admin', 'administrador', 'gerencia', 'gerente', 'superadmin', 'super_admin') THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = auth.uid()
          AND lower(coalesce(p.role, '')) IN ('admin', 'administrador', 'gerencia', 'gerente', 'superadmin', 'super_admin')
      ) THEN
        NEW.role := 'cajero';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF to_regclass('public.profiles') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_prevent_profile_insert_escalation ON public.profiles;
    CREATE TRIGGER trg_prevent_profile_insert_escalation
      BEFORE INSERT ON public.profiles
      FOR EACH ROW
      EXECUTE FUNCTION public.fn_prevent_profile_insert_escalation();
  END IF;
END $$;

INSERT INTO public.schema_version (version, description)
VALUES ('20261227_sprint1_security_rls_hardening', 'RLS hardening, system_config vault protection, anti-escalation insert trigger & schema_version')
ON CONFLICT (version) DO NOTHING;
