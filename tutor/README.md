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

## Tutor research and offline reading

Open **AI Tutor → Research**. The source selector opens the same controls as **Tutor settings**. Crossref, Wikipedia and GitHub are enabled initially. Disable Auto brief for a reading list without synthesis. **Plan my search** and **Practice question** are opt-in because each uses an additional inference. The planner can select only terms from the public topic and tools the learner has enabled. If the narrowed query returns no relevant results, the tutor retries once with the original selection. A failed plan falls back to the original topic. Stop cancels the browser request and prevents subsequent steps. Already reserved inference may still count.

- The Pages Function accepts a signed session at `POST /api/studio/discover` with `{ topic, tools }`. The topic is 3–120 characters. The tools are a unique nonempty subset of `papers`, `wiki`, `github` and `web`. The response contains up to six results plus separate unavailable and unconfigured tool lists. Existing `/papers` clients keep working.
- Each adapter contacts a fixed HTTPS endpoint, rejects redirects and limits response bytes. Only the public topic goes to the search providers. Never enter personal information. A heuristic blocks common credentials and contact details. Notes, cookies and chat history are excluded from plugin queries. Web is opt-in and requires the optional Pages secret `BRAVE_SEARCH_API_KEY`. Check the provider plan before enabling it. Without the secret the other sources still work.
- The ranking pass removes duplicate titles and URLs, applies positive-IDF BM25 with k1 = 1.2 and b = 0.75, and gives extra weight to title tokens. The strongest match per source type comes first. The remaining list follows score order. A summary covers up to the first three excerpts. Stable source numbers and validated links come from retrieval. The output validator requires every supplied ID exactly once. It cannot verify the truth of a generated interpretation. Search never opens a result or executes third-party code.
- `POST /api/studio/coach` accepts the optional `depth` values `quick` and `deep`. Planning always uses Quick. Deep uses the existing Workers AI binding with GPT-OSS 120B, a 1,400-token output cap and the Responses API. Only completed assistant content reaches the answer validators. It costs more of the same daily budget. The origin permits the larger reservation only with an explicit deep profile. The 720 learner and 7,600 shared daily limits still apply. Check [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) and account-wide usage before release. These limits cover this tutor only.
- Quick explanations default to Gemma 4. Tutor settings can opt into Qwen 3.8 27B for open-ended Explain answers only. Qwen uses a model-weighted reservation that reflects its higher published output rate and is capped at the existing 80-unit quick request ceiling. Guided steps, quizzes, research synthesis and summaries keep their validated Gemma route; Deep remains GPT-OSS 120B. Qwen availability and pricing are documented in the [Workers AI model catalogue](https://developers.cloudflare.com/workers-ai/models/qwen3.8-27b/).
- Deployment order is the Tutor origin first and the Pages frontend and Function together second. No database migration is required. Search and generation require the existing trusted production origin, session and AI binding. For rollback restore the prior Pages artifact before reverting the origin.
- **Study offline** downloads a self-contained HTML book of local lessons, worked examples and three quiz levels. Chat inclusion is opt-in. Exported text is escaped and the file blocks scripts and external assets. The installed PWA also has an offline Tutor shortcut. First let the service worker finish installation online. Live searches, new model answers and account sync need a connection.

### References and checks

The retrieval and synthesis design draws on [Lewis et al., Retrieval-Augmented Generation](https://arxiv.org/abs/2005.11401). The ranking implementation uses the BM25 term-frequency and length normalization approach illustrated in [rank_bm25](https://github.com/dorianbrown/rank_bm25), implemented here in TypeScript with a positive IDF for small result sets. The system uses short provider excerpts and lexical ranking. It does not train a retriever or import the Python package.

Run `npm run check` and `npm test` in tutor. From learninghub run `npx vitest run src/tutor`, `npm run build`, `node scripts/check-styles.mjs` and the Playwright suite `e2e/ai-tutor.spec.ts`. The offline check starts in a clean browser profile, disables the network before the first Tutor visit, answers a quiz and reloads. The research UI tests use deterministic fixtures and do not consume production credits.
