[CmdletBinding()]
param(
    [string]$Repository = "Pritamchaurasiya/Learning_Hub"
)

$ErrorActionPreference = "Continue"

function Write-Section([string]$Text) {
    Write-Host ""
    Write-Host "=== $Text ===" -ForegroundColor Cyan
}

function Fail([string]$Text, [int]$Code = 1) {
    Write-Host $Text -ForegroundColor Red
    exit $Code
}

Write-Section "LearningHub local Git preflight"

if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    Fail "Git is not installed or is not on PATH."
}
$root = git rev-parse --show-toplevel 2>$null
if ($LASTEXITCODE -ne 0 -or -not $root) {
    Fail "This terminal is not inside a Git repository. Open the LearningHub repository folder first."
}

Write-Host "Repository root: $root"
Write-Host "Current branch:"
git branch --show-current

Write-Host "Working tree:"
git status --short --branch

Write-Section "Git remote"
$origin = git remote get-url origin 2>$null
if ($LASTEXITCODE -ne 0 -or -not $origin) {
    Write-Host "WARNING: No origin remote is configured." -ForegroundColor Yellow
} else {
    Write-Host "origin: $origin"
    if ($origin -notmatch '(^|[:/])Pritamchaurasiya/Learning_Hub(\.git)?$') {
        Write-Host "WARNING: origin does not look like the canonical LearningHub repository. Do not push until the owner verifies it." -ForegroundColor Yellow
    }
}

Write-Section "GitHub CLI"
if (-not (Get-Command gh -ErrorAction SilentlyContinue)) {
    Fail "GitHub CLI (gh) is not installed or is not on PATH. Install it, reopen the terminal, and run this script again.", 2
}

gh auth status --hostname github.com
if ($LASTEXITCODE -ne 0) {
    Write-Host ""
    Write-Host "GitHub CLI is not authenticated for github.com." -ForegroundColor Yellow
    Write-Host "The owner must sign in interactively: gh auth login --hostname github.com --git-protocol https --web"
    Write-Host "After login, run: gh auth setup-git"
    Fail "Stopped before any remote write. No credentials were read or displayed.", 2
}

$login = gh api user --jq .login
if ($LASTEXITCODE -ne 0 -or -not $login) {
    Fail "Could not verify the GitHub CLI identity. Stop before pushing.", 2
}
Write-Host "Authenticated GitHub login: $login"

$repoJson = gh repo view $Repository --json nameWithOwner,viewerPermission,defaultBranchRef
if ($LASTEXITCODE -ne 0 -or -not $repoJson) {
    Fail "Could not read $Repository with the active GitHub CLI account. Check repository access before continuing.", 2
}
$repoInfo = $repoJson | ConvertFrom-Json
Write-Host "Repository: $($repoInfo.nameWithOwner)"
Write-Host "Default branch: $($repoInfo.defaultBranchRef.name)"
Write-Host "Repository permission: $($repoInfo.viewerPermission)"

if ($repoInfo.nameWithOwner -ne $Repository) {
    Fail "The active repository does not match the expected LearningHub repository."
}
if ($repoInfo.viewerPermission -notin @("WRITE", "MAINTAIN", "ADMIN")) {
    Write-Host "WARNING: This identity appears to have read-only or limited repository access. Push/PR writes may fail." -ForegroundColor Yellow
    exit 3
}

Write-Section "Preflight result"
Write-Host "Local GitHub authentication and repository write-level access appear available." -ForegroundColor Green
Write-Host "This script did not change files, branches, credentials, repository settings, or deployments."
Write-Host "Before coding: fetch origin, preserve local changes, and create a focused branch from origin/main."
