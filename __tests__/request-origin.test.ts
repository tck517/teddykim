import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { getFallbackOrigin, getPublicOrigin } from "@/lib/request-origin";

function makeRequest(headers: Record<string, string> = {}): NextRequest {
  return new NextRequest("http://localhost:10000/api/newsletter/subscribe", {
    headers,
  });
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("getFallbackOrigin", () => {
  it("prefers SITE_URL and strips trailing slashes", () => {
    vi.stubEnv("SITE_URL", "https://example.com///");
    vi.stubEnv("RENDER_EXTERNAL_URL", "https://preview.example.com");

    expect(getFallbackOrigin()).toBe("https://example.com");
  });

  it("falls back to RENDER_EXTERNAL_URL when SITE_URL is unset", () => {
    vi.stubEnv("SITE_URL", "");
    vi.stubEnv("RENDER_EXTERNAL_URL", "https://my-app-pr-42.onrender.com/");

    expect(getFallbackOrigin()).toBe("https://my-app-pr-42.onrender.com");
  });

  it("falls back to http://localhost:3000 when both env vars are unset", () => {
    vi.stubEnv("SITE_URL", "");
    vi.stubEnv("RENDER_EXTERNAL_URL", "");

    expect(getFallbackOrigin()).toBe("http://localhost:3000");
  });

  it("never throws on malformed or non-http(s) URLs", () => {
    vi.stubEnv("SITE_URL", "not-a-valid-url");
    vi.stubEnv("RENDER_EXTERNAL_URL", "ftp://example.com");

    expect(getFallbackOrigin()).toBe("http://localhost:3000");
  });
});

describe("getPublicOrigin", () => {
  it("uses x-forwarded-host and x-forwarded-proto over other headers", () => {
    const request = makeRequest({
      "x-forwarded-host": "public.example.com",
      "x-forwarded-proto": "https",
      origin: "https://other.example.com",
      host: "localhost:10000",
    });

    expect(getPublicOrigin(request)).toBe("https://public.example.com");
  });

  it("takes the first entry from comma-separated proxy headers", () => {
    const request = makeRequest({
      "x-forwarded-host": "edge.example.com, internal.proxy:8080",
      "x-forwarded-proto": "https, http",
    });

    expect(getPublicOrigin(request)).toBe("https://edge.example.com");
  });

  it("defaults x-forwarded-proto to https when absent or blank", () => {
    expect(
      getPublicOrigin(
        makeRequest({
          "x-forwarded-host": "preview.example.com",
        })
      )
    ).toBe("https://preview.example.com");

    expect(
      getPublicOrigin(
        makeRequest({
          "x-forwarded-host": "preview.example.com",
          "x-forwarded-proto": "   , http",
        })
      )
    ).toBe("https://preview.example.com");
  });

  it("falls through on empty, malformed, or non-http(s) forwarded headers", () => {
    expect(
      getPublicOrigin(
        makeRequest({
          "x-forwarded-host": "   , proxy.example.com",
          origin: "https://origin.example.com",
        })
      )
    ).toBe("https://origin.example.com");

    expect(
      getPublicOrigin(
        makeRequest({
          "x-forwarded-host": "not a valid host",
          "x-forwarded-proto": "https",
          host: "app.example.com",
        })
      )
    ).toBe("https://app.example.com");

    vi.stubEnv("SITE_URL", "https://fallback.example.com");
    expect(
      getPublicOrigin(
        makeRequest({
          "x-forwarded-host": "public.example.com",
          "x-forwarded-proto": "javascript",
        })
      )
    ).toBe("https://fallback.example.com");

    expect(
      getPublicOrigin(
        makeRequest({
          "x-forwarded-host": "public.example.com",
          "x-forwarded-proto": "ftp",
        })
      )
    ).toBe("https://fallback.example.com");
  });

  it("falls through to fallback origin on malformed host header", () => {
    vi.stubEnv("SITE_URL", "https://fallback.example.com");

    expect(
      getPublicOrigin(
        makeRequest({
          host: "not a valid host",
        })
      )
    ).toBe("https://fallback.example.com");
  });

  it("uses origin header when x-forwarded-host is absent", () => {
    const request = makeRequest({
      origin: "https://browser.example.com/",
      host: "localhost:10000",
    });

    expect(getPublicOrigin(request)).toBe("https://browser.example.com");
  });

  it("uses http for localhost and 127.0.0.1 host headers", () => {
    expect(getPublicOrigin(makeRequest({ host: "localhost:3000" }))).toBe(
      "http://localhost:3000"
    );
    expect(getPublicOrigin(makeRequest({ host: "127.0.0.1:3000" }))).toBe(
      "http://127.0.0.1:3000"
    );
  });

  it("uses https for non-local host headers", () => {
    expect(getPublicOrigin(makeRequest({ host: "app.example.com" }))).toBe(
      "https://app.example.com"
    );
  });

  it("falls back to SITE_URL -> RENDER_EXTERNAL_URL -> localhost when no headers exist", () => {
    vi.stubEnv("SITE_URL", "https://site.example.com/");
    vi.stubEnv("RENDER_EXTERNAL_URL", "https://render.example.com");
    expect(getPublicOrigin(makeRequest())).toBe("https://site.example.com");

    vi.stubEnv("SITE_URL", "");
    expect(getPublicOrigin(makeRequest())).toBe("https://render.example.com");

    vi.stubEnv("RENDER_EXTERNAL_URL", "");
    expect(getPublicOrigin(makeRequest())).toBe("http://localhost:3000");
  });
});
