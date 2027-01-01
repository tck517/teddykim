import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import * as runtime from "react/jsx-runtime";
import { evaluate } from "@mdx-js/mdx";
import { formatPostDate, listContent, loadContent } from "@/lib/content";
import { mdxComponents } from "@/components/mdx-components";

export const dynamicParams = false;

export async function generateStaticParams() {
  const posts = listContent("blog");
  return posts.map((post) => ({ slug: post.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;

  try {
    const { frontmatter } = loadContent("blog", slug);
    return {
      title: frontmatter.title,
      description: frontmatter.description,
      openGraph: {
        title: frontmatter.title,
        description: frontmatter.description,
        type: "article",
        ...(frontmatter.date ? { publishedTime: frontmatter.date } : {}),
        ...(frontmatter.cover
          ? { images: [{ url: frontmatter.cover }] }
          : {}),
      },
    };
  } catch {
    return {};
  }
}

export default async function BlogPostPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  let loaded: ReturnType<typeof loadContent>;
  try {
    loaded = loadContent("blog", slug);
  } catch {
    notFound();
  }

  const { frontmatter, source } = loaded;

  const { default: MDXContent } = await evaluate(source, {
    ...(runtime as Parameters<typeof evaluate>[1]),
    useMDXComponents: () => mdxComponents,
  });

  const formattedDate = formatPostDate(frontmatter.date);

  return (
    <div className="bg-[var(--bg)] text-[var(--text)]">
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-8">
        <div className="mb-8">
          <Link
            href="/blog"
            className="text-sm font-medium text-[var(--primary)] hover:underline"
          >
            &larr; All posts
          </Link>
        </div>

        <header className="mb-10 border-b border-[var(--border)] pb-8">
          <div className="flex flex-wrap items-center gap-3 text-sm text-[var(--text-muted)]">
            {formattedDate && (
              <time dateTime={frontmatter.date}>{formattedDate}</time>
            )}
            {frontmatter.draft && (
              <span className="rounded-full border border-[var(--warning)]/40 bg-[var(--warning)]/10 px-2 py-0.5 text-xs font-medium text-[#7A5900]">
                Draft
              </span>
            )}
          </div>

          <h1 className="mt-3 text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
            {frontmatter.title}
          </h1>

          {frontmatter.description && (
            <p className="mt-4 text-lg leading-relaxed text-[var(--text-muted)]">
              {frontmatter.description}
            </p>
          )}

          {frontmatter.tags && frontmatter.tags.length > 0 && (
            <ul aria-label="Tags" className="mt-5 flex flex-wrap gap-2">
              {frontmatter.tags.map((tag) => (
                <li
                  key={tag}
                  className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 text-xs font-medium text-[var(--text-muted)]"
                >
                  {tag}
                </li>
              ))}
            </ul>
          )}
        </header>

        <article
          className="prose prose-neutral max-w-none prose-headings:font-semibold prose-headings:tracking-tight prose-a:text-[var(--primary)] prose-code:before:content-none prose-code:after:content-none"
          style={
            {
              "--tw-prose-body": "var(--text)",
              "--tw-prose-headings": "var(--text)",
              "--tw-prose-links": "var(--primary)",
              "--tw-prose-bold": "var(--text)",
              "--tw-prose-bullets": "var(--text-muted)",
              "--tw-prose-counters": "var(--text-muted)",
              "--tw-prose-quotes": "var(--text-muted)",
              "--tw-prose-quote-borders": "var(--primary)",
              "--tw-prose-hr": "var(--border)",
              "--tw-prose-code": "var(--text)",
            } as React.CSSProperties
          }
        >
          <MDXContent />
        </article>

        {/* Inline newsletter capture CTA slot */}
        <section
          aria-label="Newsletter signup"
          className="mt-14 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-8 text-center"
        >
          <h2 className="text-2xl font-semibold tracking-tight">
            Want the next companion note in your inbox?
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
