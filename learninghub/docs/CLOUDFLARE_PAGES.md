# LearningHub frontend — Cloudflare Pages operations

## Current hosting target

- **Public preview/prod hostname:** https://learninghub-385.pages.dev
- **Cloudflare Pages project name:** `learninghub`
- **GitHub repository:** https://github.com/Pritamchaurasiya/Learning_Hub
- **Production branch:** `main`
- **Frontend root directory:** `learninghub`
- **Build command:** `npm run build`
- **Build output directory:** `dist`

The React frontend and the Pages Function for `/api/*` ship together. Node or Django, PostgreSQL and Redis are separate services. Public practice at `/practice` works independently and stores answers only in the current browser.

## Automatic deployment

[CI](../../.github/workflows/ci.yml) runs for pull requests and pushes to `main` and `develop`. After the required jobs pass on a branch push, [the release workflow](../../.github/workflows/deploy-learninghub-frontend.yml) downloads the tested build, checks out the matching function source and deploys both with Wrangler. The `main` branch serves production and `develop` serves a preview. To retry a failed release, reopen that CI run in GitHub Actions.

## Required GitHub Actions secret

Create repository secret **`CLOUDFLARE_API_TOKEN`** at:

https://github.com/Pritamchaurasiya/Learning_Hub/settings/secrets/actions/new

Create the token in Cloudflare with account-scoped **Cloudflare Pages: Write** permission, restricted to the account hosting this Pages project. The account ID is already configured in the workflow. Never commit a token into source code or expose it as a `VITE_*` variable.

## Backend API configuration

Keep the frontend's `VITE_API_URL` at its default `/api/v1` and `VITE_ENABLE_MOCK_API=false`. Never put secrets in public Vite variables.

1. In the Cloudflare Pages project, set **LEARNINGHUB_BACKEND_ORIGIN** under production variables to the trusted HTTPS origin of the production API. Use only the origin, without a path, query, credentials or fragment. Never point it at the Pages site itself or a staging database.
2. Configure the backend to accept the public frontend origin and use secure, host-only cookies. Set the preview origin independently and use a separate test database.
   Also set **the same random `LEARNINGHUB_PROXY_SECRET` (at least 32 characters)** as a Cloudflare Pages production `secret_text` variable and a Render production environment variable. The Pages Function signs the visitor IP with this HMAC secret; the backend verifies it before using the IP for authentication and rate-limit buckets. Keep the value private, do not use a `VITE_` variable, and do not reuse JWT/CSRF secrets. Configure both sides before deploying either service.
3. Redeploy and check `/api/v1/health`. Expect a JSON success response with a healthy database. Verify sign-in, sign-out and progress across reloads with a dedicated test account.
4. Production releases require an API response confirming database health. Set the Actions variable `LEARNINGHUB_REQUIRE_API=true` to require the backend binding on preview releases too.

With no origin the function returns HTTP 503 with code `BACKEND_NOT_CONFIGURED`. The release reports guest-only mode with a warning. An invalid origin, upstream HTML, a failing database or an unexpected response fails the smoke test. API requests bypass the SPA fallback and service worker caching.

Demo accounts are for local development only. The destructive development seed needs distinct `DEMO_ADMIN_PASSWORD` and `DEMO_STUDENT_PASSWORD` values on a disposable local database. Never run the seed on deployed data. Code submissions require a trusted, isolated Piston runner.

## Website name and URL

The page title, PWA name, icons, favicon, metadata, sitemap, and robots file use **LearningHub** branding. The current Pages hostname is `learninghub-385.pages.dev`.

A public URL written as `https://LearningHub` is not a complete public domain name. For a permanent branded URL, register/own a domain such as `learninghub.in` or `learninghub.app`, then add it in Cloudflare Pages → **Custom domains**. No domain has been purchased or attached by this workflow.

## Static-site behavior and security

- Wrangler deploys the Vite `dist/` artifact and the matching `functions/` source. The routing file limits functions to the API paths.
- Cloudflare Pages serves the SPA entry point for frontend routes when no static `404.html` overrides it.
- `public/_headers` configures standard security response headers and one-year immutable caching for fingerprinted `/assets/*` files.
- `public/robots.txt` and `public/sitemap.xml` currently point to the Pages hostname. Update both after attaching a permanent custom domain, and also update the canonical URL metadata in `index.html`.

## Release checklist

1. Confirm the GitHub Actions build and Cloudflare deploy steps both succeed.
2. Open the deployed hostname in a private browser window and check home, refresh-on-nested-route, mobile layout, and static assets.
3. Check browser Console and Network tabs for failed API requests.
4. Confirm that the release summary and API readiness match the intended environment.
5. Add a custom domain only after domain ownership/DNS is ready.
6. Roll back via the Cloudflare Pages project deployment history if a new static build breaks production.

## Render and Neon

The production API runs from the GitHub `main` branch as a Render Node web service. Use Node 22, build with `cd learninghub/backend && npm ci --include=dev && npm run build` and start with `cd learninghub/backend && export BASE_URL="$RENDER_EXTERNAL_URL" && npm run start:render`. Pages forwards both `/api/*` and `/socket.io/*` to the production origin. Preview variables are independent.

Use a pooled Neon `DATABASE_URL` for runtime queries and an unpooled `DIRECT_URL` for migration operations. Both must point at the same database and require TLS. Supply secrets through the service environment. Set `FRONTEND_URL` and `CORS_ORIGIN` to the exact production site origin. Leave periodic database keepalive disabled for scale-to-zero deployments.

The new database uses `prisma.production.config.ts`. Its migration history starts with a complete PostgreSQL baseline followed by a one-time public catalog. It contains no accounts. Apply future changes as additional reviewed migrations in `prisma/production/migrations`. The older history remains available to existing installations. Never point this new baseline at a populated legacy database. CI applies both migrations to a clean database, compares the result with the current schema and checks account creation and answer persistence on loopback.
