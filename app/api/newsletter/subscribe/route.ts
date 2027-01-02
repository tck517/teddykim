import * as Sentry from "@sentry/nextjs";
import { NextRequest, NextResponse } from "next/server";
import { Resend } from "resend";
import { parseAttribution } from "@/lib/newsletter/attribution";
import {
  NEWSLETTER_CONSENT_TEXT,
  SUBSCRIBE_CONFIRM_SUBJECT,
  buildConfirmUrl,
  buildListUnsubscribeHeaders,
  buildSubscribeConfirmHtml,
  buildSubscribeConfirmText,
  buildUnsubscribeUrl,
  getOptionalResendConfig,
} from "@/lib/newsletter/email-templates";
import { generateToken, sha256Hex } from "@/lib/newsletter/tokens";
import { getPublicOrigin } from "@/lib/request-origin";
import { createSupabaseService } from "@/lib/supabase/service";

export const runtime = "nodejs";

const RATE_LIMIT_MAX_ATTEMPTS = 10;
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000; // 1 hour
const CONFIRM_EXPIRY_MS = 24 * 60 * 60 * 1000; // 24 hours
const RESEND_COOLDOWN_MS = 24 * 60 * 60 * 1000; // 24 hours
const MAX_EMAIL_LENGTH = 254;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UNIQUE_VIOLATION = "23505";
const MAX_USER_AGENT_LENGTH = 512;
const SILENT_OK = { message: "Confirmation email sent" };

interface SubscriberRow {
  id: string;
  status: "pending" | "confirmed" | "unsubscribed" | "bounced" | "complained";
  confirmation_token_hash: string | null;
  confirmation_token_expiry: string | null;
  last_confirmation_sent_at: string | null;
  unsubscribe_token: string;
}

function extractClientIp(request: NextRequest): string | null {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = (forwarded.split(",")[0] ?? "").trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  return realIp || null;
}

async function sendConfirmationEmail({
  to,
  origin,
  rawConfirmToken,
  unsubscribeToken,
}: {
  to: string;
  origin: string;
  rawConfirmToken: string;
  unsubscribeToken: string;
}): Promise<boolean> {
  const resendConfig = getOptionalResendConfig();
  if (!resendConfig) {
    console.warn(
      "[newsletter/subscribe] RESEND_API_KEY unset; skipping confirmation email"
    );
    return true;
  }

  const confirmUrl = buildConfirmUrl(origin, rawConfirmToken);
  const unsubscribeUrl = buildUnsubscribeUrl(origin, unsubscribeToken);

  try {
    const resend = new Resend(resendConfig.apiKey);
    const { error } = await resend.emails.send({
      from: resendConfig.from,
      to,
      subject: SUBSCRIBE_CONFIRM_SUBJECT,
      html: buildSubscribeConfirmHtml({ confirmUrl }),
      text: buildSubscribeConfirmText({ confirmUrl }),
      headers: buildListUnsubscribeHeaders(unsubscribeUrl),
    });

    if (error) {
      Sentry.captureMessage("newsletter confirmation email send failed", {
        level: "error",
        tags: { route: "newsletter/subscribe", stage: "resend" },
        extra: { errorName: error.name },
      });
      return false;
    }
    return true;
  } catch (err) {
    Sentry.captureException(err, {
      tags: { route: "newsletter/subscribe", stage: "resend" },
    });
    return false;
  }
}

async function rollbackLastConfirmationSentAt({
  supabase,
  tokenHash,
  previousValue,
}: {
  supabase: ReturnType<typeof createSupabaseService>;
  tokenHash: string;
  previousValue: string | null;
}): Promise<void> {
  const { error: rollbackError } = await supabase
    .from("newsletter_subscribers")
    .update({
      last_confirmation_sent_at: previousValue,
      updated_at: new Date().toISOString(),
    })
    .eq("confirmation_token_hash", tokenHash);

  if (rollbackError) {
    Sentry.captureMessage("newsletter confirmation cooldown rollback failed", {
      level: "error",
      tags: { route: "newsletter/subscribe", stage: "cooldown_rollback" },
      extra: { code: rollbackError.code },
    });
  }
}

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    const raw: unknown = await request.json();
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return NextResponse.json(
        { error: "Invalid request body" },
        { status: 400 }
      );
    }
    body = raw as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload" },
      { status: 400 }
    );
  }

  // Honeypot: silently succeed with zero DB or email calls.
  if (typeof body.website === "string" && body.website.trim().length > 0) {
    return NextResponse.json(SILENT_OK);
  }

  if (typeof body.email !== "string") {
    return NextResponse.json(
      { error: "Valid email address required" },
      { status: 400 }
    );
  }

  const email = body.email.trim().toLowerCase();
  if (!email || email.length > MAX_EMAIL_LENGTH || !EMAIL_RE.test(email)) {
    return NextResponse.json(
      { error: "Valid email address required" },
      { status: 400 }
    );
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const rawIp = extractClientIp(request);
  const ipHash = rawIp ? sha256Hex(rawIp) : null;
  const userAgent =
    request.headers.get("user-agent")?.trim().slice(0, MAX_USER_AGENT_LENGTH) ||
    null;
  const supabase = createSupabaseService();

  // Per-IP sliding-window rate limit (SHA-256 IP hash only).
  if (ipHash) {
    const windowCutoff = new Date(nowMs - RATE_LIMIT_WINDOW_MS).toISOString();
    const { count, error: countError } = await supabase
      .from("newsletter_rate_limit")
      .select("id", { count: "exact", head: true })
      .eq("ip_hash", ipHash)
      .gte("window_start", windowCutoff);

    if (countError) {
      Sentry.captureMessage("newsletter rate limit query failed", {
        level: "error",
        tags: { route: "newsletter/subscribe", stage: "rate_limit_count" },
        extra: { code: countError.code },
      });
      return NextResponse.json(
        { error: "Unable to process request" },
        { status: 500 }
      );
    }

    if ((count ?? 0) >= RATE_LIMIT_MAX_ATTEMPTS) {
      return NextResponse.json(
        { error: "Too many requests. Please try again later." },
        { status: 429, headers: { "Retry-After": "3600" } }
      );
    }

    const { error: limitInsertError } = await supabase
      .from("newsletter_rate_limit")
      .insert({ ip_hash: ipHash, window_start: nowIso });

    if (limitInsertError) {
      Sentry.captureMessage("newsletter rate limit insert failed", {
        level: "error",
        tags: { route: "newsletter/subscribe", stage: "rate_limit_insert" },
        extra: { code: limitInsertError.code },
      });
      return NextResponse.json(
        { error: "Unable to process request" },
        { status: 500 }
      );
    }
  }

  const attribution = parseAttribution(body, "homepage");
  const origin = getPublicOrigin(request);

  const { data: existing, error: lookupError } = await supabase
    .from("newsletter_subscribers")
    .select(
      "id, status, confirmation_token_hash, confirmation_token_expiry, last_confirmation_sent_at, unsubscribe_token"
    )
    .eq("email", email)
    .maybeSingle<SubscriberRow>();

  if (lookupError) {
    Sentry.captureMessage("newsletter subscriber lookup failed", {
      level: "error",
      tags: { route: "newsletter/subscribe", stage: "lookup" },
      extra: { code: lookupError.code },
    });
    return NextResponse.json(
      { error: "Unable to process request" },
      { status: 500 }
    );
  }

  if (existing?.status === "confirmed") {
    return NextResponse.json(
      { error: "Email already subscribed" },
      { status: 409 }
    );
  }

  // Never leak suppression state or re-send to bounced/complained addresses.
  if (existing?.status === "bounced" || existing?.status === "complained") {
    return NextResponse.json(SILENT_OK);
  }

  if (existing?.status === "pending") {
    const lastSentMs = existing.last_confirmation_sent_at
      ? new Date(existing.last_confirmation_sent_at).getTime()
      : NaN;
    if (Number.isFinite(lastSentMs) && nowMs - lastSentMs < RESEND_COOLDOWN_MS) {
      return NextResponse.json(SILENT_OK);
    }

    const rawConfirmToken = generateToken();
    const tokenHash = sha256Hex(rawConfirmToken);
    const expiryIso = new Date(nowMs + CONFIRM_EXPIRY_MS).toISOString();

    let updateQuery = supabase
      .from("newsletter_subscribers")
      .update({
        confirmation_token_hash: tokenHash,
        confirmation_token_expiry: expiryIso,
        last_confirmation_sent_at: nowIso,
        updated_at: nowIso,
      })
      .eq("id", existing.id)
      .eq("status", "pending");

    updateQuery =
      existing.last_confirmation_sent_at === null
        ? updateQuery.is("last_confirmation_sent_at", null)
        : updateQuery.eq(
            "last_confirmation_sent_at",
            existing.last_confirmation_sent_at
          );

    const { data: updatedRows, error: updateError } =
      await updateQuery.select("id");

    if (updateError) {
      Sentry.captureMessage("newsletter pending resend update failed", {
        level: "error",
        tags: { route: "newsletter/subscribe", stage: "pending_update" },
        extra: { code: updateError.code },
      });
      return NextResponse.json(
        { error: "Unable to process request" },
        { status: 500 }
      );
    }

    if (!updatedRows || updatedRows.length === 0) {
      return NextResponse.json(SILENT_OK);
    }

    const sent = await sendConfirmationEmail({
      to: email,
      origin,
      rawConfirmToken,
      unsubscribeToken: existing.unsubscribe_token,
    });
    if (!sent) {
      await rollbackLastConfirmationSentAt({
        supabase,
        tokenHash,
        previousValue: existing.last_confirmation_sent_at,
      });
    }
    return NextResponse.json(SILENT_OK);
  }

  if (existing?.status === "unsubscribed") {
    const rawConfirmToken = generateToken();
    const tokenHash = sha256Hex(rawConfirmToken);
    const expiryIso = new Date(nowMs + CONFIRM_EXPIRY_MS).toISOString();

    // Preserve first-touch attribution fields (source, source_detail, utm_*).
    const { data: reoptRows, error: reoptError } = await supabase
      .from("newsletter_subscribers")
      .update({
        status: "pending",
        confirmation_token_hash: tokenHash,
        confirmation_token_expiry: expiryIso,
        last_confirmation_sent_at: nowIso,
        consent_text: NEWSLETTER_CONSENT_TEXT,
        consented_at: nowIso,
        ip_address: ipHash,
        user_agent: userAgent,
        unsubscribed_at: null,
        updated_at: nowIso,
      })
      .eq("id", existing.id)
      .eq("status", "unsubscribed")
      .select("id");

    if (reoptError) {
      Sentry.captureMessage("newsletter re-opt-in update failed", {
        level: "error",
        tags: { route: "newsletter/subscribe", stage: "reopt_update" },
        extra: { code: reoptError.code },
      });
      return NextResponse.json(
        { error: "Unable to process request" },
        { status: 500 }
      );
    }

    if (!reoptRows || reoptRows.length === 0) {
      return NextResponse.json(SILENT_OK);
    }

    const sent = await sendConfirmationEmail({
      to: email,
      origin,
      rawConfirmToken,
      unsubscribeToken: existing.unsubscribe_token,
    });
    if (!sent) {
      await rollbackLastConfirmationSentAt({
        supabase,
        tokenHash,
        previousValue: null,
      });
    }
    return NextResponse.json(SILENT_OK);
  }

  // New subscriber.
  const rawConfirmToken = generateToken();
  const tokenHash = sha256Hex(rawConfirmToken);
  const expiryIso = new Date(nowMs + CONFIRM_EXPIRY_MS).toISOString();

  const { data: inserted, error: insertError } = await supabase
    .from("newsletter_subscribers")
    .insert({
      email,
      status: "pending",
      confirmation_token_hash: tokenHash,
      confirmation_token_expiry: expiryIso,
      last_confirmation_sent_at: nowIso,
      source: attribution.source,
      source_detail: attribution.source_detail,
      utm_source: attribution.utm_source,
      utm_medium: attribution.utm_medium,
      utm_campaign: attribution.utm_campaign,
      ip_address: ipHash,
      user_agent: userAgent,
      consent_text: NEWSLETTER_CONSENT_TEXT,
      consented_at: nowIso,
      updated_at: nowIso,
    })
    .select("unsubscribe_token")
    .single<{ unsubscribe_token: string }>();

  if (insertError) {
    if (insertError.code === UNIQUE_VIOLATION) {
      return NextResponse.json(SILENT_OK);
    }
    Sentry.captureMessage("newsletter subscriber insert failed", {
      level: "error",
      tags: { route: "newsletter/subscribe", stage: "insert" },
      extra: { code: insertError.code },
    });
    return NextResponse.json(
      { error: "Unable to process request" },
      { status: 500 }
    );
  }

  const sent = await sendConfirmationEmail({
    to: email,
    origin,
    rawConfirmToken,
    unsubscribeToken: inserted.unsubscribe_token,
  });
  if (!sent) {
    await rollbackLastConfirmationSentAt({
      supabase,
      tokenHash,
      previousValue: null,
    });
  }

  return NextResponse.json(SILENT_OK);
}
