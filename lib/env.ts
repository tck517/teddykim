/**
 * Typed environment variable accessors with fail-fast validation.
 *
 * Pattern Library reference: Pattern #24 (Magic Link Auth: Complete
 * Implementation) — env-var conventions match what preview-deploy.yml
 * injects into preview environments:
 *
 *   NEXT_PUBLIC_SUPABASE_URL       Supabase project URL (branch URL in previews)
 *   NEXT_PUBLIC_SUPABASE_ANON_KEY  Publishable/anon key (safe for the client)
 *   SUPABASE_SERVICE_ROLE_KEY      service_role key (server-side ONLY)
 *
 * All getters validate at first call (lazy, not import-time) so that
 * `npm run build` succeeds when services are not configured. Use
 * isSupabaseConfigured() to gate any code path that would otherwise call a
 * Supabase getter without configuration.
 */

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

/**
 * True when the public Supabase URL + anon key are both present.
 *
 * IMPORTANT: uses LITERAL process.env.NEXT_PUBLIC_* member access — Next.js
 * only inlines env vars into client bundles for literal expressions, so this
 * check works in both server and client code. Do not refactor to dynamic
 * process.env[name] lookups.
 */
export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

// ---------------------------------------------------------------------------
// Public (embedded at build time by Next.js)
// ---------------------------------------------------------------------------

export function getSupabaseUrl(): string {
  return requireEnv("NEXT_PUBLIC_SUPABASE_URL");
}

export function getSupabaseAnonKey(): string {
  return requireEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY");
}

// ---------------------------------------------------------------------------
// Server-only (never exposed to client bundles)
// ---------------------------------------------------------------------------

export function getSupabaseServiceRoleKey(): string {
  return requireEnv("SUPABASE_SERVICE_ROLE_KEY");
}

export function getResendApiKey(): string {
  return requireEnv("RESEND_API_KEY");
}

export function getResendWebhookSecret(): string {
  return requireEnv("RESEND_WEBHOOK_SECRET");
}

const DEFAULT_RESEND_DAILY_SEND_LIMIT = 100;

/**
 * Returns the configured daily Resend send limit, defaulting to 100 (free tier).
 * Throws if set to a non-positive or non-integer value.
 */
export function getResendDailySendLimit(): number {
  const raw = process.env.RESEND_DAILY_SEND_LIMIT;
  if (!raw || raw.trim() === "") {
    return DEFAULT_RESEND_DAILY_SEND_LIMIT;
  }
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(
      `Invalid RESEND_DAILY_SEND_LIMIT (expected positive integer): ${raw}`
    );
  }
  return parsed;
}

export function getInternalCronSecret(): string {
  return requireEnv("INTERNAL_CRON_SECRET");
}

export function getSiteUrl(): string {
  return requireEnv("SITE_URL").replace(/\/+$/, "");
}

export function getNewsletterFromEmail(): string {
  return requireEnv("NEWSLETTER_FROM_EMAIL");
}

export function getWeeklyDigestTo(): string {
  return requireEnv("WEEKLY_DIGEST_TO");
}
