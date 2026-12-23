# Guided practice

The Pages build puts the Next.js 15 static export at `/studio/`. The existing Pages Function routes `/api/studio/*` to the existing Render API. Hono runs ahead of Express body parsing and after its global limiter. No second web service is required.

## Local verification

Use Node 22.18 or newer. Run `npm ci`, `npm run check`, `npm test`, `npm run build` and `npm run local` in this directory. Open http://127.0.0.1:3210/studio/. The local server uses a disposable PostgreSQL instance with pgvector on loopback. It replaces database and signing configuration for its own process. Stop it to discard local progress. The tests use a second port and database.

## Delivery and data

The Render build installs production dependencies with the backend postbuild hook. The existing start command runs Prisma migrations, then `npm run migrate` here using `DIRECT_URL`. The migration is additive and repeatable. Runtime requests use the pooled `DATABASE_URL`. The studio derives independent signing keys from the same backend `JWT_SECRET`. No connection string or signing key belongs in the web build. Local integration with Express requires `ENABLE_STUDIO=true` at build and start.

A signed-in student starts from AI Tutor with a single-use 45-second launch ticket. The client strips the URL fragment before exchange. Direct visits use a pseudonymous device profile. The account cookie lasts 30 minutes, the device cookie 30 days. Account and guest progress are separate. Bookmarks are browser local. Session responses and grades never enter the offline cache.

| Request | Data |
| --- | --- |
| POST /api/v1/ai/tutor/launch | Authenticated empty JSON object returns a ticket |
| POST /api/studio/session | Optional ticket returns profile type and sets cookie |
| POST /api/studio/session/end | Empty JSON object expires cookie |
| GET /api/studio/plan | Cards, next recommendation, total scores, UTC streak |
| GET /api/studio/search?q= | Up to 120 characters returns ranked lesson IDs and titles |
| POST /api/studio/practice | Lesson ID in `lesson` returns prompt, shuffled choices, hint and 15-minute attempt |
| POST /api/studio/answer | Signed `attempt` and zero-based `choice` return grade, explanation, level and due date |
| GET /api/studio/key | Public session verification key |
| GET /api/studio/health | Checks seeded documents |

Every card belongs to a subject and lesson. Each event references its card and is unique by both attempt and card revision. Grading locks one card, checks server time, signs the choice order and commits the next SM-2 schedule with the event. An identical retry returns its saved result while the attempt is valid. A conflicting submission receives 409. The exercise does not alter exam marks. Three calibrated levels per topic provide formative practice, not proctored assessment.

### Research comparison

The Pages coach accepts numbered abstract excerpts in `source` for Research mode. It returns `research` with one `studies` entry per source, each containing `source`, `finding` and `limitation`, followed by `synthesis` and `uncertainty`. The server and client reject missing, duplicate or unknown source IDs. The interface links each entry to the selected paper's DOI. Comparisons use partial abstracts and require full-article review before citation. Source validation checks references and response shape, and cannot establish whether a model's interpretation is correct.

## Capacity and optional integrations

- Without Redis, the grading transaction updates the daily summary. With a dedicated Redis URL in `TUTOR_QUEUE_URL`, run `npm run worker` against the same database. The durable outbox, Redis bitmaps and HyperLogLog tolerate replay. Plan reads include unprojected events. Keep the worker running while queue mode is enabled.
- The edge token bucket is per Cloudflare isolate and client IP. The origin also checks signatures and applies its own limits. A global cross-region quota needs coordinated storage.
- The default 384-component vectors encode curriculum concepts, including synonyms. GIN text search and HNSW cosine retrieval are combined by reciprocal rank. To switch to Workers AI, configure `CF_AI_ACCOUNT` and `CF_AI_TOKEN` for the server and run `npm run index` to re-embed the catalogue before serving BGE queries. This sends lesson text and search terms to Cloudflare. Search falls back to text if the provider fails.
- Set the public build variable `STUDIO_MEDIA` to a JSON object keyed by lesson ID. Each entry accepts HTTPS `pdf` and `video` URLs for published R2 assets and a `stream` UID for adaptive playback. Use only public, rights-cleared material. Video is suppressed in low-data mode.
- Optional Neon PR checks use repository variable `NEON_PROJECT_ID`, optional `NEON_ROLE` and secret `NEON_API_KEY`. Trusted PRs use schema-only branches with a one-day expiration. Local PostgreSQL checks run without these credentials.
- Roll back through the previous tested Pages artifact and Render deploy. Leave the additive tutor tables intact for recovery. No DNS or WAF changes are required to use the existing Pages hostname.
