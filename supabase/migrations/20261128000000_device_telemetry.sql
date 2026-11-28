-- ============================================================================
-- Device Live Telemetry & Cross-Device Cloud Sync Migration
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.device_telemetry (
  printer_name TEXT PRIMARY KEY,
  ip TEXT DEFAULT '',
  auto_poll BOOLEAN NOT NULL DEFAULT TRUE,
  state TEXT,
  state_label TEXT,
  percentage INTEGER,
  remaining_seconds INTEGER,
  filename TEXT DEFAULT '',
  protocol TEXT,
  last_error TEXT,
  error_code TEXT,
  checked_at TIMESTAMPTZ,
  check_requested_at TIMESTAMPTZ,
  bridge_heartbeat_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.device_telemetry ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can manage device telemetry" ON public.device_telemetry;
CREATE POLICY "Admins can manage device telemetry"
  ON public.device_telemetry FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'device_telemetry'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.device_telemetry;
  END IF;
END $$;
