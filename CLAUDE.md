# Claude Code instructions for LearningHub

Read and follow the repository-wide `AGENTS.md` before editing code or running Git commands.

**You must use the local workspace and the authenticated local GitHub CLI for GitHub operations.** Do not assume ChatGPT's GitHub connection is available to this terminal, and do not claim a remote action completed unless you have verified it.

At the start of a task:
1. Inspect `git status`, current branch, remotes, and the latest `origin/main`.
2. Run `gh auth status --hostname github.com` and confirm the authenticated login and repository permission. Never reveal tokens.
3. If authentication or permissions are missing, stop and ask the owner to sign in or grant the minimum required access. Do not work around access controls.
4. Create a focused branch from current `origin/main`; do not edit, commit, or push directly to `main`.

Before creating/updating a PR, inspect the full diff, run relevant local tests, push only the task branch, and verify the PR's checks with `gh pr checks <number> --watch`. Merge only when the user has requested it and all required checks/reviews pass. Follow `AGENTS.md` for merge strategy, database safety, CI/CD verification, and honest reporting.
