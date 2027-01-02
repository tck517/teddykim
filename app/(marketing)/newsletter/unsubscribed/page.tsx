import type { Metadata } from "next";
import Link from "next/link";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "Unsubscribed",
  description: "You have been unsubscribed from the teddykim.com newsletter.",
  robots: { index: false, follow: false },
};

export default function NewsletterUnsubscribedPage() {
  return (
    <div className="bg-[var(--bg)] text-[var(--text)]">
      <section
        aria-label="Unsubscribed"
        className="mx-auto max-w-xl px-4 py-20 text-center sm:px-8"
      >
        <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-8 sm:p-10">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Unsubscribed
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight">
            You&rsquo;ve been unsubscribed
          </h1>
          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-[var(--text-muted)]">
            You will no longer receive newsletter emails from teddykim.com. If
            this was a mistake, you can always rejoin from the homepage.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/"
              className="rounded-[var(--radius)] bg-[var(--primary)] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#4E5AC0]"
            >
              Return home
            </Link>
            <Link
              href="/newsletter"
              className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--bg)] px-5 py-2.5 text-sm font-medium text-[var(--text)] transition-colors hover:border-[var(--primary)] hover:text-[var(--primary)]"
            >
              Browse issue archive
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
