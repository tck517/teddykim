-- supabase/seed.sql
--
-- Local development and Supabase preview branch seed data ONLY.
-- NEVER run against production.
--
-- Idempotency: Safe to re-run via ON CONFLICT ... DO NOTHING.

-- 1. Sample active lead magnet for /start and /resources/video-companion-starter-kit
INSERT INTO public.lead_magnets (slug, title, description, storage_path, active)
VALUES (
  'video-companion-starter-kit',
  'Video Companion Starter Kit',
  'Checklists and templates from @teddykim video companions to help you ship faster with practical workflows.',
  'video-companion-starter-kit/starter-kit.pdf',
  true
)
ON CONFLICT (slug) DO NOTHING;

-- 2. Sample newsletter broadcasts (draft, sent public, and sent non-public)
INSERT INTO public.newsletter_broadcasts (
  id,
  slug,
  is_public,
  subject,
  preview_text,
  html_body,
  text_body,
  status,
  sent_at,
  recipient_count,
  sent_count,
  bounced_count
)
VALUES
  (
    '11111111-1111-4111-8111-111111111101',
    'draft-welcome-issue',
    true,
    'Draft: Welcome to the teddykim.com newsletter',
    'Sample draft broadcast for local and preview testing.',
    '<p>This is a sample draft newsletter edition for local and preview testing.</p>',
    'This is a sample draft newsletter edition for local and preview testing.',
    'draft',
    NULL,
    0,
    0,
    0
  ),
  (
    '11111111-1111-4111-8111-111111111102',
    '2027-01-01-welcome-issue',
    true,
    'Welcome to the teddykim.com newsletter',
    'How practical video companions, templates, and weekly notes fit together.',
    '<p>Welcome to the teddykim.com newsletter. This sample sent issue populates the public archive in local and preview environments.</p>',
    'Welcome to the teddykim.com newsletter. This sample sent issue populates the public archive in local and preview environments.',
    'sent',
    '2027-01-01T14:00:00Z',
    1,
    1,
    0
  ),
  (
    '11111111-1111-4111-8111-111111111103',
    'internal-smoke-test',
    false,
    'Internal smoke test broadcast',
    'Non-public sent broadcast that must stay hidden from /newsletter and sitemap.',
    '<p>Internal smoke test broadcast. Must not appear on the public archive.</p>',
    'Internal smoke test broadcast. Must not appear on the public archive.',
    'sent',
    '2027-01-01T15:00:00Z',
    1,
    1,
    0
  )
ON CONFLICT DO NOTHING;
