#!/usr/bin/env bash
set -u

REPOSITORY="${1:-Pritamchaurasiya/Learning_Hub}"

section() {
  printf '\n=== %s ===\n' "$1"
}

fail() {
  printf 'ERROR: %s\n' "$1" >&2
  exit "${2:-1}"
}

section "LearningHub local Git preflight"

command -v git >/dev/null 2>&1 || fail "Git is not installed or is not on PATH."
git rev-parse --show-toplevel >/dev/null 2>&1 || fail "This terminal is not inside a Git repository. Open the LearningHub repository folder first."

printf 'Repository root: '
git rev-parse --show-toplevel
printf 'Current branch: '
git branch --show-current

section "Working tree"
git status --short --branch

section "Git remote"
origin="$(git remote get-url origin 2>/dev/null || true)"
if [[ -z "$origin" ]]; then
  printf 'WARNING: No origin remote is configured.\n'
else
  printf 'origin: %s\n' "$origin"
  if [[ ! "$origin" =~ (^|[:/])Pritamchaurasiya/Learning_Hub(\.git)?$ ]]; then
    printf 'WARNING: origin does not look like the canonical LearningHub repository. Do not push until the owner verifies it.\n'
  fi
fi

section "GitHub CLI"
command -v gh >/dev/null 2>&1 || fail "GitHub CLI (gh) is not installed or is not on PATH. Install it and run this script again." 2

if ! gh auth status --hostname github.com; then
  printf '\nGitHub CLI is not authenticated for github.com.\n'
  printf 'The owner must sign in interactively with:\n'
  printf '  gh auth login --hostname github.com --git-protocol https --web\n'
  printf 'After login, run:\n'
  printf '  gh auth setup-git\n'
  fail "Stopped before any remote write. No credentials were read or displayed." 2
fi

login="$(gh api user --jq .login 2>/dev/null)" || fail "Could not verify the GitHub CLI identity. Stop before pushing." 2
printf 'Authenticated GitHub login: %s\n' "$login"

repo_info="$(gh repo view "$REPOSITORY" --json nameWithOwner,viewerPermission,defaultBranchRef 2>/dev/null)" || fail "Could not read $REPOSITORY with the active GitHub CLI account. Check repository access before continuing." 2
name="$(printf '%s' "$repo_info" | gh api --silent 2>/dev/null >/dev/null; printf '%s' "$repo_info" | sed -n 's/.*"nameWithOwner":"\([^"]*\)".*/\1/p')"
permission="$(printf '%s' "$repo_info" | sed -n 's/.*"viewerPermission":"\([^"]*\)".*/\1/p')"
default_branch="$(printf '%s' "$repo_info" | sed -n 's/.*"defaultBranchRef":{"name":"\([^"]*\)".*/\1/p')"

printf 'Repository: %s\n' "${name:-unknown}"
printf 'Default branch: %s\n' "${default_branch:-unknown}"
printf 'Repository permission: %s\n' "${permission:-unknown}"

[[ "$name" == "$REPOSITORY" ]] || fail "The active repository does not match the expected LearningHub repository."
case "$permission" in
  WRITE|MAINTAIN|ADMIN) ;;
  *)
    printf 'WARNING: This identity appears to have read-only or limited repository access. Push/PR writes may fail.\n'
    exit 3
    ;;
esac

section "Preflight result"
printf 'Local GitHub authentication and repository write-level access appear available.\n'
printf 'This script did not change files, branches, credentials, repository settings, or deployments.\n'
printf 'Before coding: fetch origin, preserve local changes, and create a focused branch from origin/main.\n'
