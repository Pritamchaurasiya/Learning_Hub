# Conductor sign-in on Render staging

Use a separate staging hostname for the Django forms. Student traffic on Cloudflare Pages
continues to use Express. Express and Conductor have incompatible user tables.

## Service settings

| Setting | Value |
| --- | --- |
| Source | Reviewed main commit, manual deploy |
| Runtime | Docker |
| Docker build context | `conductor` from the repository root |
| Dockerfile | `conductor/Dockerfile` |
| Docker command | `sh scripts/start-staging.sh` |
| Health check | `/health/ready/` |

The previous staging service targets `learninghub/django_backend` on a legacy branch.
A retry of that configuration runs the old code. Record its settings before any approved
cutover. Leave the public frontend, Express service and DNS unchanged.

## Isolated data

Use Render's secret settings for the following values. Keep them out of the image.

- `SECRET_KEY` and `JWT_SECRET_KEY` must be independent, randomly generated staging secrets.
- `CONDUCTOR_STAGING_DATABASE_URL` must point to a dedicated PostgreSQL database with
  credentials restricted to that database. Verify the server and database name separately
  before migration. A variable name alone cannot establish isolation.
- `CONDUCTOR_STAGING_REDIS_URL` must point to a separate staging Redis instance.
- Render supplies `RENDER_EXTERNAL_HOSTNAME` and `PORT`. The service uses the Render host
  for same-origin HTTPS forms. For local testing supply an explicit host and use a trusted
  reverse proxy that overwrites the forwarded protocol header.

Use production settings with debug off. For a reviewed database release, map the two
staging URLs to `DATABASE_URL` and `REDIS_URL` only in the isolated release environment.
Check the target, take a snapshot and review `python manage.py migrate --plan` before
applying approved migrations. Run `python manage.py check --deploy` with
`DJANGO_SETTINGS_MODULE=config.settings.production`. Startup runs `migrate --check`.
It stops on pending migrations and never applies migrations or seeds demo data.

## Verification and rollback

1. Require a 200 JSON response from `/health/ready/` with healthy database and cache.
2. Load `/signup` and `/login` over HTTPS. Check that the account stylesheet and script
   load, and that form submissions without a CSRF token fail.
3. Use a disposable staging student to sign up, reload Courses, sign out, sign in and sign
   out again. Confirm Secure and HttpOnly session cookies. Remove only the test data.
4. If verification fails, stop the staging rollout and restore the previous service
   configuration or last known good staging release. Review database recovery separately.
   Keep public login on Express throughout.
