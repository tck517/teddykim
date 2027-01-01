#!/usr/bin/env bash
#
# check-css-canary.sh — fail the build if the compiled Tailwind CSS is stale.
#
# Render's build cache can ship a frozen CSS artifact missing utility classes
# introduced by newer components. Tests and CI cannot catch this — jsdom never
# sees compiled CSS and CI always builds cold. This canary runs as postbuild
# and asserts that core utilities used by the root layout and site chrome are
# present in the emitted stylesheet, so a stale-cache build fails loudly.
#
# Maintenance: if you introduce a NEW Tailwind utility on a layout-critical
# element, add it to CANARIES. If a canary class is legitimately removed from
# the codebase, remove it here in the same PR.

set -euo pipefail

CSS_DIR=".next/static/css"

CANARIES=(
  ".min-h-screen"  # app/layout.tsx body shell
  ".flex"          # app/layout.tsx, SiteHeader, SiteFooter
  ".border-b"      # SiteHeader bottom hairline
  ".max-w-6xl"     # SiteHeader & SiteFooter container
  ".sr-only"       # app/layout.tsx skip link
  ".rounded"       # SiteHeader brand mark & Subscribe CTA
)

if [ ! -d "$CSS_DIR" ]; then
  echo "css-canary: FAIL — $CSS_DIR does not exist (did next build run?)" >&2
  exit 1
fi

shopt -s nullglob
css_files=("$CSS_DIR"/*.css)
if [ ${#css_files[@]} -eq 0 ]; then
  echo "css-canary: FAIL — no CSS files in $CSS_DIR" >&2
  exit 1
fi

missing=()
for canary in "${CANARIES[@]}"; do
  if ! grep -qF "$canary" "${css_files[@]}"; then
    missing+=("$canary")
  fi
done

if [ ${#missing[@]} -gt 0 ]; then
  echo "css-canary: FAIL — compiled CSS is missing: ${missing[*]}" >&2
  echo "This usually means a stale Tailwind build cache." >&2
  echo "Fix: clear the build cache (Render: 'Clear build cache & deploy';" >&2
  echo "local: rm -rf .next) and rebuild." >&2
  exit 1
fi

echo "css-canary: OK — ${#CANARIES[@]} canary utilities present in $(basename "${css_files[0]}")"
