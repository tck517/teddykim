import type { Metadata } from "next";
import Link from "next/link";
import { NewsletterCaptureBlock } from "@/components/newsletter/NewsletterCaptureBlock";
import {
  formatArchiveDate,
  listPublicBroadcasts,
} from "@/lib/newsletter/archive";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: {
    absolute: "Newsletter Archive — teddykim.com",
  },
  description:
    "Public archive of past weekly engineering notes and @teddykim video companion newsletters.",
};

export default async function NewsletterArchivePage() {
  const issues = await listPublicBroadcasts();

  return (
    <div className="bg-[var(--bg)] text-[var(--text)]">
      <div className="mx-auto max-w-4xl px-4 py-16 sm:px-8">
        <header className="border-b border-[var(--border)] pb-10">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--primary)]">
            Newsletter Archive
          </p>
          <h1 className="mt-2 text-4xl font-semibold leading-tight tracking-tight">
            Past issues from @teddykim
          </h1>
          <p className="mt-4 max-w-2xl text-lg text-[var(--text-muted)]">
            Weekly engineering notes, YouTube companion writeups, and practical
            checklists sent to subscribers.
          </p>
        </header>

        {issues.length === 0 ? (
          <section
            aria-label="No issues published yet"
            className="mt-10 rounded-[var(--radius)] border border-dashed border-[var(--border)] bg-[var(--surface)] px-6 py-12 text-center"
          >
            <h2 className="text-lg font-semibold">
              First newsletter issues publishing soon
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-[var(--text-muted)]">
              Subscribe below to receive the next issue directly in your inbox.
            </p>
          </section>
        ) : (
          <section aria-label="Published issues" className="mt-10 space-y-6">
            {issues.map((issue) => {
              const formattedDate = formatArchiveDate(issue.sent_at);
              return (
                <article
                  key={issue.slug}
                  className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-6 transition-colors hover:border-[var(--primary)]/50 sm:p-7"
                >
                  {formattedDate && (
                    <time
                      dateTime={issue.sent_at ?? undefined}
                      className="text-xs text-[var(--text-muted)]"
                    >
                      {formattedDate}
                    </time>
                  )}

                  <h2 className="mt-2 text-2xl font-semibold leading-snug tracking-tight">
                    <Link
                      href={`/newsletter/${issue.slug}`}
                      className="text-[var(--text)] transition-colors hover:text-[var(--primary)]"
                    >
                      {issue.subject}
                    </Link>
                  </h2>

                  {issue.preview_text && (
                    <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
                      {issue.preview_text}
                    </p>
                  )}

                  <div className="mt-5">
                    <Link
                      href={`/newsletter/${issue.slug}`}
                      className="text-sm font-medium text-[var(--primary)] hover:underline"
                    >
                      Read issue &rarr;
                    </Link>
                  </div>
                </article>
              );
            })}
          </section>
        )}

        <section aria-label="Newsletter signup" className="mt-14">
          <NewsletterCaptureBlock
            source="homepage"
            sourceDetail="newsletter-archive"
            showArchiveLink={false}
            testId="newsletter-archive-capture"
          />
        </section>
      </div>
    </div>
  );
}
