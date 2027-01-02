import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PREVIEW_UNSUBSCRIBE_TOKEN,
  compileIssue,
  parseIssue,
  renderIssuePreview,
  validateLinks,
} from "@/lib/newsletter/issue-compile";

afterEach(() => {
  vi.unstubAllEnvs();
});

const VALID_ISSUE = `---
subject: Issue 1: Shipping calm software
slug: 2027-01-04-shipping-calm-software
preheader: Three guardrails that kept our release boring.
cta_label: Read the full guide
cta_url: https://notes.example.test/blog/calm?utm_source=newsletter&utm_medium=email&utm_campaign=issue-1
---
## Why boring releases win

Ship small diffs with **clear checks** and *explicit rollback notes*.

> Stability is a feature you design before launch.

- Keep PRs reviewable
- Verify migrations idempotently

1. Run checks
2. Ship once

---

External link: [Docs](https://docs.example.org/guide)
`;

describe("parseIssue", () => {
  it("parses flat frontmatter preserving colons in subject", () => {
    const parsed = parseIssue(VALID_ISSUE);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.frontmatter.subject).toBe("Issue 1: Shipping calm software");
    expect(parsed.frontmatter.slug).toBe("2027-01-04-shipping-calm-software");
    expect(parsed.frontmatter.preheader).toBe(
      "Three guardrails that kept our release boring."
    );
    expect(parsed.frontmatter.cta_label).toBe("Read the full guide");
  });

  it("rejects missing frontmatter, invalid slug, unpaired CTA, and empty body", () => {
    expect(parseIssue("no frontmatter here").ok).toBe(false);

    const bad = parseIssue(`---
slug: bad-slug
cta_label: Click me
cta_url: http://insecure.example.test
---
`);
    expect(bad.ok).toBe(false);
    if (bad.ok) return;
    expect(bad.errors).toContain("frontmatter: subject required");
    expect(bad.errors).toContain("slug must be YYYY-MM-DD-kebab-case");
    expect(bad.errors).toContain(
      "cta_url (https) required when cta_label is present"
    );
    expect(bad.errors).toContain("issue body is empty");
  });

  it("rejects cta_url without cta_label and subjects over 100 chars", () => {
    const longSubject = "a".repeat(101);
    const bad = parseIssue(`---
subject: ${longSubject}
slug: 2027-01-04-test-issue
cta_url: https://example.org/go
---
Body line.
`);
    expect(bad.ok).toBe(false);
    if (bad.ok) return;
    expect(bad.errors.some((e) => e.includes("max 100"))).toBe(true);
    expect(bad.errors).toContain("cta_label required when cta_url is present");
  });
});

describe("validateLinks", () => {
  it("rejects non-https schemes (http, javascript, data)", () => {
    const errors = validateLinks(
      [
        "http://example.org/page",
        "javascript:alert(1)",
        "data:text/html,<script>alert(1)</script>",
      ],
      "https://notes.example.test"
    );
    expect(errors).toHaveLength(3);
    expect(errors.every((e) => e.startsWith("link must be https:"))).toBe(true);
  });

  it("derives site host dynamically from SITE_URL for UTM enforcement", () => {
    vi.stubEnv("SITE_URL", "https://www.dynamic-host.example.test");
    const errors = validateLinks([
      "https://dynamic-host.example.test/blog/post",
      "https://external.example.org/docs",
    ]);
    expect(errors).toEqual([
      "dynamic-host.example.test link needs utm_medium=email: https://dynamic-host.example.test/blog/post",
      "dynamic-host.example.test link needs utm_source: https://dynamic-host.example.test/blog/post",
      "dynamic-host.example.test link needs utm_campaign: https://dynamic-host.example.test/blog/post",
    ]);
  });
});

describe("compileIssue & renderIssuePreview", () => {
  it("compiles footer-free HTML and text with light linear inline styles", () => {
    vi.stubEnv("SITE_URL", "https://notes.example.test");
    const result = compileIssue(VALID_ISSUE);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const { issue } = result;
    expect(issue.html_body).toContain("#FCFCFD");
    expect(issue.html_body).toContain("#5E6AD2");
    expect(issue.html_body).toContain("teddykim.com");
    expect(issue.html_body).toContain("&mdash; Teddy");
    // Footer-free contract: no unsubscribe footer baked into stored output.
    expect(issue.html_body).not.toContain("Unsubscribe in one click");
    expect(issue.text_body).not.toContain("Unsubscribe:");
    // Zero vibe.academy leakage.
    expect(issue.html_body.toLowerCase()).not.toContain("vibe.academy");
    expect(issue.text_body.toLowerCase()).not.toContain("vibe.academy");

    // renderIssuePreview injects footer using caller origin + preview token.
    const preview = renderIssuePreview(issue, "https://preview.example.test");
    expect(preview.html).toContain("Unsubscribe in one click");
    expect(preview.html).toContain(
      `https://preview.example.test/api/newsletter/unsubscribe?token=${PREVIEW_UNSUBSCRIBE_TOKEN}`
    );
    expect(preview.text).toContain(
      `Unsubscribe: https://preview.example.test/api/newsletter/unsubscribe?token=${PREVIEW_UNSUBSCRIBE_TOKEN}`
    );
  });

  it("escapes raw HTML / script tags in issue body and frontmatter", () => {
    const raw = `---
subject: Safe <script>alert(1)</script>
slug: 2027-01-04-xss-check
preheader: Hello <b>world</b>
---
Watch out for <script>alert("xss")</script> in prose.
`;
    const result = compileIssue(raw, "https://notes.example.test");
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.issue.html_body).not.toContain("<script>");
    expect(result.issue.html_body).toContain("&lt;script&gt;");
    expect(result.issue.html_body).not.toContain("<b>world</b>");
  });

  it("rejects malformed structural blocks and unsafe markdown links", () => {
    const badList = `---
subject: Bad block
slug: 2027-01-04-bad-block
---
* wrong bullet style
`;
    const badLink = `---
subject: Bad link
slug: 2027-01-04-bad-link
---
Click [oops](javascript:alert(1)).
`;
    const mixedList = `---
subject: Mixed list
slug: 2027-01-04-mixed-list
---
- bullet
1. number
`;
    const badHeading = `---
subject: Bad heading
slug: 2027-01-04-bad-heading
---
## Heading
Immediate next line
`;

    expect(compileIssue(badList, "https://notes.example.test").ok).toBe(false);
    expect(compileIssue(badLink, "https://notes.example.test").ok).toBe(false);
    expect(compileIssue(mixedList, "https://notes.example.test").ok).toBe(
      false
    );
    expect(compileIssue(badHeading, "https://notes.example.test").ok).toBe(
      false
    );
  });

  it("emits soft warnings for long subject and preheader", () => {
    const raw = `---
subject: ${"x".repeat(85)}
slug: 2027-01-04-long-meta
preheader: ${"y".repeat(120)}
---
Short body.
`;
    const result = compileIssue(raw, "https://notes.example.test");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.warnings).toHaveLength(2);
  });

  it("preserves literal paired asterisks inside https URLs in both HTML and text", () => {
    const raw = `---
subject: Star URL Test
slug: 2027-01-04-star-url
---
Check [Query](https://docs.example.org/search?q=*foo*&bar=*baz*) with *real italics*.
`;
    const result = compileIssue(raw, "https://notes.example.test");
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.issue.html_body).toContain(
      'href="https://docs.example.org/search?q=*foo*&amp;bar=*baz*"'
    );
    expect(result.issue.html_body).toContain("<em>real italics</em>");
    expect(result.issue.html_body).not.toContain("<em>foo</em>");
    expect(result.issue.text_body).toContain(
      "Query (https://docs.example.org/search?q=*foo*&bar=*baz*)"
    );
    expect(result.issue.text_body).toContain("with real italics.");
  });
});
