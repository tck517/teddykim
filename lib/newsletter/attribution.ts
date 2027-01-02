/**
 * Shared newsletter attribution vocabulary and sanitization helpers.
 * Matches CHECK constraints in supabase/migrations/20270102120001_newsletter_schema.sql.
 */

export const NEWSLETTER_SOURCES = [
  "start",
  "homepage",
  "blog",
  "resource",
  "admin_import",
] as const;

export const CLIENT_SOURCES = ["start", "homepage", "blog", "resource"] as const;

export const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign"] as const;

export const ATTRIBUTION_MAX_LENGTH = 100;

export type NewsletterSource = (typeof NEWSLETTER_SOURCES)[number];
export type ClientSource = (typeof CLIENT_SOURCES)[number];
export type UtmKey = (typeof UTM_KEYS)[number];

export interface Attribution {
  source: NewsletterSource;
  source_detail: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
}

const CLIENT_SOURCE_SET: ReadonlySet<string> = new Set(CLIENT_SOURCES);
const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/g;

/**
 * Strip ASCII control characters, trim whitespace, and cap to ATTRIBUTION_MAX_LENGTH.
 * Returns null for non-string or empty values.
 */
export function sanitizeAttributionValue(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value.replace(CONTROL_CHARS_RE, "").trim();
  if (!cleaned) return null;
  return cleaned.slice(0, ATTRIBUTION_MAX_LENGTH);
}

/**
 * Parse and sanitize attribution fields from an untrusted request body.
 * Only CLIENT_SOURCES are accepted from body.source; unknown or privileged
 * values (such as "admin_import") fall back to `fallback`.
 */
export function parseAttribution(
  body: Record<string, unknown>,
  fallback: NewsletterSource,
  defaultDetail?: string | null
): Attribution {
  const rawSource = typeof body.source === "string" ? body.source.trim() : "";
  const source: NewsletterSource = CLIENT_SOURCE_SET.has(rawSource)
    ? (rawSource as ClientSource)
    : fallback;

  return {
    source,
    source_detail:
      sanitizeAttributionValue(body.source_detail) ??
      sanitizeAttributionValue(defaultDetail),
    utm_source: sanitizeAttributionValue(body.utm_source),
    utm_medium: sanitizeAttributionValue(body.utm_medium),
    utm_campaign: sanitizeAttributionValue(body.utm_campaign),
  };
}
