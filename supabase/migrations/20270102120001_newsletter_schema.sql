-- 20270102120001_newsletter_schema.sql
--
-- Newsletter core schema: subscribers, rate limiting, broadcasts, and per-
-- recipient send log.
--
-- Security model:
--   - RLS is ENABLED on every table with ZERO anon/authenticated policies.
--   - All reads and writes go through lib/supabase/service.ts (service_role).
--   - Raw confirmation tokens and raw IP addresses are NEVER stored; only
--     SHA-256 hex digests are persisted.
--
-- Naming note: Timestamp prefix follows docs/PATTERN-LIBRARY.md #5 and sorts
-- strictly after 20260918051627_waitlist_signups.sql.
--
-- Idempotency: Safe to re-run against an existing database.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typname = 'newsletter_subscriber_status'
      AND n.nspname = 'public'
  ) THEN
    CREATE TYPE public.newsletter_subscriber_status AS ENUM (
      'pending',
      'confirmed',
      'unsubscribed',
      'bounced',
      'complained'
    );
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.newsletter_subscribers (
  id                        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email                     text NOT NULL UNIQUE CHECK (email = lower(email)),
  status                    public.newsletter_subscriber_status NOT NULL DEFAULT 'pending',
  confirmation_token_hash   text,
  confirmation_token_expiry timestamptz,
  unsubscribe_token         text NOT NULL DEFAULT gen_random_uuid()::text,
  last_confirmation_sent_at timestamptz,
  welcome_sent_at           timestamptz,
  source                    text CHECK (source IN ('start', 'homepage', 'blog', 'resource', 'admin_import')),
  source_detail             text CHECK (char_length(source_detail) <= 100),
  utm_source                text CHECK (char_length(utm_source) <= 100),
  utm_medium                text CHECK (char_length(utm_medium) <= 100),
  utm_campaign              text CHECK (char_length(utm_campaign) <= 100),
  ip_address                text,
  user_agent                text,
  consent_text              text,
  consented_at              timestamptz,
  confirmed_at              timestamptz,
  unsubscribed_at           timestamptz,
  bounced_at                timestamptz,
  complained_at             timestamptz,
  created_at                timestamptz NOT NULL DEFAULT now(),
  updated_at                timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.newsletter_subscribers IS
  'Double opt-in newsletter subscribers and attribution metadata. Service-role access only (RLS enabled, zero policies).';
COMMENT ON COLUMN public.newsletter_subscribers.confirmation_token_hash IS
  'SHA-256 hex digest only; never store the raw confirmation token.';
COMMENT ON COLUMN public.newsletter_subscribers.ip_address IS
  'SHA-256 hex digest only; never store the raw client IP address.';

CREATE INDEX IF NOT EXISTS idx_newsletter_subscribers_status
  ON public.newsletter_subscribers (status);

CREATE INDEX IF NOT EXISTS idx_newsletter_subscribers_unsubscribe_token
  ON public.newsletter_subscribers (unsubscribe_token);

CREATE INDEX IF NOT EXISTS idx_newsletter_subscribers_confirm_token
  ON public.newsletter_subscribers (confirmation_token_hash)
  WHERE confirmation_token_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_newsletter_subscribers_confirm_expiry
  ON public.newsletter_subscribers (confirmation_token_expiry)
  WHERE confirmation_token_hash IS NOT NULL AND confirmation_token_expiry IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.newsletter_rate_limit (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ip_hash      text NOT NULL,
  window_start timestamptz NOT NULL DEFAULT now(),
  created_at   timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.newsletter_rate_limit IS
  'Sliding-window rate-limit records for public newsletter/claim endpoints. Service-role access only (RLS enabled, zero policies).';
COMMENT ON COLUMN public.newsletter_rate_limit.ip_hash IS
  'SHA-256 hex digest only; never store the raw client IP address.';

CREATE INDEX IF NOT EXISTS idx_newsletter_rate_limit_ip_window
  ON public.newsletter_rate_limit (ip_hash, window_start);

CREATE INDEX IF NOT EXISTS idx_newsletter_rate_limit_window_start
  ON public.newsletter_rate_limit (window_start);

CREATE TABLE IF NOT EXISTS public.newsletter_broadcasts (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug            text,
  is_public       boolean NOT NULL DEFAULT true,
  subject         text NOT NULL,
  preview_text    text,
  html_body       text,
  text_body       text,
  status          text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sending', 'sent', 'failed')),
  sent_at         timestamptz,
  recipient_count int NOT NULL DEFAULT 0 CHECK (recipient_count >= 0),
  sent_count      int NOT NULL DEFAULT 0 CHECK (sent_count >= 0),
  bounced_count   int NOT NULL DEFAULT 0 CHECK (bounced_count >= 0),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.newsletter_broadcasts IS
  'Newsletter issues and broadcast send metadata. Service-role access only (public archive reads use a strict server-side column allowlist and HTML sanitization).';

CREATE INDEX IF NOT EXISTS idx_newsletter_broadcasts_status
  ON public.newsletter_broadcasts (status);

CREATE UNIQUE INDEX IF NOT EXISTS newsletter_broadcasts_slug_key
  ON public.newsletter_broadcasts (slug)
  WHERE slug IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_newsletter_broadcasts_public_sent
  ON public.newsletter_broadcasts (sent_at DESC)
  WHERE status = 'sent' AND is_public = true AND slug IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.newsletter_send_log (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  broadcast_id    uuid NOT NULL REFERENCES public.newsletter_broadcasts(id) ON DELETE CASCADE,
  subscriber_id   uuid NOT NULL REFERENCES public.newsletter_subscribers(id) ON DELETE CASCADE,
  status          text NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'delivered', 'bounced', 'complained', 'failed')),
  resend_email_id text UNIQUE,
  sent_at         timestamptz,
  delivered_at    timestamptz,
  bounced_at      timestamptz,
  complained_at   timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT newsletter_send_log_unique_pair UNIQUE (broadcast_id, subscriber_id)
);

COMMENT ON TABLE public.newsletter_send_log IS
  'Idempotent per-(broadcast, subscriber) delivery log updated by Resend Svix webhooks. Service-role access only (RLS enabled, zero policies).';

CREATE INDEX IF NOT EXISTS idx_newsletter_send_log_broadcast
  ON public.newsletter_send_log (broadcast_id);

CREATE INDEX IF NOT EXISTS idx_newsletter_send_log_subscriber
  ON public.newsletter_send_log (subscriber_id);

-- Strict RLS: deny all anon/authenticated access on every table above.
ALTER TABLE public.newsletter_subscribers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.newsletter_rate_limit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.newsletter_broadcasts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.newsletter_send_log ENABLE ROW LEVEL SECURITY;
