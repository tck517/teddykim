# sop-goal-wave-defaults

Standing defaults when the operator invokes `/goal Wave <X>`, `/goal <epic-id>`, `/goal <task-id>`, or `/goal close Wave <X>` without repeating boilerplate instructions.

## Target Resolution (Fail-Closed)

1. **Wave / Epic target (`/goal Wave <X>` or `/goal <epic-id>`):**
   - Resolve against open epics via `bd list --type=epic --status=open --json` (matching epic ID, title, or wave name).
   - **Fail closed:** if `0` or `2+` open epics match, stop and ask the operator instead of guessing or pulling loose trunk beads.
2. **Single trunk task target (`/goal <task-id>` with no parent epic):**
   - Route directly through trunk `/deliver <task-id>` (feature branch -> local review -> PR -> CI -> `pr-reviewer` verdict -> stop for human merge).
3. **Post-merge closeout (`/goal close Wave <X>` or `/goal close <epic-id>`):**
   - Verify `gh pr view <N> --json state,mergedAt` confirms `MERGED`.
   - Run `/validate-epic <epic>` closure mode (batched topological `bd close`), delete the merged local branch (`git branch -d <branch>`), and run `bd dolt push` to sync tracker state. Do **not** create `CompletedTicket-*` entities in Memory MCP (completed work is tracked solely in Beads and `git log`).
   - If `bd close` leaves passive `.beads/` exports dirty before switching to `main`, recover cleanly via `git stash push -m "passive-beads-export"` -> `git switch main` -> `git pull --ff-only` -> `git stash drop` (never pass `.beads/*.jsonl` on CLI or commit passive exports to `main`).

## Pre-Flight & Ride-Along Hygiene

1. **Concurrent-session dirty-tree guard:** Before claiming any bead, check `git status --porcelain`. If anything is modified or untracked outside `.beads/{issues,interactions}.jsonl` and `reports/{session-journals,retros,iterations}/`, **stop** immediately rather than stashing or clobbering another active session's work.
2. **Ride-along reports:** On the epic branch before claiming Bead 1, commit any pending `reports/{session-journals,retros,iterations}/` files as their own `docs(reports): carry session reports onto epic branch` commit with a `Bead: <epic-id>` trailer.
3. **Foundation-bead checkpoint rule of thumb:** Inspect the epic's dependency graph (`bd list --parent <epic> --status all --limit 0 --json`). If a single root bead blocks the rest of the wave **and** introduces a new database schema, state machine, or core interface, deliver that foundation bead first and pause once to summarize the contract for operator sign-off (proceeding hands-off once the operator replies `proceed`); otherwise run the full epic hands-off.

## Epic Execution Loop

1. Discover ready children via `./scripts/epic-ready.sh <epic>` (never plain `bd ready` inside an epic).
2. Inspect `bd show <id> --json` before claiming each bead.
3. Deliver ready beads sequentially via `/deliver <id>`, advancing automatically from bead to bead without asking for confirmation unless a Hard Stop below fires.
4. **`safety:review-required` beads:** Auto-deliver through local `/deliver` and `epic-reviewer`, and highlight them prominently in the final PR summary.
5. Once all children are `committed`, run `/validate-epic <epic>` to open/update the epic PR, run preview BDD + visual smoke (skip visual automatically only when zero UI routes under `app/`, `components/`, or `public/` changed), confirm `gh pr view <pr> --json isDraft` returns `false` (running `gh pr ready <pr>` if needed) in full mode (both preview and non-preview PRs), and obtain `epic-reviewer`'s verdict before reporting ready for human merge.
6. **Unprovisioned preview or BDD suite:** If Render preview secrets (`RENDER_API_KEY` / `RENDER_SERVICE_ID`) or the Playwright `e2e/` BDD suite are not yet provisioned on a foundation epic, **never** fake `bdd:pass` or silently skip visual smoke — stop and ask the operator whether to validate via local production build (`rm -rf .next/cache` + `npm run build` + `npm run start`) + `browser` visual smoke + `pr-reviewer` review, or pause to configure secrets first.

## Hard Stops (Pause and Ask Immediately)

Stop automatically and ask the operator if **any** of the following fires:

1. **Restricted label:** Bead carries `human-ops`, `checkpoint:preview`, or `safety:hot`.
2. **Live external sends or paid/external API side effects:** Any step that sends real email or triggers live external side effects (e.g., live Resend broadcasts, production webhook replays).
3. **Adjudication escalation:** `review-adjudicator` returns `ESCALATE`, hits Round 3 `REMEDIATE`, or files `2+` real backlog-bead `DEFER`s on one bead (`category: hardening`, `2+` recurrence promotions, or stuck-bead deferred `ACTION`s — routine Memory MCP `polish`/`refactor` deferrals per `sop-review-suggestions-to-memory.md` §3 do **not** trigger this stop).
4. **Repeated gate failure:** The same test or validation gate fails twice in a row.
5. **UI visual smoke failure:** `browser` visual verification fails or cannot attach (e.g., `DevToolsActivePort` `ENOENT`) on an epic touching `app/`, `components/`, or `public/` — never silently auto-skip with `--skip-visual`; stop and ask the operator.
6. **Ambiguity or external infra mutation:** Wave resolves to `0` or `2+` epics, unexpected dirty working tree, or a step requires mutating live external dashboards/secrets (`Render`, `Supabase`, `Resend`, `Sentry`, `Plausible`, `UptimeRobot`).

## Standing Invariant Spot-Checks (Before `/validate-epic`)

- `rm -rf .next/cache` + `npm run build` succeeds with `css-canary: OK`; `render.yaml` retains non-standalone `npm start` and `rm -rf .next/cache`.
- WCAG 2.1 AA (`a11y_target: WCAG-AA`, desktop `1280px` and mobile `390px` reflow, single `<main>`, semantic headings, visible skip-link focus) verified for public UI routes (invoke `a11y-engineer` on substantial UI PRs).
- Schema changes ship versioned SQL migrations in `supabase/migrations/` and updated `supabase/seed.sql`, strict RLS (zero `anon`/`authenticated` policies on private tables), and service-role client instantiated only in `lib/supabase/service.ts`.
- Newsletter, lead-magnet, webhook, and cron routes enforce SHA-256 token/IP hashing (never storing or logging raw tokens or IPs), `lead_magnets.storage_path` non-leakage, Svix signature verification before side effects, `INTERNAL_CRON_SECRET` Bearer 401 guard, `sanitize-html` on public `/newsletter/[slug]` (`status = 'sent'` and `is_public = true`), `sendDefaultPii: false` in Sentry, and zero hardcoded application URLs.
- Created/modified modules stay `<= 500` lines; time-window tests anchor to `Date.now()` (no brittle hardcoded calendar dates).

## Non-Negotiable Boundaries & Final Report

- Never merge PRs and never `bd close` (outside verified post-merge closeout). Run `bd dolt push` automatically at logical milestones (after bead creation, after `/plan-iteration` Pass 2 wiring, and after verified epic/ticket closure); `safety-guard.sh` allows `bd dolt push` and keeps `bd dolt pull` behind operator confirmation.
- When validation finishes, report:
  - Clickable PR link (Markdown link, never backticked)
  - Per-bead commit list
  - Any `safety:review-required` beads highlighted for human review
  - Any deferred backlog beads and logged Memory MCP `Suggestion-*` entities
  - Reviewer verdict (`epic-reviewer`, or `pr-reviewer` when operator-routed on an unprovisioned foundation PR)
  - **Operator Deploy / Env Order** checklist whenever any bead adds or modifies fail-closed or service-scoped environment variables
