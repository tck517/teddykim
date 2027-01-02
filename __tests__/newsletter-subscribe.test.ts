import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sha256Hex } from "@/lib/newsletter/tokens";

const mocks = vi.hoisted(() => ({
  send: vi.fn(),
  captureMessage: vi.fn(),
  captureException: vi.fn(),
  createSupabaseService: vi.fn(),
}));

vi.mock("resend", () => ({
  Resend: vi.fn(() => ({ emails: { send: mocks.send } })),
}));

vi.mock("@sentry/nextjs", () => ({
  captureMessage: mocks.captureMessage,
  captureException: mocks.captureException,
}));

vi.mock("@/lib/supabase/service", () => ({
  createSupabaseService: mocks.createSupabaseService,
}));

import { POST } from "@/app/api/newsletter/subscribe/route";

interface MockDbState {
  rateLimitCount?: number;
  existing?: Record<string, unknown> | null;
  insertedUnsubToken?: string;
  updateRowsCount?: number;
}

function makeSupabaseMock(state: MockDbState = {}) {
  const rateLimitInserts: unknown[] = [];
  const subscriberInserts: unknown[] = [];
  const subscriberUpdates: Array<{
    patch: Record<string, unknown>;
    filters: Array<{ op: "eq" | "is"; col: string; val: unknown }>;
  }> = [];

  const client = {
    from(table: string) {
      if (table === "newsletter_rate_limit") {
        return {
          select() {
            const chain = {
              eq: () => chain,
              gte: async () => ({
                count: state.rateLimitCount ?? 0,
                error: null,
              }),
            };
            return chain;
          },
          insert: async (row: unknown) => {
            rateLimitInserts.push(row);
            return { error: null };
          },
        };
      }

      if (table === "newsletter_subscribers") {
        return {
          select() {
            const chain = {
              eq: () => chain,
              maybeSingle: async () => ({
                data: state.existing ?? null,
                error: null,
              }),
            };
            return chain;
          },
          insert(row: unknown) {
            subscriberInserts.push(row);
            return {
              select() {
                return {
                  single: async () => ({
                    data: {
                      unsubscribe_token:
                        state.insertedUnsubToken ?? "unsub-new-token",
                    },
                    error: null,
                  }),
                };
              },
            };
          },
          update(patch: Record<string, unknown>) {
            const filters: Array<{ op: "eq" | "is"; col: string; val: unknown }> =
              [];
            subscriberUpdates.push({ patch, filters });
            const makeResult = async () => {
              const count = state.updateRowsCount ?? 1;
              return {
                data: count > 0 ? [{ id: "sub-updated" }] : [],
                error: null,
              };
            };
            const chain = {
              eq(col: string, val: unknown) {
                filters.push({ op: "eq", col, val });
                return chain;
              },
              is(col: string, val: unknown) {
                filters.push({ op: "is", col, val });
                return chain;
              },
              select: () => makeResult(),
              then: (resolve: (value: unknown) => void) =>
                makeResult().then(resolve),
            };
            return chain;
          },
        };
      }

      throw new Error(`Unexpected table: ${table}`);
    },
  };

  return { client, rateLimitInserts, subscriberInserts, subscriberUpdates };
}

function makeRequest(
  body: unknown,
  headers: Record<string, string> = {}
): NextRequest {
  return new NextRequest("http://localhost:10000/api/newsletter/subscribe", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-host": "preview.example.com",
      "x-forwarded-proto": "https",
      "x-forwarded-for": "203.0.113.42, 10.0.0.1",
      "user-agent": "Vitest/1.0",
      ...headers,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("POST /api/newsletter/subscribe", () => {
  const originalApiKey = process.env.RESEND_API_KEY;
  const originalFrom = process.env.NEWSLETTER_FROM_EMAIL;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.RESEND_API_KEY = "re_test_key";
    process.env.NEWSLETTER_FROM_EMAIL = "news@teddykim.com";
    mocks.send.mockResolvedValue({ data: { id: "em_1" }, error: null });
  });

  afterEach(() => {
    if (originalApiKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = originalApiKey;
    if (originalFrom === undefined) delete process.env.NEWSLETTER_FROM_EMAIL;
    else process.env.NEWSLETTER_FROM_EMAIL = originalFrom;
  });

  it("rejects invalid JSON and invalid email with 400", async () => {
    const db = makeSupabaseMock();
    mocks.createSupabaseService.mockReturnValue(db.client);

    const badJson = await POST(makeRequest("{bad"));
    expect(badJson.status).toBe(400);

    const badEmail = await POST(makeRequest({ email: "not-an-email" }));
    expect(badEmail.status).toBe(400);
    expect(db.subscriberInserts).toHaveLength(0);
  });

  it("silently succeeds on honeypot with zero DB or Resend calls", async () => {
    const res = await POST(
      makeRequest({ email: "bot@example.com", website: "http://spam.test" })
    );
    expect(res.status).toBe(200);
    expect(mocks.createSupabaseService).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("returns 429 with Retry-After when rate limit exceeded without inserting", async () => {
    const db = makeSupabaseMock({ rateLimitCount: 10 });
    mocks.createSupabaseService.mockReturnValue(db.client);

    const res = await POST(makeRequest({ email: "user@example.com" }));
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("3600");
    expect(db.rateLimitInserts).toHaveLength(0);
    expect(db.subscriberInserts).toHaveLength(0);
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("inserts pending subscriber with SHA-256 token & IP hashes, attribution, and sends confirm email with RFC 8058 headers", async () => {
    const db = makeSupabaseMock({ insertedUnsubToken: "unsub-123" });
    mocks.createSupabaseService.mockReturnValue(db.client);

    const res = await POST(
      makeRequest({
        email: "  Alice@Example.COM ",
        source: "blog",
        source_detail: "hello-world",
        utm_source: "youtube",
        utm_medium: "video",
        utm_campaign: "ep1",
      })
    );

    expect(res.status).toBe(200);
    const expectedIpHash = sha256Hex("203.0.113.42");
    expect(db.rateLimitInserts).toHaveLength(1);
    expect((db.rateLimitInserts[0] as Record<string, unknown>).ip_hash).toBe(
      expectedIpHash
    );
    expect(JSON.stringify(db.rateLimitInserts[0])).not.toContain("203.0.113.42");

    expect(db.subscriberInserts).toHaveLength(1);
    const inserted = db.subscriberInserts[0] as Record<string, unknown>;
    expect(inserted.email).toBe("alice@example.com");
    expect(inserted.status).toBe("pending");
    expect(inserted.ip_address).toBe(expectedIpHash);
    expect(inserted.source).toBe("blog");
    expect(inserted.source_detail).toBe("hello-world");
    expect(inserted.utm_source).toBe("youtube");
    expect(inserted.utm_medium).toBe("video");
    expect(inserted.utm_campaign).toBe("ep1");
    expect(inserted.consent_text).toBeTruthy();
    expect(inserted.confirmation_token_hash).toMatch(/^[a-f0-9]{64}$/);

    expect(mocks.send).toHaveBeenCalledTimes(1);
    const emailArg = mocks.send.mock.calls[0][0];
    expect(emailArg.to).toBe("alice@example.com");
    expect(emailArg.headers["List-Unsubscribe"]).toBe(
      "<https://preview.example.com/api/newsletter/unsubscribe?token=unsub-123>"
    );
    expect(emailArg.headers["List-Unsubscribe-Post"]).toBe(
      "List-Unsubscribe=One-Click"
    );

    // Extract raw confirm token from email and confirm DB stored only its SHA-256 hash
    const match = emailArg.text.match(/token=([a-f0-9]+)/);
    expect(match).not.toBeNull();
    expect(inserted.confirmation_token_hash).toBe(sha256Hex(match[1]));
    expect(inserted.confirmation_token_hash).not.toBe(match[1]);
  });

  it("returns 409 for already-confirmed subscribers", async () => {
    const db = makeSupabaseMock({
      existing: {
        id: "sub-1",
        status: "confirmed",
        confirmation_token_hash: null,
        confirmation_token_expiry: null,
        last_confirmation_sent_at: null,
        unsubscribe_token: "unsub-1",
      },
    });
    mocks.createSupabaseService.mockReturnValue(db.client);

    const res = await POST(makeRequest({ email: "alice@example.com" }));
    expect(res.status).toBe(409);
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("returns silent 200 for bounced and complained subscribers with zero writes or emails", async () => {
    for (const status of ["bounced", "complained"] as const) {
      vi.clearAllMocks();
      const db = makeSupabaseMock({
        existing: {
          id: "sub-1",
          status,
          confirmation_token_hash: null,
          confirmation_token_expiry: null,
          last_confirmation_sent_at: null,
          unsubscribe_token: "unsub-1",
        },
      });
      mocks.createSupabaseService.mockReturnValue(db.client);

      const res = await POST(makeRequest({ email: "suppressed@example.com" }));
      expect(res.status).toBe(200);
      expect(db.subscriberUpdates).toHaveLength(0);
      expect(mocks.send).not.toHaveBeenCalled();
    }
  });

  it("enforces 24h resend cap for pending subscribers and resends after 24h", async () => {
    const recent = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    const dbRecent = makeSupabaseMock({
      existing: {
        id: "sub-p",
        status: "pending",
        confirmation_token_hash: "oldhash",
        confirmation_token_expiry: null,
        last_confirmation_sent_at: recent,
        unsubscribe_token: "unsub-p",
      },
    });
    mocks.createSupabaseService.mockReturnValue(dbRecent.client);

    const res1 = await POST(makeRequest({ email: "pending@example.com" }));
    expect(res1.status).toBe(200);
    expect(dbRecent.subscriberUpdates).toHaveLength(0);
    expect(mocks.send).not.toHaveBeenCalled();

    const stale = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
    const dbStale = makeSupabaseMock({
      existing: {
        id: "sub-p",
        status: "pending",
        confirmation_token_hash: "oldhash",
        confirmation_token_expiry: null,
        last_confirmation_sent_at: stale,
        unsubscribe_token: "unsub-p",
      },
    });
    mocks.createSupabaseService.mockReturnValue(dbStale.client);

    const res2 = await POST(makeRequest({ email: "pending@example.com" }));
    expect(res2.status).toBe(200);
    expect(dbStale.subscriberUpdates).toHaveLength(1);
    expect(mocks.send).toHaveBeenCalledTimes(1);
  });

  it("re-opts in unsubscribed users while preserving first-touch attribution", async () => {
    const db = makeSupabaseMock({
      existing: {
        id: "sub-u",
        status: "unsubscribed",
        confirmation_token_hash: null,
        confirmation_token_expiry: null,
        last_confirmation_sent_at: null,
        unsubscribe_token: "unsub-u",
      },
    });
    mocks.createSupabaseService.mockReturnValue(db.client);

    const res = await POST(
      makeRequest({
        email: "former@example.com",
        source: "blog",
        source_detail: "new-post",
        utm_source: "new-utm",
      })
    );
    expect(res.status).toBe(200);
    expect(db.subscriberUpdates).toHaveLength(1);
    const patch = db.subscriberUpdates[0].patch;
    expect(patch.status).toBe("pending");
    expect(patch.unsubscribed_at).toBeNull();
    expect(patch.source).toBeUndefined();
    expect(patch.source_detail).toBeUndefined();
    expect(patch.utm_source).toBeUndefined();
    expect(db.subscriberUpdates[0].filters).toContainEqual({
      op: "eq",
      col: "status",
      val: "unsubscribed",
    });
    expect(mocks.send).toHaveBeenCalledTimes(1);
  });

  it("skips sending email when atomic pending/re-opt-in update loses race (0 rows)", async () => {
    const stale = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
    const dbPending = makeSupabaseMock({
      existing: {
        id: "sub-p",
        status: "pending",
        confirmation_token_hash: "oldhash",
        confirmation_token_expiry: null,
        last_confirmation_sent_at: stale,
        unsubscribe_token: "unsub-p",
      },
      updateRowsCount: 0,
    });
    mocks.createSupabaseService.mockReturnValue(dbPending.client);

    const resPending = await POST(makeRequest({ email: "pending@example.com" }));
    expect(resPending.status).toBe(200);
    expect(dbPending.subscriberUpdates[0].filters).toEqual(
      expect.arrayContaining([
        { op: "eq", col: "id", val: "sub-p" },
        { op: "eq", col: "status", val: "pending" },
        { op: "eq", col: "last_confirmation_sent_at", val: stale },
      ])
    );
    expect(mocks.send).not.toHaveBeenCalled();

    const dbUnsub = makeSupabaseMock({
      existing: {
        id: "sub-u",
        status: "unsubscribed",
        confirmation_token_hash: null,
        confirmation_token_expiry: null,
        last_confirmation_sent_at: null,
        unsubscribe_token: "unsub-u",
      },
      updateRowsCount: 0,
    });
    mocks.createSupabaseService.mockReturnValue(dbUnsub.client);

    const resUnsub = await POST(makeRequest({ email: "former@example.com" }));
    expect(resUnsub.status).toBe(200);
    expect(dbUnsub.subscriberUpdates[0].filters).toEqual(
      expect.arrayContaining([
        { op: "eq", col: "id", val: "sub-u" },
        { op: "eq", col: "status", val: "unsubscribed" },
      ])
    );
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("uses .is('last_confirmation_sent_at', null) guard when pending row has null timestamp", async () => {
    const db = makeSupabaseMock({
      existing: {
        id: "sub-null",
        status: "pending",
        confirmation_token_hash: "oldhash",
        confirmation_token_expiry: null,
        last_confirmation_sent_at: null,
        unsubscribe_token: "unsub-null",
      },
    });
    mocks.createSupabaseService.mockReturnValue(db.client);

    const res = await POST(makeRequest({ email: "pending@example.com" }));
    expect(res.status).toBe(200);
    expect(db.subscriberUpdates[0].filters).toContainEqual({
      op: "is",
      col: "last_confirmation_sent_at",
      val: null,
    });
    expect(mocks.send).toHaveBeenCalledTimes(1);
  });

  it("rolls back last_confirmation_sent_at on Resend failure scoped by confirmation_token_hash", async () => {
    mocks.send.mockResolvedValueOnce({
      data: null,
      error: { name: "validation_error", message: "failed" },
    });
    const dbNew = makeSupabaseMock();
    mocks.createSupabaseService.mockReturnValue(dbNew.client);

    const resNew = await POST(makeRequest({ email: "new@example.com" }));
    expect(resNew.status).toBe(200);
    expect(dbNew.subscriberUpdates).toHaveLength(1);
    const insertedHash = (dbNew.subscriberInserts[0] as Record<string, unknown>)
      .confirmation_token_hash;
    expect(dbNew.subscriberUpdates[0].patch.last_confirmation_sent_at).toBeNull();
    expect(dbNew.subscriberUpdates[0].filters).toContainEqual({
      op: "eq",
      col: "confirmation_token_hash",
      val: insertedHash,
    });

    vi.clearAllMocks();
    mocks.send.mockRejectedValueOnce(new Error("network down"));
    const stale = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
    const dbResend = makeSupabaseMock({
      existing: {
        id: "sub-p",
        status: "pending",
        confirmation_token_hash: "oldhash",
        confirmation_token_expiry: null,
        last_confirmation_sent_at: stale,
        unsubscribe_token: "unsub-p",
      },
    });
    mocks.createSupabaseService.mockReturnValue(dbResend.client);

    const resResend = await POST(makeRequest({ email: "pending@example.com" }));
    expect(resResend.status).toBe(200);
    expect(dbResend.subscriberUpdates).toHaveLength(2);
    const newHash = dbResend.subscriberUpdates[0].patch.confirmation_token_hash;
    expect(dbResend.subscriberUpdates[1].patch.last_confirmation_sent_at).toBe(
      stale
    );
    expect(dbResend.subscriberUpdates[1].filters).toContainEqual({
      op: "eq",
      col: "confirmation_token_hash",
      val: newHash,
    });
  });

  it("caps stored user_agent to 512 characters", async () => {
    const db = makeSupabaseMock();
    mocks.createSupabaseService.mockReturnValue(db.client);

    const longUa = "U".repeat(700);
    const res = await POST(
      makeRequest({ email: "ua@example.com" }, { "user-agent": longUa })
    );
    expect(res.status).toBe(200);
    const inserted = db.subscriberInserts[0] as Record<string, unknown>;
    expect((inserted.user_agent as string).length).toBe(512);
  });

  it("skips email cleanly without throwing when RESEND_API_KEY is unset", async () => {
    delete process.env.RESEND_API_KEY;
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const db = makeSupabaseMock();
    mocks.createSupabaseService.mockReturnValue(db.client);

    const res = await POST(makeRequest({ email: "dev@example.com" }));
    expect(res.status).toBe(200);
    expect(db.subscriberInserts).toHaveLength(1);
    expect(mocks.send).not.toHaveBeenCalled();
    warnSpy.mockRestore();
  });
});
