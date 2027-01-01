# sop-approval-ergonomics

Always-allow CLI ergonomics contract for both main orchestrators and subagents in `tck517/teddykim`. Keeping every `run_command` call free of shell metacharacters, inline interpreters, and chained invocations lets Antigravity's binary+subcommand prefix matching (`git commit`, `bd note`, `npm test`) generalize cleanly instead of re-prompting for exact-string approvals on every step.

## Root Causes Eliminated

1. **Shell chaining (`&&`, `||`, `;`, `|`):** Disables Antigravity prefix matching and blocks auto-approval on sequential gates.
2. **Metacharacters (`;`, `&`, `|`, `$`, backticks, newlines) inside `-m`, `-d`, or inline note strings:** Forces exact-string approval prompts even on `git commit`, `bd note`, `bd create`, and `gh pr create`/`comment`.
3. **Inline interpreters or regex pipes (`node -e`, `python3 -c`, `bash -c`, `grep ... | ...`, `rg "a|b"`) under `BypassSandbox: true`:** Breaks prefix matching across multi-line read-only checks.
4. **One-bead-at-a-time `bd close` during epic closure:** Triggers `safety-guard.sh`'s `ask` confirmation `N+1` times instead of `1`–`2` batched calls.

## Mandatory Rules for All Agents (`main` + subagents)

1. **One literal command per `run_command` call:** Never join commands with `&&`, `||`, `;`, or `|` under `BypassSandbox: true`. Invoke `npm run lint`, `npm run typecheck`, `npm test`, `npm run validate`, and `npm run build` sequentially as standalone calls.
2. **Use file-backed inputs (`write_file` + flag) for all prose, commits, notes, descriptions, and PR bodies:**
   - **Commits:** write the commit message to `<Artifact Directory Path>/scratch/<name>.txt` via `write_file` and run `git commit -F <path>`. Never embed `;`, `&`, `$`, backticks, or newlines in `-m`.
   - **Bead notes:** write multi-word/punctuated notes to a scratch file and run `bd note <id> --file <path>` (prefer clean punctuation with commas rather than `;` even in short inline notes).
   - **Bead creation:** keep `--title` plain text (use `and` instead of `&` or `;`) and pass `--body-file <scratch-path>` instead of multi-sentence `-d "..."`.
   - **GitHub PRs & comments:** write bodies with `write_file` and pass `gh pr create ... --body-file <path>` and `gh pr comment <N> --body-file <path>`.
3. **Avoid inline interpreters & regex pipes when `BypassSandbox: true`:** Prefer `read_file` with `StartLine`/`EndLine`, or plain fixed-string `rg -F <literal-term> <dir>` (one literal search term per call). Never run `node -e`, `python3 -c`, `bash -c`, or `rg`/`grep` containing `|` / `\|` unsandboxed.
4. **Batch `bd close` per topological wave:** In `/validate-epic` closure mode, pass all dependency-ready committed children in a single call (`bd close <c1> <c2> <c3> --reason="PR #<N> merged to main (epic <epic>) <suffix>"`) rather than closing one bead per call.
5. **Keep `gh auth switch --user ...` standalone:** Always run `gh auth switch --user ...` in its own call separate from `gh pr ...` (`ensure-github-account-agy.sh` auto-switches cleanly on single `gh pr create/comment/review` calls).
6. **Sync tracker pushes automatically at logical milestones:** Run `bd dolt push` automatically after bead creation, `/plan-iteration` Pass 2 wiring, and verified epic/ticket closure (`safety-guard.sh` allows `bd dolt push` and keeps `bd dolt pull` behind `ask`).
