---
name: project-memory
description: "Project operational memory references: durable conventions, chat formatting preferences, and lessons learned."
---

# Project Operational Memory

Store durable project conventions, post-mortem lessons, and operator preferences as short topic files under `.agents/plugins/gembaflow-flow/skills/project-memory/references/` and index them in `.agents/plugins/gembaflow-flow/rules/AGENTS.md`.

## Included References

- `references/feedback-chat-output-format.md` — clickable Markdown links for PRs/URLs (never backticked), omit `Result:` footers in direct operator chat replies while keeping `Result:` blocks in subagent-to-orchestrator handoffs.
- `references/sop-review-suggestions-to-memory.md` — route non-blocking review suggestions to Memory MCP (`ReviewSuggestion`) by default, reserving `bd create` for hardening/security, stuck-bead deferred `ACTION`s, and `>= 2` recurrences.
- `references/sop-approval-ergonomics.md` — file-backed CLI inputs, zero shell metacharacters, no inline interpreters under `BypassSandbox: true`, single literal commands, and batched `bd close`.
- `references/sop-goal-wave-defaults.md` — standing `/goal` wave defaults, fail-closed target resolution, hard stops, `teddykim.com` invariant checks, and automated `bd dolt push` milestones.
