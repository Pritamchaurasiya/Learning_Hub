"""Exercise the Render entrypoint without opening any database or network connection."""

from pathlib import Path
from shutil import which
from subprocess import run

import pytest


SHELL = which("sh")
pytestmark = pytest.mark.skipif(not SHELL, reason="The staging image uses POSIX sh")
ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture
def stage(tmp_path):
    # Only these test commands can be executed. Never inherit the developer's environment.
    for name, script in {
        "python": """
            test "$*" = "manage.py migrate --check --noinput"
            test "$DJANGO_SETTINGS_MODULE" = config.settings.production
            test "$DEBUG" = False
            test "$ALLOWED_HOSTS" = stage.example.invalid
            test "$DATABASE_URL" = "$CONDUCTOR_STAGING_DATABASE_URL"
            test "$REDIS_URL" = "$CONDUCTOR_STAGING_REDIS_URL"
            echo checked
            exit "${MIGRATION_STATUS:-0}"
        """,
        "gunicorn": 'echo started',
    }.items():
        command = tmp_path / name
        command.write_text(f"#!{SHELL}\nset -eu\n{script}\n")
        command.chmod(0o700)
    return {
        "PATH": str(tmp_path),
        "SECRET_KEY": "first",
        "JWT_SECRET_KEY": "second",
        "RENDER_EXTERNAL_HOSTNAME": "stage.example.invalid",
        "DATABASE_URL": "postgresql://shared.invalid/shared",
        "REDIS_URL": "redis://shared.invalid",
        "CONDUCTOR_STAGING_DATABASE_URL": "postgresql://stage.invalid/stage",
        "CONDUCTOR_STAGING_REDIS_URL": "redis://stage.invalid",
        "DEBUG": "True",
    }


def launch(env):
    return run([SHELL, "scripts/start-staging.sh"], cwd=ROOT, env=env, capture_output=True, text=True, timeout=5)


@pytest.mark.parametrize("key", [
    "CONDUCTOR_STAGING_DATABASE_URL", "CONDUCTOR_STAGING_REDIS_URL",
    "RENDER_EXTERNAL_HOSTNAME", "SECRET_KEY", "JWT_SECRET_KEY",
])
def test_missing_settings_stop_before_database_access(stage, key):
    del stage[key]
    result = launch(stage)
    assert result.returncode != 0 and result.stdout == ""


def test_staging_rejects_reused_signing_key(stage):
    stage["JWT_SECRET_KEY"] = stage["SECRET_KEY"]
    result = launch(stage)
    assert result.returncode != 0 and result.stdout == ""


@pytest.mark.parametrize(("key", "url"), [
    ("CONDUCTOR_STAGING_DATABASE_URL", "sqlite:///:memory:"),
    ("CONDUCTOR_STAGING_REDIS_URL", "https://example.invalid"),
])
def test_invalid_service_urls_stop_before_database_access(stage, key, url):
    result = launch({**stage, key: url})
    assert result.returncode != 0 and result.stdout == ""


def test_pending_migrations_block_startup(stage):
    result = launch({**stage, "MIGRATION_STATUS": "1"})
    assert result.returncode != 0 and result.stdout.splitlines() == ["checked"]


def test_only_staging_services_are_used(stage):
    result = launch(stage)
    assert result.returncode == 0, result.stderr
    assert result.stdout.splitlines() == ["checked", "started"]
