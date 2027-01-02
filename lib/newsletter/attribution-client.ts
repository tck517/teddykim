import {
  UTM_KEYS,
  sanitizeAttributionValue,
  type UtmKey,
} from "./attribution";

const UTM_COOKIE_NAME = "tk_utm";
const UTM_COOKIE_MAX_AGE_SECONDS = 604800; // 7 days

/**
 * Capture utm_source, utm_medium, and utm_campaign from a URL search string
 * into a short-lived first-party cookie (`tk_utm`).
 *
 * SSR-safe no-op when `document` is undefined. Only writes the cookie when at
 * least one UTM parameter is present so subsequent internal navigations do not
 * clobber first-touch campaign attribution.
 */
export function captureUtmsFromSearch(search: string): void {
  if (typeof document === "undefined") return;

  const params = new URLSearchParams(search);
  const captured: Partial<Record<UtmKey, string>> = {};
  let hasAny = false;

  for (const key of UTM_KEYS) {
    const cleaned = sanitizeAttributionValue(params.get(key));
    if (cleaned) {
      captured[key] = cleaned;
      hasAny = true;
    }
  }

  if (!hasAny) return;

  const encoded = encodeURIComponent(JSON.stringify(captured));
  const isHttps =
    typeof window !== "undefined" && window.location?.protocol === "https:";
  const secureFlag = isHttps ? "; Secure" : "";

  document.cookie = `${UTM_COOKIE_NAME}=${encoded}; Path=/; Max-Age=${UTM_COOKIE_MAX_AGE_SECONDS}; SameSite=Lax${secureFlag}`;
}

/**
 * Read and sanitize previously captured UTM parameters from the `tk_utm` cookie.
 * SSR-safe: returns `{}` when `document` is undefined or the cookie is absent/malformed.
 */
export function readStoredUtms(): Partial<Record<UtmKey, string>> {
  if (typeof document === "undefined") return {};

  const prefix = `${UTM_COOKIE_NAME}=`;
  const parts = document.cookie.split(";");
  const match = parts.map((p) => p.trim()).find((p) => p.startsWith(prefix));
  if (!match) return {};

  try {
    const rawJson = decodeURIComponent(match.slice(prefix.length));
    const parsed: unknown = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }

    const record = parsed as Record<string, unknown>;
    const result: Partial<Record<UtmKey, string>> = {};
    for (const key of UTM_KEYS) {
      const cleaned = sanitizeAttributionValue(record[key]);
      if (cleaned) {
        result[key] = cleaned;
      }
    }
    return result;
  } catch {
    return {};
  }
}
