import * as Sentry from "@sentry/nextjs";

function detectEnvironment(): string {
  if (process.env.IS_PULL_REQUEST === "true") return "preview";
  if (process.env.NODE_ENV === "production") return "production";
  return process.env.NODE_ENV || "development";
}

const dsn = process.env.SENTRY_DSN;

if (dsn) {
  Sentry.init({
    dsn,
    environment: detectEnvironment(),
    // Errors only — no performance billing surprises.
    tracesSampleRate: 0,
    // Privacy posture: do NOT send PII (user IPs, cookies, auth headers).
    sendDefaultPii: false,
  });
}
