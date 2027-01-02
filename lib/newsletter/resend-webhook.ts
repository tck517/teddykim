/**
 * Resend Svix webhook verification and idempotent event processing.
 *
 * Handles delivery, bounce, and complaint webhooks for teddykim.com:
 * - email.delivered  -> marks newsletter_send_log 'delivered' (from 'sent' only)
 * - email.bounced    -> marks newsletter_send_log 'bounced' (never downgrades
 *                       'complained'), CAS-increments newsletter_broadcasts
 *                       bounced_count once per transitioned row, emits zero-PII
 *                       Sentry warning on bounce spike (>= 5% with sent_count >= 10),
 *                       and suppresses matching newsletter_subscribers rows
 * - email.complained -> emits zero-PII Sentry warning (domains only), marks
 *                       newsletter_send_log 'complained', and suppresses
 *                       matching newsletter_subscribers rows
 * - other events     -> graceful no-op
 *
 * Security / privacy invariants:
 * - Zero PII in Sentry events, logs, or thrown errors.
 * - Never deletes subscriber rows (permanent suppression only).
 * - Never downgrades 'complained' to 'bounced' or 'delivered'.
 */

import * as Sentry from "@sentry/nextjs";
import {
  Resend,
  type EmailBouncedEvent,
  type EmailComplainedEvent,
  type WebhookEventPayload,
} from "resend";
import type { SupabaseClient } from "@supabase/supabase-js";

export interface SvixHeaders {
  id: string;
  timestamp: string;
  signature: string;
}

const BOUNCE_SPIKE_MIN_SENT = 10;
const BOUNCE_SPIKE_RATE_THRESHOLD = 0.05;
const BOUNCE_CAS_MAX_ATTEMPTS = 5;

/**
 * Verify a raw webhook payload using Resend's Svix signature verifier.
 * Throws when `secret` is empty or signature verification fails.
 */
export function verifyResendWebhookPayload(
  rawBody: string,
  headers: SvixHeaders,
  secret: string
): WebhookEventPayload {
  const webhookSecret = secret.trim();
  if (!webhookSecret) {
    throw new Error("Resend webhook secret is not configured");
  }

  // Resend constructor requires a non-empty API key even for local Svix verification.
  const resend = new Resend(
    process.env.RESEND_API_KEY?.trim() || "re_webhook_verify_only"
  );
  return resend.webhooks.verify({
    payload: rawBody,
    headers,
    webhookSecret,
  });
}

/**
 * Extract lowercased, trimmed, deduplicated email addresses from a Resend `to`
 * array (supports `"Name <user@example.com>"` and bare addresses).
 */
export function extractNormalizedEmails(
  to: readonly string[] | undefined
): string[] {
  if (!to || to.length === 0) {
    return [];
  }

  const emails = new Set<string>();
  for (const rawEntry of to) {
    const trimmed = rawEntry.trim();
    if (!trimmed) continue;

    const angleMatch = /<([^<>]+)>/.exec(trimmed);
    const extracted = (angleMatch ? angleMatch[1] : trimmed)
      .trim()
      .toLowerCase();
    if (extracted) {
      emails.add(extracted);
    }
  }

  return Array.from(emails);
}

/**
 * Extract only the lowercased domain from an address (or `"unknown"`) so zero
 * PII ever enters Sentry events or logs.
 */
export function extractDomain(address: string | undefined): string {
  if (!address) {
    return "unknown";
  }

  const angleMatch = /<([^<>]+)>/.exec(address);
  const candidate = (angleMatch ? angleMatch[1] : address)
    .trim()
    .toLowerCase();
  const atIndex = candidate.lastIndexOf("@");
  if (atIndex === -1) {
    return "unknown";
  }

  const domain = candidate.slice(atIndex + 1).trim();
  return domain || "unknown";
}

/**
 * Process a verified Resend webhook event idempotently against Supabase.
 */
export async function processResendWebhookEvent(
  supabase: SupabaseClient,
  event: WebhookEventPayload,
  svixId: string
): Promise<void> {
  const nowIso = new Date().toISOString();

  switch (event.type) {
    case "email.delivered":
      await handleEmailDelivered(supabase, event.data.email_id, nowIso);
      return;

    case "email.bounced":
      await handleEmailBounced(supabase, event, svixId, nowIso);
      return;

    case "email.complained":
      await handleEmailComplained(supabase, event, svixId, nowIso);
      return;

    default:
      return;
  }
}

async function handleEmailDelivered(
  supabase: SupabaseClient,
  emailId: string,
  nowIso: string
): Promise<void> {
  const { error } = await supabase
    .from("newsletter_send_log")
    .update({
      status: "delivered",
      delivered_at: nowIso,
      updated_at: nowIso,
    })
    .eq("resend_email_id", emailId)
    .eq("status", "sent");

  if (error !== null) {
    throw new Error(
      `newsletter_send_log delivered update failed: ${error.message}`
    );
  }
}

async function handleEmailBounced(
  supabase: SupabaseClient,
  event: EmailBouncedEvent,
  svixId: string,
  nowIso: string
): Promise<void> {
  const emailId = event.data.email_id;

  const { data: updatedSendLogs, error: sendLogError } = await supabase
    .from("newsletter_send_log")
    .update({
      status: "bounced",
      bounced_at: nowIso,
      updated_at: nowIso,
    })
    .eq("resend_email_id", emailId)
    .neq("status", "bounced")
    .neq("status", "complained")
    .select("id, broadcast_id");

  if (sendLogError !== null) {
    throw new Error(
      `newsletter_send_log bounced update failed: ${sendLogError.message}`
    );
  }

  const transitionedRow = (
    updatedSendLogs as Array<{ id: string; broadcast_id: string }> | null
  )?.[0];
  if (transitionedRow) {
    await incrementBroadcastBouncedCount(
      supabase,
      transitionedRow.broadcast_id,
      event.data.bounce?.type ?? "unknown",
      svixId,
      nowIso
    );
  }

  const recipientEmails = extractNormalizedEmails(event.data.to);
  for (const emailLower of recipientEmails) {
    const { error: subscriberError } = await supabase
      .from("newsletter_subscribers")
      .update({
        status: "bounced",
        bounced_at: nowIso,
        updated_at: nowIso,
      })
      .eq("email", emailLower)
      .neq("status", "bounced")
      .neq("status", "complained");

    if (subscriberError !== null) {
      throw new Error(
        `newsletter_subscribers bounced update failed: ${subscriberError.message}`
      );
    }
  }
}

async function incrementBroadcastBouncedCount(
  supabase: SupabaseClient,
  broadcastId: string,
  bounceType: string,
  svixId: string,
  nowIso: string
): Promise<void> {
  for (let attempt = 0; attempt < BOUNCE_CAS_MAX_ATTEMPTS; attempt += 1) {
    const { data: broadcastData, error: broadcastReadError } = await supabase
      .from("newsletter_broadcasts")
      .select("bounced_count, sent_count")
      .eq("id", broadcastId)
      .maybeSingle();

    if (broadcastReadError !== null) {
      throw new Error(
        `newsletter_broadcasts read failed: ${broadcastReadError.message}`
      );
    }

    if (broadcastData === null) {
      return;
    }

    const broadcast = broadcastData as {
      bounced_count: number;
      sent_count: number;
    };
    const newBouncedCount = broadcast.bounced_count + 1;

    const { data: updatedRows, error: broadcastUpdateError } = await supabase
      .from("newsletter_broadcasts")
      .update({
        bounced_count: newBouncedCount,
        updated_at: nowIso,
      })
      .eq("id", broadcastId)
      .eq("bounced_count", broadcast.bounced_count)
      .select("bounced_count");

    if (broadcastUpdateError !== null) {
      throw new Error(
        `newsletter_broadcasts bounced_count update failed: ${broadcastUpdateError.message}`
      );
    }

    if ((updatedRows ?? []).length > 0) {
      if (
        broadcast.sent_count >= BOUNCE_SPIKE_MIN_SENT &&
        newBouncedCount / broadcast.sent_count >= BOUNCE_SPIKE_RATE_THRESHOLD
      ) {
        Sentry.captureMessage("resend_broadcast_bounce_spike", {
          level: "warning",
          extra: {
            broadcastId,
            bouncedCount: newBouncedCount,
            sentCount: broadcast.sent_count,
            bounceRate: newBouncedCount / broadcast.sent_count,
            bounceType,
            svixId,
          },
        });
      }
      return;
    }
  }

  throw new Error(
    `newsletter_broadcasts bounced_count CAS retry exhausted for broadcast ${broadcastId}`
  );
}

async function handleEmailComplained(
  supabase: SupabaseClient,
  event: EmailComplainedEvent,
  svixId: string,
  nowIso: string
): Promise<void> {
  const emailId = event.data.email_id;
  const recipientEmails = extractNormalizedEmails(event.data.to);

  Sentry.captureMessage("resend_email_complained", {
    level: "warning",
    extra: {
      emailId,
      svixId,
      fromDomain: extractDomain(event.data.from),
      recipientDomain: extractDomain(recipientEmails[0]),
      eventCreatedAt: event.created_at,
    },
  });

  const { error: sendLogError } = await supabase
    .from("newsletter_send_log")
    .update({
      status: "complained",
      complained_at: nowIso,
      updated_at: nowIso,
    })
    .eq("resend_email_id", emailId)
    .neq("status", "complained");

  if (sendLogError !== null) {
    throw new Error(
      `newsletter_send_log complained update failed: ${sendLogError.message}`
    );
  }

  for (const emailLower of recipientEmails) {
    const { error: subscriberError } = await supabase
      .from("newsletter_subscribers")
      .update({
        status: "complained",
        complained_at: nowIso,
        updated_at: nowIso,
      })
      .eq("email", emailLower)
      .neq("status", "complained");

    if (subscriberError !== null) {
      throw new Error(
        `newsletter_subscribers complained update failed: ${subscriberError.message}`
      );
    }
  }
}
