/**
 * Supabase service-role client — bypasses Row Level Security.
 *
 * Sole instantiation point for SUPABASE_SERVICE_ROLE_KEY in teddykim.com.
 *
 * Use this client ONLY in server-side paths:
 * - Newsletter subscribe, confirm, and unsubscribe route handlers
 * - Lead-magnet claim and single-use download route handlers
 * - Resend Svix webhook handler
 * - Internal broadcast and cron route handlers
 * - Server-side public archive reads (strict column allowlist + sanitization)
 *
 * NEVER import or use this client in:
 * - Any 'use client' component or browser-bundled module
 * - Middleware
 * - Client-facing responses that could leak storage_path, raw tokens, or raw IPs
 *
 * Configuration is validated lazily inside getSupabaseUrl() and
 * getSupabaseServiceRoleKey(), so builds succeed when Supabase env vars are
 * unset.
 */
import { createClient } from "@supabase/supabase-js";
import { getSupabaseUrl, getSupabaseServiceRoleKey } from "@/lib/env";

export function createSupabaseService() {
  return createClient(getSupabaseUrl(), getSupabaseServiceRoleKey(), {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
