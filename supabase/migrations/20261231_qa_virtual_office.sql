-- Script SQL para NexWay ERP — Oficina Virtual QA (Supabase)
-- Ejecutar en SQL Editor de su proyecto Supabase (entorno Studio / rama test)

CREATE TABLE IF NOT EXISTS public.qa_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'completed', 'failed')),
  target_url text NOT NULL,
  branch text NOT NULL DEFAULT 'test',
  total_tests integer NOT NULL DEFAULT 0,
  passed_tests integer NOT NULL DEFAULT 0,
  failed_tests integer NOT NULL DEFAULT 0,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.qa_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL REFERENCES public.qa_runs(id) ON DELETE CASCADE,
  agent_name text NOT NULL CHECK (agent_name IN ('playwright', 'auditor')),
  module text NOT NULL,
  route text NOT NULL,
  action text NOT NULL,
  status text NOT NULL CHECK (status IN ('info', 'running', 'passed', 'warning', 'failed')),
  duration_ms integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.qa_findings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL REFERENCES public.qa_runs(id) ON DELETE CASCADE,
  severity text NOT NULL CHECK (severity IN ('ALTA', 'MEDIA', 'BAJA')),
  category text NOT NULL DEFAULT 'Proceso',
  module text NOT NULL,
  route text NOT NULL,
  title text NOT NULL,
  description text NOT NULL,
  recommendation text NOT NULL,
  status text NOT NULL DEFAULT 'abierto',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Índices recomendados para consultas en tiempo real
CREATE INDEX IF NOT EXISTS idx_qa_events_run_id ON public.qa_events (run_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_qa_findings_run_id ON public.qa_findings (run_id, severity);

-- Activar Supabase Realtime de forma idempotente en las 3 tablas de la Oficina Virtual QA
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'qa_runs'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.qa_runs;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'qa_events'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.qa_events;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'qa_findings'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.qa_findings;
  END IF;
END $$;

-- Políticas RLS para entorno Studio (rama test)
ALTER TABLE public.qa_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qa_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qa_findings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "qa_runs_studio_read" ON public.qa_runs;
CREATE POLICY "qa_runs_studio_read" ON public.qa_runs
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "qa_runs_studio_write" ON public.qa_runs;
CREATE POLICY "qa_runs_studio_write" ON public.qa_runs
  FOR INSERT TO anon, authenticated WITH CHECK (branch <> 'main');

DROP POLICY IF EXISTS "qa_runs_studio_update" ON public.qa_runs;
CREATE POLICY "qa_runs_studio_update" ON public.qa_runs
  FOR UPDATE TO anon, authenticated USING (branch <> 'main') WITH CHECK (branch <> 'main');

DROP POLICY IF EXISTS "qa_events_studio_read" ON public.qa_events;
CREATE POLICY "qa_events_studio_read" ON public.qa_events
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "qa_events_studio_write" ON public.qa_events;
CREATE POLICY "qa_events_studio_write" ON public.qa_events
  FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "qa_findings_studio_read" ON public.qa_findings;
CREATE POLICY "qa_findings_studio_read" ON public.qa_findings
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "qa_findings_studio_write" ON public.qa_findings;
CREATE POLICY "qa_findings_studio_write" ON public.qa_findings
  FOR INSERT TO anon, authenticated WITH CHECK (true);
