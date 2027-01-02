import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

import { POST } from "@/app/api/internal/newsletter-broadcast-send/route";
import {
  getTodaySendCount,
  incrementDailySendCount,
} from "@/lib/newsletter/send-stats";

interface MockState {
  broadcast?: Record<string, unknown> | null;
  broadcastLookupError?: { code: string; message: string } | null;
  confirmed?: Array<{ id: string; email: string; unsubscribe_token: string }>;
  confirmedError?: { code: string; message: string } | null;
  logged?: Array<{ subscriber_id: string }>;
  loggedError?: { code: string; message: string } | null;
  todayCount?: number;
  todayCountError?: { code: string; message: string } | null;
  lockMatchedRows?: Array<{ id: string }>;
  lockError?: { code: string; message: string } | null;
  insertErrors?: Array<{ code: string; message: string } | null>;
  finalizeError?: { code: string; message: string } | null;
}

function makeSupabaseMock(state: MockState = {}) {
  const broadcastUpdates: Array<Record<string, unknown>> = [];
  const logInserts: Array<Record<string, unknown>> = [];
  const rpcCalls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  let insertIdx = 0;

  const client = {
    rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => {
      rpcCalls.push({ fn, args });
      return { data: 1, error: null };
    }),
    from(table: string) {
      if (table === "newsletter_broadcasts") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: state.broadcast === undefined ? null : state.broadcast,
                error: state.broadcastLookupError ?? null,
              }),
            }),
          }),
          update: (patch: Record<string, unknown>) => {
            broadcastUpdates.push(patch);

            const chain = {
              eq: () => chain,
              in: () => chain,
              select: async () => ({
                data: state.lockMatchedRows ?? [{ id: "b-1" }],
                error: state.lockError ?? null,
              }),
              then: (resolve: (val: unknown) => void) =>
                Promise.resolve({
                  data: null,
                  error: state.finalizeError ?? null,
                }).then(resolve),
            };
            return chain;
          },
        };
      }

      if (table === "newsletter_subscribers") {
        return {
          select: () => ({
            eq: async () => ({
              data: state.confirmed ?? [],
              error: state.confirmedError ?? null,
            }),
          }),
        };
      }

      if (table === "newsletter_send_log") {
        return {
          select: () => ({
            eq: async () => ({
              data: state.logged ?? [],
              error: state.loggedError ?? null,
            }),
          }),
          insert: async (row: Record<string, unknown>) => {
            logInserts.push(row);
            const err = state.insertErrors?.[insertIdx] ?? null;
            insertIdx += 1;
            return { error: err };
          },
        };
      }

      if (table === "resend_daily_send_stats") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data:
                  state.todayCountError || state.todayCount === undefined
                    ? null
                    : { send_count: state.todayCount },
                error: state.todayCountError ?? null,
              }),
            }),
          }),
        };
      }

      throw new Error(`Unexpected table: ${table}`);
    },
  };

  return { client, broadcastUpdates, logInserts, rpcCalls };
}

function makeBroadcast(overrides: Record<string, unknown> = {}) {
  return {
    id: "b-1",
    slug: "2027-01-04-issue-1",
    is_public: true,
    subject: "Issue 1",
    preview_text: "Preview",
    html_body: "<html><body><p>Hello</p></body></html>",
    text_body: "Hello",
    status: "draft",
    ...overrides,
  };
}

function makeRequest(
  body: unknown,
  authHeader: string | null = "Bearer cron-secret"
): NextRequest {
  const headers = new Headers({
    "content-type": "application/json",
    "x-forwarded-host": "preview.example.test",
    "x-forwarded-proto": "https",
  });
  if (authHeader !== null) {
    headers.set("authorization", authHeader);
  }
  return new NextRequest(
    "http://localhost:10000/api/internal/newsletter-broadcast-send",
    {
      method: "POST",
      headers,
      body: typeof body === "string" ? body : JSON.stringify(body),
    }
  );
}

describe("POST /api/internal/newsletter-broadcast-send", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.send.mockReset();
    vi.stubEnv("INTERNAL_CRON_SECRET", "cron-secret");
    vi.stubEnv("RESEND_API_KEY", "re_test_key");
    vi.stubEnv("NEWSLETTER_FROM_EMAIL", "newsletter@example.test");
    vi.stubEnv("RESEND_DAILY_SEND_LIMIT", "100");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns 401 when cron secret is missing or invalid", async () => {
    const res1 = await POST(makeRequest({ broadcast_id: "b-1" }, null));
    expect(res1.status).toBe(401);

    const res2 = await POST(
      makeRequest({ broadcast_id: "b-1" }, "Bearer wrong")
    );
    expect(res2.status).toBe(401);
    expect(mocks.createSupabaseService).not.toHaveBeenCalled();
  });

  it("returns 400 on invalid JSON or missing broadcast_id", async () => {
    expect((await POST(makeRequest("{not-json"))).status).toBe(400);
    expect((await POST(makeRequest({}))).status).toBe(400);
    expect((await POST(makeRequest({ broadcast_id: "   " }))).status).toBe(400);
  });

  it("returns 404 when broadcast does not exist", async () => {
    const mock = makeSupabaseMock({ broadcast: null });
    mocks.createSupabaseService.mockReturnValue(mock.client);

    const res = await POST(makeRequest({ broadcast_id: "missing" }));
    expect(res.status).toBe(404);
  });

  it("returns 409 when broadcast is terminal or missing bodies", async () => {
    mocks.createSupabaseService.mockReturnValue(
      makeSupabaseMock({ broadcast: makeBroadcast({ status: "sent" }) }).client
    );
    expect((await POST(makeRequest({ broadcast_id: "b-1" }))).status).toBe(409);

    mocks.createSupabaseService.mockReturnValue(
      makeSupabaseMock({
        broadcast: makeBroadcast({ html_body: null }),
      }).client
    );
    expect((await POST(makeRequest({ broadcast_id: "b-1" }))).status).toBe(409);
  });

  it("returns recipient counts and quota headroom on dry_run without sending or mutating", async () => {
    const mock = makeSupabaseMock({
      broadcast: makeBroadcast(),
      confirmed: [
        { id: "s-1", email: "a@example.test", unsubscribe_token: "tok-1" },
        { id: "s-2", email: "b@example.test", unsubscribe_token: "tok-2" },
      ],
      logged: [{ subscriber_id: "s-1" }],
      todayCount: 10,
    });
    mocks.createSupabaseService.mockReturnValue(mock.client);

    const res = await POST(
      makeRequest({ broadcast_id: "b-1", dry_run: true })
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      dry_run: true,
      broadcast_id: "b-1",
      broadcast_status: "draft",
      total_confirmed: 2,
      already_logged: 1,
      eligible_count: 1,
      quota_headroom: 40, // 100 - 10 - 50 reserve
      sent: 0,
    });
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mock.broadcastUpdates).toHaveLength(0);
  });

  it("aborts with reason=quota when headroom < recipients (50 transactional reserve)", async () => {
    const mock = makeSupabaseMock({
      broadcast: makeBroadcast(),
      confirmed: [
        { id: "s-1", email: "a@example.test", unsubscribe_token: "tok-1" },
        { id: "s-2", email: "b@example.test", unsubscribe_token: "tok-2" },
      ],
      todayCount: 49, // headroom = 100 - 49 - 50 = 1 < 2 recipients
    });
    mocks.createSupabaseService.mockReturnValue(mock.client);

    const res = await POST(
      makeRequest({ broadcast_id: "b-1", dry_run: false })
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      sent: 0,
      skipped: 2,
      reason: "quota",
      quota_headroom: 1,
      recipient_count: 2,
    });
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mock.broadcastUpdates).toHaveLength(0);
  });

  it("skips cleanly with reason=no_resend_key when RESEND_API_KEY is unset", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    const mock = makeSupabaseMock({
      broadcast: makeBroadcast(),
      confirmed: [
        { id: "s-1", email: "a@example.test", unsubscribe_token: "tok-1" },
      ],
      todayCount: 0,
    });
    mocks.createSupabaseService.mockReturnValue(mock.client);

    const res = await POST(
      makeRequest({ broadcast_id: "b-1", dry_run: false })
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      sent: 0,
      skipped: 1,
      reason: "no_resend_key",
      dry_run: false,
      broadcast_status: "draft",
    });
    expect(mock.broadcastUpdates).toHaveLength(0);
  });

  it("marks broadcast sent when zero eligible recipients remain", async () => {
    const mock = makeSupabaseMock({
      broadcast: makeBroadcast(),
      confirmed: [
        { id: "s-1", email: "a@example.test", unsubscribe_token: "tok-1" },
      ],
      logged: [{ subscriber_id: "s-1" }],
      todayCount: 0,
    });
    mocks.createSupabaseService.mockReturnValue(mock.client);

    const res = await POST(
      makeRequest({ broadcast_id: "b-1", dry_run: false })
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      sent: 0,
      skipped: 0,
      dry_run: false,
      broadcast_status: "sent",
    });
    expect(mock.broadcastUpdates[0]).toMatchObject({
      status: "sent",
      sent_count: 1,
      recipient_count: 1,
    });
  });

  it("returns 409 when atomic soft-lock matches zero rows", async () => {
    const mock = makeSupabaseMock({
      broadcast: makeBroadcast(),
      confirmed: [
        { id: "s-1", email: "a@example.test", unsubscribe_token: "tok-1" },
      ],
      lockMatchedRows: [],
      todayCount: 0,
    });
    mocks.createSupabaseService.mockReturnValue(mock.client);

    const res = await POST(
      makeRequest({ broadcast_id: "b-1", dry_run: false })
    );
    expect(res.status).toBe(409);
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("resumes from sending, skips logged recipients, injects CAN-SPAM footer + RFC 8058 headers", async () => {
    mocks.send.mockResolvedValue({ data: { id: "em-2" }, error: null });
    const mock = makeSupabaseMock({
      broadcast: makeBroadcast({ status: "sending" }),
      confirmed: [
        { id: "s-1", email: "a@example.test", unsubscribe_token: "tok-1" },
        { id: "s-2", email: "b@example.test", unsubscribe_token: "tok-2" },
      ],
      logged: [{ subscriber_id: "s-1" }],
      todayCount: 5,
    });
    mocks.createSupabaseService.mockReturnValue(mock.client);

    const res = await POST(
      makeRequest({ broadcast_id: "b-1", dry_run: false })
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      sent: 1,
      skipped: 0,
      dry_run: false,
      broadcast_status: "sent",
    });

    expect(mocks.send).toHaveBeenCalledTimes(1);
    const payload = mocks.send.mock.calls[0]?.[0];
    expect(payload.to).toBe("b@example.test");
    expect(payload.html).toContain("Unsubscribe in one click");
    expect(payload.html).toContain(
      "https://preview.example.test/api/newsletter/unsubscribe?token=tok-2"
    );
    expect(payload.text).toContain("Unsubscribe:");
    expect(payload.headers).toEqual({
      "List-Unsubscribe":
        "<https://preview.example.test/api/newsletter/unsubscribe?token=tok-2>",
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    });
    expect(mock.logInserts).toHaveLength(1);
    expect(mock.logInserts[0]).toMatchObject({
      broadcast_id: "b-1",
      subscriber_id: "s-2",
      resend_email_id: "em-2",
      status: "sent",
    });
    expect(mock.rpcCalls).toHaveLength(1);
    expect(mock.rpcCalls[0]?.fn).toBe("increment_resend_daily_send_stats");
    expect(mock.broadcastUpdates[1]).toMatchObject({
      status: "sent",
      sent_count: 2, // 1 already logged + 1 sent in this resume
    });
  });

  it("preserves cumulative sent_count when resuming and all remaining sends fail", async () => {
    mocks.send.mockResolvedValue({
      data: null,
      error: { name: "rate_limit_exceeded", message: "slow down" },
    });
    const mock = makeSupabaseMock({
      broadcast: makeBroadcast({ status: "sending" }),
      confirmed: [
        { id: "s-1", email: "a@example.test", unsubscribe_token: "tok-1" },
        { id: "s-2", email: "b@example.test", unsubscribe_token: "tok-2" },
      ],
      logged: [{ subscriber_id: "s-1" }],
      todayCount: 5,
    });
    mocks.createSupabaseService.mockReturnValue(mock.client);

    const res = await POST(
      makeRequest({ broadcast_id: "b-1", dry_run: false })
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      sent: 0,
      skipped: 1,
      dry_run: false,
      broadcast_status: "sent",
    });
    expect(mock.broadcastUpdates[1]).toMatchObject({
      status: "sent",
      sent_count: 1,
    });
  });

  it("preserves prior sent_count on zero-eligible finalize after prior sends", async () => {
    const mock = makeSupabaseMock({
      broadcast: makeBroadcast({ status: "sending" }),
      confirmed: [
        { id: "s-1", email: "a@example.test", unsubscribe_token: "tok-1" },
        { id: "s-2", email: "b@example.test", unsubscribe_token: "tok-2" },
      ],
      logged: [{ subscriber_id: "s-1" }, { subscriber_id: "s-2" }],
      todayCount: 2,
    });
    mocks.createSupabaseService.mockReturnValue(mock.client);

    const res = await POST(
      makeRequest({ broadcast_id: "b-1", dry_run: false })
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      sent: 0,
      skipped: 0,
      dry_run: false,
      broadcast_status: "sent",
    });
    expect(mock.broadcastUpdates[0]).toMatchObject({
      status: "sent",
      sent_count: 2,
      recipient_count: 2,
    });
  });

  it("returns broadcast_status=sending when post-loop finalize DB update fails", async () => {
    mocks.send.mockResolvedValue({ data: { id: "em-1" }, error: null });
    const mock = makeSupabaseMock({
      broadcast: makeBroadcast(),
      confirmed: [
        { id: "s-1", email: "a@example.test", unsubscribe_token: "tok-1" },
      ],
      todayCount: 0,
      finalizeError: { code: "08006", message: "connection lost" },
    });
    mocks.createSupabaseService.mockReturnValue(mock.client);

    const res = await POST(
      makeRequest({ broadcast_id: "b-1", dry_run: false })
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      sent: 1,
      skipped: 0,
      dry_run: false,
      broadcast_status: "sending",
    });
    expect(mocks.captureMessage).toHaveBeenCalledWith(
      "newsletter_broadcasts finalize failed",
      expect.objectContaining({ level: "warning" })
    );
  });

  it("skips duplicate 23505 send_log conflict without double-incrementing daily stats", async () => {
    mocks.send
      .mockResolvedValueOnce({ data: { id: "em-1" }, error: null })
      .mockResolvedValueOnce({ data: { id: "em-2" }, error: null });
    const mock = makeSupabaseMock({
      broadcast: makeBroadcast(),
      confirmed: [
        { id: "s-1", email: "a@example.test", unsubscribe_token: "tok-1" },
        { id: "s-2", email: "b@example.test", unsubscribe_token: "tok-2" },
      ],
      insertErrors: [{ code: "23505", message: "duplicate key" }, null],
      todayCount: 0,
    });
    mocks.createSupabaseService.mockReturnValue(mock.client);

    const res = await POST(
      makeRequest({ broadcast_id: "b-1", dry_run: false })
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      sent: 1,
      skipped: 0,
      dry_run: false,
      broadcast_status: "sent",
    });
    expect(mock.rpcCalls).toHaveLength(1);
  });

  it("fails fast with 500 on non-23505 log insert error leaving broadcast in sending", async () => {
    mocks.send
      .mockResolvedValueOnce({ data: { id: "em-1" }, error: null })
      .mockResolvedValueOnce({ data: { id: "em-2" }, error: null });
    const mock = makeSupabaseMock({
      broadcast: makeBroadcast(),
      confirmed: [
        { id: "s-1", email: "a@example.test", unsubscribe_token: "tok-1" },
        { id: "s-2", email: "b@example.test", unsubscribe_token: "tok-2" },
      ],
      insertErrors: [{ code: "42P01", message: "relation error" }],
      todayCount: 0,
    });
    mocks.createSupabaseService.mockReturnValue(mock.client);

    const res = await POST(
      makeRequest({ broadcast_id: "b-1", dry_run: false })
    );
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      error: "log insert failed — batch aborted, safe to re-invoke",
      sent: 0,
      skipped: 0,
      dry_run: false,
      broadcast_status: "sending",
    });
    // Must abort immediately before emailing second recipient or finalizing.
    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(mock.broadcastUpdates).toHaveLength(1);
    expect(mock.broadcastUpdates[0]).toMatchObject({ status: "sending" });
    expect(mocks.captureMessage).toHaveBeenCalled();
  });

  it("finalizes broadcast as failed when all sends error", async () => {
    mocks.send.mockResolvedValue({
      data: null,
      error: { name: "rate_limit_exceeded", message: "slow down" },
    });
    const mock = makeSupabaseMock({
      broadcast: makeBroadcast(),
      confirmed: [
        { id: "s-1", email: "a@example.test", unsubscribe_token: "tok-1" },
      ],
      todayCount: 0,
    });
    mocks.createSupabaseService.mockReturnValue(mock.client);

    const res = await POST(
      makeRequest({ broadcast_id: "b-1", dry_run: false })
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      sent: 0,
      skipped: 1,
      dry_run: false,
      broadcast_status: "failed",
    });
    expect(mock.broadcastUpdates[1]).toMatchObject({
      status: "failed",
      sent_count: 0,
    });
  });

  it("fails closed with 500 when send stats query throws", async () => {
    const mock = makeSupabaseMock({
      broadcast: makeBroadcast(),
      confirmed: [
        { id: "s-1", email: "a@example.test", unsubscribe_token: "tok-1" },
      ],
      todayCountError: { code: "08006", message: "connection failure" },
    });
    mocks.createSupabaseService.mockReturnValue(mock.client);

    const res = await POST(
      makeRequest({ broadcast_id: "b-1", dry_run: false })
    );
    expect(res.status).toBe(500);
    expect(mocks.send).not.toHaveBeenCalled();
  });
});

describe("send-stats helpers", () => {
  it("reads 0 when no row exists and throws on DB error", async () => {
    const emptyMock = makeSupabaseMock();
    expect(await getTodaySendCount(emptyMock.client as never)).toBe(0);

    const errMock = makeSupabaseMock({
      todayCountError: { code: "XX000", message: "boom" },
    });
    await expect(getTodaySendCount(errMock.client as never)).rejects.toThrow(
      "resend_daily_send_stats read failed"
    );
  });

  it("calls increment_resend_daily_send_stats with p_send_date", async () => {
    const mock = makeSupabaseMock();
    await incrementDailySendCount(mock.client as never, "2027-01-04");
    expect(mock.rpcCalls).toEqual([
      {
        fn: "increment_resend_daily_send_stats",
        args: { p_send_date: "2027-01-04" },
      },
    ]);
  });
});
