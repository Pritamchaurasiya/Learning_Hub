---
description: Diagnose local GitHub authentication and run a safe LearningHub Git workflow preflight.
---

# /github — LearningHub GitHub preflight

Use this workflow before making or pushing code changes.

1. Confirm the terminal is at the LearningHub repository root:
   ```bash
   git rev-parse --show-toplevel
   git status --short --branch
   git remote -v
   ```

2. Run the platform-appropriate read-only preflight:
   - Bash / Git Bash: `bash scripts/github-preflight.sh`
   - PowerShell: `./scripts/github-preflight.ps1`

3. Interpret the result:
   - If `gh` is missing, tell the owner to install GitHub CLI.
   - If `gh auth status` fails, tell the owner to run `gh auth login --hostname github.com --git-protocol https --web` interactively.
   - If Git push fails after successful CLI login, ask the owner to run `gh auth setup-git` locally and retry.
   - If repository permission is READ, ask the owner to grant the intended GitHub account Contents write and Pull requests write permission.
   - If Actions rerun or branch-protection administration is denied, report the exact missing permission. Do not bypass it.

4. Before changing files, inspect the current architecture and preserve the working tree. Follow root `AGENTS.md`.

5. For a coding task, create a focused branch from latest `origin/main`, implement and test, inspect the complete diff, push that branch, and open/update a PR targeting `main`.

6. Never merge while required CI checks or reviews are pending or failing. After merge, verify the new main SHA, CI, deployment, and health separately.

This workflow is diagnostic and procedural. It must not print credentials or automatically change authentication, branch protection, repository settings, or production secrets.
