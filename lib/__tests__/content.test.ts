import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  formatPostDate,
  isDraftPost,
  isDraftVisible,
  listContent,
  loadContent,
  parsePostDate,
} from "@/lib/content";

const tempDirs: string[] = [];

function createTempBlogRoot(files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "teddykim-content-test-"));
  tempDirs.push(root);

  const blogDir = path.join(root, "blog");
  fs.mkdirSync(blogDir, { recursive: true });

  for (const [name, content] of Object.entries(files)) {
    fs.writeFileSync(path.join(blogDir, name), content, "utf8");
  }

  return root;
}

afterEach(() => {
  vi.unstubAllEnvs();
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("isDraftVisible & isDraftPost", () => {
  it("hides drafts in production without -pr- in RENDER_EXTERNAL_URL", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("RENDER_EXTERNAL_URL", "https://teddykim.onrender.com");

    expect(isDraftVisible()).toBe(false);
    expect(isDraftPost({ draft: true })).toBe(true);
    expect(isDraftPost({ draft: false })).toBe(false);
    expect(isDraftPost({})).toBe(false);
  });

  it("hides drafts in production when RENDER_EXTERNAL_URL is unset", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("RENDER_EXTERNAL_URL", "");

    expect(isDraftVisible()).toBe(false);
    expect(isDraftPost({ draft: true })).toBe(true);
  });

  it("shows drafts in Render PR preview environments even when NODE_ENV is production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv(
      "RENDER_EXTERNAL_URL",
      "https://teddykim-pr-42.onrender.com"
    );

    expect(isDraftVisible()).toBe(true);
    expect(isDraftPost({ draft: true })).toBe(false);
  });

  it("shows drafts outside production (development / test)", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("RENDER_EXTERNAL_URL", "");

    expect(isDraftVisible()).toBe(true);
    expect(isDraftPost({ draft: true })).toBe(false);
  });
});

describe("listContent", () => {
  it("returns empty array when collection directory does not exist", () => {
    const emptyRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), "teddykim-empty-content-")
    );
    tempDirs.push(emptyRoot);

    expect(listContent("blog", emptyRoot)).toEqual([]);
  });

  it("sorts newest-first with deterministic slug ascending tie-break", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("RENDER_EXTERNAL_URL", "");

    const root = createTempBlogRoot({
      "older-post.mdx": `---
title: "Older"
date: "2026-12-01"
description: "Older post"
---
Body`,
      "tie-beta.mdx": `---
title: "Tie Beta"
date: "2027-01-10"
description: "Second alphabetically"
---
Body`,
      "tie-alpha.md": `---
title: "Tie Alpha"
date: "2027-01-10"
description: "First alphabetically"
---
Body`,
      "newest-post.mdx": `---
title: "Newest"
date: "2027-02-05"
description: "Newest post"
---
Body`,
    });

    const items = listContent("blog", root);
    expect(items.map((item) => item.slug)).toEqual([
      "newest-post",
      "tie-alpha",
      "tie-beta",
      "older-post",
    ]);
  });

  it("filters out draft posts in production and includes them in PR preview and dev", () => {
    const root = createTempBlogRoot({
      "published.mdx": `---
title: "Published"
date: "2027-01-01"
description: "Live post"
draft: false
---
Live body`,
      "draft-post.mdx": `---
title: "Draft"
date: "2027-01-02"
description: "Hidden in prod"
draft: true
---
Draft body`,
    });

    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("RENDER_EXTERNAL_URL", "https://example.onrender.com");
    expect(listContent("blog", root).map((p) => p.slug)).toEqual(["published"]);

    vi.stubEnv("RENDER_EXTERNAL_URL", "https://example-pr-7.onrender.com");
    expect(listContent("blog", root).map((p) => p.slug)).toEqual([
      "draft-post",
      "published",
    ]);

    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("RENDER_EXTERNAL_URL", "");
    expect(listContent("blog", root).map((p) => p.slug)).toEqual([
      "draft-post",
      "published",
    ]);
  });

  it("prefers .mdx over .md when both share the same slug", () => {
    const root = createTempBlogRoot({
      "shared.md": `---
title: "Markdown version"
date: "2027-01-01"
description: "Fallback"
---
MD`,
      "shared.mdx": `---
title: "MDX version"
date: "2027-01-01"
description: "Preferred"
---
MDX`,
    });

    const items = listContent("blog", root);
    expect(items).toHaveLength(1);
    expect(items[0]?.frontmatter.title).toBe("MDX version");
  });

  it("normalizes unquoted YAML dates and non-string date values safely", () => {
    const root = createTempBlogRoot({
      "unquoted-date.mdx": `---
title: "Unquoted Date"
date: 2027-01-15
description: "Parsed as JS Date by gray-matter"
---
Body`,
      "numeric-date.mdx": `---
title: "Numeric Date"
date: 123
description: "Invalid numeric date"
---
Body`,
      "null-date.mdx": `---
title: "Null Date"
date: null
description: "Null date"
---
Body`,
      "missing-date.mdx": `---
title: "Missing Date"
description: "No date field"
---
Body`,
    });

    const items = listContent("blog", root);
    expect(items.map((i) => i.slug)).toEqual([
      "unquoted-date",
      "missing-date",
      "null-date",
      "numeric-date",
    ]);
    expect(items[0]?.frontmatter.date).toBe("2027-01-15");
    expect(items[1]?.frontmatter.date).toBe("");
    expect(items[2]?.frontmatter.date).toBe("");
    expect(items[3]?.frontmatter.date).toBe("");

    const loadedUnquoted = loadContent("blog", "unquoted-date", root);
    expect(loadedUnquoted.frontmatter.date).toBe("2027-01-15");

    const loadedNumeric = loadContent("blog", "numeric-date", root);
    expect(loadedNumeric.frontmatter.date).toBe("");
  });

  it("skips subdirectories named *.mdx and excludes symlinks escaping the collection dir", () => {
    const root = createTempBlogRoot({
      "valid.mdx": `---
title: "Valid"
date: "2027-01-01"
description: "Real file"
---
Body`,
    });

    const blogDir = path.join(root, "blog");
    fs.mkdirSync(path.join(blogDir, "not-a-post.mdx"));

    const outsideDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "teddykim-outside-secret-")
    );
    tempDirs.push(outsideDir);
    const outsideFile = path.join(outsideDir, "secret.mdx");
    fs.writeFileSync(
      outsideFile,
      `---
title: "Outside Secret"
date: "2027-02-01"
description: "Should never be read"
---
Top secret`,
      "utf8"
    );
    fs.symlinkSync(outsideFile, path.join(blogDir, "escaped.mdx"));

    expect(listContent("blog", root).map((i) => i.slug)).toEqual(["valid"]);
    expect(() => loadContent("blog", "escaped", root)).toThrow(
      /symlink escapes collection directory/i
    );
  });
});

describe("loadContent", () => {
  it("rejects path traversal and empty/whitespace slugs", () => {
    const root = createTempBlogRoot({
      "safe.mdx": `---
title: "Safe"
date: "2027-01-01"
description: "Safe"
---
Safe`,
    });

    const invalidSlugs = [
      "",
      "   ",
      " safe",
      "safe ",
      "..",
      "../safe",
      "nested/../../etc/passwd",
      "sub/slug",
      "sub\\slug",
      "bad\0slug",
    ];

    for (const slug of invalidSlugs) {
      expect(() => loadContent("blog", slug, root), `slug="${slug}"`).toThrow(
        /invalid slug/i
      );
    }
  });

  it("throws not found for missing slug and falls back to .md when .mdx is absent", () => {
    const root = createTempBlogRoot({
      "legacy-note.md": `---
title: "Legacy Note"
date: "2027-01-01"
description: "Loaded from .md"
---
Hello from markdown`,
    });

    expect(() => loadContent("blog", "does-not-exist", root)).toThrow(
      /content not found/i
    );

    const loaded = loadContent("blog", "legacy-note", root);
    expect(loaded.frontmatter.title).toBe("Legacy Note");
    expect(loaded.source.trim()).toBe("Hello from markdown");
  });

  it("throws not found for draft posts in production, but loads them in PR preview and dev", () => {
    const root = createTempBlogRoot({
      "secret-draft.mdx": `---
title: "Unpublished Draft"
date: "2027-01-01"
description: "Should not leak in prod"
draft: true
---
Secret content`,
    });

    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("RENDER_EXTERNAL_URL", "https://example.onrender.com");
    expect(() => loadContent("blog", "secret-draft", root)).toThrow(
      /content not found/i
    );

    vi.stubEnv("RENDER_EXTERNAL_URL", "https://example-pr-19.onrender.com");
    const previewLoaded = loadContent("blog", "secret-draft", root);
    expect(previewLoaded.frontmatter.title).toBe("Unpublished Draft");

    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("RENDER_EXTERNAL_URL", "");
    const devLoaded = loadContent("blog", "secret-draft", root);
    expect(devLoaded.source.trim()).toBe("Secret content");
  });
});

describe("parsePostDate & formatPostDate", () => {
  it("formats YYYY-MM-DD safely in UTC without day shifts", () => {
    expect(formatPostDate("2027-01-01")).toBe("Jan 1, 2027");
    expect(formatPostDate("2027-12-31")).toBe("Dec 31, 2027");
    expect(parsePostDate("2027-01-01")?.toISOString()).toBe(
      "2027-01-01T12:00:00.000Z"
    );
  });

  it("handles empty and invalid dates gracefully", () => {
    expect(formatPostDate("")).toBe("");
    expect(formatPostDate("   ")).toBe("");
    expect(formatPostDate("not-a-date")).toBe("not-a-date");
    expect(parsePostDate("2027-02-30")).toBeNull();
    expect(parsePostDate("not-a-date")).toBeNull();
    expect(parsePostDate(123 as unknown as string)).toBeNull();
    expect(formatPostDate(123 as unknown as string)).toBe("");
    expect(formatPostDate(null as unknown as string)).toBe("");
  });
});
