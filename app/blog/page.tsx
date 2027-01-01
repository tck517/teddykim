import type { Metadata } from "next";
import Link from "next/link";
import { formatPostDate, listContent } from "@/lib/content";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: {
    absolute: "Blog — teddykim.com",
  },
  description:
    "Repo-authored MDX engineering notes and YouTube companion writeups for the @teddykim channel.",
};

export default function BlogIndexPage() {
  const posts = listContent("blog");

  return (
    <div className="bg-[var(--bg)] text-[var(--text)]">
      <div className="mx-auto max-w-4xl px-4 py-16 sm:px-8">
        <header className="border-b border-[var(--border)] pb-10">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--primary)]">
            Blog &amp; Video Companions
          </p>
          <h1 className="mt-2 text-4xl font-semibold leading-tight tracking-tight">
            Technical notes from @teddykim
          </h1>
          <p className="mt-4 max-w-2xl text-lg text-[var(--text-muted)]">
            Repo-authored MDX writeups paired with @teddykim YouTube
            videos—code snippets, architecture notes, and checklists you can
            bookmark.
          </p>
        </header>

        {posts.length === 0 ? (
          <section
            aria-label="No posts yet"
            className="mt-10 rounded-[var(--radius)] border border-dashed border-[var(--border)] bg-[var(--surface)] px-6 py-12 text-center"
          >
            <h2 className="text-lg font-semibold">
              First companion posts publishing soon
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-[var(--text-muted)]">
              Check back shortly as new @teddykim video companions land here.
            </p>
          </section>
        ) : (
          <section aria-label="Published posts" className="mt-10 space-y-6">
            {posts.map((post) => {
              const formattedDate = formatPostDate(post.frontmatter.date);
              return (
                <article
                  key={post.slug}
                  className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-6 transition-colors hover:border-[var(--primary)]/50 sm:p-7"
                >
                  <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-muted)]">
                    {formattedDate && (
                      <time dateTime={post.frontmatter.date}>
                        {formattedDate}
                      </time>
                    )}
                    {post.frontmatter.draft && (
                      <span className="rounded-full border border-[var(--warning)]/40 bg-[var(--warning)]/10 px-2 py-0.5 font-medium text-[#7A5900]">
                        Draft
                      </span>
                    )}
                  </div>

                  <h2 className="mt-2 text-2xl font-semibold leading-snug tracking-tight">
                    <Link
                      href={`/blog/${post.slug}`}
                      className="text-[var(--text)] transition-colors hover:text-[var(--primary)]"
                    >
                      {post.frontmatter.title}
                    </Link>
                  </h2>

                  {post.frontmatter.description && (
                    <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
                      {post.frontmatter.description}
                    </p>
                  )}

                  {post.frontmatter.tags && post.frontmatter.tags.length > 0 && (
                    <ul
                      aria-label="Tags"
                      className="mt-4 flex flex-wrap gap-2"
                    >
                      {post.frontmatter.tags.map((tag) => (
                        <li
                          key={tag}
                          className="rounded-full border border-[var(--border)] bg-[var(--bg)] px-2.5 py-0.5 text-xs font-medium text-[var(--text-muted)]"
                        >
                          {tag}
                        </li>
                      ))}
                    </ul>
                  )}

                  <div className="mt-5">
                    <Link
                      href={`/blog/${post.slug}`}
                      className="text-sm font-medium text-[var(--primary)] hover:underline"
                    >
                      Read post &rarr;
                    </Link>
                  </div>
                </article>
              );
            })}
          </section>
        )}

        {/* Newsletter CTA slot */}
        <section
          aria-label="Newsletter signup"
          className="mt-14 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-8 text-center"
        >
          <h2 className="text-2xl font-semibold tracking-tight">
            Get the next companion note in your inbox
          </h2>
          <p className="mx-auto mt-2 max-w-lg text-sm text-[var(--text-muted)]">
            Double opt-in, sent when a new @teddykim video or deep dive drops.
            One-click unsubscribe on every email.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/#newsletter"
              className="rounded-[var(--radius)] bg-[var(--primary)] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#4E5AC0]"
            >
              Join the newsletter
            </Link>
            <Link
              href="/newsletter"
              className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--bg)] px-5 py-2.5 text-sm font-medium text-[var(--text)] transition-colors hover:border-[var(--primary)] hover:text-[var(--primary)]"
            >
              Browse issue archive
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
