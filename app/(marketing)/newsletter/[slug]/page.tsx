import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { NewsletterCaptureBlock } from "@/components/newsletter/NewsletterCaptureBlock";
import {
  formatArchiveDate,
  getPublicBroadcastBySlug,
  sanitizeArchiveHtml,
} from "@/lib/newsletter/archive";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const issue = await getPublicBroadcastBySlug(slug);
  if (!issue) {
    return {};
  }

  return {
    title: issue.subject,
    ...(issue.preview_text ? { description: issue.preview_text } : {}),
    openGraph: {
      title: issue.subject,
      ...(issue.preview_text ? { description: issue.preview_text } : {}),
      type: "article",
      ...(issue.sent_at ? { publishedTime: issue.sent_at } : {}),
    },
  };
}

export default async function NewsletterIssuePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const issue = await getPublicBroadcastBySlug(slug);
  if (!issue) {
    notFound();
  }

  const formattedDate = formatArchiveDate(issue.sent_at);
  const safeHtml = sanitizeArchiveHtml(issue.html_body ?? "");

  return (
    <div className="bg-[var(--bg)] text-[var(--text)]">
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-8">
        <div className="mb-8">
          <Link
            href="/newsletter"
            className="text-sm font-medium text-[var(--primary)] hover:underline"
          >
            &larr; All issues
          </Link>
        </div>

        <header className="mb-10 border-b border-[var(--border)] pb-8">
          {formattedDate && (
            <time
              dateTime={issue.sent_at ?? undefined}
              className="text-sm text-[var(--text-muted)]"
            >
              {formattedDate}
            </time>
          )}
          <h1 className="mt-3 text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
            {issue.subject}
          </h1>
          {issue.preview_text && (
            <p className="mt-4 text-lg leading-relaxed text-[var(--text-muted)]">
              {issue.preview_text}
            </p>
          )}
        </header>

        <article
          className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-6 text-[var(--text)] sm:p-8 [&_a]:text-[var(--primary)] [&_a]:underline [&_h2]:mt-6 [&_h2]:text-xl [&_h2]:font-semibold [&_hr]:my-6 [&_hr]:border-[var(--border)] [&_li]:my-1.5 [&_ol]:my-4 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-3 [&_p]:leading-relaxed [&_ul]:my-4 [&_ul]:list-disc [&_ul]:pl-6"
          dangerouslySetInnerHTML={{ __html: safeHtml }}
        />

        <section aria-label="Newsletter signup" className="mt-14">
          <NewsletterCaptureBlock
            source="homepage"
            sourceDetail={slug}
            heading="Want the next issue in your inbox?"
            testId="newsletter-issue-capture"
          />
        </section>
      </div>
    </div>
  );
}
