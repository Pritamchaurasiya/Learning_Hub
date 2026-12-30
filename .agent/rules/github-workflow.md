---
trigger: always_on
description: Mandatory safe GitHub authentication, branch, pull request, CI, and deployment workflow for LearningHub.
---

# LearningHub GitHub engineering workflow

Always follow the root `AGENTS.md`. This rule applies whenever the task involves code changes, branches, commits, pushes, pull requests, merges, GitHub Actions, or deployments.

## Critical credential boundary

- Antigravity's local terminal uses its own local Git and GitHub CLI authentication.
- The ChatGPT connected GitHub integration is a separate credential path. Access in ChatGPT does not authenticate Antigravity.
- Before any remote write, verify the local account with `gh auth status --hostname github.com`, `gh api user --jq .login`, and `gh repo view Pritamchaurasiya/Learning_Hub --json nameWithOwner,viewerPermission,defaultBranchRef`.
- If authentication or permission is missing, stop and tell the owner to sign in interactively using `gh auth login --hostname github.com --git-protocol https --web`. After login, the owner may run `gh auth setup-git` so Git can use the authenticated CLI credential.
- Never ask for, print, store, paste, or transmit a PAT, OAuth token, SSH private key, or password.
- Never try a different account, credential helper, PAT, SSH key, remote URL, API path, or bypass after an access-denied response. Report the exact failed operation and required permission.

## Required preflight

Run from the repository root:
```bash
git status --short --branch
git branch --show-current
git remote -v
git fetch origin --prune
git log -1 --oneline origin/main
gh auth status --hostname github.com
gh api user --jq .login
gh repo view Pritamchaurasiya/Learning_Hub --json nameWithOwner,viewerPermission,defaultBranchRef
```

You can run `scripts/github-preflight.sh` on Bash or `scripts/github-preflight.ps1` in PowerShell. These scripts only inspect and report; they do not authenticate, push, change files, or alter settings.

If the active login is not the expected owner/collaborator or repository permission is read-only, stop before pushing. Push requires repository Contents write permission; PR creation requires Pull requests write permission; workflow reruns require Actions write permission; changing branch protection requires repository administration permission.

## Safe Git lifecycle

1. Preserve all existing/uncommitted work. Never reset, clean, overwrite, stash, or rebase over it without approval.
2. Create a focused `feat/*`, `fix/*`, `chore/*`, or `docs/*` branch from current `origin/main`. Never commit or push directly to `main`.
3. Make a small, reviewable change and add regression tests.
4. Run relevant local checks and inspect `git diff --check`, `git status`, `git diff --stat`, and the full diff.
5. Push only the intended branch with `git push -u origin HEAD`.
6. Open/update one PR targeting `main`; do not create duplicate PRs.
7. Verify checks with `gh pr checks <number> --watch` and inspect `gh pr view <number> --json state,mergeable,reviewDecision,statusCheckRollup,baseRefName,headRefName`.
8. Merge only when the user has asked for the merge and every required check/review passes. Never bypass protection or use an admin override.
9. After merge, verify CI for the exact resulting `main` SHA. Verify Render/Cloudflare deployment and health separately.

## CI and production rules

- Canonical CI: `.github/workflows/ci.yml`; security pipeline: `.github/workflows/security-scan.yml`.
- For cross-cutting changes, ensure Frontend, Node Backend, Django Backend, E2E, Infrastructure, Security, and the dev.db guard pass.
- PR CI is not proof of post-merge CI or a production deployment.
- Never leak secrets in logs, artifacts, commits, screenshots, or PR descriptions.
- Never run destructive production database migrations or alter production environment variables without explicit authorization.
- Never claim a push, merge, test, or deployment succeeded until the remote system confirms it.

## Required completion report

Report repository, branch, commit SHA, changed files, PR URL/state, exact CI run and per-job result, local tests actually run, deployment/health status, and any owner action still required.
