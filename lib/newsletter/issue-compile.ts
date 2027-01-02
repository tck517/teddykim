/**
 * Newsletter issue compiler for teddykim.com (@teddykim).
 *
 * Converts a repo-authored markdown issue (`YYYY-MM-DD-slug.md`: flat
 * frontmatter + restricted markdown subset) into footer-free `html_body` and
 * `text_body` ready for `newsletter_broadcasts`.
 *
 * Output contract:
 * - Light `linear` inline email styles only (`#FCFCFD`, `#FFFFFF`, `#1A1B25`,
 *   `#6B6F80`, `#5E6AD2`, `#E4E5EB`).
 * - Single 600px column, NO footer baked in. The broadcast route and
 *   `renderIssuePreview` inject the CAN-SPAM footer dynamically via
 *   `injectBroadcastHtmlFooter` / `appendBroadcastTextFooter`.
 * - Zero hardcoded application URLs; first-party UTM validation derives the
 *   site hostname dynamically via `getFallbackOrigin()`.
 */

import { getFallbackOrigin } from "@/lib/request-origin";
import {
  appendBroadcastTextFooter,
  buildUnsubscribeUrl,
  escapeHtml,
  injectBroadcastHtmlFooter,
} from "./email-templates";

export interface IssueFrontmatter {
  subject: string;
  slug: string;
  preheader?: string;
  cta_label?: string;
  cta_url?: string;
}

export interface CompiledIssue {
  subject: string;
  slug: string;
  preheader: string | null;
  /** Footer-free email HTML; footer is injected at send/preview time. */
  html_body: string;
  /** Footer-free plain text; footer is appended at send/preview time. */
  text_body: string;
}

export type ParseResult =
  | { ok: true; frontmatter: IssueFrontmatter; body: string }
  | { ok: false; errors: string[] };

export type CompileResult =
  | { ok: true; issue: CompiledIssue; warnings: string[] }
  | { ok: false; errors: string[] };

const SLUG_RE = /^\d{4}-\d{2}-\d{2}-[a-z0-9]+(?:-[a-z0-9]+)*$/;

const C = {
  bg: "#FCFCFD",
  card: "#FFFFFF",
  ink: "#1A1B25",
  sub: "#6B6F80",
  link: "#5E6AD2",
  rule: "#E4E5EB",
};
const F_BODY =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, Helvetica, Arial, sans-serif";
const F_HEAD = F_BODY;

function resolveSiteHost(siteOrigin?: string): string | null {
  try {
    const candidate = siteOrigin?.trim() || getFallbackOrigin();
    return new URL(candidate).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Parse flat `key: value` frontmatter so subjects containing colons or quotes
 * remain literal.
 */
export function parseIssue(raw: string): ParseResult {
  const normalized = raw.replace(/\r\n/g, "\n");
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?/);
  if (match === null) {
    return { ok: false, errors: ["missing frontmatter block (--- ... ---)"] };
  }

  const fm: Record<string, string> = {};
  for (const line of match[1].split("\n")) {
    const kv = line.match(/^(\w+):\s*(.*)$/);
    if (kv !== null) {
      fm[kv[1]] = kv[2].trim();
    }
  }
  const body = normalized.slice(match[0].length).trim();

  const errors: string[] = [];
  if (!fm.subject) {
    errors.push("frontmatter: subject required");
  } else if (fm.subject.length > 100) {
    errors.push(`subject is ${fm.subject.length} chars (max 100)`);
  }

  if (!fm.slug) {
    errors.push("frontmatter: slug required");
  } else if (!SLUG_RE.test(fm.slug)) {
    errors.push("slug must be YYYY-MM-DD-kebab-case");
  }

  if (fm.cta_label && !/^https:\/\//.test(fm.cta_url ?? "")) {
    errors.push("cta_url (https) required when cta_label is present");
  }
  if (fm.cta_url && !fm.cta_label) {
    errors.push("cta_label required when cta_url is present");
  }

  if (body === "") {
    errors.push("issue body is empty");
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    frontmatter: {
      subject: fm.subject,
      slug: fm.slug,
      preheader: fm.preheader || undefined,
      cta_label: fm.cta_label || undefined,
      cta_url: fm.cta_url || undefined,
    },
    body,
  };
}

/**
 * Enforce strict `https://` on all links, and require UTM parameters on links
 * pointing at the configured site host (derived dynamically from
 * `getFallbackOrigin()` when `siteOrigin` is omitted).
 */
export function validateLinks(urls: string[], siteOrigin?: string): string[] {
  const siteHost = resolveSiteHost(siteOrigin);
  const errors: string[] = [];

  for (const raw of urls) {
    let parsed: URL;
    try {
      parsed = new URL(raw);
    } catch {
      errors.push(`invalid URL: ${raw}`);
      continue;
    }

    if (parsed.protocol !== "https:") {
      errors.push(`link must be https: ${raw}`);
      continue;
    }

    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
    if (!siteHost || host !== siteHost) {
      continue;
    }

    if (parsed.searchParams.get("utm_medium") !== "email") {
      errors.push(`${siteHost} link needs utm_medium=email: ${raw}`);
    }
    if (!parsed.searchParams.get("utm_source")) {
      errors.push(`${siteHost} link needs utm_source: ${raw}`);
    }
    if (!parsed.searchParams.get("utm_campaign")) {
      errors.push(`${siteHost} link needs utm_campaign: ${raw}`);
    }
  }

  return errors;
}

const LINK_RE = /\[([^\]]+)\]\(([^)\s]+)\)/g;
const STRICT_LINK_RE = /\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g;
const LIST_LINE_RE = /^(- |\d+\. )/;

function collectUrls(body: string, fm: IssueFrontmatter): string[] {
  const urls = [...body.matchAll(LINK_RE)].map((match) => match[2]);
  if (fm.cta_url) {
    urls.push(fm.cta_url);
  }
  return urls;
}

function inlineHtml(md: string): string {
  const links: string[] = [];
  let out = escapeHtml(md).replace(
    STRICT_LINK_RE,
    (_, label: string, url: string) => {
      const idx = links.length;
      links.push(
        `<a href="${url}" style="color:${C.link};text-decoration:underline;">${label}</a>`
      );
      return `\u0000LINK_${idx}\u0000`;
    }
  );
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  out = out.replace(/\u0000LINK_(\d+)\u0000/g, (_, idx: string) => links[Number(idx)] ?? "");
  return out;
}

function inlineText(md: string): string {
  const links: string[] = [];
  let out = md.replace(STRICT_LINK_RE, (_, label: string, url: string) => {
    const idx = links.length;
    links.push(`${label} (${url})`);
    return `\u0000LINK_${idx}\u0000`;
  });
  out = out.replace(/\*\*([^*]+)\*\*/g, "$1");
  out = out.replace(/\*([^*]+)\*/g, "$1");
  out = out.replace(/\u0000LINK_(\d+)\u0000/g, (_, idx: string) => links[Number(idx)] ?? "");
  return out;
}

function blockProblem(block: string): string | null {
  const lines = block.split("\n");
  if (lines.some((line) => /^[*+•] /.test(line))) {
    return "uses a non-supported bullet marker (use '- ' for bullet items)";
  }
  if (block.startsWith("## ") && lines.length > 1) {
    return "heading is followed by text on the next line (put a blank line after the heading)";
  }
  if (block.startsWith("> ") && lines.some((line) => !line.startsWith(">"))) {
    return "quote continues on a line without '>' (put a blank line after the quote, or start every quoted line with '>')";
  }

  const listLines = lines.filter((line) => LIST_LINE_RE.test(line));
  if (listLines.length > 0) {
    if (listLines.length !== lines.length) {
      return "mixes list lines with other lines (put a blank line between a paragraph and a list, and keep each list item on one line)";
    }
    if (new Set(listLines.map((line) => line.startsWith("- "))).size > 1) {
      return "mixes bullet and numbered list items";
    }
  }

  const opens = block.split("](").length - 1;
  const strict = [...block.matchAll(STRICT_LINK_RE)];
  if (opens !== strict.length || strict.some((match) => match[2].includes("("))) {
    return 'has a link that is not a plain https link "[text](https://...)" (no spaces, no ")" or "(" inside the URL)';
  }

  return null;
}

/**
 * Compile a raw markdown issue string into footer-free HTML + plain text.
 * Rejects invalid frontmatter, non-https links, missing first-party UTM
 * parameters, and malformed structural blocks.
 */
export function compileIssue(raw: string, siteOrigin?: string): CompileResult {
  const parsed = parseIssue(raw);
  if (!parsed.ok) {
    return parsed;
  }
  const { frontmatter: fm, body } = parsed;

  const linkErrors = validateLinks(collectUrls(body, fm), siteOrigin);
  if (linkErrors.length > 0) {
    return { ok: false, errors: linkErrors };
  }

  const warnings: string[] = [];
  if (fm.subject.length > 80) {
    warnings.push(
      `subject is ${fm.subject.length} chars; mobile clients truncate near 80`
    );
  }
  if (fm.preheader && fm.preheader.length > 110) {
    warnings.push(
      `preheader is ${fm.preheader.length} chars; clients show about 90-110`
    );
  }

  const P = `margin:0 0 16px;font-family:${F_BODY};font-size:15px;line-height:1.6;color:${C.ink};`;
  const html: string[] = [];
  const text: string[] = [];
  const blockErrors: string[] = [];
  let blockNo = 0;

  for (const rawBlock of body.split(/\n\n+/)) {
    const b = rawBlock.trim();
    if (b === "") continue;
    blockNo += 1;

    const problem = blockProblem(b);
    if (problem !== null) {
      blockErrors.push(
        `block ${blockNo} ("${b.slice(0, 40).replace(/\n/g, " ")}"): ${problem}`
      );
      continue;
    }

    if (b === "---") {
      html.push(
        `<hr style="border:none;border-top:1px solid ${C.rule};margin:28px 0;">`
      );
      text.push("----------------------------------------");
    } else if (b.startsWith("## ")) {
      const heading = b.slice(3).trim();
      html.push(
        `<h2 style="margin:28px 0 12px;font-family:${F_HEAD};font-weight:600;font-size:20px;line-height:1.3;color:${C.ink};">${inlineHtml(heading)}</h2>`
      );
      text.push(`\n${inlineText(heading).toUpperCase()}`);
    } else if (b.startsWith("> ")) {
      const quote = b
        .split("\n")
        .map((line) => line.replace(/^>\s?/, ""))
        .join(" ");
      html.push(
        `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;"><tr><td style="border-left:3px solid ${C.link};padding:4px 0 4px 16px;font-family:${F_BODY};font-style:italic;font-size:16px;line-height:1.5;color:${C.ink};">${inlineHtml(quote)}</td></tr></table>`
      );
      text.push(`"${inlineText(quote)}"`);
    } else if (/^- /m.test(b)) {
      const items = b
        .split("\n")
        .filter((line) => line.startsWith("- "))
        .map((line) => line.slice(2));
      html.push(
        `<ul style="margin:0 0 16px;padding-left:22px;">${items
          .map(
            (item) => `<li style="${P}margin-bottom:8px;">${inlineHtml(item)}</li>`
          )
          .join("")}</ul>`
      );
      text.push(items.map((item) => `  * ${inlineText(item)}`).join("\n"));
    } else if (/^\d+\. /.test(b)) {
      const items = b
        .split("\n")
        .filter((line) => /^\d+\. /.test(line))
        .map((line) => line.replace(/^\d+\. /, ""));
      html.push(
        `<ol style="margin:0 0 16px;padding-left:24px;">${items
          .map(
            (item) => `<li style="${P}margin-bottom:8px;">${inlineHtml(item)}</li>`
          )
          .join("")}</ol>`
      );
      text.push(
        items.map((item, idx) => `  ${idx + 1}. ${inlineText(item)}`).join("\n")
      );
    } else {
      const flat = b.replace(/\n/g, " ");
      html.push(`<p style="${P}">${inlineHtml(flat)}</p>`);
      text.push(inlineText(flat));
    }
  }

  if (blockErrors.length > 0) {
    return { ok: false, errors: blockErrors };
  }

  if (fm.cta_label && fm.cta_url) {
    html.push(
      `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0 8px;"><tr><td style="border-radius:6px;background:${C.link};">` +
        `<a href="${escapeHtml(fm.cta_url)}" style="display:inline-block;padding:12px 24px;font-family:${F_BODY};font-size:14px;font-weight:500;color:#FFFFFF;text-decoration:none;border-radius:6px;">${escapeHtml(fm.cta_label)}</a>` +
        `</td></tr></table>`
    );
    text.push(`\n${fm.cta_label}: ${fm.cta_url}`);
  }

  // Sign-off ends the stored body; CAN-SPAM footer is injected at send time.
  html.push(`<p style="${P}margin-top:28px;">&mdash; Teddy</p>`);
  text.push("\n— Teddy");

  const preheaderHtml = fm.preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${escapeHtml(fm.preheader)}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>`
    : "";

  const issueDate = fm.slug.slice(0, 10);
  const html_body = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(fm.subject)}</title></head>
<body style="margin:0;padding:0;background:${C.bg};color:${C.ink};">
${preheaderHtml}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg};">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:100%;background:${C.card};border:1px solid ${C.rule};border-radius:6px;overflow:hidden;">
  <tr><td style="padding:28px 32px 8px;" align="left">
    <p style="margin:0;font-family:${F_BODY};font-size:13px;font-weight:600;color:${C.link};letter-spacing:0.02em;">teddykim.com &middot; @teddykim</p>
  </td></tr>
  <tr><td style="padding:4px 32px 0;font-family:${F_BODY};font-size:12px;letter-spacing:0.06em;text-transform:uppercase;color:${C.sub};">${escapeHtml(issueDate)}</td></tr>
  <tr><td style="padding:20px 32px 32px;">
${html.join("\n")}
  </td></tr>
</table>
</td></tr>
</table>
</body></html>`;

  const text_body = `TEDDYKIM.COM (@TEDDYKIM) — ${issueDate}\n\n${text.join("\n\n")}\n`;

  return {
    ok: true,
    warnings,
    issue: {
      subject: fm.subject,
      slug: fm.slug,
      preheader: fm.preheader ?? null,
      html_body,
      text_body,
    },
  };
}

/** Placeholder token; the unsubscribe route rejects it by design. */
export const PREVIEW_UNSUBSCRIBE_TOKEN = "preview-token-not-a-real-unsubscribe";

/**
 * Render what a recipient will receive: stored footer-free body plus the exact
 * CAN-SPAM footer injected by the broadcast send route, using a placeholder
 * unsubscribe URL derived from `origin`.
 */
export function renderIssuePreview(
  issue: CompiledIssue,
  origin: string
): { html: string; text: string } {
  const unsubUrl = buildUnsubscribeUrl(origin, PREVIEW_UNSUBSCRIBE_TOKEN);
  return {
    html: injectBroadcastHtmlFooter(issue.html_body, unsubUrl),
    text: appendBroadcastTextFooter(issue.text_body, unsubUrl),
  };
}
