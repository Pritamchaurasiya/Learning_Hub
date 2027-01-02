#!/bin/sh
# Dedicated Conductor web process. Never fall back to a shared service's database.
set -eu

: "${SECRET_KEY:?Set a staging Django secret}"
: "${JWT_SECRET_KEY:?Set a separate staging JWT secret}"
: "${RENDER_EXTERNAL_HOSTNAME:?Set the staging hostname}"
: "${CONDUCTOR_STAGING_DATABASE_URL:?Set a dedicated staging PostgreSQL URL}"
: "${CONDUCTOR_STAGING_REDIS_URL:?Set a dedicated staging Redis URL}"

if [ "$SECRET_KEY" = "$JWT_SECRET_KEY" ]; then
    echo "Staging requires two different signing secrets." >&2
    exit 1
fi

case "$CONDUCTOR_STAGING_DATABASE_URL" in
    postgres://*|postgresql://*) ;;
    *) echo "Staging requires a PostgreSQL URL." >&2; exit 1 ;;
esac
case "$CONDUCTOR_STAGING_REDIS_URL" in
    redis://*|rediss://*) ;;
    *) echo "Staging requires a Redis URL." >&2; exit 1 ;;
esac

export DJANGO_SETTINGS_MODULE=config.settings.production DEBUG=False
export ALLOWED_HOSTS="$RENDER_EXTERNAL_HOSTNAME"
export DATABASE_URL="$CONDUCTOR_STAGING_DATABASE_URL"
export REDIS_URL="$CONDUCTOR_STAGING_REDIS_URL"

# Schema changes belong in a separately reviewed release step.
if ! python manage.py migrate --check --noinput; then
    echo "Check staging database connectivity and pending migrations before starting." >&2
    exit 1
fi
exec gunicorn config.wsgi:application --config gunicorn_config.py --workers 1
