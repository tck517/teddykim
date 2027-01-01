/**
 * Provider-agnostic video embed component — server component.
 *
 * Builds embed URLs strictly from fixed provider templates using
 * `encodeURIComponent` so MDX content cannot inject arbitrary iframe URLs or
 * query parameters. Requires a non-empty descriptive `title` prop (WCAG 4.1.2).
 * Returns `null` without throwing on unknown providers, empty ids, or empty titles.
 */

export type VideoProvider = "youtube" | "vimeo";

export interface VideoProps {
  provider: VideoProvider;
  id: string;
  title: string;
  /** Optional Vimeo unlisted-video hash (ignored for YouTube). */
  hash?: string;
}

type UrlBuilder = (id: string, hash?: string) => string;

const EMBED_URLS: Record<VideoProvider, UrlBuilder> = {
  youtube: (id) => `https://www.youtube.com/embed/${encodeURIComponent(id)}`,
  vimeo: (id, hash) => {
    const base = `https://player.vimeo.com/video/${encodeURIComponent(id)}`;
    return hash ? `${base}?h=${encodeURIComponent(hash)}` : base;
  },
};

export function Video({ provider, id, title, hash }: VideoProps) {
  if (typeof provider !== "string" || !Object.hasOwn(EMBED_URLS, provider)) {
    return null;
  }

  const trimmedId = typeof id === "string" ? id.trim() : "";
  const trimmedTitle = typeof title === "string" ? title.trim() : "";

  if (!trimmedId || !trimmedTitle) {
    return null;
  }

  const trimmedHash = typeof hash === "string" ? hash.trim() : undefined;
  const src = EMBED_URLS[provider](
    trimmedId,
    provider === "vimeo" && trimmedHash ? trimmedHash : undefined
  );

  return (
    <div className="my-6 aspect-video w-full overflow-hidden rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)]">
      <iframe
        src={src}
        title={trimmedTitle}
        loading="lazy"
        allowFullScreen
        className="h-full w-full"
      />
    </div>
  );
}
