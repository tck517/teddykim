import type { NextRequest } from "next/server";

const DEFAULT_LOCAL_ORIGIN = "http://localhost:3000";

function normalizeOrigin(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

/**
 * Resolve the fallback public origin when no request proxy headers are present.
 * Precedence: SITE_URL -> RENDER_EXTERNAL_URL -> http://localhost:3000.
 * Never throws; strips trailing slashes and ignores malformed/non-http(s) URLs.
 */
export function getFallbackOrigin(): string {
  return (
    normalizeOrigin(process.env.SITE_URL) ??
    normalizeOrigin(process.env.RENDER_EXTERNAL_URL) ??
    DEFAULT_LOCAL_ORIGIN
  );
}

/**
 * Resolve the PUBLIC origin of the deployment from proxy headers.
 *
 * Pattern Library reference: Pattern #10 / #23 — behind a reverse proxy
 * (Render, and PR-preview environments) the Next.js server binds to an
 * internal address, so `request.url` / `request.nextUrl.origin` is something
 * like `http://localhost:10000` — NOT the public URL. The proxy forwards the
 * real public host in `x-forwarded-host` (+ `x-forwarded-proto`); use those
 * for any URL a browser will be redirected to or emailed.
 *
 * Precedence: x-forwarded-host (+ proto) -> Origin header -> Host header ->
 * getFallbackOrigin() (SITE_URL -> RENDER_EXTERNAL_URL -> http://localhost:3000).
 */
export function getPublicOrigin(request: NextRequest): string {
  const forwardedHost = request.headers.get("x-forwarded-host");
  if (forwardedHost) {
    // May be comma-separated when multiple proxies are chained; take the first.
    const host = (forwardedHost.split(",")[0] ?? "").trim();
    const protoRaw = request.headers.get("x-forwarded-proto");
    const proto = (protoRaw?.split(",")[0] ?? "").trim() || "https";
    const candidate = host ? normalizeOrigin(`${proto}://${host}`) : null;
    if (candidate) return candidate;
  }

  // Same-origin fetches / POSTs carry a browser Origin header.
  const origin = normalizeOrigin(request.headers.get("origin") ?? undefined);
  if (origin) return origin;

  const host = request.headers.get("host")?.trim();
  if (host) {
    const proto =
      host.startsWith("localhost") || host.startsWith("127.0.0.1")
        ? "http"
        : "https";
    const candidate = normalizeOrigin(`${proto}://${host}`);
    if (candidate) return candidate;
  }

  return getFallbackOrigin();
}
