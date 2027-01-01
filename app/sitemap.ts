import type { MetadataRoute } from "next";
import { listContent, parsePostDate } from "@/lib/content";
import { getFallbackOrigin } from "@/lib/request-origin";

export const dynamic = "force-dynamic";

/**
 * Dynamic sitemap derived from `getFallbackOrigin()` (SITE_URL ->
 * RENDER_EXTERNAL_URL -> http://localhost:3000) so no domain is hardcoded.
 * Draft posts are excluded automatically in production via `listContent("blog")`.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const origin = getFallbackOrigin();

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${origin}/` },
    { url: `${origin}/about` },
    { url: `${origin}/privacy` },
    { url: `${origin}/blog` },
  ];

  const postRoutes: MetadataRoute.Sitemap = listContent("blog").map((post) => {
    const lastModified = parsePostDate(post.frontmatter.date);
    return {
      url: `${origin}/blog/${post.slug}`,
      ...(lastModified ? { lastModified } : {}),
    };
  });

  return [...staticRoutes, ...postRoutes];
}
