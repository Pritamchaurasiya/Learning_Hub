# Tests A+ attempt contract

Run the collection against a disposable Express database with the production catalog migrations.
The runner creates a temporary student on loopback. It uses the same session, CSRF header and
HttpOnly cookies as the browser. No credentials belong in the collection.

| Request under /api/v1/tests | Contract                                                                                                                                                                                                                                                                       |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| POST /:id/start             | Returns 201 for a new attempt or 200 with the current answers and remaining seconds on resume. Option keys and solutions stay private until grading.                                                                                                                           |
| POST /:id/autosave          | Send attempt_id and an answers patch keyed by question ID. An empty array explicitly clears one answer. Omitted questions do not change. Check saved_count and ignored_count before displaying a saved indicator.                                                              |
| POST /:id/submit            | Send the attempt ID and an answers object. Omitted answers retain saved values. An empty object can finish an existing attempt with no new edits. One request commits a grade. Replaying the same attempt returns the persisted grade and breakdown without repeating rewards. |
| GET /:id/attempts           | Only the current student's attempts for this test. GET /attempts returns their full history.                                                                                                                                                                                   |
| GET /:id/result             | Latest completed result for this student and test.                                                                                                                                                                                                                             |

Both attempt_id and attemptId identify the attempt. Conflicting identifiers are invalid.
An unavailable attempt returns 404. Writes to one attempt serialize on its PostgreSQL row,
so an autosave arriving after submission cannot overwrite a grade. The server controls elapsed
time for online attempts. A timeout does not trigger a new attempt.

Run from learninghub with the backend on 127.0.0.1 port 5000.

```sh
postman collection run docs/postman/LearningHub-Tests-API.postman_collection.json
```

## Offline practice

Download with `GET /:id/offline-bundle` while logged in. Each signed bundle is valid for
one attempt by that student on that test. Submit to `POST /:id/offline-sync` within seven days
of issuance. Always retry with the original bundle ID and signature. A successful replay
returns the original result. The server assigns the permanent attempt ID. Contest and
adaptive tests require connectivity.

## Release checks

- Use the production Prisma migration history with `npm run db:migrate:production` in the
  backend, as in the Render startup command. The migrations widen scores and answer marks
  to double precision and add a nullable JSONB column for aggregate attempt telemetry.
  Allow time for PostgreSQL to lock and rewrite populated score tables during the type change.
  Confirm the restore point and rehearse on a database branch before updating a populated system.
- Keep a stable, private `OFFLINE_SYNC_SECRET` across instances. The existing JWT signing secret
  is a fallback. A key change invalidates outstanding downloads. Sync older offline submissions
  on the old release before switching, then download fresh copies. Never store real keys here.
- Roll out the API before the web client. Confirm the health endpoint through both Render
  and the Pages proxy. Check start, resume, clear, submit and history with a test account.
- For disposable local databases, run `node scripts/verify-production-api.cjs` in the backend
  with the migrated service running on loopback. It also checks parallel start, competing
  saves and submissions, invalid signatures and retries. It creates data on each run.

## Production smoke check (read-only)

`LearningHub-Production-Smoke.postman_collection.json` is safe to run against production. Every
request is a GET, and a collection-level script skips anything else. It creates no users, sessions
or attempts. It checks liveness, database reachability, readiness, security headers, the public
catalog (no answer keys), the login wall on `/tests/attempts`, and a clean 404 without stack traces.

```sh
postman collection run docs/postman/LearningHub-Production-Smoke.postman_collection.json
# or against another host
postman collection run docs/postman/LearningHub-Production-Smoke.postman_collection.json \
  --env-var baseUrl=https://staging.example.com
```

The first request wakes a sleeping Render instance and has no latency limit. The write flow above
stays loopback-only, so it cannot create test users on production.

## Revision cards from graded attempts

Sign in before using the revision endpoints. Use the same session cookies and CSRF header
as the test requests. The revision deck is separate from the study plan's scheduled practice.

| Request under /api/v1/revision | Expected behavior |
| --- | --- |
| POST /generate | Send `{"source":"mistakes","attempt_id":"<saved attempt ID>"}`. Only answered, incorrect questions on your completed or timed-out attempt can produce cards. The response includes `created_count`. Repeating an import preserves any existing schedule. |
| POST /generate | Send `{"source":"bookmarks"}` to import bookmarked questions from finished attempts. An active attempt alone cannot reveal answers. |
| GET /deck | Returns your cards, review dates, revision numbers and counts. Empty accounts start with an empty deck. |
| POST /deck | Send `front` and `back` for an individual card. Identical trimmed text is deduplicated within an account. |
| POST /review | Send `card_id`, an integer `quality` from 1 to 5, and the current card `revision`. Refresh the deck after a 409 conflict. |
| GET /stats | Returns counts, topic statistics and the next seven days of scheduled reviews. |

Run the production migration for `revision_cards` before updating the API. The old service
kept cards in process memory and returned sample content on failure. There is no historical
deck in PostgreSQL to backfill. Learners can import mistakes again from their saved attempts.
