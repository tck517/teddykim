import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  verify: vi.fn(),
  captureMessage: vi.fn(),
  createSupabaseService: vi.fn(),
}));

vi.mock("resend", () => ({
  Resend: vi.fn(() => ({ webhooks: { verify: mocks.verify } })),
}));

vi.mock("@sentry/nextjs", () => ({
  captureMessage: mocks.captureMessage,
}));

vi.mock("@/lib/supabase/service", () => ({
  createSupabaseService: mocks.createSupabaseService,
}));

import { POST } from "@/app/api/webhooks/resend/route";
import {
  extractDomain,
  extractNormalizedEmails,
  processResendWebhookEvent,
} from "@/lib/newsletter/resend-webhook";

interface UpdateRecord {
  table: string;
  patch: Record<string, unknown>;
  filters: Array<{ op: string; col: string; val: unknown }>;
}

function makeWebhookSupabaseMock({
  bouncedTransitionRows = [],
  broadcastRow = { bounced_count: 0, sent_count: 20 },
  casUpdatedRows = [{ bounced_count: 1 }],
}: {
  bouncedTransitionRows?: Array<{ id: string; broadcast_id: string }>;
  broadcastRow?: { bounced_count: number; sent_count: number } | null;
  casUpdatedRows?: Array<{ bounced_count: number }>;
} = {}) {
  const updates: UpdateRecord[] = [];

  const client = {
    from(table: string) {
      if (table === "newsletter_send_log") {
        return {
          update(patch: Record<string, unknown>) {
            const filters: UpdateRecord["filters"] = [];
            updates.push({ table, patch, filters });
            const chain = {
              eq(col: string, val: unknown) {
                filters.push({ op: "eq", col, val });
                return chain;
              },
              neq(col: string, val: unknown) {
                filters.push({ op: "neq", col, val });
                return chain;
              },
              select: async () => ({
                data: bouncedTransitionRows,
                error: null,
              }),
              then: (resolve: (val: unknown) => void) =>
                Promise.resolve({ error: null }).then(resolve),
            };
            return chain;
          },
        };
      }

      if (table === "newsletter_broadcasts") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: broadcastRow,
                error: null,
              }),
            }),
          }),
          update(patch: Record<string, unknown>) {
            const filters: UpdateRecord["filters"] = [];
            updates.push({ table, patch, filters });
            const chain = {
              eq(col: string, val: unknown) {
                filters.push({ op: "eq", col, val });
                return chain;
              },
              select: async () => ({
                data: casUpdatedRows,
                error: null,
              }),
            };
            return chain;
          },
        };
      }

      if (table === "newsletter_subscribers") {
        return {
          update(patch: Record<string, unknown>) {
            const filters: UpdateRecord["filters"] = [];
            updates.push({ table, patch, filters });
            const chain = {
              eq(col: string, val: unknown) {
                filters.push({ op: "eq", col, val });
                return chain;
              },
              neq(col: string, val: unknown) {
                filters.push({ op: "neq", col, val });
                return chain;
              },
              then: (resolve: (val: unknown) => void) =>
                Promise.resolve({ error: null }).then(resolve),
            };
            return chain;
          },
        };
      }

      throw new Error(`Unexpected table: ${table}`);
    },
  };

  return { client, updates };
}

function makeWebhookRequest(
  rawBody: string,
  headers: Record<string, string> = {
    "svix-id": "msg_123",
    "svix-timestamp": "1735776000",
    "svix-signature": "v1,valid",
  }
): Request {
  return new Request("http://localhost:10000/api/webhooks/resend", {
    method: "POST",
    headers,
    body: rawBody,
  });
}

describe("POST /api/webhooks/resend", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("RESEND_WEBHOOK_SECRET", "whsec_test_secret");
    vi.stubEnv("RESEND_API_KEY", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns 401 when Svix headers or signing secret are missing before DB access", async () => {
    const missingHeaders = await POST(makeWebhookRequest("{}", {}));
    expect(missingHeaders.status).toBe(401);

    vi.stubEnv("RESEND_WEBHOOK_SECRET", "");
    const missingSecret = await POST(makeWebhookRequest("{}"));
    expect(missingSecret.status).toBe(401);
    expect(mocks.createSupabaseService).not.toHaveBeenCalled();
    expect(mocks.verify).not.toHaveBeenCalled();
  });

  it("returns 401 on invalid Svix signature before DB access", async () => {
    mocks.verify.mockImplementation(() => {
      throw new Error("bad signature");
    });

    const res = await POST(makeWebhookRequest('{"type":"email.delivered"}'));
    expect(res.status).toBe(401);
    expect(mocks.createSupabaseService).not.toHaveBeenCalled();
  });

  it("handles unknown resend_email_id and unhandled event types with 200", async () => {
    const mock = makeWebhookSupabaseMock();
    mocks.createSupabaseService.mockReturnValue(mock.client);

    mocks.verify.mockReturnValueOnce({
      type: "email.delivered",
      created_at: "2027-01-04T00:00:00Z",
      data: {
        email_id: "unknown-email",
        from: "newsletter@example.test",
        to: ["reader@example.test"],
      },
    });
    const deliveredRes = await POST(makeWebhookRequest("{}"));
    expect(deliveredRes.status).toBe(200);
    expect(await deliveredRes.json()).toEqual({ ok: true });

    mocks.verify.mockReturnValueOnce({
      type: "email.opened",
      created_at: "2027-01-04T00:00:00Z",
      data: { email_id: "em-1" },
    });
    const ignoredRes = await POST(makeWebhookRequest("{}"));
    expect(ignoredRes.status).toBe(200);
  });

  it("processes email.delivered only from status='sent'", async () => {
    const mock = makeWebhookSupabaseMock();
    await processResendWebhookEvent(
      mock.client as never,
      {
        type: "email.delivered",
        created_at: "2027-01-04T00:00:00Z",
        data: {
          email_id: "em-1",
          from: "newsletter@example.test",
          to: ["reader@example.test"],
        },
      } as never,
      "msg_del"
    );

    expect(mock.updates).toHaveLength(1);
    expect(mock.updates[0]?.table).toBe("newsletter_send_log");
    expect(mock.updates[0]?.patch.status).toBe("delivered");
    expect(mock.updates[0]?.filters).toContainEqual({
      op: "eq",
      col: "status",
      val: "sent",
    });
  });

  it("processes email.bounced, increments bounced_count once, suppresses subscriber, and emits bounce spike warning", async () => {
    const firstMock = makeWebhookSupabaseMock({
      bouncedTransitionRows: [{ id: "log-1", broadcast_id: "b-1" }],
      broadcastRow: { bounced_count: 0, sent_count: 10 },
      casUpdatedRows: [{ bounced_count: 1 }],
    });

    await processResendWebhookEvent(
      firstMock.client as never,
      {
        type: "email.bounced",
        created_at: "2027-01-04T00:00:00Z",
        data: {
          email_id: "em-bounce",
          from: "newsletter@example.test",
          to: ["Reader <User@Example.TEST>"],
          bounce: { type: "Permanent" },
        },
      } as never,
      "msg_b1"
    );

    expect(firstMock.updates.map((u) => u.table)).toEqual([
      "newsletter_send_log",
      "newsletter_broadcasts",
      "newsletter_subscribers",
    ]);
    // Never downgrades complained.
    expect(firstMock.updates[0]?.filters).toContainEqual({
      op: "neq",
      col: "status",
      val: "complained",
    });
    expect(firstMock.updates[2]?.filters).toContainEqual({
      op: "eq",
      col: "email",
      val: "user@example.test",
    });
    expect(firstMock.updates[2]?.filters).toContainEqual({
      op: "neq",
      col: "status",
      val: "complained",
    });
    expect(mocks.captureMessage).toHaveBeenCalledWith(
      "resend_broadcast_bounce_spike",
      expect.objectContaining({ level: "warning" })
    );

    // Replay: 0 send_log rows transition -> no second bounced_count increment.
    const replayMock = makeWebhookSupabaseMock({ bouncedTransitionRows: [] });
    await processResendWebhookEvent(
      replayMock.client as never,
      {
        type: "email.bounced",
        created_at: "2027-01-04T00:00:00Z",
        data: {
          email_id: "em-bounce",
          from: "newsletter@example.test",
          to: ["user@example.test"],
          bounce: { type: "Permanent" },
        },
      } as never,
      "msg_b1"
    );
    expect(
      replayMock.updates.some((u) => u.table === "newsletter_broadcasts")
    ).toBe(false);
  });

  it("processes email.complained with zero-PII Sentry warning (domains only) and suppresses subscriber", async () => {
    const mock = makeWebhookSupabaseMock();
    await processResendWebhookEvent(
      mock.client as never,
      {
        type: "email.complained",
        created_at: "2027-01-04T00:00:00Z",
        data: {
          email_id: "em-comp",
          from: "Sender <newsletter@example.test>",
          to: ["Secret Person <alice@reader.example>"],
        },
      } as never,
      "msg_c1"
    );

    expect(mocks.captureMessage).toHaveBeenCalledWith(
      "resend_email_complained",
      expect.objectContaining({
        level: "warning",
        extra: expect.objectContaining({
          fromDomain: "example.test",
          recipientDomain: "reader.example",
        }),
      })
    );
    const serialized = JSON.stringify(mocks.captureMessage.mock.calls);
    expect(serialized).not.toContain("alice@reader.example");
    expect(serialized).not.toContain("Secret Person");
    expect(mock.updates.map((u) => u.table)).toEqual([
      "newsletter_send_log",
      "newsletter_subscribers",
    ]);
  });
});

describe("webhook address helpers", () => {
  it("normalizes and deduplicates recipient addresses and extracts domains safely", () => {
    expect(
      extractNormalizedEmails([
        "Alice <ALICE@Example.test>",
        "alice@example.test",
        "   ",
      ])
    ).toEqual(["alice@example.test"]);
    expect(extractDomain("Alice <ALICE@Example.test>")).toBe("example.test");
    expect(extractDomain("malformed")).toBe("unknown");
    expect(extractDomain(undefined)).toBe("unknown");
  });
});
