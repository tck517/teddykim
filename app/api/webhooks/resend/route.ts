/**
 * POST /api/webhooks/resend
 *
 * Svix-signed Resend webhook receiver for delivery, bounce, and complaint
 * events.
 *
 * Security invariants:
 * - Reads raw body text BEFORE JSON parsing so Svix verifies exact bytes.
 * - Missing `svix-*` headers or missing `RESEND_WEBHOOK_SECRET` return `401`
 *   before any JSON parse or DB access.
 * - Failed Svix verification returns `401` before any DB access.
 * - Valid events (including replays, unknown `resend_email_id`, and unhandled
 *   event types) return `200 { ok: true }`.
 * - Zero PII in logs, Sentry events, or responses.
 */

import * as Sentry from "@sentry/nextjs";
import { NextResponse } from "next/server";
import type { WebhookEventPayload } from "resend";
import {
  processResendWebhookEvent,
  verifyResendWebhookPayload,
} from "@/lib/newsletter/resend-webhook";
import { createSupabaseService } from "@/lib/supabase/service";

export const runtime = "nodejs";

export async function POST(request: Request): Promise<Response> {
  const rawBody = await request.text();

  const svixId = request.headers.get("svix-id")?.trim();
  const svixTimestamp = request.headers.get("svix-timestamp")?.trim();
  const svixSignature = request.headers.get("svix-signature")?.trim();
  const webhookSecret = process.env.RESEND_WEBHOOK_SECRET?.trim();

  if (!svixId || !svixTimestamp || !svixSignature || !webhookSecret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let event: WebhookEventPayload;
  try {
    event = verifyResendWebhookPayload(
      rawBody,
      {
        id: svixId,
        timestamp: svixTimestamp,
        signature: svixSignature,
      },
      webhookSecret
    );
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await processResendWebhookEvent(createSupabaseService(), event, svixId);
  } catch (err) {
    Sentry.captureMessage("resend webhook processing failed", {
      level: "error",
      tags: { route: "api/webhooks/resend" },
      extra: {
        svixId,
        eventType: event.type,
        errorName: err instanceof Error ? err.name : "UnknownError",
      },
    });
    return NextResponse.json(
      { error: "Webhook processing failed" },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true }, { status: 200 });
}
