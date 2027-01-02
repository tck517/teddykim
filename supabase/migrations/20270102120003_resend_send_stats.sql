-- 20270102120003_resend_send_stats.sql
--
-- Daily Resend send counter, atomic increment RPC, and explicit service_role
-- CRUD grants (including default privileges for future tables/sequences).
--
-- Security model:
--   - resend_daily_send_stats: RLS enabled with ZERO anon/authenticated policies.
--   - increment_resend_daily_send_stats: SECURITY DEFINER with fixed
--     search_path = public; execute revoked from PUBLIC, anon, authenticated
--     and granted exclusively to service_role.
--
-- Idempotency: Safe to re-run against an existing database.

CREATE TABLE IF NOT EXISTS public.resend_daily_send_stats (
  send_date  date PRIMARY KEY,
  send_count int NOT NULL DEFAULT 0 CHECK (send_count >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.resend_daily_send_stats IS
  'Per-UTC-day Resend send counter used to enforce daily quota headroom. Service-role access only (RLS enabled, zero policies).';

ALTER TABLE public.resend_daily_send_stats ENABLE ROW LEVEL SECURITY;

-- Intentionally NO policies on public.resend_daily_send_stats: deny all anon/authenticated access.

CREATE OR REPLACE FUNCTION public.increment_resend_daily_send_stats(p_send_date date)
RETURNS int
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  INSERT INTO public.resend_daily_send_stats (send_date, send_count, updated_at)
  VALUES (p_send_date, 1, now())
  ON CONFLICT (send_date)
  DO UPDATE SET
    send_count = public.resend_daily_send_stats.send_count + 1,
    updated_at = now()
  RETURNING send_count;
$$;

COMMENT ON FUNCTION public.increment_resend_daily_send_stats(date) IS
  'Atomically increments and returns the send_count for p_send_date. Callable by service_role only.';

REVOKE EXECUTE ON FUNCTION public.increment_resend_daily_send_stats(date) FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE EXECUTE ON FUNCTION public.increment_resend_daily_send_stats(date) FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE EXECUTE ON FUNCTION public.increment_resend_daily_send_stats(date) FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.increment_resend_daily_send_stats(date) TO service_role;
  END IF;
END $$;

-- Explicit service_role grants so Supabase preview branches never hit
-- "permission denied for table ..." regardless of branch default grants.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT USAGE ON SCHEMA public TO service_role;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO service_role;
    GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO service_role;

    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'postgres') THEN
      ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
        GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO service_role;
      ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
        GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO service_role;
    END IF;
  END IF;
END $$;
