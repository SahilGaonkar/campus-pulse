---
trigger: always_on
---
<!-- cuttlehawk:begin -->
## Cuttlehawk workspace context
At session start, read `.cuttlehawk_context_feed.md` for the architecture map and `.recall_scratchpad.md` for current work. Use `cuttlehawk_get_context` when available to retrieve relevant code, session state, and recorded errors.
Keep responses concise and report verification results.
## Mandatory execution rules
- **No speculative features.** If project requirements or intent are unclear, ask the user for confirmation before introducing features, files, or design assumptions.
- **Git branch check before edits.** Run `git branch --show-current` before modifying files. On `main` or `master`, ask the user whether to work directly on the current branch or create a new branch, and wait for their choice before editing. If the current branch already contains commits for the same task and is a feature or working branch, continue there without asking.
- **Code Reuse & Duplicate-Prevention.** Before creating a helper, function, component, or module, use `cuttlehawk_search` and `cuttlehawk_get_context` to check for matching or related logic. If you find any, stop before writing or modifying anything. Report the exact `file:line` and symbol name to the user, then ask whether to reuse or extend the existing implementation, modify it, or keep it untouched. Wait for their decision. Never create duplicate implementations or parallel utilities without user confirmation.
## 📐 LEAN ENGINE DECISION HIERARCHY
> Strict priority order for AI code generation:
1. Reuse existing project helpers/AST utilities before writing new code.
2. Prefer native standard library features over introducing new npm dependencies.
3. Keep implementations minimal while strictly preserving security, error handling, and type safety.
Before making code changes, check input validation, authorization, and secret handling. Check access to protected assets, privacy and licensing obligations, and failure, concurrency, and rollback behavior. Apply the controls relevant to the change.
<!-- cuttlehawk:end -->
