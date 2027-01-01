/**
 * Content pipeline — filesystem MDX reader for teddykim.com.
 *
 * Reads MDX/MD files from content/<collection>/ using gray-matter for
 * frontmatter parsing. All reads are confined to the collection directory;
 * slugs containing path separators, '..', null bytes, or empty/whitespace
 * values are rejected to prevent path traversal.
 *
 * Raw HTML in MDX is handled by the default @mdx-js/mdx pipeline: JSX compiles
 * tags to React elements rather than raw innerHTML. Content is repo-gated
 * (trusted authors with commit access). For UGC content, add rehype-sanitize.
 */

import fs from "fs";
import path from "path";
import matter from "gray-matter";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type Collection = "blog";

export interface BlogFrontmatter {
  title: string;
  date: string;
  description: string;
  tags?: string[];
  cover?: string;
  youtubeId?: string;
  draft?: boolean;
}

export interface ContentItem<F = BlogFrontmatter> {
  slug: string;
  frontmatter: F;
}

// ---------------------------------------------------------------------------
// Draft-mode helpers
// ---------------------------------------------------------------------------

/**
 * Returns true when draft posts should be visible (dev or Render PR preview).
 *
 * Render PR previews run with NODE_ENV=production, so RENDER_EXTERNAL_URL
 * containing "-pr-" must be OR-ed with NODE_ENV !== "production".
 */
export function isDraftVisible(): boolean {
  const renderExternalUrl = process.env["RENDER_EXTERNAL_URL"] ?? "";
  const isPreview = renderExternalUrl.includes("-pr-");
  const isDev = process.env["NODE_ENV"] !== "production";
  return isPreview || isDev;
}

/**
 * Returns true when a post has `draft: true` and must be hidden in the
 * current environment (production without a PR preview URL).
 */
export function isDraftPost(
  frontmatter: Pick<BlogFrontmatter, "draft">
): boolean {
  return frontmatter.draft === true && !isDraftVisible();
}

// ---------------------------------------------------------------------------
// Date helpers (UTC-safe to prevent server timezone day shifts)
// ---------------------------------------------------------------------------

const ISO_DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Normalizes gray-matter frontmatter dates (unquoted YAML dates become JS Date
 * instances; quoted dates remain strings) into a consistent string value.
 */
function normalizeFrontmatterDate(value: unknown): string {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "" : value.toISOString().slice(0, 10);
  }
  if (typeof value === "string") {
    return value;
  }
  return "";
}

/**
 * Parses a frontmatter date string safely in UTC.
 * Plain YYYY-MM-DD strings are anchored at 12:00:00Z to avoid day-shift bugs.
 * Returns null when missing or invalid (including rolled-over dates like 2027-02-30).
 */
export function parsePostDate(dateStr: string | undefined): Date | null {
  if (typeof dateStr !== "string") return null;
  const trimmed = dateStr.trim();
  if (!trimmed) return null;

  const dateOnlyMatch = ISO_DATE_ONLY_RE.exec(trimmed);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    const parsed = new Date(`${trimmed}T12:00:00Z`);
    if (
      Number.isNaN(parsed.getTime()) ||
      parsed.getUTCFullYear() !== year ||
      parsed.getUTCMonth() !== month - 1 ||
      parsed.getUTCDate() !== day
    ) {
      return null;
    }
    return parsed;
  }

  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Formats a post date string (e.g. "2027-01-01") in UTC ("Jan 1, 2027").
 * Returns "" when empty, or the original string gracefully when invalid.
 */
export function formatPostDate(dateStr: string): string {
  if (typeof dateStr !== "string" || !dateStr.trim()) return "";
  const parsed = parsePostDate(dateStr);
  if (!parsed) return dateStr;

  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

// ---------------------------------------------------------------------------
// Path helpers
// ---------------------------------------------------------------------------

const DEFAULT_CONTENT_ROOT = path.join(process.cwd(), "content");

/**
 * Validates a slug against path traversal and malformed inputs.
 *
 * @throws {Error} when the slug is empty/whitespace or contains unsafe characters
 */
function validateSlug(slug: string): void {
  if (
    !slug ||
    slug.trim().length === 0 ||
    slug !== slug.trim() ||
    slug.includes("..") ||
    slug.includes("/") ||
    slug.includes("\\") ||
    slug.includes("\0")
  ) {
    throw new Error(`Invalid slug — path traversal or empty value: "${slug}"`);
  }
}

function collectionDir(collection: Collection, contentRoot?: string): string {
  return path.resolve(contentRoot ?? DEFAULT_CONTENT_ROOT, collection);
}

/**
 * Resolves a filename inside `dir` and verifies strict containment within
 * `dir + path.sep` (plus `realpathSync` containment when the file exists, so
 * symlinks cannot escape the collection directory).
 */
function resolveSafeFilePath(dir: string, fileName: string): string {
  const resolvedDir = path.resolve(dir);
  const resolvedFile = path.resolve(resolvedDir, fileName);
  const prefix = resolvedDir.endsWith(path.sep)
    ? resolvedDir
    : `${resolvedDir}${path.sep}`;

  if (!resolvedFile.startsWith(prefix)) {
    throw new Error(`Invalid path — escapes collection directory: "${fileName}"`);
  }

  if (fs.existsSync(resolvedFile)) {
    const realDir = fs.realpathSync(resolvedDir);
    const realFile = fs.realpathSync(resolvedFile);
    const realPrefix = realDir.endsWith(path.sep)
      ? realDir
      : `${realDir}${path.sep}`;

    if (!realFile.startsWith(realPrefix)) {
      throw new Error(
        `Invalid path — symlink escapes collection directory: "${fileName}"`
      );
    }
  }

  return resolvedFile;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Lists all MDX/MD files in a collection, excluding draft posts in production.
 * Sorted newest-first by date descending, with deterministic slug ascending tie-break.
 */
export function listContent(
  collection: Collection = "blog",
  contentRoot?: string
): ContentItem<BlogFrontmatter>[] {
  const dir = collectionDir(collection, contentRoot);

  if (!fs.existsSync(dir)) {
    return [];
  }

  // Prefer .mdx over .md if both exist for the same slug.
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".mdx") || f.endsWith(".md"))
    .sort((a, b) => {
      const aIsMdx = a.endsWith(".mdx") ? 0 : 1;
      const bIsMdx = b.endsWith(".mdx") ? 0 : 1;
      if (aIsMdx !== bIsMdx) return aIsMdx - bIsMdx;
      return a.localeCompare(b);
    });

  const seenSlugs = new Set<string>();
  const items: ContentItem<BlogFrontmatter>[] = [];

  for (const file of files) {
    let filePath: string;
    try {
      filePath = resolveSafeFilePath(dir, file);
      if (!fs.statSync(filePath).isFile()) {
        continue;
      }
    } catch {
      // Skip broken symlinks, escaped symlinks, and non-file entries.
      continue;
    }

    const slug = file.replace(/\.(mdx|md)$/, "");
    if (seenSlugs.has(slug)) continue;
    seenSlugs.add(slug);

    const raw = fs.readFileSync(filePath, "utf8");
    const { data } = matter(raw);
    const frontmatter: BlogFrontmatter = {
      ...(data as BlogFrontmatter),
      date: normalizeFrontmatterDate(data.date),
    };

    if (isDraftPost(frontmatter)) {
      continue;
    }

    items.push({ slug, frontmatter });
  }

  items.sort((a, b) => {
    const dateA = parsePostDate(a.frontmatter.date)?.getTime() ?? 0;
    const dateB = parsePostDate(b.frontmatter.date)?.getTime() ?? 0;
    if (dateB !== dateA) return dateB - dateA;
    return a.slug.localeCompare(b.slug);
  });

  return items;
}

/**
 * Loads frontmatter and MDX source for a single content item.
 * Tries `<slug>.mdx` first and falls back to `<slug>.md`.
 *
 * @throws {Error} on unsafe slug, missing file, or draft post in production
 */
export function loadContent(
  collection: Collection,
  slug: string,
  contentRoot?: string
): { frontmatter: BlogFrontmatter; source: string } {
  validateSlug(slug);

  const dir = collectionDir(collection, contentRoot);
  const mdxPath = resolveSafeFilePath(dir, `${slug}.mdx`);
  const mdPath = resolveSafeFilePath(dir, `${slug}.md`);

  const filePath = fs.existsSync(mdxPath)
    ? mdxPath
    : fs.existsSync(mdPath)
      ? mdPath
      : null;

  if (!filePath) {
    throw new Error(
      `Content not found: collection="${collection}" slug="${slug}"`
    );
  }

  const raw = fs.readFileSync(filePath, "utf8");
  const { data, content } = matter(raw);
  const frontmatter: BlogFrontmatter = {
    ...(data as BlogFrontmatter),
    date: normalizeFrontmatterDate(data.date),
  };

  // Treat production drafts identically to missing posts to prevent leakage.
  if (isDraftPost(frontmatter)) {
    throw new Error(
      `Content not found: collection="${collection}" slug="${slug}"`
    );
  }

  return { frontmatter, source: content };
}
