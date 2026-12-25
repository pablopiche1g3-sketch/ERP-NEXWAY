-- ============================================================================
-- ERP-NEXWAY: Reparación de GRANTs SQL y RLS para system_config y tablas public
-- Resuelve: "permission denied for table system_config" (42501) y bloqueos de
-- permisos en tablas operativas para usuarios autenticados.
-- Seguro e idempotente (puede ejecutarse varias veces sin borrar datos).
-- ============================================================================

-- 1. Asegurar permisos base de esquema, tablas y secuencias para authenticated y service_role
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated, service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO authenticated, service_role;

-- 2. Garantizar específicamente public.system_config (Bloc, Cajas, Bodegas, Combos, Visibilidad)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'system_config'
  ) THEN
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.system_config TO authenticated, service_role';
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
        USING (public.is_erp_admin_or_supervisor())
    $pol$;
  END IF;
END $$;

-- 3. Refrescar caché de PostgREST
NOTIFY pgrst, 'reload schema';
