import { afterEach, describe, expect, it, vi } from "vitest";
import { getResendDailySendLimit, getSiteUrl } from "@/lib/env";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("getSiteUrl", () => {
  it("throws when SITE_URL is unset or whitespace-only", () => {
    vi.stubEnv("SITE_URL", "");
    expect(() => getSiteUrl()).toThrow(
      "Missing required environment variable: SITE_URL"
    );

    vi.stubEnv("SITE_URL", "   \t\n  ");
    expect(() => getSiteUrl()).toThrow(
      "Missing required environment variable: SITE_URL"
    );
  });

  it("trims whitespace and strips trailing slashes", () => {
    vi.stubEnv("SITE_URL", "  https://example.com///  ");
    expect(getSiteUrl()).toBe("https://example.com");
  });
});

describe("getResendDailySendLimit", () => {
  it("defaults to 100 when unset or blank", () => {
    vi.stubEnv("RESEND_DAILY_SEND_LIMIT", "");
    expect(getResendDailySendLimit()).toBe(100);

    vi.stubEnv("RESEND_DAILY_SEND_LIMIT", "   ");
    expect(getResendDailySendLimit()).toBe(100);
  });

  it("parses positive integers and rejects invalid values", () => {
    vi.stubEnv("RESEND_DAILY_SEND_LIMIT", "1600");
    expect(getResendDailySendLimit()).toBe(1600);

    vi.stubEnv("RESEND_DAILY_SEND_LIMIT", "0");
    expect(() => getResendDailySendLimit()).toThrow(
      "Invalid RESEND_DAILY_SEND_LIMIT"
    );

    vi.stubEnv("RESEND_DAILY_SEND_LIMIT", "abc");
    expect(() => getResendDailySendLimit()).toThrow(
      "Invalid RESEND_DAILY_SEND_LIMIT"
    );
  });
});
