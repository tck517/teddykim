import type { Metadata } from "next";
import Link from "next/link";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "Privacy",
  description:
    "Plain-language privacy policy for teddykim.com: cookie-free Plausible Analytics, double opt-in consent metadata, SHA-256 hashing, and one-click unsubscribe.",
};

export default function PrivacyPage() {
  return (
    <article className="mx-auto max-w-3xl px-4 py-16 sm:px-8">
      <p className="text-xs font-semibold uppercase tracking-wider text-[var(--primary)]">
        Privacy
      </p>
      <h1 className="mt-2 text-4xl font-semibold leading-tight tracking-tight">
        Privacy Policy
      </h1>
      <p className="mt-4 text-lg text-[var(--text-muted)]">
        A plain-language summary of what teddykim.com collects, why it exists,
        and what it deliberately refuses to track.
      </p>

      <section aria-labelledby="privacy-principles" className="mt-12 space-y-4">
        <h2
          id="privacy-principles"
          className="text-2xl font-semibold tracking-tight"
        >
          Short version
        </h2>
        <ul className="list-disc space-y-2 pl-5 text-[var(--text-muted)]">
          <li>No data selling or broker sharing.</li>
          <li>No third-party advertising networks or retargeting pixels.</li>
          <li>No cross-site tracking cookies and no cookie consent banners.</li>
          <li>No accounts or passwords required to read or download resources.</li>
        </ul>
      </section>

      <section aria-labelledby="privacy-analytics" className="mt-10 space-y-4">
        <h2
          id="privacy-analytics"
          className="text-2xl font-semibold tracking-tight"
        >
          Cookie-free analytics (Plausible)
        </h2>
        <p className="text-[var(--text-muted)]">
          Aggregate traffic and referral measurements use{" "}
          <span className="font-medium text-[var(--text)]">
            Plausible Analytics
          </span>
          , which operates without cookies, without local storage profiling, and
          without collecting personal identifiers across sites. It tells us
          which companion notes and resources are useful—nothing about you as an
          individual.
        </p>
      </section>

      <section aria-labelledby="privacy-email" className="mt-10 space-y-4">
        <h2
          id="privacy-email"
          className="text-2xl font-semibold tracking-tight"
        >
          Newsletter &amp; lead-magnet claims
        </h2>
        <p className="text-[var(--text-muted)]">
          When you subscribe to the newsletter or request a downloadable
          resource, teddykim.com uses{" "}
          <span className="font-medium text-[var(--text)]">double opt-in</span>{" "}
          verification. To prove consent and protect against abuse while
          minimizing stored personal data, we record:
        </p>
        <ul className="list-disc space-y-2 pl-5 text-[var(--text-muted)]">
          <li>Your email address and subscription or claim status.</li>
          <li>The consent text shown at signup and the confirmation timestamp.</li>
          <li>
            A{" "}
            <span className="font-medium text-[var(--text)]">
              SHA-256 hash
            </span>{" "}
            of the IP address and confirmation or download tokens. Raw IP
            addresses and raw tokens are never stored in the database.
          </li>
        </ul>
        <p className="text-[var(--text-muted)]">
          Download links issued after confirmation are single-use and point to
          private storage rather than public buckets.
        </p>
      </section>

      <section aria-labelledby="privacy-unsubscribe" className="mt-10 space-y-4">
        <h2
          id="privacy-unsubscribe"
          className="text-2xl font-semibold tracking-tight"
        >
          One-click unsubscribe
        </h2>
        <p className="text-[var(--text-muted)]">
          Every email sent from teddykim.com includes{" "}
          <span className="font-medium text-[var(--text)]">
            one-click unsubscribe
          </span>{" "}
          support via standard{" "}
          <code className="rounded bg-[var(--surface)] px-1.5 py-0.5 text-sm text-[var(--text)] border border-[var(--border)]">
            List-Unsubscribe
          </code>{" "}
          (RFC 8058) headers as well as a direct unsubscribe link in the email
          footer. Opting out takes effect immediately with no login required.
        </p>
      </section>

      <section aria-labelledby="privacy-errors" className="mt-10 space-y-4">
        <h2
          id="privacy-errors"
          className="text-2xl font-semibold tracking-tight"
        >
          Error monitoring (Sentry)
        </h2>
        <p className="text-[var(--text-muted)]">
          Application errors are monitored with Sentry so broken pages can be
          fixed quickly. Sentry is configured with{" "}
          <code className="rounded bg-[var(--surface)] px-1.5 py-0.5 text-sm text-[var(--text)] border border-[var(--border)]">
            sendDefaultPii: false
          </code>{" "}
          to avoid sending personal data such as IP addresses or cookies with
          error reports.
        </p>
      </section>

      <section
        aria-labelledby="privacy-links"
        className="mt-12 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-6"
      >
        <h2
          id="privacy-links"
          className="text-xl font-semibold tracking-tight"
        >
          Back to teddykim.com
        </h2>
        <div className="mt-4 flex flex-wrap gap-4 text-sm">
          <Link
            href="/"
            className="font-medium text-[var(--primary)] hover:underline"
          >
            Home
          </Link>
          <Link
            href="/about"
            className="font-medium text-[var(--primary)] hover:underline"
          >
            About
          </Link>
          <Link
            href="/#newsletter"
            className="font-medium text-[var(--primary)] hover:underline"
          >
            Newsletter
          </Link>
        </div>
      </section>
    </article>
  );
}
