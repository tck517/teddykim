<!-- FRAMEWORK:START -->
# Gemba Flow — Antigravity Project Template

## CRITICAL RULES — Read These First

1. **Never commit directly to `main`.** Trunk beads use `feature/<bead-id>-short-description`; epic-branch work uses `epic/<epic-id>-short-description` (`docs/EPIC-BRANCH-WORKFLOW.md`). All changes go through pull requests.
2. **All tests must pass before pushing.** Never use `git push --no-verify`. Fix the failing checks instead.
3. **Conventional commits required.** Format: `<type>(<scope>): <subject>`. See `.agents/plugins/gembaflow-flow/skills/commit/SKILL.md` for types, scopes, and the `[render preview]` commit-subject guard.
4. **Only humans merge PRs.** Agents create PRs and review them (`APPROVE` on GO, comment-only on NO-GO). Humans approve and merge.
5. **Switch accounts before PR operations.** `.agents/plugins/gembaflow-flow/hooks/ensure-github-account-agy.sh` switches accounts automatically and refuses mixed worker/reviewer commands.
6. **No emojis in ASCII tables.** They break column alignment. Emojis OK in prose and headings.
7. **One canonical location per fact.** Don't duplicate content across `AGENTS.md`, agent files, and skills.
8. **Never hardcode application URLs.** Use `window.location.origin` (client-side) or request headers (server-side) so code works in production and PR preview environments.
9. **Beads (`bd`) is the only issue tracker.** No `gh issue create`, no markdown TODO lists. PRs stay on GitHub; PR bodies cite `Bead: <id>` (never `Closes #N`) and carry the bead's `safety:*` label. See "Work-Item Tracking (Beads)" below.
10. **bd mechanical hygiene.** Never `bd edit` / `bd create-form` (interactive — blocked by `safety-guard.sh`); always `bd update` flags; always `--json` when parsing; never read or mutate `.beads/*.jsonl`; `bd note` for scope amendments, never description rewrites. Workers never `bd close` — only the orchestrator/human path closes, after `gh pr view <N> --json state,mergedAt` confirms the merge.

---

## Delivery Workflows

> **TL;DR:** Two complementary paths over the same `bd` tracker and safety model.

- **Epic-Branch Flow (`/explain-bead`, `/deliver`, `/validate-epic`):** One `epic/<epic-id>-*` branch per epic, one local reviewed commit per bead (`bead-worker` → `bead-reviewer` → `review-adjudicator`), opt-in `[render preview]` + Playwright BDD + `browser` visual verification, and `epic-reviewer` PR review. Canonical spec: `docs/EPIC-BRANCH-WORKFLOW.md`.
- **Trunk Mode (`/work-ticket`, `/deliver` on loose beads, `/review-pr`, `/quick-fix`):** One `feature/<bead-id>-*` branch per bead, green CI (`npm run lint && npm run typecheck && npm test && npm run validate`), `pr-reviewer` GO (`--approve`) or NO-GO (comment), human merge.
- **Orchestration (`run_workflow`):** `/drain` (`workflows/drain_runner.py`) for queued backlog delivery and `/swarm-variants` (`workflows/swarm_variants.py` with Antigravity `workspace: "share"` isolation) for parallel implementation variants.
- **UI Exploration (`/mockup`):** Generates a throwaway-safe HTML mockup + `mockup.meta.yaml` sidecar from `docs/PRODUCT-REQUIREMENTS.md` before architecture and agent specialization.

### Pre-push Hook (REQUIRED)

```bash
git config core.hooksPath scripts/hooks
```

Auto-detects the language stack and runs lint (including `markdownlint-cli2` when installed) + tests before push. **`--no-verify` is forbidden.**

---

## Agent Configuration (`.agents/plugins/gembaflow-flow/`)

> **TL;DR:** 16 subagents with non-overlapping authority; hooks enforce hard boundaries.

### Account Switching & Safety Hooks

- **`safety-guard.sh`**: Denies `gh pr merge`, `git push --no-verify`, `bd edit`/`create-form`/`delete`, direct `.beads/*.jsonl` reads/writes, and secret file reads/writes; asks before `bd dolt push/pull`, `bd init`, `bd close`, plain `git push --force`, and `curl`.
- **`ensure-github-account-agy.sh`**: Reads `GEMBAFLOW_WORKER_ACCOUNT` / `GEMBAFLOW_REVIEWER_ACCOUNT` (or `.gembaflow-config.json` `.bot.{worker,reviewer}`).
- **`session-start-agy.sh` & `stop-render-boards-agy.sh`**: Refresh `.gembaflow-boards/{kanban,techtree}.html` and inject `bd prime`.

### Memory MCP (Optional, Machine-Local)

Completed work is tracked solely in Beads (`bd` + `git log` — do **not** create `CompletedTicket-*` entities). Configure a **machine-local** persistent Memory MCP server (with explicit `MEMORY_FILE_PATH` outside this repo) for `ReviewSuggestion` (`Suggestion-*`), `Pattern-*`, `Lesson-*`, `Decision-*`, and `Project-*` anchors (`docs/MEMORY-ARCHITECTURE.md`). Always `search_nodes` before `create_entities`, append `origin: <repo> · YYYY-MM-DD · <writer>`, and link `originated_in -> Project-<repo>`.

---

## Work-Item Tracking (Beads)

Beads (`bd`) is the sole tracker (critical rules 9-10). Issues live in `.beads/embeddeddolt/` and sync via `bd dolt push/pull` (`refs/dolt/data`). `.beads/issues.jsonl` and `.beads/interactions.jsonl` are passive exports. `beads-board` MCP App and `.gembaflow-boards/{kanban,techtree}.html` render read-only boards.

| Board concept | Beads |
|---------------|-------|
| Backlog | `bd list --status=open` (open, minus ready) |
| Ready | `bd ready --type=task --limit 0`; inside an epic `./scripts/epic-ready.sh <epic-id>` |
| In Progress | `bd update <id> --claim --json` (atomic) |
| Committed (epic) | claimed + `committed`, `commit:<sha>` |
| In Review | claimed + `in-review`, `pr:<N>` |
| Done | `bd close <id> --reason="PR #N merged to main after GO review"`, only after `gh pr view <N> --json state,mergedAt` confirms |
| Icebox | `bd update <id> --status=deferred` |
| Epic / ADR / Spike | `--type=epic` / `--type=decision` / `--type=spike` |
| Blocks | `bd dep add <blocked> --blocked-by <blocker>`; then `bd dep cycles --json` is `[]` |
| Epic membership | `--parent <epic-id>` (grouping, never blocking) |

Label vocabulary, JSON hygiene, and anti-Goodhart guardrails: `docs/BEADS-CONVENTIONS.md`. Upgrade and branch-switch recipes: `docs/BEADS.md`.

---

## Formatting & Chat Preferences

- **Chat links & structure (`rules/AGENTS.md`):** Format PR references and web URLs as clickable Markdown links (never backticked), and omit `Result:` footers in direct operator chat replies. Keep structured `Result:` blocks inside subagent-to-orchestrator handoffs.
- **ASCII tables:** No emojis inside tables; use GitHub-flavored Markdown with language-tagged fences.
- **Assistant Mode Resolution:** Resolved via `.gembaflow-config.json` `"assistantMode"` overridden by `.gembaflow-meta/mode.local` (gitignored), loading `.agents/plugins/gembaflow-flow/skills/mode/references/<name>.md` for the main session only.
<!-- FRAMEWORK:END -->

---

## Project-Specific Configuration

### Project Information

- **License**: BSL 1.1 (converts to Apache 2.0 after 3 years per release)
- **Project Name**: `teddykim.com` (Companion Publishing & Newsletter Hub for `@teddykim`)
- **Repository**: <https://github.com/tck517/teddykim>
- **Issue Tracker**: beads (`bd`, prefix `tk`) — see "Work-Item Tracking (Beads)"; boards render to `.gembaflow-boards/`
- **Tech Stack**: Next.js 15 (App Router), React 19, TypeScript 5, Tailwind CSS v4, MDX (`@mdx-js/mdx` + `gray-matter`), Resend (email + Svix webhooks), Sentry, Plausible Analytics, Vitest, Playwright BDD, hosted on Render
- **Database**: Supabase (PostgreSQL with RLS + private Storage bucket `lead-magnets`) — ephemeral PR databases via branching
- **Organization**: `tck517`
- **Bot Accounts**: Worker `va-worker`, Reviewer `va-reviewer`

### Build & Test Commands

```bash
npm run dev          # Dev server (Next.js on port 3000)
npm run lint         # ESLint
npm run typecheck    # tsc --noEmit
npm test             # Vitest
npm run validate     # Local CI mirror (markdownlint, json, version parity)
npm run build        # Production build (non-standalone + CSS canary postbuild)
```

### Definition of Ready

A bead is ready when it has: clear title, description with context, the 4 Power
Sections (`docs/TICKET-FORMAT.md`), testable acceptance criteria, effort label
(`effort:S/M/L/XL`), priority (P0–P3), and no unmet dependencies
(`bd dep list <id>` clean). Note `bd ready` checks only open+unblocked — DoR
completeness is a grooming judgment, not a query.

### Definition of Done

A bead is done when: all acceptance criteria met, GO posted (review comment +
`verdict:go` label on the bead), tests passing, no lint/type errors, PR merged
to main by a human, and the bead closed with provenance
(`bd close <id> --reason="PR #N merged to main after GO review"`).

Project-specific additions (see `docs/TECHNICAL-ARCHITECTURE.md`):
- Schema changes require a versioned SQL migration in `supabase/migrations/` and a `supabase/seed.sql` update.
- Newsletter/download routes require unit tests covering security invariants (RLS service-role only, SHA-256 token/IP hashing, `storage_path` non-leakage, Svix signature failure, `INTERNAL_CRON_SECRET` 401).
- Public UI changes meet WCAG 2.1 AA (`a11y_target: WCAG-AA`).

---

<!-- FRAMEWORK:START -->
## Reference

> Detailed documentation lives in `docs/`. Consult as needed.

| Document | Contents |
|----------|----------|
| `docs/AGENTIC-CONTROLS.md` | 8-layer defense-in-depth controls |
| `docs/CONTEXT-OPTIMIZATIONS.md` | Context engineering principles |
| `docs/SENTRY-SETUP.md` | Sentry + GitHub integration setup |
| `docs/CI-CD-GUIDE.md` | Workflows, secrets, troubleshooting |
| `docs/PLATFORM-GUIDE.md` | Deployment platform options and setup |
| `docs/GETTING-STARTED.md` | First-time setup walkthrough |
| `docs/FAQ.md` | Common questions for non-engineers |
| `docs/TICKET-FORMAT.md` | Agentic PRD Lite ticket format (canonical) |
| `docs/PATTERN-LIBRARY.md` | Known solutions for Render/Supabase/GitHub silent failures |
| `docs/ARTIFACT-FLOW.md` | Artifact flow diagrams and authority matrix |
| `docs/AGENT-WORKFLOW-SUMMARY.md` | Complete workflow documentation |
| `docs/MAINTENANCE.md` | Weekly audit and maintenance guide |
| `docs/DISTRIBUTION.md` | Framework/user-content boundary classification |
| `docs/BEADS.md` | bd version pin, install, init sequence, upgrade procedure, fork migration |
| `docs/BEADS-CONVENTIONS.md` | Canonical beads label vocabulary + agent/renderer conventions |
| `docs/MEMORY-ARCHITECTURE.md` | 3-layer memory model: Beads tracker, procedural rules, optional shared Memory MCP + `ReviewSuggestion` lifecycle |
| `scripts/doctor.sh` | Local diagnostic script (standalone) |

### Slash Commands

| Command | Description |
|---------|-------------|
| `/groom-backlog` | Groom beads: DoR, priorities, dependency wiring (`bd ready` is the outcome) |
| `/explain-bead` | Read-only ELI5 of a bead and where it lands |
| `/deliver` | Implement, locally review, adjudicate, commit (and PR in trunk mode) |
| `/validate-epic` | Run local gate, preview + BDD + `browser` check, and `epic-reviewer` |
| `/mockup` | Generate HTML mockup + `mockup.meta.yaml` sidecar from PRD |
| `/swarm-variants` | Run N parallel implementations via `run_workflow` (`workspace: "share"`) |
| `/work-ticket` | Claim the next ready bead and implement |
| `/review-pr` | Review PRs for beads labeled in-review |
| `/retro` | Evidence-backed Sailboat retrospective with optional upstream feedback |
| `/prune-memory` | Review and archive stale Memory MCP entities |
| `/review-to-tickets` | Manual escape hatch: convert `/review-pr` Suggestions into backlog beads |
| `/board-refresh` | Regenerate the kanban + tech-tree HTML projections from bd state |
| `/check-milestone` | Check milestone progress |
| `/research` | Market research with web search |
| `/jtbd` | Jobs-to-be-Done user analysis |
| `/positioning` | Product positioning analysis |
| `/evaluate-feature` | Evaluate feature for strategic fit |
| `/release-decision` | Go/no-go decision |
| `/sprint-status` | Board health overview |
| `/test-feature` | Create test plan and validate |
| `/architect-review` | Architectural guidance |
| `/lock-scope` | Lock MVP scope |
| `/doctor` | Environment health check (local + remote) |
| `/upgrade` | Upgrade framework files to latest release |
| `/mode` | Select, list, or inspect the assistant mode for the main session |
<!-- FRAMEWORK:END -->
