import { beforeEach, describe, expect, it } from "vitest";
import {
  ATTRIBUTION_MAX_LENGTH,
  parseAttribution,
  sanitizeAttributionValue,
} from "@/lib/newsletter/attribution";
import {
  captureUtmsFromSearch,
  readStoredUtms,
} from "@/lib/newsletter/attribution-client";
import {
  DEFAULT_FROM_EMAIL,
  NEWSLETTER_CONSENT_TEXT,
  SUBSCRIBE_CONFIRM_SUBJECT,
  WELCOME_EMAIL_SUBJECT,
  appendBroadcastTextFooter,
  buildConfirmUrl,
  buildListUnsubscribeHeaders,
  buildSubscribeConfirmHtml,
  buildSubscribeConfirmText,
  buildUnsubscribeUrl,
  buildWelcomeEmailHtml,
  buildWelcomeEmailText,
  escapeHtml,
  getOptionalResendConfig,
  injectBroadcastHtmlFooter,
} from "@/lib/newsletter/email-templates";
import { generateToken, sha256Hex } from "@/lib/newsletter/tokens";

describe("newsletter tokens", () => {
  it("generates random hex tokens of expected length", () => {
    const a = generateToken();
    const b = generateToken();
    expect(a).toMatch(/^[a-f0-9]{64}$/);
    expect(b).toMatch(/^[a-f0-9]{64}$/);
    expect(a).not.toBe(b);
    expect(generateToken(16)).toMatch(/^[a-f0-9]{32}$/);
  });

  it("computes deterministic lowercase SHA-256 hex digests", () => {
    expect(sha256Hex("hello")).toBe(
      "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824"
    );
  });
});

describe("newsletter attribution", () => {
  it("sanitizes control chars, trims, caps length, and rejects non-strings", () => {
    expect(sanitizeAttributionValue(123)).toBeNull();
    expect(sanitizeAttributionValue("   ")).toBeNull();
    expect(sanitizeAttributionValue("  yt\u0000\u0007-video\n ")).toBe("yt-video");
    const overlong = "a".repeat(ATTRIBUTION_MAX_LENGTH + 25);
    expect(sanitizeAttributionValue(overlong)).toHaveLength(
      ATTRIBUTION_MAX_LENGTH
    );
  });

  it("parses allowed client sources and falls back for unknown/privileged sources", () => {
    expect(
      parseAttribution(
        {
          source: "blog",
          source_detail: "my-post",
          utm_source: "youtube",
          utm_medium: "video",
          utm_campaign: "launch",
        },
        "homepage"
      )
    ).toEqual({
      source: "blog",
      source_detail: "my-post",
      utm_source: "youtube",
      utm_medium: "video",
      utm_campaign: "launch",
    });

    // admin_import must not be accepted from untrusted client body
    expect(
      parseAttribution({ source: "admin_import" }, "homepage", "fallback-detail")
    ).toEqual({
      source: "homepage",
      source_detail: "fallback-detail",
      utm_source: null,
      utm_medium: null,
      utm_campaign: null,
    });
  });
});

describe("newsletter attribution client cookie", () => {
  beforeEach(() => {
    document.cookie = "tk_utm=; Path=/; Max-Age=0";
  });

  it("captures and reads sanitized UTM params from search string", () => {
    captureUtmsFromSearch("?utm_source=youtube&utm_medium=video&utm_campaign=ep1");
    expect(readStoredUtms()).toEqual({
      utm_source: "youtube",
      utm_medium: "video",
      utm_campaign: "ep1",
    });
  });

  it("does not overwrite stored UTMs when search has no UTM params", () => {
    captureUtmsFromSearch("?utm_source=youtube");
    captureUtmsFromSearch("?ref=something-else");
    expect(readStoredUtms()).toEqual({ utm_source: "youtube" });
  });

  it("returns empty object for malformed cookie", () => {
    document.cookie = "tk_utm=%7Bnot-json; Path=/";
    expect(readStoredUtms()).toEqual({});
  });
});

describe("newsletter email templates", () => {
  const origin = "https://preview.example.com/";

  it("escapes HTML special characters", () => {
    expect(escapeHtml(`<script>"a"&'b'</script>`)).toBe(
      "&lt;script&gt;&quot;a&quot;&amp;&#39;b&#39;&lt;/script&gt;"
    );
  });

  it("builds confirm and unsubscribe URLs from dynamic origin", () => {
    expect(buildConfirmUrl(origin, "abc+123")).toBe(
      "https://preview.example.com/api/newsletter/confirm?token=abc%2B123"
    );
    expect(buildUnsubscribeUrl(origin, "unsub/1")).toBe(
      "https://preview.example.com/api/newsletter/unsubscribe?token=unsub%2F1"
    );
  });

  it("builds RFC 8058 List-Unsubscribe headers", () => {
    const unsub = "https://preview.example.com/api/newsletter/unsubscribe?token=t";
    expect(buildListUnsubscribeHeaders(unsub)).toEqual({
      "List-Unsubscribe": `<${unsub}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    });
  });

  it("builds branded confirmation and welcome templates without hardcoded domains", () => {
    expect(SUBSCRIBE_CONFIRM_SUBJECT).toMatch(/teddykim/i);
    expect(WELCOME_EMAIL_SUBJECT).toMatch(/teddykim/i);
    expect(NEWSLETTER_CONSENT_TEXT).toMatch(/unsubscribe/i);

    const confirmUrl = buildConfirmUrl(origin, "raw-token");
    const confirmHtml = buildSubscribeConfirmHtml({ confirmUrl });
    const confirmText = buildSubscribeConfirmText({ confirmUrl });
    expect(confirmHtml).toContain(escapeHtml(confirmUrl));
    expect(confirmText).toContain(confirmUrl);

    const unsubUrl = buildUnsubscribeUrl(origin, "unsub-token");
    const welcomeHtml = buildWelcomeEmailHtml({
      siteUrl: origin,
      unsubscribeUrl: unsubUrl,
    });
    const welcomeText = buildWelcomeEmailText({
      siteUrl: origin,
      unsubscribeUrl: unsubUrl,
    });
    expect(welcomeHtml).toContain("https://preview.example.com/blog");
    expect(welcomeHtml).toContain(escapeHtml(unsubUrl));
    expect(welcomeText).toContain(unsubUrl);
  });

  it("injects HTML footer before </body> or appends when absent, and appends text footer", () => {
    const unsubUrl = "https://preview.example.com/api/newsletter/unsubscribe?token=u&x=1";
    const withBody = injectBroadcastHtmlFooter(
      "<html><body><p>Hi</p></body></html>",
      unsubUrl
    );
    expect(withBody.indexOf("Unsubscribe")).toBeLessThan(
      withBody.indexOf("</body>")
    );
    expect(withBody).toContain("u&amp;x=1");

    const fragment = injectBroadcastHtmlFooter("<p>Hi</p>", unsubUrl);
    expect(fragment).toContain("<p>Hi</p>");
    expect(fragment).toContain("Unsubscribe");

    const text = appendBroadcastTextFooter("Hello world", unsubUrl);
    expect(text).toContain("Hello world");
    expect(text).toContain(unsubUrl);
  });

  it("resolves optional Resend config without throwing", () => {
    const origKey = process.env.RESEND_API_KEY;
    const origFrom = process.env.NEWSLETTER_FROM_EMAIL;
    try {
      delete process.env.RESEND_API_KEY;
      expect(getOptionalResendConfig()).toBeNull();

      process.env.RESEND_API_KEY = "  re_test  ";
      delete process.env.NEWSLETTER_FROM_EMAIL;
      expect(getOptionalResendConfig()).toEqual({
        apiKey: "re_test",
        from: DEFAULT_FROM_EMAIL,
      });

      process.env.NEWSLETTER_FROM_EMAIL = "custom@example.com";
      expect(getOptionalResendConfig()).toEqual({
        apiKey: "re_test",
        from: "custom@example.com",
      });
    } finally {
      if (origKey === undefined) delete process.env.RESEND_API_KEY;
      else process.env.RESEND_API_KEY = origKey;
      if (origFrom === undefined) delete process.env.NEWSLETTER_FROM_EMAIL;
      else process.env.NEWSLETTER_FROM_EMAIL = origFrom;
    }
  });
});
