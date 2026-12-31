-- Tabla public.qa_dte_queue para la pestaña "Proveedor DTE (JSON)" en Oficina Virtual QA
-- Idempotente y segura para el entorno Studio (rama test)

CREATE TABLE IF NOT EXISTS public.qa_dte_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid REFERENCES public.qa_runs(id) ON DELETE SET NULL,
  orden_origen text NOT NULL,
  tipo_dte text NOT NULL DEFAULT '03' CHECK (tipo_dte IN ('01', '03', '05')),
  proveedor_nombre text NOT NULL,
  documento_numero text NOT NULL,
  codigo_generacion text NOT NULL,
  estado text NOT NULL DEFAULT 'PENDIENTE' CHECK (estado IN ('PENDIENTE', 'RECIBIDA_EN_COMPRAS', 'INGRESADA')),
  payload_json jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_qa_dte_queue_created ON public.qa_dte_queue (created_at DESC);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'qa_dte_queue'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.qa_dte_queue;
  END IF;
END $$;

ALTER TABLE public.qa_dte_queue ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "qa_dte_queue_studio_read" ON public.qa_dte_queue;
CREATE POLICY "qa_dte_queue_studio_read" ON public.qa_dte_queue
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "qa_dte_queue_studio_write" ON public.qa_dte_queue;
CREATE POLICY "qa_dte_queue_studio_write" ON public.qa_dte_queue
  FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "qa_dte_queue_studio_update" ON public.qa_dte_queue;
CREATE POLICY "qa_dte_queue_studio_update" ON public.qa_dte_queue
  FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
