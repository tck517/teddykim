import * as Sentry from "@sentry/nextjs";
import { createTransport } from "@sentry/core";

function detectEnvironment(): string {
  // Render sets IS_PULL_REQUEST=true for PR preview deploys
  if (process.env.IS_PULL_REQUEST === "true") return "preview";
  if (process.env.NODE_ENV === "production") return "production";
  return process.env.NODE_ENV || "development";
}

const dsn = process.env.SENTRY_DSN;
const environment = detectEnvironment();

if (dsn) {
  Sentry.init({
    dsn,
    environment,
    // Errors only — no performance billing surprises.
    tracesSampleRate: 0,
    // Privacy posture: do NOT send PII (user IPs, cookies, auth headers).
    sendDefaultPii: false,
  });
} else {
  // Preserve starter self-receiver fallback when SENTRY_DSN is unset and a base URL exists.
  const baseUrl =
    process.env.RENDER_EXTERNAL_URL || process.env.APP_URL || "";
  if (baseUrl) {
    const normalizedBaseUrl = baseUrl.replace(/\/+$/, "");
    const host = normalizedBaseUrl.replace(/^https?:\/\//, "");
    const endpoint = `${normalizedBaseUrl}/api/error-events`;
    Sentry.init({
      dsn: `https://self@${host}/0`,
      environment,
      tracesSampleRate: 0,
      sendDefaultPii: false,
      transport: (options: Parameters<typeof createTransport>[0]) =>
        createTransport(options, async (request) => {
          try {
            const res = await fetch(endpoint, {
              method: "POST",
              body: request.body as string,
            });
            return { statusCode: res.status };
          } catch (e) {
            console.error("Self-transport failed:", e);
            return { statusCode: 500 };
          }
        }),
    });
  }
}
