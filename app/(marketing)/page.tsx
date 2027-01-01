import type { Metadata } from "next";
import Link from "next/link";
import { formatPostDate, listContent } from "@/lib/content";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: {
    absolute: "teddykim.com — Deep-dive notes & checklists from @teddykim",
  },
  description:
    "Practical software engineering writeups, @teddykim YouTube video companions, free checklists, and a weekly newsletter.",
};

const RESOURCE_CARDS = [
  {
    eyebrow: "Checklist",
    title: "Production Launch Checklist",
    highlights: [
      "RLS, token hashing & webhook verification",
      "Render build cache & CSS canary checks",
      "UptimeRobot synthetic probe setup",
    ],
    ctaLabel: "Join for checklist access",
    ctaHref: "#newsletter",
    featured: false,
    isRoute: false,
  },
  {
    eyebrow: "Featured from @teddykim",
    title: "Video Companion Starter Kit",
    highlights: [
      "Architecture templates & code snippets",
      "Instant confirm-to-download delivery",
      "Includes weekly engineering newsletter",
    ],
    ctaLabel: "Get the starter kit free",
    ctaHref: "#newsletter",
    featured: true,
    isRoute: false,
  },
  {
    eyebrow: "Archive",
    title: "Past Newsletter Issues",
    highlights: [
      "Permanent public URLs for every edition",
      "Clean HTML & plain-text reading view",
      "One-click unsubscribe on every email",
    ],
    ctaLabel: "Browse issue archive",
    ctaHref: "/newsletter",
    featured: false,
    isRoute: true,
  },
] as const;

export default function HomePage() {
  const recentPosts = listContent("blog").slice(0, 3);

  return (
    <div className="bg-[var(--bg)] text-[var(--text)]">
      {/* Hero */}
      <section
        aria-label="Hero"
        className="mx-auto max-w-6xl px-4 pb-20 pt-16 text-center sm:px-8"
      >
        <p className="mx-auto inline-block rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1 text-xs font-medium text-[var(--text-muted)]">
          Companion site to @teddykim on YouTube
        </p>
        <h1 className="mx-auto mt-6 max-w-3xl text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
          Deep-dive notes &amp; checklists from the @teddykim channel
        </h1>
        <p className="mx-auto mt-5 max-w-2xl text-lg text-[var(--text-muted)]">
          Practical software engineering writeups, YouTube video companions
          produced with <span className="font-medium text-[var(--text)]">feature-x/video-studio</span>,
          and downloadable templates delivered straight to your inbox—no
          account required, no spam.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <a
            href="#newsletter"
            className="rounded-[var(--radius)] bg-[var(--primary)] px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-[#4E5AC0]"
          >
            Join the newsletter
          </a>
          <a
            href="#resources"
            className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-6 py-3 text-sm font-medium text-[var(--text)] transition-colors hover:bg-[var(--bg)]"
          >
            Browse free resources
          </a>
        </div>

        {/* @teddykim channel preview card */}
        <article className="mx-auto mt-14 max-w-4xl rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-6 text-left shadow-sm sm:p-8">
          <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-center">
            <div className="max-w-xl">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--primary)]">
                YouTube Channel
              </p>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight">
                @teddykim on YouTube
              </h2>
              <p className="mt-2 text-sm text-[var(--text-muted)]">
                Every video gets a companion writeup here with architecture
                diagrams, code references, and checklists produced alongside{" "}
                <span className="font-medium text-[var(--text)]">
                  feature-x/video-studio
                </span>
                . Watch on YouTube, then grab the notes and templates to keep.
              </p>
            </div>
            <a
              href="https://www.youtube.com/@teddykim"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center justify-center rounded-[var(--radius)] border border-[var(--border)] bg-[var(--bg)] px-5 py-2.5 text-sm font-medium text-[var(--text)] transition-colors hover:border-[var(--primary)] hover:text-[var(--primary)]"
            >
              Visit @teddykim on YouTube &rarr;
              <span className="sr-only"> (opens in new tab)</span>
            </a>
          </div>
        </article>
      </section>

      {/* Blog & Video Companions */}
      <section
        id="posts"
        aria-label="Latest companion posts"
        className="border-y border-[var(--border)] bg-[var(--surface)]"
      >
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-8">
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--primary)]">
                Blog &amp; Video Companions
              </p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight">
                Recent technical notes
              </h2>
              <p className="mt-2 max-w-xl text-[var(--text-muted)]">
                Repo-authored MDX posts paired with @teddykim YouTube
                videos—code snippets, architecture diagrams, and takeaways you
                can bookmark.
              </p>
            </div>
            <Link
              href="/blog"
              className="text-sm font-medium text-[var(--primary)] hover:underline"
            >
              View all posts &rarr;
            </Link>
          </div>

          {recentPosts.length === 0 ? (
            <div className="mt-10 rounded-[var(--radius)] border border-dashed border-[var(--border)] bg-[var(--bg)] px-6 py-10 text-center">
              <h3 className="text-base font-semibold">
                First companion posts publishing soon
              </h3>
              <p className="mx-auto mt-2 max-w-lg text-sm text-[var(--text-muted)]">
                As new @teddykim videos drop, their companion MDX writeups will
                appear here with full notes, diagrams, and code links.
              </p>
              <Link
                href="/blog"
                className="mt-5 inline-block rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm font-medium text-[var(--text)] transition-colors hover:border-[var(--primary)] hover:text-[var(--primary)]"
              >
                Visit the blog
              </Link>
            </div>
          ) : (
            <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
              {recentPosts.map((post) => {
                const formattedDate = formatPostDate(post.frontmatter.date);
                return (
                  <article
                    key={post.slug}
                    className="flex flex-col rounded-[var(--radius)] border border-[var(--border)] bg-[var(--bg)] p-6 transition-colors hover:border-[var(--primary)]/50"
                  >
                    {formattedDate && (
                      <time
                        dateTime={post.frontmatter.date}
                        className="text-xs text-[var(--text-muted)]"
                      >
                        {formattedDate}
                      </time>
                    )}
                    <h3 className="mt-2 text-lg font-semibold leading-snug tracking-tight">
                      <Link
                        href={`/blog/${post.slug}`}
                        className="text-[var(--text)] transition-colors hover:text-[var(--primary)]"
                      >
                        {post.frontmatter.title}
                      </Link>
                    </h3>
                    {post.frontmatter.description && (
                      <p className="mt-2 flex-1 text-sm leading-relaxed text-[var(--text-muted)]">
                        {post.frontmatter.description}
                      </p>
                    )}
                    {post.frontmatter.tags &&
                      post.frontmatter.tags.length > 0 && (
                        <ul
                          aria-label="Tags"
                          className="mt-4 flex flex-wrap gap-2"
                        >
                          {post.frontmatter.tags.map((tag) => (
                            <li
                              key={tag}
                              className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 text-xs font-medium text-[var(--text-muted)]"
                            >
                              {tag}
                            </li>
                          ))}
                        </ul>
                      )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Confirm-to-Download Resources */}
      <section
        id="resources"
        aria-label="Free lead magnets and archive"
        className="mx-auto max-w-6xl px-4 py-20 sm:px-8"
      >
        <div className="text-center">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--primary)]">
            Confirm-to-Download Resources
          </p>
          <h2 className="mt-2 text-3xl font-semibold tracking-tight">
            Grab a resource from the video
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-[var(--text-muted)]">
            One confirmation click verifies your email and unlocks a single-use
            download link—no account or password needed.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-3">
          {RESOURCE_CARDS.map((card) => (
            <article
              key={card.title}
              className={
                card.featured
                  ? "flex flex-col rounded-[var(--radius)] border-2 border-[var(--primary)] bg-[var(--surface)] p-7 shadow-sm"
                  : "flex flex-col rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-7"
              }
            >
              <p
                className={
                  card.featured
                    ? "text-xs font-semibold uppercase tracking-wide text-[var(--primary)]"
                    : "text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]"
                }
              >
                {card.eyebrow}
              </p>
              <h3 className="mt-3 text-xl font-semibold">{card.title}</h3>
              <ul className="mt-4 flex-1 space-y-2 text-sm text-[var(--text-muted)]">
                {card.highlights.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              {card.isRoute ? (
                <Link
                  href={card.ctaHref}
                  className="mt-6 block w-full rounded-[var(--radius)] border border-[var(--border)] px-4 py-2 text-center text-sm font-medium text-[var(--text)] transition-colors hover:border-[var(--primary)] hover:text-[var(--primary)]"
                >
                  {card.ctaLabel}
                </Link>
              ) : (
                <a
                  href={card.ctaHref}
                  className={
                    card.featured
                      ? "mt-6 block w-full rounded-[var(--radius)] bg-[var(--primary)] px-4 py-2 text-center text-sm font-medium text-white transition-colors hover:bg-[#4E5AC0]"
                      : "mt-6 block w-full rounded-[var(--radius)] border border-[var(--border)] px-4 py-2 text-center text-sm font-medium text-[var(--text)] transition-colors hover:border-[var(--primary)] hover:text-[var(--primary)]"
                  }
                >
                  {card.ctaLabel}
                </a>
              )}
            </article>
          ))}
        </div>
      </section>

      {/* Newsletter capture slot (placeholder until SubscribeForm lands in tk-jsc.2) */}
      <section
        id="newsletter"
        aria-label="Newsletter signup"
        className="border-t border-[var(--border)] bg-[var(--surface)]"
      >
        <div className="mx-auto max-w-6xl px-4 py-16 text-center sm:px-8">
          <h2 className="text-2xl font-semibold tracking-tight">
            Get the next companion note in your inbox
          </h2>
          <p className="mx-auto mt-2 max-w-lg text-sm text-[var(--text-muted)]">
            Double opt-in, sent once a week when a new @teddykim video or deep
            dive drops. One-click unsubscribe on every email.
          </p>

          <div className="mx-auto mt-8 max-w-md rounded-[var(--radius)] border border-dashed border-[var(--border)] bg-[var(--bg)] px-6 py-8">
            <h3 className="text-sm font-semibold">Issue #1 drops soon</h3>
            <p className="mt-2 text-sm text-[var(--text-muted)]">
              The double opt-in signup form is opening shortly. Published
              newsletter editions will live permanently in the archive once the
              first broadcast goes out.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-4 text-sm">
              <Link
                href="/newsletter"
                className="font-medium text-[var(--primary)] hover:underline"
              >
                Visit newsletter archive &rarr;
              </Link>
              <Link
                href="/privacy"
                className="text-[var(--text-muted)] hover:text-[var(--text)] hover:underline"
              >
                Privacy &amp; consent details
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
