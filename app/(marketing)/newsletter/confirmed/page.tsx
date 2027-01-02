import type { Metadata } from "next";
import Link from "next/link";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "Subscription confirmed",
  description: "Your teddykim.com newsletter subscription is confirmed.",
  robots: { index: false, follow: false },
};

export default function NewsletterConfirmedPage() {
  return (
    <div className="bg-[var(--bg)] text-[var(--text)]">
      <section
        aria-label="Subscription confirmed"
        className="mx-auto max-w-xl px-4 py-20 text-center sm:px-8"
      >
        <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-8 sm:p-10">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#1E754B]">
            Confirmed
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight">
            You&rsquo;re subscribed
          </h1>
          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-[var(--text-muted)]">
            Thanks for confirming your email address. Weekly engineering notes
            and @teddykim video companion writeups will land in your inbox, and
            every email includes a one-click unsubscribe link.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/blog"
              className="rounded-[var(--radius)] bg-[var(--primary)] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#4E5AC0]"
            >
              Read the blog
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
