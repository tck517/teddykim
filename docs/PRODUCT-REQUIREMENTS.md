# Product Requirements Document

## Product Overview

- **Name**: `teddykim.com` (Companion Publishing & Newsletter Hub for `@teddykim`)
- **Type**: Web application (Next.js 15 App Router monolith)
- **Category**: Content / Media & Creator Publishing Platform

## Vision and Problem Statement

### Domain

Personal tech publishing website at `teddykim.com` acting as the owned-audience companion to the `@teddykim` YouTube channel, where videos produced in `feature-x/video-studio` are published.

### Core Value Proposition

Convert `@teddykim` YouTube viewers into confirmed newsletter subscribers via high-signal companion blog posts and frictionless confirm-to-download lead magnets.

### Problem

YouTube is an algorithmic, rented-audience channel. Technical viewers who watch `@teddykim` videos have no owned home to read deeper companion writeups, grab code snippets, checklists, or templates referenced in a video, or reliably receive future work without algorithmic mediation.

### Vision

Every `@teddykim` video published from `feature-x/video-studio` links straight to a fast, first-party page on `teddykim.com` that delivers genuine technical value and compounds into an owned, high-trust newsletter list.

### How People Solve This Today

Creators typically pair a generic link-in-bio tool (such as Linktree) with third-party SaaS newsletter platforms (Substack, Beehiiv, or Kit/ConvertKit). That splits the audience across rented domains, introduces recurring SaaS fees, restricts end-to-end UTM and entry-point attribution, and weakens confirm-to-download lead-magnet funnels.

## Target Audience

### Primary Users

- **Who**: Software engineers and technical builders who discover `@teddykim` on YouTube and want companion technical notes, code or architectural takeaways, downloadable checklists/templates referenced in videos, and ongoing newsletter insights.
- **Pain Point**: YouTube descriptions are cramped and ephemeral; viewers want a clean, fast, bookmarkable companion post or downloadable artifact without creating an account or fighting newsletter spam.
- **Current Solution**: Bookmarking videos, hunting through pasted description links, or subscribing through disconnected third-party forms.

### Secondary Users

- **Solo Operator (Teddy Kim)**: Authors MDX blog posts and markdown newsletter issues in Git, uploads downloadable lead-magnet assets to private Supabase Storage, triggers newsletter broadcasts via CLI/internal API routes, and reviews weekly funnel metrics from an automated Monday digest email.

## Features

### MVP (Must Have)

1. **Homepage & Brand Foundation (`/`, `/about`, `/privacy`)**
   - Static-first landing pages connecting the `@teddykim` YouTube channel (powered by `feature-x/video-studio`), latest blog posts, featured lead magnet, and primary newsletter capture form.
   - Clean privacy policy documenting cookie-free analytics (Plausible), email double opt-in, consent metadata, and one-click unsubscribe.

2. **MDX Blog & YouTube Video Companions (`/blog`, `/blog/[slug]`)**
   - Repo-authored MDX files (`content/blog/[slug].mdx`) parsed with `gray-matter` and compiled with `@mdx-js/mdx`.
   - Static generation via `generateStaticParams` for fast, SEO-friendly pages.
   - Provider-agnostic `<Video provider="youtube" />` embeds so every companion post pairs naturally with its `@teddykim` video.
   - Structured frontmatter: `title`, `date`, `description`, `tags`, `cover`, optional `youtubeId`, and `draft`.
   - Draft visibility guard (grounded in `vibeacademy/website`): `draft: true` posts render in local dev and Render PR previews (`RENDER_EXTERNAL_URL` containing `-pr-`), and are hidden (404, excluded from `/blog` index and `/sitemap.xml`) in production.
   - Inline and end-of-post newsletter capture CTAs, OpenGraph metadata, and dynamic `/sitemap.xml`.

3. **Mailing List & Newsletter Publishing Engine (`/newsletter`, `/newsletter/[slug]`, `/api/newsletter/*`, `/api/internal/*`, `/api/webhooks/resend`)**
   - Grounded directly in `vibeacademy/website`'s proven Supabase + Resend architecture:
     - **Database & RLS**: `newsletter_subscribers`, `newsletter_rate_limit`, `newsletter_broadcasts`, and `newsletter_send_log` with Row Level Security enabled and service-role-only access (no `anon` or `authenticated` policies).
     - **Double Opt-In Lifecycle**: `pending` → `confirmed` → `unsubscribed` | `bounced` | `complained`, using 24-hour SHA-256 hashed confirmation tokens (raw token sent in email only), raw unguessable `unsubscribe_token`, RFC 8058 `List-Unsubscribe` / `List-Unsubscribe-Post` headers, per-IP SHA-256 hashed rate limiting, and CAN-SPAM/GDPR consent metadata (`consent_text`, `consented_at`, `ip_address` hash, `user_agent`).
     - **Entry-Point & UTM Attribution**: `source` (`start`, `homepage`, `blog`, `resource`, `admin_import`), `source_detail` (post/resource slug), `utm_source`, `utm_medium`, and `utm_campaign` captured client-side via `UtmCapture` and persisted on signup.
     - **Welcome Email**: Sent once upon confirmation with a `welcome_sent_at` guard to prevent duplicates.
     - **Issue Compiler & Broadcast Send**: Repo-authored markdown-to-HTML/text compiler (`studio/newsletter/issues/YYYY-MM-DD-slug.md` → `newsletter_broadcasts`) plus operator-triggered Resend broadcast send route (`POST /api/internal/newsletter-broadcast-send`, protected by `INTERNAL_CRON_SECRET`) with dry-run support, daily quota pre-check (including transactional reserve), atomic `sending` transition, and idempotent `newsletter_send_log` keyed by `(broadcast_id, subscriber_id)` and `resend_email_id`.
     - **Bounce & Complaint Suppression**: Svix-verified Resend webhook (`POST /api/webhooks/resend`) updating `newsletter_send_log` delivery timestamps, incrementing `bounced_count`, and automatically flipping bounced/complained subscribers out of sendable status.
     - **Public Newsletter Archive**: `/newsletter` index and `/newsletter/[slug]` issue permalinks filtered to `status = 'sent'` and `is_public = true` (excluded when `is_public = false`).
     - **Weekly Funnel Digest**: Automated Monday morning email (`/api/internal/weekly-digest`) summarizing confirmed signups, confirmation rate by source and YouTube UTM campaign, recent broadcasts, and anomalies.

4. **Confirm-to-Download Lead Magnets & YouTube Top-of-Funnel (`/start`, `/yt`, `/resources/[slug]`, `/api/downloads/*`)**
   - Grounded in `vibeacademy/website`'s evolved confirm-delivery funnel:
     - `lead_magnets` and `lead_magnet_claims` tables backed by a private Supabase Storage bucket (`storage_path` is strictly server-side and never returned in client-facing queries).
     - Single confirm-to-download email for unconfirmed claimants; clicking confirm both confirms the newsletter subscription and mints a fresh 7-day single-use SHA-256 hashed download token (`token_used_at` enforces single-use with HTTP 410 Gone on replay, with a 24-hour repeat-confirm grace window for corporate link scanners or dropped downloads).
     - `GET /api/downloads/[token]` redeems the token server-side and redirects to a short-lived (2-minute) Supabase Storage signed URL.
     - Chrome-free, `noindex` `/start` landing page optimized for YouTube video descriptions and pinned comments.
     - First-party short links (`lib/short-links.ts` wired into `next.config.ts`), starting with `/yt` → `/start?utm_source=youtube&utm_medium=bio&utm_campaign=funnel1` and extensible per video or resource.

5. **Hosting, Observability & Ops**
   - **Render**: Node web service defined in `render.yaml` running `npm start` (not Next.js standalone mode, per `vibeacademy/website` CSS/JS reliability lesson), `rm -rf .next/cache` before build plus postbuild CSS canary check, opt-in `[render preview]` PR environments, and Render cron jobs for daily expired-token cleanup and Monday weekly digest.
   - **Supabase**: PostgreSQL with RLS, private Storage bucket for lead-magnet assets, versioned SQL migrations plus `supabase/seed.sql`, and ephemeral PR branches.
   - **Sentry**: `@sentry/nextjs` error monitoring (`sendDefaultPii: false`, source maps enabled, operator alerting).
   - **Plausible Analytics**: Cookie-free analytics via `PlausibleScript` (`NEXT_PUBLIC_PLAUSIBLE_DOMAIN` holding the `pa-<hash>.js` script ID, graceful no-op when unset in local dev/PR previews) plus custom conversion events.
   - **UptimeRobot**: External uptime monitoring covering `/api/health` (keyword `ok`), `/api/health-synthetic/newsletter` (keyword `reachable` — read-only module/handler probe with zero DB writes), and key public routes (`/`, `/blog`, `/start`), documented in a monitoring spec and operator runbook.

### Out of Scope (v1)

- Payments, Stripe Checkout, digital shop, or paid subscriptions
- Courses, shorts course player, memberships, or entitlement gating
- End-user authentication / login accounts (`profiles`, member portals)
- Web-based CMS or admin dashboard UI (all authoring and sends use Git + CLI/runbook)
- Comments, discussions, or community forums
- Automated YouTube Data API sync or dedicated `/videos` gallery (videos embed directly in MDX blog posts in v1)
- Paid ad pixels (TikTok, Meta)

### Core Value Proposition

Reliably turn `@teddykim` YouTube viewers into confirmed, high-intent newsletter subscribers through clean companion technical posts and frictionless confirm-to-download resources on a 100% owned domain.

## Success Metrics

| Metric | Target (3 months) |
|--------|-------------------|
| Primary: Confirmed newsletter subscribers | 250 confirmed subscribers |
| Secondary: Email confirmation rate (`/start` & `/resources/[slug]`) | >= 60% |
| Secondary: YouTube funnel attribution coverage (`/yt` signups) | 100% tagged with `source` + `utm_*` |

## Competitive Analysis

| Competitor | Strength | Weakness | Your Differentiator |
|-----------|----------|----------|---------------------|
| Substack / Beehiiv | Turnkey hosted editor and built-in newsletter delivery | Splits domain/SEO authority, platform lock-in, recurring SaaS cost, limited custom confirm-to-download funnels | 100% owned `teddykim.com` domain, zero SaaS tax, Git-native MDX/markdown authoring, full SQL + UTM attribution |
| Kit (ConvertKit) + Linktree | Mature creator automation and visual landing-page builder | Monthly fees scale with list size; fragmented UX across bio links, blog, and lead-magnet pages | Unified Next.js site with first-party `/yt` short links, `/start`, `/blog`, and Supabase-backed confirm-to-download |
| Static blog alone (Astro / Hugo + form) | Very fast and simple | Requires external glue for double opt-in, token-gated downloads, broadcast idempotency, and bounce suppression | Reuses battle-tested `vibeacademy/website` newsletter, lead-magnet, and observability stack |

## Constraints and Requirements

- **Timeline**: 1 month to MVP launch.
- **Budget**: Lean solo-operator stack (Render, Supabase, Resend, Plausible, Sentry, UptimeRobot).
- **Technical**:
  - Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, Vitest, Playwright BDD.
  - Grounded in `vibeacademy/website` publishing, newsletter, lead-magnet, and observability patterns.
  - Multi-bot Gemba Flow workflow (`tck517` admin/merge, `va-worker` PR author, `va-reviewer` PR review).
  - Never hardcode application URLs — derive origins dynamically from request headers / `window.location.origin` so production and `[render preview]` environments work identically.
- **Content Upstream**: Videos generated in `feature-x/video-studio` and published to the `@teddykim` YouTube channel serve as the primary top-of-funnel traffic source linking to `/yt`, `/start`, `/blog/[slug]`, and `/resources/[slug]`.
- **Team**: Solo operator (Teddy Kim) working with Gemba Flow agents.

## Non-Functional Requirements

| Category | Requirement |
|----------|-------------|
| Security | Strict Supabase RLS (service-role only on newsletter and claim tables); SHA-256 hashed tokens for email confirmation and downloads; raw IPs never stored (SHA-256 hashed); `storage_path` never leaked to clients; Svix webhook signature verification; `INTERNAL_CRON_SECRET` Bearer auth on `/api/internal/*`; Sentry `sendDefaultPii: false`. |
| Performance | Public routes (`/`, `/about`, `/privacy`, `/blog`, `/blog/[slug]`, `/newsletter`, `/newsletter/[slug]`) statically generated or cached; dynamic rendering only where database reads are required (e.g., `/start`, `/resources/[slug]`, API routes). |
| Scalability | Sized for a solo creator newsletter (hundreds to low tens of thousands of subscribers); indexed lookup columns on subscriber email/status/token and send-log pairs; Resend daily quota pre-check guards against runaway batches. |
| Accessibility | Semantic HTML, skip link, keyboard-accessible forms, explicit labels, sufficient color contrast, WCAG AA target across public and capture flows. |
| Reliability | Read-only `/api/health` and `/api/health-synthetic/newsletter` endpoints monitored by UptimeRobot; crash-resumable `newsletter_broadcasts` (`sending` state + UNIQUE `(broadcast_id, subscriber_id)` send log); postbuild CSS canary guard on Render. |

## Dependencies

- **Render**: Web hosting, PR previews, and scheduled cron jobs (`token-cleanup`, `weekly-digest`).
- **Supabase**: PostgreSQL database, RLS, private Storage bucket, and PR preview branches.
- **Resend**: Transactional email (double opt-in, welcome, confirm-to-download) and broadcast sending, plus Svix-signed delivery/bounce/complaint webhooks.
- **Sentry**: Runtime error capture and source-map symbolication.
- **Plausible Analytics**: Privacy-friendly traffic and funnel event tracking.
- **UptimeRobot**: External availability and synthetic probe alerting.
- **`feature-x/video-studio` & `@teddykim` YouTube**: Upstream video creation and top-of-funnel distribution channel.

## Risks and Mitigations

| Risk | Impact | Mitigation |
|------|--------|------------|
| Resend deliverability or daily quota exhaustion blocks broadcasts or confirmation emails | High | Enforce daily quota pre-check with transactional reserve before broadcasts; configure SPF/DKIM/DMARC on sending domain; wire Svix webhook to auto-suppress bounces and complaints before scaling send volume. |
| Low double opt-in confirmation rate (viewers grab lead magnet or bounce without confirming) | High | Use `vibeacademy/website`'s confirm-to-download pattern so the confirmation click itself unlocks the 7-day single-use download token, plus 24h repeat-confirm grace for corporate link scanners. |
| Render memory/OOM or stale Tailwind CSS build cache regressions | Medium | Run `npm start` (never standalone), purge `.next/cache` in `buildCommand`, run postbuild CSS canary check, and apply V8 heap / `MALLOC_ARENA_MAX` guidance learned in `vibeacademy/website`. |
| `INTERNAL_CRON_SECRET` drift or exposure silently breaking crons/broadcasts | Medium | Document rotation checklist across web service and all Render cron jobs; rely on UptimeRobot alerting and manual post-rotation dry-run verification. |
| Duplicate or skipped recipients if a broadcast crashes mid-run | Medium | Transition broadcast to `sending` atomically before send loop; enforce `UNIQUE(broadcast_id, subscriber_id)` in `newsletter_send_log`; fail fast on non-23505 log-insert errors. |
| Hardcoded URLs breaking PR previews or email links | Low | Derive origin from request headers (`X-Forwarded-Host` / `X-Forwarded-Proto`) in routes and use relative destinations in `lib/short-links.ts`. |

## Glossary

| Term | Definition |
|------|------------|
| Companion Post | An MDX blog post on `teddykim.com` paired with a `@teddykim` YouTube video, embedding the video alongside written takeaways, code, and newsletter/lead-magnet CTAs. |
| Confirm-to-Download | Lead-magnet flow where claiming an asset sends a single confirmation email; clicking confirm validates the subscriber and mints a single-use download token for the private file. |
| Issue | A single authored newsletter edition stored in `studio/newsletter/issues/YYYY-MM-DD-slug.md`, compiled into HTML and plain text for `newsletter_broadcasts`, and archived at `/newsletter/[slug]`. |
| Lead Magnet | A downloadable resource (checklist, PDF, template, starter kit) stored in private Supabase Storage and offered via `/start` or `/resources/[slug]` to grow confirmed subscribers. |
| Short Link | A first-party redirect path (e.g., `/yt`) defined in `lib/short-links.ts` that forwards to `/start` with consistent `utm_*` attribution parameters. |
| Synthetic Probe | A read-only GET endpoint (`/api/health-synthetic/newsletter`) checked by UptimeRobot to verify that critical route modules load cleanly without writing to Supabase. |
