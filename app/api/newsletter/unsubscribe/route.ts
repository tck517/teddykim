import * as Sentry from "@sentry/nextjs";
import { NextRequest, NextResponse } from "next/server";
import { getPublicOrigin } from "@/lib/request-origin";
import { createSupabaseService } from "@/lib/supabase/service";

export const runtime = "nodejs";

interface UnsubscribeSubscriberRow {
  id: string;
  status: "pending" | "confirmed" | "unsubscribed" | "bounced" | "complained";
}

async function handleUnsubscribe(
  request: NextRequest,
  method: "GET" | "POST"
): Promise<NextResponse> {
  const origin = getPublicOrigin(request);
  const rawToken = request.nextUrl.searchParams.get("token")?.trim();

  if (!rawToken) {
    if (method === "POST") {
      return NextResponse.json(
        { error: "Missing unsubscribe token" },
        { status: 400 }
      );
    }
    return NextResponse.redirect(`${origin}/newsletter/invalid-link`, 302);
  }

  const supabase = createSupabaseService();
  const { data: row, error: lookupError } = await supabase
    .from("newsletter_subscribers")
    .select("id, status")
    .eq("unsubscribe_token", rawToken)
    .maybeSingle<UnsubscribeSubscriberRow>();

  if (lookupError) {
    Sentry.captureMessage("newsletter unsubscribe lookup failed", {
      level: "error",
      tags: { route: "newsletter/unsubscribe", stage: "lookup" },
      extra: { code: lookupError.code },
    });
    if (method === "POST") {
      return NextResponse.json(
        { error: "Unable to process request" },
        { status: 500 }
      );
    }
    return NextResponse.redirect(`${origin}/newsletter/invalid-link`, 302);
  }

  if (!row) {
    if (method === "POST") {
      return NextResponse.json(
        { error: "Invalid unsubscribe token" },
        { status: 404 }
      );
    }
    return NextResponse.redirect(`${origin}/newsletter/invalid-link`, 302);
  }

  // Never downgrade permanent suppression states (bounced / complained),
  // and keep repeated unsubscribes idempotent.
  if (row.status === "pending" || row.status === "confirmed") {
    const nowIso = new Date().toISOString();
    const { error: updateError } = await supabase
      .from("newsletter_subscribers")
      .update({
        status: "unsubscribed",
        unsubscribed_at: nowIso,
        confirmation_token_hash: null,
        confirmation_token_expiry: null,
        updated_at: nowIso,
      })
      .eq("id", row.id);

    if (updateError) {
      Sentry.captureMessage("newsletter unsubscribe update failed", {
        level: "error",
        tags: { route: "newsletter/unsubscribe", stage: "update" },
        extra: { code: updateError.code },
      });
      if (method === "POST") {
        return NextResponse.json(
          { error: "Unable to process request" },
          { status: 500 }
        );
      }
      return NextResponse.redirect(`${origin}/newsletter/invalid-link`, 302);
    }
  }

  if (method === "POST") {
    return NextResponse.json({ ok: true, status: "unsubscribed" });
  }
  return NextResponse.redirect(`${origin}/newsletter/unsubscribed`, 302);
}

export async function GET(request: NextRequest) {
  return handleUnsubscribe(request, "GET");
}

export async function POST(request: NextRequest) {
  return handleUnsubscribe(request, "POST");
}
