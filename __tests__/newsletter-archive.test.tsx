import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const NOT_FOUND_ERROR = "NEXT_NOT_FOUND";

const mocks = vi.hoisted(() => ({
  isSupabaseConfigured: vi.fn(),
  createSupabaseService: vi.fn(),
  captureMessage: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error(NOT_FOUND_ERROR);
  },
}));

vi.mock("@sentry/nextjs", () => ({
  captureMessage: mocks.captureMessage,
}));

vi.mock("@/lib/env", () => ({
  isSupabaseConfigured: mocks.isSupabaseConfigured,
}));

vi.mock("@/lib/supabase/service", () => ({
  createSupabaseService: mocks.createSupabaseService,
}));

import NewsletterArchivePage, {
  dynamic as archiveDynamic,
} from "@/app/(marketing)/newsletter/page";
import NewsletterIssuePage, {
  dynamic as issueDynamic,
  generateMetadata,
} from "@/app/(marketing)/newsletter/[slug]/page";
import sitemap from "@/app/sitemap";
import {
  ARCHIVE_COLUMNS,
  getPublicBroadcastBySlug,
  listPublicBroadcasts,
  sanitizeArchiveHtml,
} from "@/lib/newsletter/archive";
import { compileIssue } from "@/lib/newsletter/issue-compile";

function makeArchiveSupabaseMock({
  listRows = [],
  detailRow = null,
}: {
  listRows?: Array<Record<string, unknown>>;
  detailRow?: Record<string, unknown> | null;
} = {}) {
  const filters: Array<{ op: string; col: string; val: unknown }> = [];
  let selectedCols: string | null = null;

  const client = {
    from(table: string) {
      if (table !== "newsletter_broadcasts") {
        throw new Error(`Unexpected table: ${table}`);
      }
      return {
        select(cols: string) {
          selectedCols = cols;
          const chain = {
            eq(col: string, val: unknown) {
              filters.push({ op: "eq", col, val });
              return chain;
            },
            not(col: string, op: string, val: unknown) {
              filters.push({ op: `not:${op}`, col, val });
              return chain;
            },
            order: async () => ({ data: listRows, error: null }),
            maybeSingle: async () => ({ data: detailRow, error: null }),
          };
          return chain;
        },
      };
    },
  };

  return { client, filters, getSelectedCols: () => selectedCols };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.isSupabaseConfigured.mockReturnValue(true);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("sanitizeArchiveHtml", () => {
  it("strips scripts, iframes, styles, event handlers, and unsafe URI schemes", () => {
    const dirty = `
      <div>
        <script>alert('xss')</script>
        <iframe src="https://evil.example/frame"></iframe>
        <style>body{display:none}</style>
        <p onclick="alert(1)">Safe text</p>
        <a href="javascript:alert(2)">Bad JS link</a>
        <a href="https://example.org/docs">Good external</a>
        <img src="data:image/svg+xml;base64,abc" onerror="alert(3)" alt="bad" />
        <img src="https://cdn.example.org/ok.png" alt="ok" />
      </div>
    `;
    const clean = sanitizeArchiveHtml(dirty);

    expect(clean).not.toContain("<script");
    expect(clean).not.toContain("<iframe");
    expect(clean).not.toContain("<style");
    expect(clean).not.toContain("onclick");
    expect(clean).not.toContain("onerror");
    expect(clean).not.toContain("javascript:");
    expect(clean).not.toContain("data:image");
    expect(clean).toContain("Safe text");
    expect(clean).toContain('rel="noopener noreferrer"');
    expect(clean).toContain('href="https://example.org/docs"');
    expect(clean).toContain('src="https://cdn.example.org/ok.png"');

    const fullDoc = `<!doctype html><html><head><title>Hidden Head Title</title><style>.x{}</style></head><body><p>Body Copy</p></body></html>`;
    const cleanDoc = sanitizeArchiveHtml(fullDoc);
    expect(cleanDoc).not.toContain("Hidden Head Title");
    expect(cleanDoc).toContain("Body Copy");
  });

  it("strips hidden preheader div from compiled issue HTML so preview text is not duplicated", () => {
    const compiled = compileIssue(
      `---
subject: Preheader Test
slug: 2027-01-04-preheader-test
preheader: Unique inbox preview line
---
Actual article body copy.
`,
      "https://notes.example.test"
    );
    expect(compiled.ok).toBe(true);
    if (!compiled.ok) return;

    const clean = sanitizeArchiveHtml(compiled.issue.html_body);
    expect(clean).not.toContain("Unique inbox preview line");
    expect(clean).toContain("Actual article body copy.");
  });
});

describe("archive data helpers", () => {
  it("returns empty array / null when Supabase is unconfigured", async () => {
    mocks.isSupabaseConfigured.mockReturnValue(false);
    expect(await listPublicBroadcasts()).toEqual([]);
    expect(await getPublicBroadcastBySlug("2027-01-04-issue-1")).toBeNull();
    expect(mocks.createSupabaseService).not.toHaveBeenCalled();
  });

  it("filters strictly to status='sent' and is_public=true with column allowlist", async () => {
    const listMock = makeArchiveSupabaseMock({
      listRows: [
        {
          slug: "2027-01-04-issue-1",
          subject: "Issue 1",
          preview_text: "First note",
          sent_at: "2027-01-04T12:00:00Z",
        },
      ],
    });
    mocks.createSupabaseService.mockReturnValue(listMock.client);

    const list = await listPublicBroadcasts();
    expect(list).toHaveLength(1);
    expect(listMock.filters).toContainEqual({
      op: "eq",
      col: "status",
      val: "sent",
    });
    expect(listMock.filters).toContainEqual({
      op: "eq",
      col: "is_public",
      val: true,
    });

    const detailMock = makeArchiveSupabaseMock({ detailRow: null });
    mocks.createSupabaseService.mockReturnValue(detailMock.client);
    expect(await getPublicBroadcastBySlug("private-draft")).toBeNull();
    expect(detailMock.getSelectedCols()).toBe(ARCHIVE_COLUMNS);
    expect(detailMock.filters).toContainEqual({
      op: "eq",
      col: "status",
      val: "sent",
    });
    expect(detailMock.filters).toContainEqual({
      op: "eq",
      col: "is_public",
      val: true,
    });
  });
});

describe("/newsletter archive pages & sitemap", () => {
  it("renders empty state on /newsletter with no nested <main>", async () => {
    expect(archiveDynamic).toBe("force-dynamic");
    mocks.createSupabaseService.mockReturnValue(
      makeArchiveSupabaseMock({ listRows: [] }).client
    );

    const element = await NewsletterArchivePage();
    const { container } = render(element);
    expect(container.querySelectorAll("main")).toHaveLength(0);
    expect(
      screen.getByText(/first newsletter issues publishing soon/i)
    ).toBeDefined();
    expect(screen.getByLabelText(/email address/i)).toBeDefined();
  });

  it("renders populated /newsletter list linking to issues", async () => {
    mocks.createSupabaseService.mockReturnValue(
      makeArchiveSupabaseMock({
        listRows: [
          {
            slug: "2027-01-04-calm-releases",
            subject: "Calm Releases",
            preview_text: "Keep deploys boring.",
            sent_at: "2027-01-04T15:00:00Z",
          },
        ],
      }).client
    );

    const element = await NewsletterArchivePage();
    const { container } = render(element);
    expect(container.querySelectorAll("main")).toHaveLength(0);
    expect(
      screen.getByRole("link", { name: "Calm Releases" }).getAttribute("href")
    ).toBe("/newsletter/2027-01-04-calm-releases");
    expect(screen.getByText("Keep deploys boring.")).toBeDefined();
    expect(screen.getByText("Jan 4, 2027")).toBeDefined();
  });

  it("renders sanitized HTML on /newsletter/[slug] and calls notFound() when missing/private", async () => {
    expect(issueDynamic).toBe("force-dynamic");

    mocks.createSupabaseService.mockReturnValue(
      makeArchiveSupabaseMock({
        detailRow: {
          slug: "2027-01-04-calm-releases",
          subject: "Calm Releases",
          preview_text: "Keep deploys boring.",
          html_body:
            '<p>Hello</p><script>alert(1)</script><a href="https://example.org">Link</a>',
          sent_at: "2027-01-04T15:00:00Z",
        },
      }).client
    );

    const meta = await generateMetadata({
      params: Promise.resolve({ slug: "2027-01-04-calm-releases" }),
    });
    expect(meta.title).toBe("Calm Releases");

    const element = await NewsletterIssuePage({
      params: Promise.resolve({ slug: "2027-01-04-calm-releases" }),
    });
    const { container } = render(element);
    expect(container.querySelectorAll("main")).toHaveLength(0);
    expect(container.querySelectorAll("script")).toHaveLength(0);
    expect(
      screen.getByRole("link", { name: /all issues/i }).getAttribute("href")
    ).toBe("/newsletter");
    expect(
      screen.getByRole("link", { name: "Link" }).getAttribute("rel")
    ).toBe("noopener noreferrer");

    mocks.createSupabaseService.mockReturnValue(
      makeArchiveSupabaseMock({ detailRow: null }).client
    );
    expect(
      await generateMetadata({
        params: Promise.resolve({ slug: "private-issue" }),
      })
    ).toEqual({});
    await expect(
      NewsletterIssuePage({
        params: Promise.resolve({ slug: "private-issue" }),
      })
    ).rejects.toThrow(NOT_FOUND_ERROR);
  });

  it("includes /newsletter and public sent issues in sitemap and skips cleanly when unconfigured", async () => {
    vi.stubEnv("SITE_URL", "https://notes.example.test");
    mocks.createSupabaseService.mockReturnValue(
      makeArchiveSupabaseMock({
        listRows: [
          {
            slug: "2027-01-04-calm-releases",
            subject: "Calm Releases",
            preview_text: null,
            sent_at: "2027-01-04T15:00:00Z",
          },
        ],
      }).client
    );

    const entries = await sitemap();
    const urls = entries.map((e) => e.url);
    expect(urls).toContain("https://notes.example.test/newsletter");
    expect(urls).toContain(
      "https://notes.example.test/newsletter/2027-01-04-calm-releases"
    );

    mocks.isSupabaseConfigured.mockReturnValue(false);
    const offlineEntries = await sitemap();
    const offlineUrls = offlineEntries.map((e) => e.url);
    expect(offlineUrls).toContain("https://notes.example.test/newsletter");
    expect(
      offlineUrls.some((u) => u.includes("/newsletter/2027-01-04-calm-releases"))
    ).toBe(false);
  });
});
