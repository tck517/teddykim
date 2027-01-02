import Link from "next/link";
import type { ClientSource } from "@/lib/newsletter/attribution";
import { SubscribeForm } from "./SubscribeForm";

export interface NewsletterCaptureBlockProps {
  source: ClientSource;
  sourceDetail?: string;
  heading?: string;
  description?: string;
  buttonLabel?: string;
  compact?: boolean;
  showArchiveLink?: boolean;
  testId?: string;
}

export function NewsletterCaptureBlock({
  source,
  sourceDetail,
  heading = "Get the next companion note in your inbox",
  description = "Double opt-in, sent once a week when a new @teddykim video or deep dive drops. One-click unsubscribe on every email.",
  buttonLabel = "Subscribe",
  compact = false,
  showArchiveLink = true,
  testId,
}: NewsletterCaptureBlockProps) {
  return (
    <div
      data-testid={testId}
      className="mx-auto max-w-xl rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-6 text-center sm:p-8"
    >
      <h2 className="text-2xl font-semibold tracking-tight text-[var(--text)]">
        {heading}
      </h2>
      <p className="mx-auto mt-2 max-w-lg text-sm text-[var(--text-muted)]">
        {description}
      </p>

      <div className="mt-6">
        <SubscribeForm
          source={source}
          sourceDetail={sourceDetail}
          buttonLabel={buttonLabel}
          compact={compact}
        />
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-center gap-4 text-sm">
        {showArchiveLink && (
          <Link
            href="/newsletter"
            className="font-medium text-[var(--primary)] hover:underline"
          >
            Visit newsletter archive &rarr;
          </Link>
        )}
        <Link
          href="/privacy"
          className="text-[var(--text-muted)] hover:text-[var(--text)] hover:underline"
        >
          Privacy &amp; consent details
        </Link>
      </div>
    </div>
  );
}
