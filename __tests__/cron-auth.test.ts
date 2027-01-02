import { afterEach, describe, expect, it, vi } from "vitest";
import { requireCronSecret } from "@/lib/internal/cron-auth";

afterEach(() => {
  vi.unstubAllEnvs();
});

function makeRequest(authorization?: string): Request {
  const headers = new Headers();
  if (authorization !== undefined) {
    headers.set("authorization", authorization);
  }
  return new Request("http://localhost:3000/api/internal/test", {
    method: "POST",
    headers,
  });
}

describe("requireCronSecret", () => {
  it("returns 401 when INTERNAL_CRON_SECRET is missing or empty", async () => {
    vi.stubEnv("INTERNAL_CRON_SECRET", "");
    const res = requireCronSecret(makeRequest("Bearer some-token"));
    expect(res).not.toBeNull();
    expect(res?.status).toBe(401);
    expect(await res?.json()).toEqual({ error: "Unauthorized" });
  });

  it("returns 401 when Authorization header is missing", async () => {
    vi.stubEnv("INTERNAL_CRON_SECRET", "super-secret-value");
    const res = requireCronSecret(makeRequest());
    expect(res?.status).toBe(401);
  });

  it("returns 401 on wrong auth scheme", () => {
    vi.stubEnv("INTERNAL_CRON_SECRET", "super-secret-value");
    expect(
      requireCronSecret(makeRequest("Basic super-secret-value"))?.status
    ).toBe(401);
    expect(requireCronSecret(makeRequest("super-secret-value"))?.status).toBe(
      401
    );
  });

  it("returns 401 on wrong token including different lengths", () => {
    vi.stubEnv("INTERNAL_CRON_SECRET", "super-secret-value");
    expect(requireCronSecret(makeRequest("Bearer wrong"))?.status).toBe(401);
    expect(
      requireCronSecret(makeRequest("Bearer super-secret-value-extra"))?.status
    ).toBe(401);
    expect(requireCronSecret(makeRequest("Bearer   "))?.status).toBe(401);
  });

  it("returns null when Bearer token matches INTERNAL_CRON_SECRET", () => {
    vi.stubEnv("INTERNAL_CRON_SECRET", "super-secret-value");
    expect(
      requireCronSecret(makeRequest("Bearer super-secret-value"))
    ).toBeNull();
  });

  it("trims whitespace around configured secret", () => {
    vi.stubEnv("INTERNAL_CRON_SECRET", "  trimmed-secret  ");
    expect(requireCronSecret(makeRequest("Bearer trimmed-secret"))).toBeNull();
  });

  it("rejects trailing whitespace and double internal spaces in Authorization header", () => {
    vi.stubEnv("INTERNAL_CRON_SECRET", "super-secret-value");
    expect(
      requireCronSecret(makeRequest("Bearer  super-secret-value"))?.status
    ).toBe(401);

    // Stub header directly because Fetch Headers trims trailing whitespace.
    const trailingSpaceReq = {
      headers: {
        get: (name: string) =>
          name.toLowerCase() === "authorization"
            ? "Bearer super-secret-value "
            : null,
      },
    } as unknown as Request;
    expect(requireCronSecret(trailingSpaceReq)?.status).toBe(401);
  });
});
