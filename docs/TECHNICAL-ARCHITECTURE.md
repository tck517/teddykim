# Technical Architecture

## Overview

`teddykim.com` is a Next.js 15 (App Router) monolith deployed on Render, backed by Supabase (PostgreSQL + Storage) and Resend for transactional and broadcast email. It serves as the owned-audience publishing hub and newsletter funnel for the `@teddykim` YouTube channel (whose videos are produced in `feature-x/video-studio`).

The architecture is deliberately grounded in the proven publishing, newsletter, lead-magnet, and observability stack of `vibeacademy/website`, stripped of everything outside v1 scope (no Stripe/payments, no courses/shorts player, no member tiers/entitlements, no end-user auth accounts, no admin web UI, and no ad pixels).

### Mockup & Design Signals (`docs/mockups/mockup.meta.yaml`)

- **Archetype**: `landing` (plus static MDX blog, chrome-free `/start` funnel, `/resources/[slug]`, and `/newsletter/[slug]` archive)
- **Style**: `linear` — minimal, cool, light surface palette (`#FCFCFD` bg, `#FFFFFF` surface, `#1A1B25` ink, `#6B6F80` muted, `#E4E5EB` border, `#5E6AD2` primary accent, `6px` radius, `Inter` / system sans)
- **Accessibility**: `WCAG-AA` across all public and capture surfaces (skip link, semantic landmarks, native form elements, explicit labels, visible focus, inline `aria-invalid`/`aria-describedby` errors)
- **Localization & State**: `single-locale`, `state_needs: []` (no real-time/collab), `data_viz: none`, `compliance_ui: []`
- **Navigation**: `flat` (depth 1) on standard pages; chrome-free (no header/footer) on `/start`
- **Information Density**: `sparse` (static-first reading and conversion pages)

### Security Invariants

1. **No public reads or writes on PII/subscriber/claim tables**: `newsletter_subscribers`, `newsletter_rate_limit`, `newsletter_broadcasts`, `newsletter_send_log`, and `lead_magnet_claims` have RLS enabled with **zero** `anon`/`authenticated` policies. All access happens server-side via `lib/supabase/service.ts` (`SUPABASE_SERVICE_ROLE_KEY`).
2. **Never expose `storage_path` to clients**: `lead_magnets.storage_path` is read exclusively in server route handlers to mint short-lived signed URLs (2-minute TTL).
3. **Never store raw tokens or raw IPs**: Confirmation tokens and download tokens are stored exclusively as SHA-256 hex digests; subscriber/rate-limit IPs are stored exclusively as SHA-256 hex digests.
4. **Never hardcode application URLs**: Derive origins dynamically from `X-Forwarded-Host` / `X-Forwarded-Proto` (server-side, via `lib/request-origin.ts`) or `window.location.origin` (client-side), and use relative destinations in `lib/short-links.ts`.
5. **Verify every external/internal boundary**: Svix signature verification on `POST /api/webhooks/resend`; constant-time `Authorization: Bearer $INTERNAL_CRON_SECRET` check on `/api/internal/*`.

---

## Technology Stack

### Frontend

| Layer | Choice | Rationale |
|-------|--------|-----------|
| Framework | Next.js 15 (App Router) | Static generation for public publishing routes; Route Handlers for webhooks/API; matches `vibeacademy/website` |
| UI Runtime | React 19 | Shipped with starter |
| Language | TypeScript 5 (strict mode) | Type safety across MDX frontmatter, API payloads, and Supabase rows |
| Styling | Tailwind CSS v4 (`@tailwindcss/postcss` + `@tailwindcss/typography`) | Utility-first styling matching `linear` design tokens (`docs/mockups/index.html`) |
| MDX Pipeline | `@mdx-js/mdx`, `@mdx-js/react`, `@next/mdx`, `gray-matter` | Repo-authored blog posts with `<Video provider="youtube" />` and inline newsletter capture components |
| Analytics | Plausible Analytics (`components/PlausibleScript.tsx`) | Cookie-free, script-ID snippet (`pa-<hash>.js`), graceful no-op when unset in dev/PR previews |

### Backend (same process — Next.js App Router Route Handlers)

| Layer | Choice | Rationale |
|-------|--------|-----------|
| API Routes | Next.js Route Handlers | Newsletter subscribe/confirm/unsubscribe, lead-magnet claim/download, Resend webhook, internal cron/broadcast endpoints, health probes |
| Email Delivery | Resend (`resend` SDK) | Transactional (double opt-in, confirm-to-download, welcome) and operator-triggered broadcasts |
| Webhook Verification | Svix signature verification | Native signing scheme used by Resend webhooks (`email.delivered`, `email.bounced`, `email.complained`) |
| HTML Sanitization | `sanitize-html` | Defense-in-depth when rendering stored `newsletter_broadcasts.html_body` in the public `/newsletter/[slug]` archive |
| Error Tracking | `@sentry/nextjs` | Server/edge/client error capture with `sendDefaultPii: false` and source maps |

### Database and Storage

| Layer | Choice | Rationale |
|-------|--------|-----------|
| Database | Supabase PostgreSQL | RLS defense-in-depth, connection pooling via Supavisor, ephemeral PR database branching |
| File Storage | Supabase Storage (private bucket `lead-magnets`) | Lead-magnet PDFs/checklists/templates delivered via 2-minute signed URLs after single-use token redemption |
| Migrations | Supabase CLI (`supabase/migrations/0001_*.sql` ...) | Version-controlled, idempotent SQL migrations + `supabase/seed.sql` for local/preview parity |
| Auth | None for end users (v1) | Service-role key for server routes; `INTERNAL_CRON_SECRET` Bearer auth for operator/cron endpoints |

### Infrastructure and Observability

| Layer | Choice | Rationale |
|-------|--------|-----------|
| Hosting | Render (`render.yaml`) | Node web service (`npm start`, not standalone), opt-in `[render preview]` PR environments, Render Cron Jobs |
| Build Guard | `rm -rf .next/cache` + `scripts/check-css-canary.sh` | Prevents frozen Tailwind CSS cache regressions observed in `vibeacademy/website` |
| Uptime Monitoring | UptimeRobot | Monitors `/`, `/blog`, `/start`, `/api/health` (keyword `ok`), and `/api/health-synthetic/newsletter` (keyword `reachable`) |
| Testing | Vitest + React Testing Library + Playwright BDD | Fast unit/route tests (`vitest.setup.ts` cleanup) + end-to-end funnel specs |
| CI/CD | GitHub Actions | `lint`, `typecheck`, `test`, `validate` (markdownlint + JSON checks), `build` |

---

## System Design

### Component Diagram

```text
   @teddykim YouTube (feature-x/video-studio)
         |
         |  /yt (302 -> /start?utm_source=youtube&utm_medium=bio&utm_campaign=funnel1)
         v
   +---------------------------------------------------------------+
   |              teddykim.com (Next.js 15 on Render)              |
   |                                                               |
   |  Static / Cached Routes           Dynamic Routes              |
   |  - / (Landing + latest posts)     - /start (chrome-free)      |
   |  - /about, /privacy               - /resources/[slug]         |
   |  - /blog, /blog/[slug] (MDX)      - /newsletter/confirmed     |
   |  - /newsletter, /newsletter/[slug]- /newsletter/unsubscribed  |
   |  - /sitemap.xml                   - /newsletter/link-expired  |
   |                                   - /newsletter/invalid-link  |
   |  Route Handlers (/api/*)                                      |
   |  - POST /api/newsletter/subscribe   GET /api/newsletter/confirm
   |  - GET|POST /api/newsletter/unsubscribe                       |
   |  - POST /api/downloads/claim        GET /api/downloads/[token]|
   |  - POST /api/webhooks/resend        (Svix-verified)           |
   |  - POST /api/internal/newsletter-broadcast-send (Bearer)      |
   |  - GET  /api/internal/cleanup-tokens            (Cron/Bearer) |
   |  - GET  /api/internal/weekly-digest             (Cron/Bearer) |
   |  - GET  /api/health  &  GET /api/health-synthetic/newsletter  |
   +---------------+------------------------+----------------------+
                   |                        |
                   v                        v
   +-------------------------------+  +---------------------------+
   |   Supabase (Postgres + RLS)   |  |          Resend           |
   | - newsletter_subscribers      |  | - Confirm-to-download     |
   | - newsletter_rate_limit       |  | - Double opt-in & welcome |
   | - newsletter_broadcasts       |  | - Weekly broadcasts       |
   | - newsletter_send_log         |  | - Monday funnel digest    |
   | - lead_magnets                |  | - Svix webhooks back  ----+-> /api/webhooks/resend
   | - lead_magnet_claims          |  +---------------------------+
   | - resend_daily_send_stats     |
   | - Storage: lead-magnets (priv)|  External Observability:
   +-------------------------------+  - Sentry (@sentry/nextjs, sendDefaultPii: false)
                                      - Plausible (pa-<hash>.js)
                                      - UptimeRobot (GET health + synthetic probes)
```

### Repository Layout

```text
app/
  layout.tsx                      # Root shell: fonts, skip link, PlausibleScript, UtmCapture, ChromeGate
  globals.css                     # Tailwind v4 + linear design tokens
  sitemap.ts                      # Dynamic sitemap (excludes draft posts & non-public broadcasts)
  (marketing)/
    layout.tsx                    # Standard SiteHeader + SiteFooter
    page.tsx                      # Homepage: hero, latest YouTube preview, posts, lead magnets, signup
    about/page.tsx                # About Teddy Kim & @teddykim
    privacy/page.tsx              # Privacy policy (Plausible, double opt-in, consent & unsubscribe)
    resources/[slug]/page.tsx     # Lead-magnet landing page (dynamic; reads active magnet)
    newsletter/
      page.tsx                    # Public archive index (status='sent' AND is_public=true)
      [slug]/page.tsx             # Sanitized public issue permalink
      confirmed/page.tsx          # Confirmation success + download button when token handed off
      unsubscribed/page.tsx       # One-click unsubscribe confirmation
      link-expired/page.tsx       # Expired token guidance + re-request form
      invalid-link/page.tsx       # Invalid token fallback
  (start)/
    start/page.tsx                # Chrome-free, noindex landing page for /yt and bio links
  blog/
    layout.tsx                    # Standard header/footer
    page.tsx                      # Blog index (static, newest-first, hides drafts in prod)
    [slug]/page.tsx               # MDX companion post + <Video provider="youtube" /> + capture CTA
  api/
    health/route.ts               # GET -> {"status":"ok"}
    health-synthetic/
      newsletter/route.ts         # GET -> {"status":"reachable"} (no DB writes)
    newsletter/
      subscribe/route.ts          # POST -> rate limit, honeypot, upsert pending, send confirm email
      confirm/route.ts            # GET -> verify SHA-256 token, confirm, mint download token, welcome
      unsubscribe/route.ts        # GET|POST -> RFC 8058 one-click unsubscribe by raw token
    downloads/
      claim/route.ts              # POST -> rate limit, upsert claim + subscriber, send confirm-to-download
      [token]/route.ts            # GET -> redeem SHA-256 token (single-use), 302 to 2m signed URL
    webhooks/
      resend/route.ts             # POST -> Svix verify, update send_log, suppress bounced/complained
    internal/
      newsletter-broadcast-send/route.ts  # POST -> dry_run, quota check, atomic sending, idempotent loop
      cleanup-tokens/route.ts             # GET -> prune expired tokens & stale rate-limit rows
      weekly-digest/route.ts              # GET -> Monday pulse email via Resend
content/
  blog/
    [slug].mdx                    # Repo-authored blog posts & YouTube video companions
studio/
  newsletter/
    issues/
      YYYY-MM-DD-slug.md          # Repo-authored newsletter editions compiled to newsletter_broadcasts
lib/
  env.ts                          # Typed env validation helpers
  request-origin.ts               # X-Forwarded-Host / X-Forwarded-Proto origin resolution
  short-links.ts                  # Relative first-party short links (/yt, extensible per video)
  content.ts                      # Filesystem MDX reader, path-traversal guard, draft visibility guard
  supabase/
    service.ts                    # Service-role Supabase client (ONLY place service role is created)
  newsletter/
    tokens.ts                     # generateToken(), sha256Hex()
    attribution.ts                # Source allowlist + UTM sanitization (<= 100 chars)
    attribution-client.ts         # Client cookie/session read for UtmCapture & forms
    email-templates.ts            # Confirm, welcome, footer injection, List-Unsubscribe helpers
    issue-compile.ts              # Pure markdown -> email HTML + plain-text compiler
    resend-webhook.ts             # Svix verification & event handler logic
    send-stats.ts                 # Daily send counter & quota headroom guard
    weekly-digest.ts              # Pure aggregation + email renderer for Monday pulse
  lead-magnets/
    claim-rate-limit.ts           # Per-IP SHA-256 rate limiting
    confirm-delivery.ts           # Mint 7-day single-use download token on confirm (24h scanner grace)
    start-magnet.ts               # Featured magnet config for /start
components/
  SiteHeader.tsx / SiteFooter.tsx / ChromeGate.tsx
  PlausibleScript.tsx             # Graceful no-op when NEXT_PUBLIC_PLAUSIBLE_DOMAIN unset
  Video.tsx                       # Provider-agnostic embed (<Video provider="youtube" id="..." />)
  mdx-components.tsx              # MDX component map
  newsletter/
    SubscribeForm.tsx             # Double opt-in signup form (inline validation, WCAG AA)
    NewsletterCaptureBlock.tsx    # Inline/end-of-post CTA block
    UtmCapture.tsx                # Persists utm_source/utm_medium/utm_campaign on landing
  lead-magnets/
    LeadMagnetForm.tsx            # Single-field claim form for /start and /resources/[slug]
supabase/
  migrations/                     # Ordered idempotent SQL migrations
  seed.sql                        # Local/preview seed data (sample magnet + draft broadcast)
scripts/
  check-css-canary.sh             # Postbuild Tailwind CSS canary guard
  compile-newsletter-issue.ts     # CLI wrapper around lib/newsletter/issue-compile.ts
docs/
  monitoring/uptimerobot-monitors.json
  runbooks/uptime-monitoring.md
  runbooks/newsletter-publishing.md
```

### Critical Data Flows

#### 1. YouTube Top-of-Funnel → Confirm-to-Download (`/yt` → `/start` → download)

```text
1. Viewer clicks teddykim.com/yt in @teddykim YouTube description.
2. Next.js redirect (next.config.ts <- lib/short-links.ts) sends 302 to
   /start?utm_source=youtube&utm_medium=bio&utm_campaign=funnel1 (relative).
3. UtmCapture stores utm_* params in a short-lived first-party cookie.
4. Viewer submits email in LeadMagnetForm (source='start', source_detail=magnetSlug).
5. POST /api/downloads/claim:
   - Honeypot check + per-IP SHA-256 rate limit (lead_magnet_claims / newsletter_rate_limit).
   - Upsert newsletter_subscribers (status='pending' if new) with attribution fields,
     consent_text, consented_at, hashed ip_address, user_agent.
   - Generate 24h confirmation token; store SHA-256 hash only.
   - Upsert lead_magnet_claims (UNIQUE(magnet_id, email)).
   - Send ONE confirm-to-download email via Resend with /api/newsletter/confirm?token=<raw>.
   - (If already confirmed: send direct single-use download email instead.)
6. Viewer clicks confirm link -> GET /api/newsletter/confirm?token=<raw>:
   - Hash incoming token, match confirmation_token_hash, check expiry.
   - Flip status='confirmed', set confirmed_at, clear confirmation_token_hash.
   - Call issueDownloadForConfirmedSubscriber(): mint fresh 7-day single-use download token
     (SHA-256 hash stored on lead_magnet_claims).
   - Send welcome email once (welcome_sent_at guard).
   - Redirect to /newsletter/confirmed (passing raw download token via redirect URL).
   - Repeat confirm click within 24h grace window re-mints token (corporate link scanner resilience).
7. Viewer clicks Download -> GET /api/downloads/[token]:
   - Hash token, verify unused (token_used_at IS NULL) and unexpired.
   - Atomically mark token_used_at = now() (replays return 410 Gone).
   - Read lead_magnets.storage_path server-side, mint 2-minute Supabase Storage signed URL.
   - 302 redirect to signed URL (storage_path never appears in client payloads or logs).
```

#### 2. Newsletter Issue Authoring → Broadcast → Public Archive

```text
1. Operator authors studio/newsletter/issues/YYYY-MM-DD-slug.md (frontmatter + markdown).
2. Compiler (lib/newsletter/issue-compile.ts) produces footer-free html_body + text_body
   and stages a row in newsletter_broadcasts (status='draft', slug, is_public=true).
3. Operator calls POST /api/internal/newsletter-broadcast-send
   with Authorization: Bearer $INTERNAL_CRON_SECRET and { broadcast_id, dry_run: true }.
   - Verifies quota headroom >= confirmed_count + 50 transactional reserve.
4. Operator re-invokes with dry_run: false:
   - Atomic UPDATE newsletter_broadcasts SET status='sending' WHERE id=$1 AND status IN ('draft','sending').
   - Iterates confirmed subscribers NOT yet present in newsletter_send_log for broadcast_id.
   - Injects CAN-SPAM footer + per-subscriber unsubscribe URL + RFC 8058 List-Unsubscribe headers.
   - Inserts newsletter_send_log (broadcast_id, subscriber_id, resend_email_id).
   - On non-23505 log-insert error: fail fast so a crash cannot cause runaway duplicates on resume.
   - Increments daily send counter per success.
   - Updates broadcast to status='sent' (or 'failed' if zero successes) with counts and sent_at.
5. Resend posts Svix-signed events to POST /api/webhooks/resend:
   - Verifies Svix signature; unknown resend_email_id returns 200 (safe ignore).
   - Updates newsletter_send_log timestamps; flips bounced/complained subscribers out of sendable status.
   - Increments newsletter_broadcasts.bounced_count.
6. Public archive (/newsletter, /newsletter/[slug]) and /sitemap.xml serve sent + is_public=true
   rows via service-role server query with strict column allowlist and sanitize-html.
```

---

## Data Models

### Core Tables

```sql
-- 0001_newsletter_schema.sql
CREATE TYPE newsletter_subscriber_status AS ENUM (
  'pending', 'confirmed', 'unsubscribed', 'bounced', 'complained'
);

CREATE TABLE newsletter_subscribers (
  id                        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email                     text NOT NULL UNIQUE CHECK (email = lower(email)),
  status                    newsletter_subscriber_status NOT NULL DEFAULT 'pending',
  confirmation_token_hash   text,
  confirmation_token_expiry timestamptz,
  unsubscribe_token         text NOT NULL DEFAULT gen_random_uuid()::text,
  last_confirmation_sent_at timestamptz,
  welcome_sent_at           timestamptz,
  source                    text CHECK (source IN ('start', 'homepage', 'blog', 'resource', 'admin_import')),
  source_detail             text CHECK (char_length(source_detail) <= 100),
  utm_source                text CHECK (char_length(utm_source) <= 100),
  utm_medium                text CHECK (char_length(utm_medium) <= 100),
  utm_campaign              text CHECK (char_length(utm_campaign) <= 100),
  ip_address                text, -- SHA-256 hex only, never raw IP
  user_agent                text,
  consent_text              text,
  consented_at              timestamptz,
  confirmed_at              timestamptz,
  unsubscribed_at           timestamptz,
  bounced_at                timestamptz,
  complained_at             timestamptz,
  created_at                timestamptz NOT NULL DEFAULT now(),
  updated_at                timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE newsletter_rate_limit (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ip_hash      text NOT NULL, -- SHA-256 hex only
  window_start timestamptz NOT NULL DEFAULT now(),
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE newsletter_broadcasts (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug            text,
  is_public       boolean NOT NULL DEFAULT true,
  subject         text NOT NULL,
  preview_text    text,
  html_body       text,
  text_body       text,
  status          text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sending', 'sent', 'failed')),
  sent_at         timestamptz,
  recipient_count int NOT NULL DEFAULT 0,
  sent_count      int NOT NULL DEFAULT 0,
  bounced_count   int NOT NULL DEFAULT 0,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
-- Partial unique index: UNIQUE (slug) WHERE slug IS NOT NULL
-- Partial index: (sent_at DESC) WHERE status = 'sent' AND is_public = true AND slug IS NOT NULL

CREATE TABLE newsletter_send_log (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  broadcast_id    uuid NOT NULL REFERENCES newsletter_broadcasts(id) ON DELETE CASCADE,
  subscriber_id   uuid NOT NULL REFERENCES newsletter_subscribers(id) ON DELETE CASCADE,
  status          text NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'delivered', 'bounced', 'complained', 'failed')),
  resend_email_id text UNIQUE,
  sent_at         timestamptz,
  delivered_at    timestamptz,
  bounced_at      timestamptz,
  complained_at   timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT newsletter_send_log_unique_pair UNIQUE (broadcast_id, subscriber_id)
);

-- 0002_lead_magnets_schema.sql
CREATE TABLE lead_magnets (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug         text NOT NULL UNIQUE,
  title        text NOT NULL,
  description  text,
  storage_path text NOT NULL, -- Server-only; never returned to client
  active       boolean NOT NULL DEFAULT false,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE lead_magnet_claims (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  magnet_id           uuid NOT NULL REFERENCES lead_magnets(id) ON DELETE RESTRICT,
  email               text NOT NULL CHECK (email = lower(email)),
  subscriber_id       uuid REFERENCES newsletter_subscribers(id) ON DELETE SET NULL,
  claimed_at          timestamptz NOT NULL DEFAULT now(),
  delivery_method     text NOT NULL DEFAULT 'email' CHECK (delivery_method IN ('email', 'manual')),
  download_token_hash text UNIQUE,
  token_generated_at  timestamptz,
  token_expires_at    timestamptz,
  token_used_at       timestamptz,
  email_status        text NOT NULL DEFAULT 'pending' CHECK (email_status IN ('pending', 'sent', 'failed')),
  email_error_message text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT lead_magnet_claims_magnet_email_unique UNIQUE (magnet_id, email)
);

-- 0003_resend_send_stats.sql
CREATE TABLE resend_daily_send_stats (
  send_date  date PRIMARY KEY,
  send_count int NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
```

### Row Level Security (RLS) Policy Matrix

| Table | `anon` / `authenticated` | `service_role` |
|-------|--------------------------|----------------|
| `newsletter_subscribers` | None (RLS enabled, deny all) | Full access via `lib/supabase/service.ts` |
| `newsletter_rate_limit` | None (RLS enabled, deny all) | Full access |
| `newsletter_broadcasts` | None (RLS enabled, deny all) | Full access (public archive reads via server allowlist) |
| `newsletter_send_log` | None (RLS enabled, deny all) | Full access |
| `lead_magnets` | `SELECT` where `active = true` (app code omits `storage_path`) | Full access |
| `lead_magnet_claims` | None (RLS enabled, deny all) | Full access |
| `resend_daily_send_stats` | None (RLS enabled, deny all) | Full access |

---

## API Design

| Method & Path | Auth | Purpose |
|---------------|------|---------|
| `GET /api/health` | Public | Returns `200 {"status":"ok"}` (Render + UptimeRobot) |
| `GET /api/health-synthetic/newsletter` | Public | Read-only import/module health check returning `200 {"status":"reachable"}` (zero DB writes) |
| `POST /api/newsletter/subscribe` | Public (rate-limited, honeypot) | Double opt-in signup with `source` + `utm_*` attribution |
| `GET /api/newsletter/confirm?token=...` | Signed token (SHA-256) | Confirms email, mints download token if pending claim exists, sends welcome once |
| `GET/POST /api/newsletter/unsubscribe?token=...` | Raw token | RFC 8058 one-click unsubscribe |
| `POST /api/downloads/claim` | Public (rate-limited, honeypot) | Lead-magnet claim; sends confirm-to-download (or direct download if already confirmed) |
| `GET /api/downloads/[token]` | Single-use token (SHA-256) | Redeems token (`410` on replay, `404`/`410` invalid/expired), `302` to 2-min signed URL |
| `POST /api/webhooks/resend` | Svix signature | Delivery/bounce/complaint write-back & automatic suppression |
| `POST /api/internal/newsletter-broadcast-send` | `Bearer $INTERNAL_CRON_SECRET` | Dry-run / live idempotent broadcast send via Resend |
| `GET /api/internal/cleanup-tokens` | `Bearer $INTERNAL_CRON_SECRET` | Daily Render cron pruning expired tokens & rate-limit rows |
| `GET /api/internal/weekly-digest` | `Bearer $INTERNAL_CRON_SECRET` | Monday Render cron emailing funnel pulse summary via Resend |

---

## Environment Variables

| Variable | Scope | Notes |
|----------|-------|-------|
| `NEXT_PUBLIC_SUPABASE_URL` | Public (build/runtime) | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public (build/runtime) | Public anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server secret | Only read inside `lib/supabase/service.ts` |
| `RESEND_API_KEY` | Server secret | Send-only Resend API key |
| `RESEND_WEBHOOK_SECRET` | Server secret | Svix signing secret for `/api/webhooks/resend` |
| `RESEND_DAILY_SEND_LIMIT` | Server config | Default `100` (free tier); bump in Render dashboard when upgrading |
| `NEWSLETTER_FROM_EMAIL` | Server config | Verified sender address (e.g. `newsletter@teddykim.com`) |
| `WEEKLY_DIGEST_TO` | Server config | Operator recipient email for Monday digest |
| `INTERNAL_CRON_SECRET` | Server secret | Bearer token shared by web service and Render cron jobs |
| `SENTRY_DSN` | Server secret | External Sentry DSN (`sendDefaultPii: false`) |
| `NEXT_PUBLIC_PLAUSIBLE_DOMAIN` | Public (build-time) | Plausible per-site script hash (`pa-<hash>.js`); unset = no-op |
| `SITE_URL` | Server config | Canonical public origin for emails/sitemap (`RENDER_EXTERNAL_URL` fallback on previews) |

---

## Development Standards

### Code Style

- ESLint 9 flat config with `eslint-config-next` (ignore `.venv/`, `node_modules/`, `.next/`, `dist/`).
- TypeScript strict mode; no `any` in route handlers, token logic, webhook verification, or Supabase helpers.
- Imports use `@/` alias; keep `lib/supabase/service.ts` as the sole service-role client factory.
- All user-visible forms follow WCAG 2.1 AA (native elements, explicit `<label>`, `aria-invalid`, `aria-describedby`, keyboard operability, visible focus ring, contrast >= 4.5:1).

### Testing Requirements

- **Vitest + React Testing Library** with `afterEach(cleanup)` in `vitest.setup.ts`.
- **Mandatory high-rigor test coverage**:
  - `lib/newsletter/tokens.ts` & `issue-compile.ts` — pure unit tests (token hashing, markdown compile, footer injection, escaping).
  - `app/api/newsletter/**` — subscribe (valid, duplicate, honeypot, rate-limit, attribution), confirm (valid, expired, invalid, welcome-once, download handoff, 24h repeat grace), unsubscribe (GET + RFC 8058 POST).
  - `app/api/downloads/**` — claim (new subscriber, already confirmed, inactive magnet, rate-limit), token redemption (valid 302, replay 410, expired 410, `storage_path` not leaked).
  - `app/api/webhooks/resend` — invalid Svix signature (401), unknown email ID (200 no-op), delivered/bounced/complained updates + replay idempotency.
  - `app/api/internal/newsletter-broadcast-send` — unauthorized (401), dry-run, quota abort, resume-from-`sending`, fail-fast on non-23505 log-insert error.
  - `lib/content.ts` — path traversal rejection, `draft: true` hidden in prod and visible in dev/preview.
- **Playwright BDD** smoke flow against preview/local server covering `/yt` → `/start` → `/blog` → `/newsletter`.
- **Local CI mirror**: `npm run lint && npm run typecheck && npm test && npm run validate && npm run build`.

### Code Review Criteria

- [ ] No hardcoded application URLs (check `request-origin.ts` and relative `short-links.ts`).
- [ ] Service-role client instantiated only in `lib/supabase/service.ts`.
- [ ] `storage_path` never selected in client-facing queries or returned in API responses.
- [ ] Raw tokens and raw IPs never stored in Postgres or logged.
- [ ] Svix signature verified before parsing webhook side effects.
- [ ] `INTERNAL_CRON_SECRET` verified on all `/api/internal/*` routes.
- [ ] WCAG 2.1 AA checks on new/modified UI components (semantic HTML, labels, focus, error states, contrast).

---

## Security & Privacy

- **Double opt-in + consent trail**: Every subscriber row records `consent_text`, `consented_at`, SHA-256 `ip_address`, and `user_agent`.
- **Zero raw secrets in DB/logs**: Only SHA-256 digests stored for confirm/download tokens and IPs; `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, and `INTERNAL_CRON_SECRET` stay env-only.
- **PII scrubbing**: Sentry configured with `sendDefaultPii: false`.
- **Archive XSS defense**: `sanitize-html` sanitizes rendered `html_body` on `/newsletter/[slug]`.
- **No cookie banners required**: Plausible is cookie-free; `UtmCapture` stores only short-lived non-PII UTM campaign strings.

---

## Scalability

Sized for a solo creator newsletter (hundreds to low tens of thousands of subscribers). Public pages are statically generated; dynamic DB queries hit indexed columns on Supabase with Supavisor pooling. Vertical scaling on Render handles growth well beyond 10k subscribers before any architectural split is needed.

**Intentionally Deferred**: Admin UI, paid tiers/Stripe, end-user auth, full-text search, dedicated `/videos` hub, and background job queues (BullMQ/Inngest).

---

## Architecture Decision Records

### ADR-001: Next.js 15 Monolith on Render (Non-Standalone)

- **Status**: Accepted
- **Context**: Need fast static publishing, API Route Handlers for email/webhooks/crons, and opt-in PR previews (`[render preview]`) on Render.
- **Decision**: Deploy a single Next.js 15 App Router monolith to Render using `npm start` (NOT standalone output), with `rm -rf .next/cache` in `buildCommand` and `scripts/check-css-canary.sh` as postbuild guard (inheriting `vibeacademy/website`'s production lessons). Use `standard` plan (or verify build memory ceiling) to avoid starter-tier OOM during source-map builds.
- **Consequences**: Single deploy and mental model; avoids static CSS/JS 404s and stale Tailwind cache regressions.

### ADR-002: Supabase for Postgres (RLS) and Private Lead-Magnet Storage

- **Status**: Accepted
- **Context**: Need relational persistence for subscribers/broadcasts/claims, strict access isolation without user auth accounts, private downloadable assets, and ephemeral PR databases.
- **Decision**: Use Supabase Postgres with RLS enabled (deny-all for `anon`/`authenticated` on PII/claim tables; service-role server routes only) plus a private `lead-magnets` Storage bucket served via 2-minute signed URLs after single-use token redemption.
- **Consequences**: Strong defense-in-depth and clean PR isolation via Supabase branching; requires disciplined migration + `seed.sql` updates.

### ADR-003: Resend + Supabase Newsletter Engine (Exact `vibeacademy/website` Pattern)

- **Status**: Accepted
- **Context**: Evaluated external SaaS platforms (Kit, Beehiiv, Substack) vs. reusing `vibeacademy/website`'s self-hosted Resend + Supabase engine.
- **Decision**: Reuse `vibeacademy/website`'s architecture: double opt-in, markdown-to-HTML compiler, operator-triggered broadcast route (`INTERNAL_CRON_SECRET`, dry-run, quota pre-check, idempotent send log), Svix bounce/complaint webhook, public `/newsletter/[slug]` archive, and Monday digest cron.
- **Consequences**: Zero SaaS tax, 100% owned domain and SQL attribution, proven reliability; operator must maintain SPF/DKIM/DMARC and monitor Resend daily quota.

### ADR-004: Repo-Authored MDX Blog with YouTube Embeds and Preview-Only Drafts

- **Status**: Accepted
- **Context**: Technical solo operator comfortable with Git PR workflows; companion posts pair with `@teddykim` YouTube videos produced in `feature-x/video-studio`.
- **Decision**: Store posts in `content/blog/[slug].mdx` parsed with `gray-matter` and rendered via `@mdx-js/mdx`, embedding videos via a provider-agnostic `<Video provider="youtube" />` component. Hide `draft: true` posts in production while rendering them in local dev and Render PR previews (`RENDER_EXTERNAL_URL` containing `-pr-`).
- **Consequences**: Zero CMS cost, full Git diff history, seamless PR-preview review; Phase 2 can add helper scripts turning `feature-x/video-studio` outputs into MDX drafts.

### ADR-005: Confirm-to-Download Lead Magnets & First-Party `/yt` Short Links

- **Status**: Accepted
- **Context**: Double opt-in lead magnets leak subscribers when download links are emailed separately from confirmation.
- **Decision**: Adopt `vibeacademy/website`'s evolved confirm-to-download flow (single confirm email; confirm click unlocks 7-day single-use SHA-256 download token with 24h repeat-confirm grace for link scanners). Expose chrome-free `/start` (`noindex`) and relative first-party short links in `lib/short-links.ts` (starting with `/yt`).
- **Consequences**: Maximizes confirmed subscriber conversion rate and preserves clean `utm_*` attribution from `@teddykim` YouTube descriptions.

### ADR-006: Observability Triad (Sentry + Plausible + UptimeRobot)

- **Status**: Accepted
- **Context**: Solo operator needs low-noise visibility into runtime errors, funnel conversion rates, and dead-form/outage regressions.
- **Decision**: Wire `@sentry/nextjs` (`sendDefaultPii: false`), cookie-free Plausible (`pa-<hash>.js`, no-op when unset), and UptimeRobot covering `/`, `/blog`, `/start`, `/api/health` (keyword `ok`), and `/api/health-synthetic/newsletter` (keyword `reachable`).
- **Consequences**: Catches silent module-load regressions without synthetic DB writes or privacy banners.
