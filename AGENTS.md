# Repository agent workflow

## Source of truth

- The canonical GitHub Actions pipeline is `.github/workflows/ci.yml`.
- Use the package scripts and checks below; do not report a check as passed unless it ran.
- Repository secrets, GitHub App permissions, and branch protection are configured in GitHub, not in this repository. Never change or bypass them to work around an access failure.

## Changes and branches

- Start from an up-to-date `main` and create a focused branch; never commit directly to `main`.
- Use `fix/<short-description>`, `feat/<short-description>`, or `chore/<short-description>` branch names.
- Keep changes scoped, inspect `git diff`, and run the relevant tests before committing or pushing.
- Push with `git push -u origin HEAD`, then open or update a pull request targeting `main`.
- Do not force-push, bypass required checks, or merge while checks are failing or pending. Merge only when explicitly requested and all required checks and reviews pass.
- If GitHub rejects a write, explain that the current session token lacks permission; do not try alternate credentials or bypasses.

## Validation

- Frontend: `cd learninghub && npm ci && npm run typecheck && npm test`
- Node backend: `cd learninghub/backend && npm ci && npm test`
- Guided practice: `cd tutor && npm ci && npm run check && npm test && npm run build`
- Django backend: follow the `django-backend` job in `.github/workflows/ci.yml` from `conductor/`; it requires PostgreSQL and Redis services.
- For cross-cutting changes, inspect `.github/workflows/ci.yml` and run all locally available checks relevant to changed paths. CI remains authoritative for service-backed and deployment checks.

## Pull requests

- Summarize behavior changes, tests run, and any checks that could not run.
- Check `gh pr checks <number>` before merging. Do not claim a push, merge, or deployment succeeded unless GitHub confirms it.
