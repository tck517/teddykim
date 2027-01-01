# Product Roadmap

## Overview

`teddykim.com` will launch its MVP within **1 month**, grounded directly in the publishing, newsletter, lead-magnet, and observability patterns proven in `vibeacademy/website`. Phase 1 delivers a complete owned-audience funnel from `@teddykim` YouTube videos (`feature-x/video-studio`) to confirmed newsletter subscribers, with zero payments, courses, or admin-UI bloat. Phases 2 and 3 layer on publishing ergonomics and scale only after the core YouTube-to-newsletter loop is live and measuring real confirmation rates.

## Phase 1: MVP

- **Target**: 1 month from kickoff (target launch: February 2027)
- **Goal**: Ship the production `teddykim.com` publishing hub, connect `@teddykim` YouTube traffic via `/yt` and `/start`, and deliver the end-to-end confirm-to-download newsletter engine.

### Features

| Feature | Priority | Status |
|---------|----------|--------|
| Core Next.js 15 foundation, design system, `/`, `/about`, `/privacy`, Render + Supabase + Sentry + Plausible + `/api/health` | P0 | Backlog |
| MDX blog engine (`/blog`, `/blog/[slug]`, `<Video provider="youtube" />`, draft visibility guard, OpenGraph, `/sitemap.xml`) | P0 | Backlog |
| Newsletter subscribe/confirm/unsubscribe engine (Supabase schema + RLS, Resend double opt-in, hashed tokens, UTM attribution, welcome email, IP rate limiting) | P0 | Backlog |
| Confirm-to-download lead magnets + YouTube funnel (`/start`, `/yt` short links, `/resources/[slug]`, `/api/downloads/*`, private Supabase Storage) | P0 | Backlog |
| Newsletter issue compiler + broadcast send route + Svix Resend webhook + public `/newsletter` and `/newsletter/[slug]` archive | P0 | Backlog |
| UptimeRobot synthetic probes (`/api/health-synthetic/newsletter`), daily token-cleanup cron, Monday weekly funnel-pulse digest cron, and launch runbook | P1 | Backlog |

### Success Criteria

- [ ] `teddykim.com` live on Render with green `/api/health`, `/api/health-synthetic/newsletter`, Sentry, and Plausible tracking
- [ ] First `@teddykim` companion blog post (with YouTube embed) and first lead magnet published in production
- [ ] End-to-end funnel verified: `/yt` → `/start` → email received → confirm click → single-use download delivered → replay returns `410 Gone`
- [ ] First newsletter issue compiled, dry-run tested, broadcast via Resend, and archived at `/newsletter/[slug]`
- [ ] On track toward **250 confirmed newsletter subscribers** within 3 months post-launch (target >= 60% confirmation rate)

## Phase 2: Iteration

- **Target**: Post-MVP (Months 2–3 post-launch)
- **Goal**: Reduce publishing friction between `feature-x/video-studio` and `teddykim.com`, and sharpen conversion visibility using real subscriber data.

### Features

| Feature | Priority | Status |
|---------|----------|--------|
| Video-to-blog publishing ergonomics (helper scripts/skills turning `feature-x/video-studio` metadata/transcripts into MDX blog drafts and newsletter issues) | P1 | Backlog |
| Per-video short-link registry and lead-magnet catalog page (`/resources`) | P1 | Backlog |
| RSS feed (`/rss.xml`) and expanded Plausible funnel conversion goals | P2 | Backlog |
| Re-confirmation nudge route/runbook if a pending subscriber backlog accumulates | P2 | Backlog |

### Success Criteria

- [ ] Weekly publishing turnaround (video release → companion post + newsletter issue) streamlined to a repeatable low-friction workflow
- [ ] Source and UTM campaign comparison cleanly highlights top-converting `@teddykim` videos

## Phase 3: Growth

- **Target**: Months 3–6+ post-launch
- **Goal**: Expand discovery and monetization options only if subscriber volume and reader feedback validate demand.

### Features

| Feature | Priority | Status |
|---------|----------|--------|
| Dedicated `/videos` hub or automated YouTube playlist indexing (when catalog volume justifies it) | TBD | Backlog |
| Optional paid digital products, courses, or sponsorships (explicitly deferred from v1) | TBD | Backlog |

## Milestone Definitions

| Milestone | Criteria | Target Date |
|-----------|----------|-------------|
| M1: MVP Launch | All Phase 1 P0/P1 features live on `teddykim.com`, first companion post + lead magnet live, UptimeRobot green | Month 1 (Feb 2027) |
| M2: First 100 Confirmed Subscribers & Weekly Issue Cadence | 100 confirmed subscribers, 4+ consecutive weekly issues sent, bounce/complaint webhook verified live | Month 2 (Mar 2027) |
| M3: 250 Confirmed Subscribers | 250 confirmed subscribers reached with >= 60% confirmation rate and full `/yt` UTM attribution | Month 3 (Apr 2027) |

## Constraints and Risks

| Risk | Phase | Mitigation |
|------|-------|------------|
| Resend deliverability or daily quota limits | 1 | Quota pre-check with transactional reserve; SPF/DKIM/DMARC verification; Svix bounce/complaint suppression |
| Low double opt-in confirmation rate | 1 | Confirm-to-download flow unlocks asset on confirm click, plus 24h repeat-confirm grace window |
| Render build/cache or runtime memory regressions | 1 | `npm start` (no standalone), `rm -rf .next/cache`, postbuild CSS canary, heap/`MALLOC_ARENA_MAX` tuning |
| `INTERNAL_CRON_SECRET` drift across web + crons | 1 | Single rotation checklist covering web service, `token-cleanup`, and `weekly-digest` crons |
| Publishing friction slows video-to-blog cadence | 2 | Keep v1 authoring Git-native, then automate draft scaffolding from `feature-x/video-studio` in Phase 2 |

## Dependencies

```text
Phase 1: MVP
    (foundation + blog + newsletter + lead magnets + ops)
    |
    v
Phase 2: Iteration
    (real @teddykim funnel data + video-studio ergonomics)
    |
    v
Phase 3: Growth
    (validated subscriber base + audience demand)
```

## Revision History

| Date | Change | Author |
|------|--------|--------|
| 2027-01-01 | Initial roadmap creation via Gemba Flow bootstrap (grounded in `vibeacademy/website`) | Teddy Kim + Antigravity |
