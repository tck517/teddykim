import type { Metadata } from "next";
import Link from "next/link";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "About",
  description:
    "About Teddy Kim, the @teddykim YouTube channel produced with feature-x/video-studio, and why teddykim.com exists.",
};

export default function AboutPage() {
  return (
    <article className="mx-auto max-w-3xl px-4 py-16 sm:px-8">
      <p className="text-xs font-semibold uppercase tracking-wider text-[var(--primary)]">
        About
      </p>
      <h1 className="mt-2 text-4xl font-semibold leading-tight tracking-tight">
        About Teddy Kim &amp; teddykim.com
      </h1>
      <p className="mt-4 text-lg text-[var(--text-muted)]">
        A calm, static-first companion hub for the{" "}
        <a
          href="https://www.youtube.com/@teddykim"
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-[var(--primary)] hover:underline"
        >
          @teddykim
        </a>{" "}
        YouTube channel—built for engineers who prefer readable notes,
        reusable checklists, and durable links over social feeds.
      </p>

      <section aria-labelledby="about-channel" className="mt-12 space-y-4">
        <h2
          id="about-channel"
          className="text-2xl font-semibold tracking-tight"
        >
          The @teddykim channel
        </h2>
        <p className="text-[var(--text-muted)]">
          On YouTube, Teddy Kim publishes technical deep dives on software
          architecture, AI-assisted engineering workflows, and solo-operator
          production operations. Videos are produced with{" "}
          <span className="font-medium text-[var(--text)]">
            feature-x/video-studio
          </span>
          , keeping each episode focused, reproducible, and paired with written
          reference material.
        </p>
      </section>

      <section aria-labelledby="about-why" className="mt-10 space-y-4">
        <h2 id="about-why" className="text-2xl font-semibold tracking-tight">
          Why teddykim.com exists
        </h2>
        <p className="text-[var(--text-muted)]">
          Video is great for walkthroughs and context, but poor for copying
          checklists or revisiting architecture decisions six months later.
          teddykim.com exists as an owned-audience companion hub where every
          topic has a fast, searchable home without requiring an account or
          login.
        </p>
      </section>

      <section aria-labelledby="about-inside" className="mt-10 space-y-4">
        <h2
          id="about-inside"
          className="text-2xl font-semibold tracking-tight"
        >
          What you&apos;ll find here
        </h2>
        <ul className="list-disc space-y-2 pl-5 text-[var(--text-muted)]">
          <li>
            <Link
              href="/blog"
              className="font-medium text-[var(--text)] hover:text-[var(--primary)] hover:underline"
            >
              Companion notes (/blog)
            </Link>{" "}
            — repo-authored MDX articles paired with @teddykim videos.
          </li>
          <li>
            <Link
              href="/resources"
              className="font-medium text-[var(--text)] hover:text-[var(--primary)] hover:underline"
            >
              Confirm-to-download resources (/resources)
            </Link>{" "}
            — checklists and starter kits unlocked via single-use email links.
          </li>
          <li>
            <Link
              href="/newsletter"
              className="font-medium text-[var(--text)] hover:text-[var(--primary)] hover:underline"
            >
              Weekly newsletter archive (/newsletter)
            </Link>{" "}
            — permanent public editions sent with double opt-in and one-click
            unsubscribe.
          </li>
        </ul>
      </section>

      <section
        aria-labelledby="about-connect"
        className="mt-12 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-6"
      >
        <h2
          id="about-connect"
          className="text-xl font-semibold tracking-tight"
        >
          Follow along
        </h2>
        <p className="mt-2 text-sm text-[var(--text-muted)]">
          Watch new deep dives on YouTube or join the newsletter when Issue #1
          drops. Read how data is handled on the{" "}
          <Link
            href="/privacy"
            className="font-medium text-[var(--primary)] hover:underline"
          >
            privacy page
          </Link>
          .
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link
            href="/#newsletter"
            className="rounded-[var(--radius)] bg-[var(--primary)] px-5 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90"
          >
            Join the newsletter
          </Link>
          <a
            href="https://www.youtube.com/@teddykim"
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--bg)] px-5 py-2.5 text-sm font-medium text-[var(--text)] transition-colors hover:border-[var(--primary)] hover:text-[var(--primary)]"
          >
            YouTube (@teddykim) &rarr;
          </a>
        </div>
      </section>
    </article>
  );
}
