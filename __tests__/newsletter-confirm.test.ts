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

import { GET } from "@/app/api/newsletter/confirm/route";

interface MockConfirmState {
  row?: Record<string, unknown> | null;
  confirmUpdatedCount?: number;
  claimUpdatedCount?: number;
  resetError?: { code: string; message: string } | null;
}

function makeSupabaseMock(state: MockConfirmState = {}) {
  const updates: Array<{ patch: Record<string, unknown> }> = [];
  let lookupHash: string | null = null;
  let updateCall = 0;

  const client = {
    from(table: string) {
      if (table !== "newsletter_subscribers") {
        throw new Error(`Unexpected table: ${table}`);
      }
      return {
        select() {
          return {
            eq(col: string, val: string) {
              if (col === "confirmation_token_hash") lookupHash = val;
              return {
                maybeSingle: async () => ({
                  data: state.row ?? null,
                  error: null,
                }),
              };
            },
          };
        },
        update(patch: Record<string, unknown>) {
          updateCall += 1;
          const callNum = updateCall;
          updates.push({ patch });

          const makeResult = async () => {
            if (callNum === 1) {
              const count = state.confirmUpdatedCount ?? 1;
              return {
                data: count > 0 ? [{ id: "sub-1" }] : [],
                error: null,
              };
            }
            if (callNum === 2) {
              const count = state.claimUpdatedCount ?? 1;
              return {
                data: count > 0 ? [{ id: "sub-1" }] : [],
                error: null,
              };
            }
            return {
              data: [{ id: "sub-1" }],
              error: state.resetError ?? null,
            };
          };

          const chain = {
            eq: () => chain,
            is: () => chain,
            select: () => makeResult(),
            then: (resolve: (value: unknown) => void) =>
              makeResult().then(resolve),
          };
          return chain;
        },
      };
    },
  };

  return { client, updates, getLookupHash: () => lookupHash };
}

function makeRequest(token?: string): NextRequest {
  const url =
    token === undefined
      ? "http://localhost:10000/api/newsletter/confirm"
      : `http://localhost:10000/api/newsletter/confirm?token=${encodeURIComponent(token)}`;
  return new NextRequest(url, {
    headers: {
      "x-forwarded-host": "preview.example.com",
      "x-forwarded-proto": "https",
    },
  });
}

describe("GET /api/newsletter/confirm", () => {
  const originalApiKey = process.env.RESEND_API_KEY;
  const originalFrom = process.env.NEWSLETTER_FROM_EMAIL;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.RESEND_API_KEY = "re_test_key";
    process.env.NEWSLETTER_FROM_EMAIL = "news@teddykim.com";
    mocks.send.mockResolvedValue({ data: { id: "em_w" }, error: null });
  });

  afterEach(() => {
    if (originalApiKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = originalApiKey;
    if (originalFrom === undefined) delete process.env.NEWSLETTER_FROM_EMAIL;
    else process.env.NEWSLETTER_FROM_EMAIL = originalFrom;
  });

  it("returns 400 when token is missing or whitespace", async () => {
    expect((await GET(makeRequest())).status).toBe(400);
    expect((await GET(makeRequest("   "))).status).toBe(400);
  });

  it("redirects to /newsletter/invalid-link when token not found or status is not pending", async () => {
    const dbMissing = makeSupabaseMock({ row: null });
    mocks.createSupabaseService.mockReturnValue(dbMissing.client);
    const res1 = await GET(makeRequest("missing-token"));
    expect(res1.status).toBe(302);
    expect(res1.headers.get("location")).toBe(
      "https://preview.example.com/newsletter/invalid-link"
    );
    expect(dbMissing.getLookupHash()).toBe(sha256Hex("missing-token"));

    const dbConfirmed = makeSupabaseMock({
      row: {
        id: "sub-1",
        email: "a@example.com",
        status: "confirmed",
        confirmation_token_expiry: new Date(Date.now() + 60_000).toISOString(),
        unsubscribe_token: "unsub-1",
        welcome_sent_at: null,
      },
    });
    mocks.createSupabaseService.mockReturnValue(dbConfirmed.client);
    const res2 = await GET(makeRequest("already-used"));
    expect(res2.status).toBe(302);
    expect(res2.headers.get("location")).toBe(
      "https://preview.example.com/newsletter/invalid-link"
    );
  });

  it("redirects to /newsletter/link-expired when token is expired or expiry null", async () => {
    const dbExpired = makeSupabaseMock({
      row: {
        id: "sub-1",
        email: "a@example.com",
        status: "pending",
        confirmation_token_expiry: new Date(Date.now() - 60_000).toISOString(),
        unsubscribe_token: "unsub-1",
        welcome_sent_at: null,
      },
    });
    mocks.createSupabaseService.mockReturnValue(dbExpired.client);

    const res = await GET(makeRequest("expired-token"));
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(
      "https://preview.example.com/newsletter/link-expired"
    );
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("confirms pending subscriber, clears token hash/expiry, sends welcome once with RFC 8058 headers", async () => {
    const db = makeSupabaseMock({
      row: {
        id: "sub-1",
        email: "alice@example.com",
        status: "pending",
        confirmation_token_expiry: new Date(Date.now() + 60_000).toISOString(),
        unsubscribe_token: "unsub-abc",
        welcome_sent_at: null,
      },
      confirmUpdatedCount: 1,
      claimUpdatedCount: 1,
    });
    mocks.createSupabaseService.mockReturnValue(db.client);

    const res = await GET(makeRequest("valid-raw-token"));
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(
      "https://preview.example.com/newsletter/confirmed"
    );

    expect(db.updates[0].patch.status).toBe("confirmed");
    expect(db.updates[0].patch.confirmation_token_hash).toBeNull();
    expect(db.updates[0].patch.confirmation_token_expiry).toBeNull();
    expect(db.updates[1].patch.welcome_sent_at).toBeTruthy();

    expect(mocks.send).toHaveBeenCalledTimes(1);
    const mail = mocks.send.mock.calls[0][0];
    expect(mail.to).toBe("alice@example.com");
    expect(mail.headers["List-Unsubscribe"]).toBe(
      "<https://preview.example.com/api/newsletter/unsubscribe?token=unsub-abc>"
    );
    expect(mail.headers["List-Unsubscribe-Post"]).toBe(
      "List-Unsubscribe=One-Click"
    );
  });

  it("does not re-send welcome email when concurrent claim returns 0 rows", async () => {
    const db = makeSupabaseMock({
      row: {
        id: "sub-1",
        email: "alice@example.com",
        status: "pending",
        confirmation_token_expiry: new Date(Date.now() + 60_000).toISOString(),
        unsubscribe_token: "unsub-abc",
        welcome_sent_at: null,
      },
      confirmUpdatedCount: 1,
      claimUpdatedCount: 0,
    });
    mocks.createSupabaseService.mockReturnValue(db.client);

    const res = await GET(makeRequest("valid-raw-token"));
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(
      "https://preview.example.com/newsletter/confirmed"
    );
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("clears welcome_sent_at on welcome send failure without breaking redirect", async () => {
    mocks.send.mockResolvedValueOnce({
      data: null,
      error: { name: "rate_limit_exceeded", message: "boom" },
    });
    const db = makeSupabaseMock({
      row: {
        id: "sub-1",
        email: "alice@example.com",
        status: "pending",
        confirmation_token_expiry: new Date(Date.now() + 60_000).toISOString(),
        unsubscribe_token: "unsub-abc",
        welcome_sent_at: null,
      },
      confirmUpdatedCount: 1,
      claimUpdatedCount: 1,
    });
    mocks.createSupabaseService.mockReturnValue(db.client);

    const res = await GET(makeRequest("valid-raw-token"));
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(
      "https://preview.example.com/newsletter/confirmed"
    );
    expect(mocks.captureMessage).toHaveBeenCalledTimes(1);
    expect(db.updates[2].patch.welcome_sent_at).toBeNull();
  });

  it("reports welcome_sent_at reset DB error to Sentry without PII or breaking redirect", async () => {
    mocks.send.mockResolvedValueOnce({
      data: null,
      error: { name: "rate_limit_exceeded", message: "boom" },
    });
    const db = makeSupabaseMock({
      row: {
        id: "sub-1",
        email: "alice@example.com",
        status: "pending",
        confirmation_token_expiry: new Date(Date.now() + 60_000).toISOString(),
        unsubscribe_token: "unsub-abc",
        welcome_sent_at: null,
      },
      confirmUpdatedCount: 1,
      claimUpdatedCount: 1,
      resetError: { code: "57014", message: "timeout" },
    });
    mocks.createSupabaseService.mockReturnValue(db.client);

    const res = await GET(makeRequest("valid-raw-token"));
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(
      "https://preview.example.com/newsletter/confirmed"
    );
    expect(mocks.captureMessage).toHaveBeenCalledTimes(2);
    expect(mocks.captureMessage).toHaveBeenNthCalledWith(
      2,
      "newsletter welcome_sent_at reset failed",
      {
        level: "error",
        tags: { route: "newsletter/confirm", stage: "welcome_reset" },
        extra: { pgCode: "57014" },
      }
    );
    expect(JSON.stringify(mocks.captureMessage.mock.calls)).not.toContain(
      "alice@example.com"
    );
  });
});
