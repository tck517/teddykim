"use client";

import { useId, useState } from "react";
import type { ClientSource } from "@/lib/newsletter/attribution";
import { readStoredUtms } from "@/lib/newsletter/attribution-client";

export interface SubscribeFormProps {
  source: ClientSource;
  sourceDetail?: string;
  buttonLabel?: string;
  compact?: boolean;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function SubscribeForm({
  source,
  sourceDetail,
  buttonLabel = "Subscribe",
  compact = false,
}: SubscribeFormProps) {
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();
  const honeypotId = useId();

  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    const normalized = email.trim();
    if (!normalized || normalized.length > 254 || !EMAIL_RE.test(normalized)) {
      setError("Please enter a valid email address.");
      return;
    }

    setSubmitting(true);
    try {
      const utms = readStoredUtms();
      const response = await fetch("/api/newsletter/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: normalized,
          website,
          source,
          ...(sourceDetail ? { source_detail: sourceDetail } : {}),
          ...utms,
        }),
      });

      if (response.status === 409) {
        setError("You're already subscribed.");
        return;
      }

      if (response.status === 429) {
        setError("Too many signup attempts. Please try again later.");
        return;
      }

      if (response.status === 400) {
        setError("Please enter a valid email address.");
        return;
      }

      if (!response.ok) {
        setError("Something went wrong. Please try again.");
        return;
      }

      setSuccess("Check your inbox to confirm your subscription.");
      setEmail("");
    } catch {
      setError("Network error. Please check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className={compact ? "w-full text-left" : "mx-auto w-full max-w-md text-left"}
    >
      <div className="sr-only" aria-hidden="true">
        <label htmlFor={honeypotId}>Leave this field blank</label>
        <input
          id={honeypotId}
          name="website"
          type="text"
          value={website}
          onChange={(event) => setWebsite(event.target.value)}
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
        />
      </div>

      <label
        htmlFor={inputId}
        className="block text-sm font-medium text-[var(--text)]"
      >
        Email address
      </label>

      <div
        className={
          compact
            ? "mt-1.5 flex flex-col gap-2 sm:flex-row"
            : "mt-2 flex flex-col gap-2.5 sm:flex-row"
        }
      >
        <input
          id={inputId}
          name="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          disabled={submitting}
          onChange={(event) => {
            setEmail(event.target.value);
            if (error) setError(null);
          }}
          placeholder="you@example.com"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : hintId}
          className="min-w-0 flex-1 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)] disabled:cursor-not-allowed disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={submitting}
          className="shrink-0 rounded-[var(--radius)] bg-[var(--primary)] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#4E5AC0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? "Sending..." : buttonLabel}
        </button>
      </div>

      <p id={hintId} className="mt-2 text-xs text-[var(--text-muted)]">
        Double opt-in. Unsubscribe anytime with one click.
      </p>

      {error && (
        <p
          id={errorId}
          role="alert"
          className="mt-2 text-sm font-medium text-[var(--error)]"
        >
          {error}
        </p>
      )}

      {success && (
        <p
          role="status"
          aria-live="polite"
          className="mt-2 text-sm font-medium text-[#1E754B]"
        >
          {success}
        </p>
      )}
    </form>
  );
}
