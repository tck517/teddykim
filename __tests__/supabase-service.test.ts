import { afterEach, describe, expect, it, vi } from "vitest";

const { mockCreateClient } = vi.hoisted(() => ({
  mockCreateClient: vi.fn(() => ({ from: vi.fn() })),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: mockCreateClient,
}));

import { createSupabaseService } from "@/lib/supabase/service";

afterEach(() => {
  mockCreateClient.mockClear();
  vi.unstubAllEnvs();
});

describe("createSupabaseService", () => {
  it("throws clearly when NEXT_PUBLIC_SUPABASE_URL is missing or whitespace-only", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key");
    expect(() => createSupabaseService()).toThrow(
      "Missing required environment variable: NEXT_PUBLIC_SUPABASE_URL"
    );
    expect(mockCreateClient).not.toHaveBeenCalled();

    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "   \t\n  ");
    expect(() => createSupabaseService()).toThrow(
      "Missing required environment variable: NEXT_PUBLIC_SUPABASE_URL"
    );
    expect(mockCreateClient).not.toHaveBeenCalled();
  });

  it("throws clearly when SUPABASE_SERVICE_ROLE_KEY is missing or whitespace-only", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    expect(() => createSupabaseService()).toThrow(
      "Missing required environment variable: SUPABASE_SERVICE_ROLE_KEY"
    );
    expect(mockCreateClient).not.toHaveBeenCalled();

    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "   \n ");
    expect(() => createSupabaseService()).toThrow(
      "Missing required environment variable: SUPABASE_SERVICE_ROLE_KEY"
    );
    expect(mockCreateClient).not.toHaveBeenCalled();
  });

  it("calls createClient with trimmed URL, key, and stateless auth options", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "  https://example.supabase.co  ");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "  service-role-secret  ");

    const client = createSupabaseService();

    expect(client).toBeDefined();
    expect(mockCreateClient).toHaveBeenCalledTimes(1);
    expect(mockCreateClient).toHaveBeenCalledWith(
      "https://example.supabase.co",
      "service-role-secret",
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );
  });
});
