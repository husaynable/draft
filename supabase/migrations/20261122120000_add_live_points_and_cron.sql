-- Live FPL points tracking, smart sync scheduling state, and SQL-gated pg_cron job

-- 1. Table storing real-time live FPL points per pick (kept isolated from finalized `results`)
CREATE TABLE IF NOT EXISTS public.live_pick_points (
  pick_id bigint PRIMARY KEY REFERENCES public.picks (id) ON DELETE CASCADE,
  season text NOT NULL DEFAULT '2026-2027',
  gameweek integer NOT NULL,
  raw_points integer NOT NULL DEFAULT 0,
  effective_points integer NOT NULL DEFAULT 0,
  minutes integer NOT NULL DEFAULT 0,
  stats_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_live_pick_points_season_gw
  ON public.live_pick_points (season, gameweek);

ALTER TABLE public.live_pick_points ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'live_pick_points'
      AND policyname = 'Allow public read access to live_pick_points'
  ) THEN
    CREATE POLICY "Allow public read access to live_pick_points"
      ON public.live_pick_points
      FOR SELECT
      USING (true);
  END IF;
END $$;

-- Enable Supabase Realtime broadcasts for live_pick_points so the web UI updates live
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1
       FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'live_pick_points'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.live_pick_points;
  END IF;
END $$;

-- 2. Table storing smart fixture-aware polling schedule per (season, gameweek)
CREATE TABLE IF NOT EXISTS public.live_sync_state (
  season text NOT NULL DEFAULT '2026-2027',
  gameweek integer NOT NULL,
  next_check_at timestamptz,
  fixtures_checked_at timestamptz,
  active_fixtures_count integer NOT NULL DEFAULT 0,
  last_live_poll_at timestamptz,
  is_completed boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (season, gameweek)
);

ALTER TABLE public.live_sync_state ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'live_sync_state'
      AND policyname = 'Allow public read access to live_sync_state'
  ) THEN
    CREATE POLICY "Allow public read access to live_sync_state"
      ON public.live_sync_state
      FOR SELECT
      USING (true);
  END IF;
END $$;

-- 3. Enable pg_cron & pg_net extensions for scheduled Edge Function invocation
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- 4. SQL-gated trigger function: only invokes the Edge Function when an unprocessed GW
--    has picks and is due for checking (zero wasted invocations outside match windows).
CREATE OR REPLACE FUNCTION public.trigger_live_points_check()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_catalog
AS $$
DECLARE
  v_project_url text;
  v_function_secret text;
  v_due_exists boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM public.gameweeks gw
    LEFT JOIN public.live_sync_state st
      ON st.season = gw.season AND st.gameweek = gw.gameweek
    WHERE gw.is_processed = false
      AND EXISTS (
        SELECT 1
        FROM public.picks p
        WHERE p.season = gw.season AND p.gameweek = gw.gameweek
      )
      AND (
        st.gameweek IS NULL
        OR (
          st.is_completed = false
          AND COALESCE(st.next_check_at, now()) <= now()
        )
      )
  )
  INTO v_due_exists;

  IF NOT v_due_exists THEN
    RETURN;
  END IF;

  SELECT decrypted_secret
    INTO v_project_url
    FROM vault.decrypted_secrets
   WHERE name = 'project_url'
   LIMIT 1;

  SELECT decrypted_secret
    INTO v_function_secret
    FROM vault.decrypted_secrets
   WHERE name = 'function_secret'
   LIMIT 1;

  IF v_project_url IS NULL OR v_function_secret IS NULL THEN
    RAISE NOTICE 'Skipping live_points_notifier: missing vault secrets project_url or function_secret';
    RETURN;
  END IF;

  PERFORM net.http_post(
    url := rtrim(v_project_url, '/') || '/functions/v1/live_points_notifier',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'X-Function-Secret', v_function_secret
    ),
    body := jsonb_build_object('source', 'pg_cron', 'triggered_at', now())
  );
END;
$$;

-- 5. Schedule minute-level SQL-gated check + daily pg_net response log cleanup
DO $$
DECLARE
  v_job_id bigint;
BEGIN
  SELECT jobid INTO v_job_id FROM cron.job WHERE jobname = 'live-points-check';
  IF v_job_id IS NOT NULL THEN
    PERFORM cron.unschedule(v_job_id);
  END IF;

  PERFORM cron.schedule(
    'live-points-check',
    '* * * * *',
    'SELECT public.trigger_live_points_check();'
  );

  SELECT jobid INTO v_job_id FROM cron.job WHERE jobname = 'cleanup-pg-net-responses';
  IF v_job_id IS NOT NULL THEN
    PERFORM cron.unschedule(v_job_id);
  END IF;

  PERFORM cron.schedule(
    'cleanup-pg-net-responses',
    '0 4 * * *',
    $cleanup$DELETE FROM net._http_response WHERE created < now() - interval '3 days';$cleanup$
  );
END $$;
