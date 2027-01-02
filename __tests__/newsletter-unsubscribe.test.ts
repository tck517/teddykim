import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  captureMessage: vi.fn(),
  createSupabaseService: vi.fn(),
}));

vi.mock("@sentry/nextjs", () => ({
  captureMessage: mocks.captureMessage,
}));

vi.mock("@/lib/supabase/service", () => ({
  createSupabaseService: mocks.createSupabaseService,
}));

import { GET, POST } from "@/app/api/newsletter/unsubscribe/route";

function makeSupabaseMock(row: { id: string; status: string } | null) {
  const updates: Array<Record<string, unknown>> = [];
  const client = {
    from(table: string) {
      if (table !== "newsletter_subscribers") {
        throw new Error(`Unexpected table: ${table}`);
      }
      return {
        select() {
          return {
            eq: () => ({
              maybeSingle: async () => ({ data: row, error: null }),
            }),
          };
        },
        update(patch: Record<string, unknown>) {
          updates.push(patch);
          return {
            eq: async () => ({ error: null }),
          };
        },
      };
    },
  };
  return { client, updates };
}

function makeRequest(method: "GET" | "POST", token?: string): NextRequest {
  const url =
    token === undefined
      ? "http://localhost:10000/api/newsletter/unsubscribe"
      : `http://localhost:10000/api/newsletter/unsubscribe?token=${encodeURIComponent(token)}`;
  return new NextRequest(url, {
    method,
    headers: {
      "x-forwarded-host": "preview.example.com",
      "x-forwarded-proto": "https",
    },
  });
}

describe("/api/newsletter/unsubscribe", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("handles missing tokens on GET (302 invalid-link) and POST (400 JSON)", async () => {
    const getRes = await GET(makeRequest("GET"));
    expect(getRes.status).toBe(302);
    expect(getRes.headers.get("location")).toBe(
      "https://preview.example.com/newsletter/invalid-link"
    );

    const postRes = await POST(makeRequest("POST"));
    expect(postRes.status).toBe(400);
  });

  it("handles unknown tokens on GET (302 invalid-link) and POST (404 JSON)", async () => {
    const db = makeSupabaseMock(null);
    mocks.createSupabaseService.mockReturnValue(db.client);

    const getRes = await GET(makeRequest("GET", "nope"));
    expect(getRes.status).toBe(302);
    expect(getRes.headers.get("location")).toBe(
      "https://preview.example.com/newsletter/invalid-link"
    );

    const postRes = await POST(makeRequest("POST", "nope"));
    expect(postRes.status).toBe(404);
  });

  it("unsubscribes confirmed subscriber via GET (302) and POST (200 RFC 8058)", async () => {
    const dbGet = makeSupabaseMock({ id: "sub-1", status: "confirmed" });
    mocks.createSupabaseService.mockReturnValue(dbGet.client);
    const getRes = await GET(makeRequest("GET", "tok-1"));
    expect(getRes.status).toBe(302);
    expect(getRes.headers.get("location")).toBe(
      "https://preview.example.com/newsletter/unsubscribed"
    );
    expect(dbGet.updates).toHaveLength(1);
    expect(dbGet.updates[0].status).toBe("unsubscribed");
    expect(dbGet.updates[0].confirmation_token_hash).toBeNull();

    const dbPost = makeSupabaseMock({ id: "sub-2", status: "pending" });
    mocks.createSupabaseService.mockReturnValue(dbPost.client);
    const postRes = await POST(makeRequest("POST", "tok-2"));
    expect(postRes.status).toBe(200);
    expect(await postRes.json()).toEqual({ ok: true, status: "unsubscribed" });
    expect(dbPost.updates).toHaveLength(1);
    expect(dbPost.updates[0].status).toBe("unsubscribed");
  });

  it("is idempotent for unsubscribed and never downgrades bounced/complained", async () => {
    for (const status of ["unsubscribed", "bounced", "complained"]) {
      const db = makeSupabaseMock({ id: "sub-x", status });
      mocks.createSupabaseService.mockReturnValue(db.client);

      const postRes = await POST(makeRequest("POST", "tok-x"));
      expect(postRes.status).toBe(200);
      expect(db.updates).toHaveLength(0);

      const getRes = await GET(makeRequest("GET", "tok-x"));
      expect(getRes.status).toBe(302);
      expect(getRes.headers.get("location")).toBe(
        "https://preview.example.com/newsletter/unsubscribed"
      );
      expect(db.updates).toHaveLength(0);
    }
  });
});
