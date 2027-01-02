import type { Metadata } from "next";
import Link from "next/link";
import { SubscribeForm } from "@/components/newsletter/SubscribeForm";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "Confirmation link expired",
  description:
    "This newsletter confirmation link has expired. Request a new confirmation link.",
  robots: { index: false, follow: false },
};

export default function NewsletterLinkExpiredPage() {
  return (
    <div className="bg-[var(--bg)] text-[var(--text)]">
      <section
        aria-label="Confirmation link expired"
        className="mx-auto max-w-xl px-4 py-20 text-center sm:px-8"
      >
        <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-8 sm:p-10">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#7A5900]">
            Link Expired
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight">
            That confirmation link expired
          </h1>
          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-[var(--text-muted)]">
            Confirmation links are valid for 24 hours. Enter your email below to
            request a fresh confirmation link.
          </p>

          <div className="mt-8">
            <SubscribeForm
              source="homepage"
              sourceDetail="link-expired"
              buttonLabel="Send a new link"
            />
          </div>

          <div className="mt-6 text-sm">
            <Link
              href="/"
              className="text-[var(--text-muted)] hover:text-[var(--text)] hover:underline"
            >
              Return home
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
