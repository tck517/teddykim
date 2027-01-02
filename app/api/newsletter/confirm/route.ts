import * as Sentry from "@sentry/nextjs";
import { NextRequest, NextResponse } from "next/server";
import { Resend } from "resend";
import {
  WELCOME_EMAIL_SUBJECT,
  buildListUnsubscribeHeaders,
  buildUnsubscribeUrl,
  buildWelcomeEmailHtml,
  buildWelcomeEmailText,
  getOptionalResendConfig,
} from "@/lib/newsletter/email-templates";
import { sha256Hex } from "@/lib/newsletter/tokens";
import { getPublicOrigin } from "@/lib/request-origin";
import { createSupabaseService } from "@/lib/supabase/service";

export const runtime = "nodejs";

interface ConfirmSubscriberRow {
  id: string;
  email: string;
  status: string;
  confirmation_token_expiry: string | null;
  unsubscribe_token: string;
  welcome_sent_at: string | null;
}

export async function GET(request: NextRequest) {
  const rawToken = request.nextUrl.searchParams.get("token")?.trim();
  if (!rawToken) {
    return NextResponse.json(
      { error: "Missing confirmation token" },
      { status: 400 }
    );
  }

  const origin = getPublicOrigin(request);
  const invalidRedirect = () =>
    NextResponse.redirect(`${origin}/newsletter/invalid-link`, 302);
  const expiredRedirect = () =>
    NextResponse.redirect(`${origin}/newsletter/link-expired`, 302);

  const tokenHash = sha256Hex(rawToken);
  const supabase = createSupabaseService();

  const { data: row, error: lookupError } = await supabase
    .from("newsletter_subscribers")
    .select(
      "id, email, status, confirmation_token_expiry, unsubscribe_token, welcome_sent_at"
    )
    .eq("confirmation_token_hash", tokenHash)
    .maybeSingle<ConfirmSubscriberRow>();

  if (lookupError) {
    Sentry.captureMessage("newsletter confirm lookup failed", {
      level: "error",
      tags: { route: "newsletter/confirm", stage: "lookup" },
      extra: { code: lookupError.code },
    });
    return invalidRedirect();
  }

  if (!row || row.status !== "pending") {
    return invalidRedirect();
  }

  const expiryMs = row.confirmation_token_expiry
    ? new Date(row.confirmation_token_expiry).getTime()
    : NaN;
  if (!Number.isFinite(expiryMs) || expiryMs < Date.now()) {
    return expiredRedirect();
  }

  const nowIso = new Date().toISOString();
  const { data: updatedRows, error: updateError } = await supabase
    .from("newsletter_subscribers")
    .update({
      status: "confirmed",
      confirmed_at: nowIso,
      confirmation_token_hash: null,
      confirmation_token_expiry: null,
      updated_at: nowIso,
    })
    .eq("id", row.id)
    .eq("status", "pending")
    .select("id");

  if (updateError) {
    Sentry.captureMessage("newsletter confirm update failed", {
      level: "error",
      tags: { route: "newsletter/confirm", stage: "confirm_update" },
      extra: { code: updateError.code },
    });
    return invalidRedirect();
  }

  if (!updatedRows || updatedRows.length === 0) {
    return invalidRedirect();
  }

  // Send welcome email ONCE using an atomic claim on welcome_sent_at IS NULL.
  const resendConfig = getOptionalResendConfig();
  if (!resendConfig) {
    console.warn(
      "[newsletter/confirm] RESEND_API_KEY unset; skipping welcome email"
    );
  } else {
    const { data: claimedRows, error: claimError } = await supabase
      .from("newsletter_subscribers")
      .update({ welcome_sent_at: nowIso, updated_at: nowIso })
      .eq("id", row.id)
      .is("welcome_sent_at", null)
      .select("id");

    if (claimError) {
      Sentry.captureMessage("newsletter welcome claim failed", {
        level: "error",
        tags: { route: "newsletter/confirm", stage: "welcome_claim" },
        extra: { code: claimError.code },
      });
    } else if (claimedRows && claimedRows.length === 1) {
      const unsubscribeUrl = buildUnsubscribeUrl(origin, row.unsubscribe_token);
      let sendFailed = false;

      try {
        const resend = new Resend(resendConfig.apiKey);
        const { error: sendError } = await resend.emails.send({
          from: resendConfig.from,
          to: row.email,
          subject: WELCOME_EMAIL_SUBJECT,
          html: buildWelcomeEmailHtml({ siteUrl: origin, unsubscribeUrl }),
          text: buildWelcomeEmailText({ siteUrl: origin, unsubscribeUrl }),
          headers: buildListUnsubscribeHeaders(unsubscribeUrl),
        });

        if (sendError) {
          sendFailed = true;
          Sentry.captureMessage("newsletter welcome email send failed", {
            level: "error",
            tags: { route: "newsletter/confirm", stage: "welcome_resend" },
            extra: { errorName: sendError.name },
          });
        }
      } catch (err) {
        sendFailed = true;
        Sentry.captureException(err, {
          tags: { route: "newsletter/confirm", stage: "welcome_resend" },
        });
      }

      if (sendFailed) {
        // Best-effort clear so a retry can re-attempt sending the welcome email.
        const { error: resetError } = await supabase
          .from("newsletter_subscribers")
          .update({
            welcome_sent_at: null,
            updated_at: new Date().toISOString(),
          })
          .eq("id", row.id);

        if (resetError) {
          Sentry.captureMessage("newsletter welcome_sent_at reset failed", {
            level: "error",
            tags: { route: "newsletter/confirm", stage: "welcome_reset" },
            extra: { pgCode: resetError.code },
          });
        }
      }
    }
  }

  return NextResponse.redirect(`${origin}/newsletter/confirmed`, 302);
}
