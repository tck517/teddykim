/**
 * Public newsletter archive helpers for `/newsletter` and `/newsletter/[slug]`.
 *
 * Security invariants:
 * - Reads strictly filter `status = 'sent' AND is_public = true` and use an
 *   explicit column allowlist (`ARCHIVE_COLUMNS`).
 * - Stored `html_body` is passed through `sanitizeArchiveHtml()` (`sanitize-html`)
 *   before rendering to strip scripts, iframes, styles, event handlers, and
 *   non-https/mailto URLs.
 * - Returns `[]` / `null` gracefully when Supabase is unconfigured or on error.
 */

import * as Sentry from "@sentry/nextjs";
import sanitizeHtml from "sanitize-html";
import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseService } from "@/lib/supabase/service";

export const ARCHIVE_COLUMNS =
  "slug, subject, preview_text, html_body, sent_at";

export interface PublicBroadcastSummary {
  slug: string;
  subject: string;
  preview_text: string | null;
  sent_at: string | null;
}

export interface PublicBroadcast extends PublicBroadcastSummary {
  html_body: string | null;
}

const ARCHIVE_ALLOWED_TAGS = [
  "p",
  "br",
  "hr",
  "h1",
  "h2",
  "h3",
  "h4",
  "strong",
  "em",
  "b",
  "i",
  "u",
  "s",
  "ul",
  "ol",
  "li",
  "blockquote",
  "pre",
  "code",
  "a",
  "table",
  "thead",
  "tbody",
  "tr",
  "td",
  "th",
  "div",
  "span",
  "img",
];

const HIDDEN_PREHEADER_DIV_RE =
  /<div\b[^>]*style\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>[\s\S]*?<\/div>/gi;

function stripHiddenPreheaderDivs(html: string): string {
  return html.replace(
    HIDDEN_PREHEADER_DIV_RE,
    (full, dqStyle: string | undefined, sqStyle: string | undefined) => {
      const style = (dqStyle ?? sqStyle ?? "").toLowerCase();
      if (/display\s*:\s*none/.test(style) && /mso-hide\s*:\s*all/.test(style)) {
        return "";
      }
      return full;
    }
  );
}

/**
 * Sanitize stored broadcast HTML before rendering in the public archive.
 * Strips `<script>`, `<iframe>`, `<style>`, hidden preheader divs, inline `on*`
 * handlers, and unsafe URI schemes (`javascript:`, `data:`, `http:`), and
 * enforces `rel="noopener noreferrer"` on external links.
 */
export function sanitizeArchiveHtml(html: string): string {
  const bodyMatch = /<body[^>]*>([\s\S]*?)<\/body>/i.exec(html);
  const fragment = stripHiddenPreheaderDivs(bodyMatch ? bodyMatch[1] : html);

  return sanitizeHtml(fragment, {
    allowedTags: ARCHIVE_ALLOWED_TAGS,
    allowedAttributes: {
      "*": ["class"],
      a: ["href", "title", "rel", "class"],
      img: ["src", "alt", "width", "height", "class"],
      table: ["role", "width", "cellpadding", "cellspacing", "align", "class"],
      td: ["width", "align", "class"],
      th: ["width", "align", "class"],
    },
    allowedSchemes: ["https", "mailto"],
    allowedSchemesByTag: {
      a: ["https", "mailto"],
      img: ["https"],
    },
    allowProtocolRelative: false,
    disallowedTagsMode: "discard",
    nonTextTags: [
      "style",
      "script",
      "textarea",
      "option",
      "noscript",
      "head",
      "title",
    ],
    transformTags: {
      a: (_tagName, attribs) => {
        const href = attribs.href ?? "";
        if (/^https:\/\//i.test(href)) {
          return {
            tagName: "a",
            attribs: {
              ...attribs,
              rel: "noopener noreferrer",
            },
          };
        }
        return { tagName: "a", attribs };
      },
    },
  });
}

/** Format an ISO timestamp as a concise UTC display date (e.g. `Jan 2, 2027`). */
export function formatArchiveDate(value: string | null): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

/**
 * List publicly visible sent newsletter broadcasts ordered newest-first.
 * Returns `[]` when Supabase is unconfigured or if the query fails.
 */
export async function listPublicBroadcasts(): Promise<PublicBroadcastSummary[]> {
  if (!isSupabaseConfigured()) {
    return [];
  }

  try {
    const supabase = createSupabaseService();
    const { data, error } = await supabase
      .from("newsletter_broadcasts")
      .select("slug, subject, preview_text, sent_at")
      .eq("status", "sent")
      .eq("is_public", true)
      .not("slug", "is", null)
      .order("sent_at", { ascending: false });

    if (error) {
      Sentry.captureMessage("newsletter archive list query failed", {
        level: "warning",
        tags: { helper: "newsletter/archive", stage: "list" },
        extra: { pgCode: error.code },
      });
      return [];
    }

    return (data ?? []) as PublicBroadcastSummary[];
  } catch (err) {
    Sentry.captureMessage("newsletter archive list exception", {
      level: "warning",
      tags: { helper: "newsletter/archive", stage: "list" },
      extra: {
        errorName: err instanceof Error ? err.name : "UnknownError",
      },
    });
    return [];
  }
}

/**
 * Fetch a single publicly visible sent newsletter broadcast by slug.
 * Returns `null` when unconfigured, blank slug, missing, private, or unsent.
 */
export async function getPublicBroadcastBySlug(
  slug: string
): Promise<PublicBroadcast | null> {
  const trimmed = slug.trim();
  if (!trimmed || !isSupabaseConfigured()) {
    return null;
  }

  try {
    const supabase = createSupabaseService();
    const { data, error } = await supabase
      .from("newsletter_broadcasts")
      .select(ARCHIVE_COLUMNS)
      .eq("slug", trimmed)
      .eq("status", "sent")
      .eq("is_public", true)
      .maybeSingle();

    if (error) {
      Sentry.captureMessage("newsletter archive detail query failed", {
        level: "warning",
        tags: { helper: "newsletter/archive", stage: "detail" },
        extra: { pgCode: error.code },
      });
      return null;
    }

    return (data as PublicBroadcast | null) ?? null;
  } catch (err) {
    Sentry.captureMessage("newsletter archive detail exception", {
      level: "warning",
      tags: { helper: "newsletter/archive", stage: "detail" },
      extra: {
        errorName: err instanceof Error ? err.name : "UnknownError",
      },
    });
    return null;
  }
}
