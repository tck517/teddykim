import type { MetadataRoute } from "next";
import { listContent, parsePostDate } from "@/lib/content";
import { listPublicBroadcasts } from "@/lib/newsletter/archive";
import { getFallbackOrigin } from "@/lib/request-origin";

export const dynamic = "force-dynamic";

/**
 * Dynamic sitemap derived from `getFallbackOrigin()` (SITE_URL ->
 * RENDER_EXTERNAL_URL -> http://localhost:3000) so no domain is hardcoded.
 * Draft posts are excluded automatically in production via `listContent("blog")`.
 * Public sent newsletter issues are included via `listPublicBroadcasts()`
 * (returns `[]` cleanly when Supabase is unconfigured).
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = getFallbackOrigin();

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${origin}/` },
    { url: `${origin}/about` },
    { url: `${origin}/privacy` },
    { url: `${origin}/blog` },
    { url: `${origin}/newsletter` },
  ];

  const postRoutes: MetadataRoute.Sitemap = listContent("blog").map((post) => {
    const lastModified = parsePostDate(post.frontmatter.date);
    return {
      url: `${origin}/blog/${post.slug}`,
      ...(lastModified ? { lastModified } : {}),
    };
  });

  const newsletterRoutes: MetadataRoute.Sitemap = (
    await listPublicBroadcasts()
  ).map((issue) => {
    const lastModified = issue.sent_at ? new Date(issue.sent_at) : undefined;
    const validDate =
      lastModified && !Number.isNaN(lastModified.getTime())
        ? lastModified
        : undefined;
    return {
      url: `${origin}/newsletter/${issue.slug}`,
      ...(validDate ? { lastModified: validDate } : {}),
    };
  });

  return [...staticRoutes, ...postRoutes, ...newsletterRoutes];
}
