/**
 * POST /api/internal/newsletter-broadcast-send
 *
 * Crash-resumable Resend broadcast sender for teddykim.com.
 *
 * Security & operational invariants:
 * - Requires `Authorization: Bearer <INTERNAL_CRON_SECRET>` via `requireCronSecret()`.
 * - Quota pre-check enforces `dailyLimit - todayCount - TRANSACTIONAL_RESERVE >= recipients`.
 * - Atomic status guard (`draft`/`sending` -> `sending`) before the send loop.
 * - Anti-join against `newsletter_send_log` skips already-logged recipients on resume.
 * - `23505` unique conflict on `newsletter_send_log` is treated as an idempotent
 *   duplicate without double-incrementing daily send stats.
 * - Any non-`23505` insert error fails fast with 500, leaving the broadcast in
 *   `'sending'` so re-invocation resumes cleanly.
 * - Injects CAN-SPAM footer and RFC 8058 `List-Unsubscribe` headers per recipient.
 */

import * as Sentry from "@sentry/nextjs";
import { NextRequest, NextResponse } from "next/server";
import { Resend } from "resend";
import { getResendDailySendLimit } from "@/lib/env";
import { requireCronSecret } from "@/lib/internal/cron-auth";
import {
  appendBroadcastTextFooter,
  buildListUnsubscribeHeaders,
  buildUnsubscribeUrl,
  getOptionalResendConfig,
  injectBroadcastHtmlFooter,
} from "@/lib/newsletter/email-templates";
import {
  getTodaySendCount,
  incrementDailySendCount,
} from "@/lib/newsletter/send-stats";
import { getPublicOrigin } from "@/lib/request-origin";
import { createSupabaseService } from "@/lib/supabase/service";

export const runtime = "nodejs";

const TRANSACTIONAL_RESERVE = 50;
const UNIQUE_VIOLATION = "23505";

interface BroadcastRow {
  id: string;
  slug: string | null;
  is_public: boolean;
  subject: string;
  preview_text: string | null;
  html_body: string | null;
  text_body: string | null;
  status: "draft" | "sending" | "sent" | "failed";
}

interface ConfirmedSubscriber {
  id: string;
  email: string;
  unsubscribe_token: string;
}

export async function POST(request: NextRequest): Promise<Response> {
  const deny = requireCronSecret(request);
  if (deny) return deny;

  let body: Record<string, unknown>;
  try {
    const raw: unknown = await request.json();
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return NextResponse.json(
        { error: "Invalid JSON body" },
        { status: 400 }
      );
    }
    body = raw as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const rawBroadcastId = body.broadcast_id;
  const broadcastId =
    typeof rawBroadcastId === "string" ? rawBroadcastId.trim() : "";
  if (!broadcastId) {
    return NextResponse.json(
      { error: "broadcast_id is required" },
      { status: 400 }
    );
  }

  const dryRun = body.dry_run === true;
  const supabase = createSupabaseService();

  // Look up target broadcast.
  const { data: broadcastData, error: broadcastError } = await supabase
    .from("newsletter_broadcasts")
    .select(
      "id, slug, is_public, subject, preview_text, html_body, text_body, status"
    )
    .eq("id", broadcastId)
    .maybeSingle();

  if (broadcastError !== null) {
    Sentry.captureMessage("newsletter_broadcasts lookup failed", {
      level: "error",
      tags: { route: "api/internal/newsletter-broadcast-send", stage: "lookup" },
      extra: { pgCode: broadcastError.code },
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }

  const broadcast = broadcastData as BroadcastRow | null;
  if (broadcast === null) {
    return NextResponse.json(
      { error: "broadcast_id not found" },
      { status: 404 }
    );
  }

  if (broadcast.status !== "draft" && broadcast.status !== "sending") {
    return NextResponse.json(
      {
        error: `broadcast status ${broadcast.status} not resumable`,
        broadcast_status: broadcast.status,
      },
      { status: 409 }
    );
  }

  if (!broadcast.html_body || !broadcast.text_body) {
    return NextResponse.json(
      {
        error: "broadcast missing html_body and/or text_body — cannot send",
        broadcast_status: broadcast.status,
      },
      { status: 409 }
    );
  }

  // Query confirmed subscribers and already-logged recipients (anti-join).
  const { data: confirmedRows, error: confirmedError } = await supabase
    .from("newsletter_subscribers")
    .select("id, email, unsubscribe_token")
    .eq("status", "confirmed");

  if (confirmedError !== null) {
    Sentry.captureMessage("newsletter_subscribers confirmed lookup failed", {
      level: "error",
      tags: {
        route: "api/internal/newsletter-broadcast-send",
        stage: "confirmed_lookup",
      },
      extra: { pgCode: confirmedError.code },
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }

  const { data: loggedRows, error: sendLogError } = await supabase
    .from("newsletter_send_log")
    .select("subscriber_id")
    .eq("broadcast_id", broadcastId);

  if (sendLogError !== null) {
    Sentry.captureMessage("newsletter_send_log lookup failed", {
      level: "error",
      tags: {
        route: "api/internal/newsletter-broadcast-send",
        stage: "send_log_lookup",
      },
      extra: { pgCode: sendLogError.code, dryRun },
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }

  const allConfirmed = (confirmedRows ?? []) as ConfirmedSubscriber[];
  const alreadySentIds = new Set(
    ((loggedRows ?? []) as Array<{ subscriber_id: string }>).map(
      (row) => row.subscriber_id
    )
  );
  const recipients = allConfirmed.filter((row) => !alreadySentIds.has(row.id));

  let todayCount: number;
  try {
    todayCount = await getTodaySendCount(supabase);
  } catch (err) {
    Sentry.captureException(err, {
      tags: {
        route: "api/internal/newsletter-broadcast-send",
        stage: "quota_read",
      },
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }

  const dailyLimit = getResendDailySendLimit();
  const headroom = dailyLimit - todayCount - TRANSACTIONAL_RESERVE;

  // Dry-run mode: zero sends, zero DB writes.
  if (dryRun) {
    return NextResponse.json({
      dry_run: true,
      broadcast_id: broadcastId,
      broadcast_status: broadcast.status,
      total_confirmed: allConfirmed.length,
      already_logged: alreadySentIds.size,
      eligible_count: recipients.length,
      quota_headroom: headroom,
      sent: 0,
    });
  }

  // Quota abort: fail closed before mutating broadcast status or sending.
  if (headroom < recipients.length) {
    return NextResponse.json({
      sent: 0,
      skipped: recipients.length,
      reason: "quota",
      quota_headroom: headroom,
      recipient_count: recipients.length,
    });
  }

  // Env-gate on RESEND_API_KEY: leave broadcast untouched so re-invocation works.
  const resendConfig = getOptionalResendConfig();
  if (!resendConfig) {
    return NextResponse.json({
      sent: 0,
      skipped: recipients.length,
      reason: "no_resend_key",
      dry_run: false,
      broadcast_status: broadcast.status,
    });
  }

  // Zero eligible recipients: mark broadcast sent cleanly, preserving any prior sends.
  if (recipients.length === 0) {
    const nowIso = new Date().toISOString();
    const { error: zeroUpdateError } = await supabase
      .from("newsletter_broadcasts")
      .update({
        status: "sent",
        sent_count: alreadySentIds.size,
        recipient_count: allConfirmed.length,
        sent_at: nowIso,
        updated_at: nowIso,
      })
      .eq("id", broadcastId)
      .in("status", ["draft", "sending"]);

    if (zeroUpdateError !== null) {
      Sentry.captureMessage("newsletter_broadcasts zero finalize failed", {
        level: "error",
        tags: {
          route: "api/internal/newsletter-broadcast-send",
          stage: "zero_finalize",
        },
        extra: { pgCode: zeroUpdateError.code, broadcastId },
      });
      return NextResponse.json(
        { error: "Internal server error" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      sent: 0,
      skipped: 0,
      dry_run: false,
      broadcast_status: "sent",
    });
  }

  // Atomic soft-lock before the send loop.
  const lockNowIso = new Date().toISOString();
  const { data: lockRows, error: lockError } = await supabase
    .from("newsletter_broadcasts")
    .update({
      status: "sending",
      recipient_count: allConfirmed.length,
      updated_at: lockNowIso,
    })
    .eq("id", broadcastId)
    .in("status", ["draft", "sending"])
    .select("id");

  if (lockError !== null) {
    Sentry.captureMessage("newsletter_broadcasts soft-lock failed", {
      level: "error",
      tags: {
        route: "api/internal/newsletter-broadcast-send",
        stage: "soft_lock",
      },
      extra: { pgCode: lockError.code, broadcastId },
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }

  if (!lockRows || lockRows.length === 0) {
    return NextResponse.json(
      {
        error: "broadcast is not in a resumable state",
        broadcast_status: broadcast.status,
      },
      { status: 409 }
    );
  }

  // Batch send loop.
  const origin = getPublicOrigin(request);
  const resend = new Resend(resendConfig.apiKey);

  let sentCount = 0;
  let skippedSend = 0;

  for (const recipient of recipients) {
    const unsubscribeUrl = buildUnsubscribeUrl(
      origin,
      recipient.unsubscribe_token
    );

    let emailId: string | null = null;
    try {
      const { data: emailData, error: sendError } = await resend.emails.send({
        from: resendConfig.from,
        to: recipient.email,
        subject: broadcast.subject,
        html: injectBroadcastHtmlFooter(broadcast.html_body, unsubscribeUrl),
        text: appendBroadcastTextFooter(broadcast.text_body, unsubscribeUrl),
        headers: buildListUnsubscribeHeaders(unsubscribeUrl),
      });

      if (sendError) {
        Sentry.captureMessage("newsletter-broadcast-send Resend error", {
          level: "error",
          tags: {
            route: "api/internal/newsletter-broadcast-send",
            stage: "resend",
          },
          extra: {
            resendErrorName: sendError.name,
            broadcastId,
          },
        });
        skippedSend += 1;
        continue;
      }

      emailId = emailData?.id ?? null;
    } catch (err) {
      Sentry.captureException(err, {
        tags: {
          route: "api/internal/newsletter-broadcast-send",
          stage: "resend",
        },
        extra: { broadcastId },
      });
      skippedSend += 1;
      continue;
    }

    const nowLogIso = new Date().toISOString();
    const { error: logError } = await supabase
      .from("newsletter_send_log")
      .insert({
        broadcast_id: broadcastId,
        subscriber_id: recipient.id,
        status: "sent",
        resend_email_id: emailId,
        sent_at: nowLogIso,
      });

    if (logError !== null) {
      if (logError.code === UNIQUE_VIOLATION) {
        // Idempotent duplicate: do not double-increment daily send count.
        continue;
      }

      // Non-23505 insert error: fail fast leaving broadcast in 'sending'.
      Sentry.captureMessage(
        "newsletter_send_log insert failed (non-23505) — batch aborted",
        {
          level: "error",
          tags: {
            route: "api/internal/newsletter-broadcast-send",
            stage: "send_log_insert",
          },
          extra: {
            pgCode: logError.code,
            broadcastId,
            sentBeforeAbort: sentCount,
            skippedBeforeAbort: skippedSend,
          },
        }
      );

      return NextResponse.json(
        {
          error: "log insert failed — batch aborted, safe to re-invoke",
          sent: sentCount,
          skipped: skippedSend,
          dry_run: false,
          broadcast_status: "sending",
        },
        { status: 500 }
      );
    }

    await incrementDailySendCount(supabase);
    sentCount += 1;
  }

  // Finalize broadcast status using cumulative sent count across resumes.
  const totalSent = alreadySentIds.size + sentCount;
  const finalStatus: "sent" | "failed" = totalSent > 0 ? "sent" : "failed";
  const nowFinalIso = new Date().toISOString();
  const { error: finalizeError } = await supabase
    .from("newsletter_broadcasts")
    .update({
      status: finalStatus,
      sent_count: totalSent,
      sent_at: nowFinalIso,
      updated_at: nowFinalIso,
    })
    .eq("id", broadcastId)
    .eq("status", "sending");

  if (finalizeError !== null) {
    Sentry.captureMessage("newsletter_broadcasts finalize failed", {
      level: "warning",
      tags: {
        route: "api/internal/newsletter-broadcast-send",
        stage: "finalize",
      },
      extra: { pgCode: finalizeError.code, broadcastId },
    });
    return NextResponse.json({
      sent: sentCount,
      skipped: skippedSend,
      dry_run: false,
      broadcast_status: "sending",
    });
  }

  return NextResponse.json({
    sent: sentCount,
    skipped: skippedSend,
    dry_run: false,
    broadcast_status: finalStatus,
  });
}
