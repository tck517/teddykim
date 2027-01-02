-- 20270102120002_lead_magnets_schema.sql
--
-- Lead-magnet catalog and single-use confirm-to-download claim records.
--
-- Security model:
--   - lead_magnets: RLS enabled. anon/authenticated may SELECT only active rows,
--     AND column-level grants explicitly omit storage_path so the private bucket
--     object key can never be read by client-facing roles.
--   - lead_magnet_claims: RLS enabled with ZERO anon/authenticated policies.
--     Service-role access only via lib/supabase/service.ts.
--   - Download tokens are stored exclusively as SHA-256 hex digests.
--
-- Idempotency: Safe to re-run against an existing database.

CREATE TABLE IF NOT EXISTS public.lead_magnets (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug         text NOT NULL UNIQUE,
  title        text NOT NULL,
  description  text,
  storage_path text NOT NULL,
  active       boolean NOT NULL DEFAULT false,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.lead_magnets IS
  'Downloadable lead-magnet catalog. Public roles can SELECT active rows only without storage_path.';
COMMENT ON COLUMN public.lead_magnets.storage_path IS
  'Server-only private Storage bucket object path. NEVER expose to client queries, responses, or logs.';

CREATE INDEX IF NOT EXISTS idx_lead_magnets_active
  ON public.lead_magnets (active);

CREATE TABLE IF NOT EXISTS public.lead_magnet_claims (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  magnet_id           uuid NOT NULL REFERENCES public.lead_magnets(id) ON DELETE RESTRICT,
  email               text NOT NULL CHECK (email = lower(email)),
  subscriber_id       uuid REFERENCES public.newsletter_subscribers(id) ON DELETE SET NULL,
  claimed_at          timestamptz NOT NULL DEFAULT now(),
  delivery_method     text NOT NULL DEFAULT 'email' CHECK (delivery_method IN ('email', 'manual')),
  download_token_hash text UNIQUE,
  token_generated_at  timestamptz,
  token_expires_at    timestamptz,
  token_used_at       timestamptz,
  email_status        text NOT NULL DEFAULT 'pending' CHECK (email_status IN ('pending', 'sent', 'failed')),
  email_error_message text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT lead_magnet_claims_magnet_email_unique UNIQUE (magnet_id, email)
);

COMMENT ON TABLE public.lead_magnet_claims IS
  'Per-(magnet, email) claim records and single-use download tokens. Service-role access only (RLS enabled, zero policies).';
COMMENT ON COLUMN public.lead_magnet_claims.download_token_hash IS
  'SHA-256 hex digest only; never store the raw single-use download token.';

CREATE INDEX IF NOT EXISTS idx_lead_magnet_claims_magnet_id
  ON public.lead_magnet_claims (magnet_id);

CREATE INDEX IF NOT EXISTS idx_lead_magnet_claims_subscriber_id
  ON public.lead_magnet_claims (subscriber_id);

CREATE INDEX IF NOT EXISTS idx_lead_magnet_claims_email
  ON public.lead_magnet_claims (email);

CREATE INDEX IF NOT EXISTS idx_lead_magnet_claims_token
  ON public.lead_magnet_claims (download_token_hash)
  WHERE download_token_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_lead_magnet_claims_token_expiry
  ON public.lead_magnet_claims (token_expires_at)
  WHERE token_used_at IS NULL AND token_expires_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_lead_magnet_claims_email_failed
  ON public.lead_magnet_claims (email_status, magnet_id)
  WHERE email_status = 'failed';

ALTER TABLE public.lead_magnets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_magnet_claims ENABLE ROW LEVEL SECURITY;

-- Public read policy on active lead_magnets + column-level storage_path exclusion.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    DROP POLICY IF EXISTS public_read_active_magnets ON public.lead_magnets;
    CREATE POLICY public_read_active_magnets
      ON public.lead_magnets
      FOR SELECT
      TO anon, authenticated
      USING (active = true);

    REVOKE SELECT ON public.lead_magnets FROM anon, authenticated;
    GRANT SELECT (id, slug, title, description, active, created_at, updated_at)
      ON public.lead_magnets TO anon, authenticated;
  END IF;
END $$;

-- Intentionally NO policies on public.lead_magnet_claims: deny all anon/authenticated access.
