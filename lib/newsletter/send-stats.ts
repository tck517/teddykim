/**
 * Daily Resend send-quota tracking helpers for teddykim.com.
 *
 * Uses `public.resend_daily_send_stats (send_date, send_count, updated_at)`
 * and the atomic `public.increment_resend_daily_send_stats(p_send_date)` RPC
 * defined in `supabase/migrations/20270102120003_resend_send_stats.sql`.
 *
 * Zero PII is read, written, or logged — only UTC dates and aggregate counts.
 */

import * as Sentry from "@sentry/nextjs";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Return the UTC calendar date formatted as `YYYY-MM-DD`. */
export function getTodayUtcDate(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/**
 * Read the send count for `sendDate` (defaults to today in UTC).
 * Returns `0` when no row exists yet. Throws on DB error so quota checks fail
 * closed instead of sending blindly.
 */
export async function getTodaySendCount(
  supabase: SupabaseClient,
  sendDate: string = getTodayUtcDate()
): Promise<number> {
  const { data, error } = await supabase
    .from("resend_daily_send_stats")
    .select("send_count")
    .eq("send_date", sendDate)
    .maybeSingle();

  if (error) {
    throw new Error(`resend_daily_send_stats read failed: ${error.message}`);
  }

  if (data === null) {
    return 0;
  }

  return (data as { send_count: number }).send_count;
}

/**
 * Atomically increment the daily send counter via
 * `increment_resend_daily_send_stats(p_send_date)`.
 *
 * Logs a zero-PII Sentry error on failure without throwing so a counter glitch
 * never aborts or invalidates a completed send loop.
 */
export async function incrementDailySendCount(
  supabase: SupabaseClient,
  sendDate: string = getTodayUtcDate()
): Promise<void> {
  const { error } = await supabase.rpc("increment_resend_daily_send_stats", {
    p_send_date: sendDate,
  });

  if (error) {
    Sentry.captureMessage("resend_daily_send_stats increment failed", {
      level: "error",
      tags: { helper: "newsletter/send-stats" },
      extra: { pgCode: error.code },
    });
  }
}
