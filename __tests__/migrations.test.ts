import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const MIGRATION_0001 = path.join(ROOT, "supabase/migrations/20270102120001_newsletter_schema.sql");
const MIGRATION_0002 = path.join(ROOT, "supabase/migrations/20270102120002_lead_magnets_schema.sql");
const MIGRATION_0003 = path.join(ROOT, "supabase/migrations/20270102120003_resend_send_stats.sql");
const SEED_SQL = path.join(ROOT, "supabase/seed.sql");

function readFile(filePath: string): string {
  return fs.readFileSync(filePath, "utf8");
}

function stripSqlComments(sql: string): string {
  return sql.replace(/--.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
}

function walkSourceFiles(dir: string): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dir)) return results;

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkSourceFiles(fullPath));
    } else if (/\.(ts|tsx|js|jsx|mjs|cjs)$/.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results;
}

const sql0001 = readFile(MIGRATION_0001);
const sql0002 = readFile(MIGRATION_0002);
const sql0003 = readFile(MIGRATION_0003);
const seedSql = readFile(SEED_SQL);
const allMigrations = [sql0001, sql0002, sql0003].join("\n\n");
const allMigrationsNoComments = stripSqlComments(allMigrations);

const ALL_TABLES = [
  "newsletter_subscribers",
  "newsletter_rate_limit",
  "newsletter_broadcasts",
  "newsletter_send_log",
  "lead_magnets",
  "lead_magnet_claims",
  "resend_daily_send_stats",
];

const PRIVATE_TABLES = ALL_TABLES.filter((t) => t !== "lead_magnets");

describe("Supabase newsletter & lead-magnet migrations", () => {
  it("defines enum newsletter_subscriber_status with all 5 statuses idempotently", () => {
    expect(sql0001).toMatch(/IF NOT EXISTS\s*\(/i);
    expect(sql0001).toContain("CREATE TYPE public.newsletter_subscriber_status AS ENUM");
    for (const status of ["pending", "confirmed", "unsubscribed", "bounced", "complained"]) {
      expect(sql0001).toContain(`'${status}'`);
    }
  });

  it("creates all 7 expected tables idempotently", () => {
    for (const table of ALL_TABLES) {
      expect(allMigrationsNoComments).toMatch(
        new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${table}\\b`, "i")
      );
    }
  });

  it("enables RLS on all 7 tables and creates zero policies on the 6 private tables", () => {
    for (const table of ALL_TABLES) {
      expect(allMigrationsNoComments).toMatch(
        new RegExp(`ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY;`, "i")
      );
    }

    for (const table of PRIVATE_TABLES) {
      expect(allMigrationsNoComments).not.toMatch(
        new RegExp(`CREATE POLICY[^;]*?ON\\s+public\\.${table}\\b`, "i")
      );
    }
  });

  it("configures public_read_active_magnets on lead_magnets and omits storage_path from grants", () => {
    expect(sql0002).toMatch(/DROP POLICY IF EXISTS public_read_active_magnets ON public\.lead_magnets;/i);
    expect(sql0002).toMatch(
      /CREATE POLICY public_read_active_magnets\s+ON public\.lead_magnets\s+FOR SELECT\s+TO anon, authenticated\s+USING \(active = true\);/i
    );
    expect(sql0002).toMatch(/REVOKE SELECT ON public\.lead_magnets FROM anon, authenticated;/i);

    const grantMatch = sql0002.match(
      /GRANT SELECT\s*\(([^)]+)\)\s*ON public\.lead_magnets TO anon, authenticated;/i
    );
    expect(grantMatch).not.toBeNull();
    const grantedCols = grantMatch![1]
      .split(",")
      .map((c) => c.trim().toLowerCase());
    expect(grantedCols).toEqual([
      "id",
      "slug",
      "title",
      "description",
      "active",
      "created_at",
      "updated_at",
    ]);
    expect(grantedCols).not.toContain("storage_path");
  });

  it("enforces lowercase email CHECK constraints and attribution length <= 100", () => {
    expect(sql0001).toMatch(/email\s+text NOT NULL UNIQUE CHECK \(email = lower\(email\)\)/i);
    expect(sql0002).toMatch(/email\s+text NOT NULL CHECK \(email = lower\(email\)\)/i);

    for (const col of ["source_detail", "utm_source", "utm_medium", "utm_campaign"]) {
      expect(sql0001).toMatch(
        new RegExp(`${col}\\s+text CHECK \\(char_length\\(${col}\\) <= 100\\)`, "i")
      );
    }
  });

  it("enforces uniqueness invariants and partial slug index", () => {
    expect(sql0001).toMatch(
      /CONSTRAINT newsletter_send_log_unique_pair UNIQUE \(broadcast_id, subscriber_id\)/i
    );
    expect(sql0001).toMatch(
      /CREATE UNIQUE INDEX IF NOT EXISTS newsletter_broadcasts_slug_key\s+ON public\.newsletter_broadcasts \(slug\)\s+WHERE slug IS NOT NULL;/i
    );
    expect(sql0002).toMatch(
      /CONSTRAINT lead_magnet_claims_magnet_email_unique UNIQUE \(magnet_id, email\)/i
    );
  });

  it("creates explicit indexes on all 4 foreign-key columns", () => {
    expect(sql0001).toMatch(
      /CREATE INDEX IF NOT EXISTS idx_newsletter_send_log_broadcast\s+ON public\.newsletter_send_log \(broadcast_id\);/i
    );
    expect(sql0001).toMatch(
      /CREATE INDEX IF NOT EXISTS idx_newsletter_send_log_subscriber\s+ON public\.newsletter_send_log \(subscriber_id\);/i
    );
    expect(sql0002).toMatch(
      /CREATE INDEX IF NOT EXISTS idx_lead_magnet_claims_magnet_id\s+ON public\.lead_magnet_claims \(magnet_id\);/i
    );
    expect(sql0002).toMatch(
      /CREATE INDEX IF NOT EXISTS idx_lead_magnet_claims_subscriber_id\s+ON public\.lead_magnet_claims \(subscriber_id\);/i
    );
  });

  it("defines increment_resend_daily_send_stats as locked-down SECURITY DEFINER RPC", () => {
    expect(sql0003).toContain("CREATE OR REPLACE FUNCTION public.increment_resend_daily_send_stats");
    expect(sql0003).toMatch(/SECURITY DEFINER/i);
    expect(sql0003).toMatch(/SET search_path = public/i);
    expect(sql0003).toMatch(
      /REVOKE EXECUTE ON FUNCTION public\.increment_resend_daily_send_stats\(date\) FROM PUBLIC;/i
    );
    expect(sql0003).toMatch(
      /REVOKE EXECUTE ON FUNCTION public\.increment_resend_daily_send_stats\(date\) FROM anon;/i
    );
    expect(sql0003).toMatch(
      /REVOKE EXECUTE ON FUNCTION public\.increment_resend_daily_send_stats\(date\) FROM authenticated;/i
    );
    expect(sql0003).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.increment_resend_daily_send_stats\(date\) TO service_role;/i
    );
  });

  it("grants explicit service_role CRUD privileges and postgres default privileges", () => {
    expect(sql0003).toMatch(
      /GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO service_role;/i
    );
    expect(sql0003).toMatch(
      /GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO service_role;/i
    );
    expect(sql0003).toMatch(
      /ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public\s+GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO service_role;/i
    );
    expect(sql0003).toMatch(
      /ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public\s+GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO service_role;/i
    );
  });

  it("excludes non-v1 bloat from migrations, seed, and service client", () => {
    const serviceClient = readFile(path.join(ROOT, "lib/supabase/service.ts"));
    const combined = `${allMigrationsNoComments}\n${stripSqlComments(seedSql)}\n${serviceClient}`;
    const forbidden = [
      "profiles",
      "stripe",
      "course_waitlist",
      "workshop_applications",
      "newsletter_admin_audit_log",
      "auth.users",
      "resend_send_stats",
    ];
    for (const term of forbidden) {
      expect(combined.toLowerCase()).not.toContain(term);
    }
  });
});

describe("supabase/seed.sql", () => {
  it("is idempotent and seeds 1 active lead magnet plus 3 broadcast variants", () => {
    expect(seedSql).toMatch(/ON CONFLICT[\s\S]*DO NOTHING/i);
    expect(seedSql).toContain("'video-companion-starter-kit'");
    expect(seedSql).toContain("'draft-welcome-issue'");
    expect(seedSql).toContain("'2027-01-01-welcome-issue'");
    expect(seedSql).toContain("'internal-smoke-test'");
    expect(seedSql).toMatch(/'draft-welcome-issue',\s*true,[\s\S]*?'draft'/i);
    expect(seedSql).toMatch(/'2027-01-01-welcome-issue',\s*true,[\s\S]*?'sent'/i);
    expect(seedSql).toMatch(/'internal-smoke-test',\s*false,[\s\S]*?'sent'/i);
  });
});

describe("SUPABASE_SERVICE_ROLE_KEY isolation scan", () => {
  it("keeps service-role key access strictly isolated outside allowed files", () => {
    // lib/env.ts and lib/supabase/service.ts are the canonical owner/consumer.
    // app/coming-soon/page.tsx and app/api/waitlist/route.ts are untouched
    // starter-template files outside tk-jsc.1 scope.
    const allowedRelative = new Set([
      "lib/env.ts",
      "lib/supabase/service.ts",
      "app/coming-soon/page.tsx",
      "app/api/waitlist/route.ts",
    ]);

    const offenders: string[] = [];
    for (const topDir of ["app", "lib", "components"]) {
      for (const filePath of walkSourceFiles(path.join(ROOT, topDir))) {
        const rel = path.relative(ROOT, filePath).split(path.sep).join("/");
        if (allowedRelative.has(rel)) continue;

        const content = readFile(filePath);
        if (
          content.includes("SUPABASE_SERVICE_ROLE_KEY") ||
          content.includes("getSupabaseServiceRoleKey")
        ) {
          offenders.push(rel);
        }
      }
    }

    expect(offenders).toEqual([]);
  });
});
