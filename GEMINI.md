# Gemini / Google Antigravity instructions for LearningHub

Read and follow the repository-wide `AGENTS.md` before editing code, using the terminal, or managing GitHub.

Use the authenticated local workspace for Git operations. **The ChatGPT GitHub connection is not automatically shared with Antigravity.** At the start of a task, inspect the working tree, branch, remotes, and `origin/main`; then verify local GitHub CLI authentication with `gh auth status --hostname github.com` and repository permission with `gh repo view Pritamchaurasiya/Learning_Hub --json nameWithOwner,viewerPermission`. Never display or paste tokens.

Work only on focused feature/fix branches created from current `origin/main`. Do not push or commit directly to `main`, force-push, discard user changes, bypass required checks, or attempt another credential path after an access-denied response. If local GitHub authentication or permission is missing, stop and give the owner the exact required action.

Before PR creation, inspect the full diff and run relevant tests. Verify all required checks with `gh pr checks <number> --watch`. Merge only when the user has requested it and all required checks/reviews pass. Follow `AGENTS.md` for the canonical CI, deployment verification, migration safety, and reporting requirements.
