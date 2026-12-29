# LearningHub repository agent workflow

## Authority and source of truth

- The production application and deployment architecture are defined by the current code, environment configuration, and `ARCHITECTURE_SOURCE_OF_TRUTH.md`; do not infer architecture from the older README.
- The canonical GitHub Actions pipeline is `.github/workflows/ci.yml`. Security checks are defined in `.github/workflows/security-scan.yml`.
- `main` is the production integration branch. Treat it as read-only from coding agents.
- GitHub repository settings, secrets, branch protection, rulesets, and app permissions are configured in GitHub; they are not safely changed by editing repository files.
- A successful local test is not a successful CI run. A successful PR CI run is not proof that the post-merge deployment succeeded.

## Mandatory preflight before coding or Git operations

1. Inspect the current workspace before changing anything:
   ```bash
   git status --short --branch
   git branch --show-current
   git remote -v
   ```
2. Do not discard, reset, clean, overwrite, stash, or rebase over user changes without explicit approval. If the working tree contains unrelated changes, preserve them and work around them.
3. Confirm the remote is `https://github.com/Pritamchaurasiya/Learning_Hub.git` (or the equivalent SSH URL). Do not push to a fork or another repository accidentally.
4. Fetch current remote refs before creating a branch:
   ```bash
   git fetch origin --prune
   git log -1 --oneline origin/main
   ```
5. Check local GitHub CLI authentication separately from the IDE/agent login:
   ```bash
   gh auth status --hostname github.com
   gh api user --jq .login
   gh repo view Pritamchaurasiya/Learning_Hub --json nameWithOwner,viewerPermission,defaultBranchRef
   ```
   Never print, copy, paste, commit, or place a token in a command, URL, file, prompt, or log. `gh auth status` is sufficient to diagnose the active CLI session.
6. ChatGPT's connected GitHub integration is a separate credential path from Claude Code, Antigravity, and the local terminal. Do not assume access in one environment grants access in another.

## GitHub permission diagnostics

- Read/fetch: the active identity needs repository Contents read access.
- Push a branch: the active identity needs Contents write access.
- Create/update a pull request: it needs Pull requests write access.
- Re-run GitHub Actions: it needs Actions write access.
- Change branch protection or repository rulesets: it needs repository administration permission.
- Deployments and environment secrets may require additional repository/environment permissions.

If a command returns `Authentication failed`, `403`, `404`, `Resource not accessible by integration`, or `Write access not granted`:
- Stop and record the exact operation, active GitHub login, and permission category that is missing.
- Do not try another account, token, SSH key, PAT, remote URL, API route, or credential store to bypass the failure.
- Ask the repository owner to authenticate the intended account or grant the minimum required permission.
- Never claim that a push, PR, merge, rerun, settings change, or deployment succeeded unless the remote confirms it.

For a local terminal that has no GitHub CLI login, ask the owner to sign in interactively with `gh auth login --hostname github.com --git-protocol https --web`, then run `gh auth setup-git`. Do not request that the owner paste credentials into chat.

## Branch and commit policy

- Never commit or push directly to `main`.
- Start from the latest `origin/main` and create one focused branch per task:
  - `feat/<short-description>`
  - `fix/<short-description>`
  - `chore/<short-description>`
  - `docs/<short-description>`
  - `hotfix/<short-description>` only for urgent production defects.
- Before using an existing branch, inspect its owner, base, status, latest commit, open PR, and working-tree changes. Do not create duplicate branches or duplicate PRs for the same task.
- Keep commits focused and descriptive. Never force-push, rewrite shared history, or delete backup/archive branches without explicit owner approval.
- Before pushing:
  ```bash
  git diff --check
  git status --short
  git diff --stat
  git diff
  ```
- Push only the intended branch:
  ```bash
  git push -u origin HEAD
  ```
- If the remote branch moved, fetch and reconcile deliberately; do not use `--force` as a shortcut.

## Pull request and merge lifecycle

1. Open or update a PR targeting `main`; include problem, root cause, scope, tests run, CI status, migration/security implications, and deployment risk.
2. Confirm PR base and head are correct. Inspect the complete diff and changed-file list, not only the PR title.
3. Wait for every required check to finish. Check using:
   ```bash
   gh pr checks <number> --watch
   gh pr view <number> --json state,isDraft,mergeable,reviewDecision,statusCheckRollup,baseRefName,headRefName
   ```
4. Do not merge while any required check is failing, pending, cancelled, skipped unexpectedly, or missing. Resolve failures and re-run the affected workflow.
5. Merge only when the user has asked for the merge and the PR is approved under the repository's review policy. Do not bypass rules or use an admin override to force a merge.
6. Choose the merge strategy based on repository policy and content. Preserve original commit ancestry when an allowlist or audit entry uses commit-SHA fingerprints; a squash merge can invalidate such fingerprints. Explain the choice in the PR record.
7. Do not automatically delete feature or backup branches unless the user asks or repository policy explicitly requires it.

## Canonical validation

Use the exact scripts and service requirements in `.github/workflows/ci.yml`; that workflow is authoritative.

- Frontend:
  ```bash
  cd learninghub
  npm ci --no-audit --no-fund
  npm run typecheck
  npm run lint
  npm test
  npm run build
  ```
- Node backend:
  ```bash
  cd learninghub/backend
  npm ci
  npx prisma generate
  npx tsc --noEmit
  npm test -- --runInBand
  ```
  The canonical CI additionally starts PostgreSQL/Redis, runs migrations and coverage tests. Do not claim these service-backed tests ran locally unless they actually did.
- Guided practice:
  ```bash
  cd tutor
  npm ci --no-audit --no-fund
  npm run check
  npm test
  npm run build
  ```
- Django backend: follow the `django-backend` job in `.github/workflows/ci.yml` from `conductor/`; it requires PostgreSQL and Redis services, dependency lint, Django checks, migrations, and pytest coverage.
- Cross-cutting changes must also pass the canonical E2E browser + live Node API job, Infrastructure (Helm) lint, and Security Scan.
- Run targeted tests first during iteration, then the full relevant suite. Include tests for the reported failure, not just the happy path.

## CI/CD and production safety

- PR runs validate proposed changes; deployment is skipped on pull requests.
- A merge to `main` triggers the push pipeline. Verify the run for the exact resulting `main` SHA.
- The canonical deploy job depends on the full set of CI jobs. Verify deployment status and health separately; a green build alone does not prove production is healthy.
- Never expose production secrets in logs. Never commit `.env`, local databases, tokens, credentials, or real user data.
- Database migrations must be additive, reviewed, and tested against CI databases. Never run destructive or production migrations without explicit approval and a recovery plan.
- For production changes, verify frontend, backend health, API behavior, and database connectivity; document rollback steps.

## Reporting format

Every task report must state:
- repository and branch;
- files changed and commit SHA;
- PR number and whether it is open/merged;
- exact CI run URL and per-job conclusion;
- tests actually executed locally;
- deployment state and production verification, or clearly state that these remain unverified;
- blockers requiring owner action.

Never use phrases such as "all fixed", "fully tested", "deployed", or "production ready" without evidence for each claim.
