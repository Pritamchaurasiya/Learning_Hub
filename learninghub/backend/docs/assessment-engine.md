# Assessment scoring and grade consistency

The standard test submission path and its offline replay share one marking policy. Adaptive ability estimates stay in the adaptive engine.

## What gets counted

- Use paper order, with the question ID as the tie breaker. Only an answered question consumes a section slot. Keep excess answers for review and exclude them from scoring and grading.
- The maximum for a capped section is the sum of its K largest point values. A bounded min-heap keeps the smallest retained value at the root. Once full, the heap replaces the root only for a larger value and adjusts the running sum by the difference. Uncapped questions contribute directly.
- For Q questions and S sections, compilation costs O(S + Q log(K + 1)) time for maximum positive limit K and O(S + sum of retained sizes) space. Without limits the pass is linear. Question and option maps avoid repeated scans. Multiselect comparison counts normalized IDs with a frequency map.
- The numeric matcher accepts a signed decimal or scientific notation. The tolerance is the larger of 0.001 and 1% of the absolute key. A fallback explanation containing multiple numbers is ambiguous. Authors should supply a single explicit answer key.
- Sum raw marks, including negative marks, then apply the timeout factor once and round down. Clamp the result to the attempt maximum. Multiply by 100 before division for the percentage. A zero-point paper cannot pass.

## Transactions and retries

1. Compile the published paper before locking the attempt. The submission transaction reconciles drafts and writes the result, bulk answers and eligible grading tasks. The task's primary key is the answer ID. A mismatched insert count aborts the transaction. Offline sync also locks the learner before the initial insert. Duplicate submissions replay saved answers.
2. Each new task stores the question prompt, point value and pass threshold at submission. The answer text stays in its original row. The process wakes a worker after commit. If it stops before waking a worker, a startup or idle scan still discovers every saved task.
3. API and worker processes each claim up to two tasks in one batch. PostgreSQL orders by the indexed pair `(availableAt, answerId)` and uses `FOR UPDATE SKIP LOCKED` so workers can take disjoint sets. Each claim receives a fresh token and a 90-second lease measured on the database clock. The transaction closes before calling the model.
4. Under READ COMMITTED, lock the learner's result, consume the matching lease, conditionally update the answer, sum the marks in PostgreSQL and apply the saved policy. Only the current token can publish. Rejecting a changed answer rolls back lease consumption as well. The transaction holds no model or socket connections.
5. Send the grade to the learner after commit. The count of resolved answers is a monotonic revision because each pending response resolves once. The client accepts late rubrics without moving the total backwards. An editable regrading workflow would require its own revision counter.

Two answers worth 7 and 9 with a penalty of 2 give 14/25. A timed-out attempt keeps 10/25, regardless of worker completion order.

## Failure handling

| Event | Outcome |
| --- | --- |
| Duplicate request | Return the saved rubric, share a local in-flight evaluation, or report an active lease. Only the original saved answer can be graded. |
| Worker stops during evaluation | Another worker can claim the task after lease expiry. A stale worker cannot overwrite the new owner. A model request can be repeated. |
| Infrastructure error | Retry after at least 15 seconds, then 30 seconds. Stop automatic evaluation after three claims. A scanner marks an expired final claim for review. |
| Provider exhausts its internal retries | Keep correctness unset and pause the task for explicit review. Review tasks have a null due time. An explicit retry starts a new budget. |
| Missed socket message | While a grade is pending, fetch a private snapshot after 4 seconds and back off to 30 seconds. Pause when hidden or offline and refresh on return. Stop after resolution or navigation. |

The owner-only `GET /api/v1/tests/attempts/:id/grades` reads finalised or timed-out attempts in a repeatable-read transaction on the writer. A snapshot carries the score, pass status, revision and completed or review-only subjective feedback. It omits answer text, prompts and keys. The client displays provisional scores and defers PDF export during grading and review.

## Deployment and rollback

- Apply `20261223000000_subjective_grade_tasks` with `npm run db:migrate:production` before starting the updated backend. The Render start command already runs production migrations. The additive migration creates one table and its due-time index. It leaves existing answers untouched.
- Deploy the backend before the frontend. New submissions use PostgreSQL scheduling. Existing Redis grading jobs remain readable. Historical answers are never automatically regraded. Legacy manual requests still use the live question and passing policy.
- A process checks for work on startup, on a local submission and after at most 60 idle seconds. It stops scheduling on shutdown. A sleeping deployment catches up when a process starts again. Monitor `learninghub_grade_tasks_total` by outcome. Check outstanding work with the query below.
- Before rollback, pause new submissions and let an updated worker drain automatic work. Keep the table and paused review tasks. An old deployment cannot process these rows. Restore the updated worker to resume queued work. Do not drop the table while work remains.

```sql
SELECT count(*) FILTER (WHERE "availableAt" <= CURRENT_TIMESTAMP) AS ready,
       count(*) FILTER (WHERE "leaseId" IS NOT NULL AND "availableAt" > CURRENT_TIMESTAMP) AS active,
       count(*) FILTER (WHERE "availableAt" IS NULL) AS review
FROM subjective_grade_tasks
```

Question display content remains tied to the current paper. Avoid deleting questions with outstanding grading tasks because answer deletion cascades to tasks. Historical attempts are not regraded or backfilled.

## Final scores and progress

A submitted test can still have an unresolved answer. An active grading marker takes precedence over manual review. Both keep an attempt out of pass rates, score trends and scorecards. The dashboard counts all submissions and reports separate counts for graded tests and tests awaiting automatic grading. A visible history page refreshes every 15 seconds while automatic grading is pending. Manual review alone does not trigger polling.

Objective papers finalize inside the submission transaction. For a mixed paper, the last successful task finalizes inside the result lock. That transaction applies the passing and perfect-score bonuses and merges the marked answers into the learner’s topic totals. Conflicting updates add counts and weight elapsed time by answer count. Topic writes follow a consistent order. A late grade cannot move the last practice date backwards. Submission replays and stale workers cannot repeat these writes. Base completion XP, daily goals and streaks keep their existing post-submission path. Older submissions without a grading task keep their original analytics.

History requests with `insights=true` read attempts and topic counts in a repeatable-read transaction. The API returns up to twelve frequently answered topics from the latest thirty final submissions. The UI shows up to six, prioritizing lower accuracy after three answers. Topic evidence uses the topic name or the first question tag. Unlabelled, skipped and over-limit answers contribute no observations. Answer text stays on the server.

Public scorecards require both the attempt reference and its matching code. An unavailable server cannot produce a verified result. Only final attempts are eligible. The verification response includes aggregate counts and available integrity data, without raw answers, contact information or individual telemetry events.

## Paging and grading refresh

The history screen reads `GET /api/v1/tests/attempts?insights=true&pageSize=12&view=ALL`. The existing unpaged endpoint and test-specific lists remain available. Account history accepts a page size from 1 to 50 and one of `ALL`, `PASSED`, `FAILED` and `WAITING`. A different filter starts at the newest page.

Pass `page.next` as `after` for older attempts. The server resolves the anchor for the authenticated learner and seeks strictly below its `(startedAt, id)` pair using the existing recent-attempts index. One extra ID determines whether a next page exists. An unknown or deleted anchor returns 400. A newer insert cannot push an existing attempt onto a subsequent page. Each request has its own repeatable-read snapshot, so finalizing a grade may change a filtered list between requests.

The page, filtered trend and account totals use the same snapshot. Topic evidence and summary statistics remain stable across filters. Only the selected attempt IDs enter the answer-count query. The list and chart are bounded, while computing exact totals still requires inspecting the account’s results.

During automatic grading, send the last `page.revision` for the same account, cursor, filter and page size. The revision combines counts with the latest result or unresolved-answer update time. If those values match, the response is `{ "status": "success", "data": { "unchanged": true } }`. The server skips trend sorting, topic aggregation and detail reads. This is a grading refresh hint. The client does a full page read for attempts with a running timer and stops polling when no automatic grades remain.

### Local history benchmark

Run `node scripts/benchmark-history.cjs` after compiling the backend in the isolated test environment described below. The script creates one disposable learner with 5,000 attempts, 25,000 written answers and one pending paper. It checks page membership, topic counts and unchanged responses, then removes the fixtures. All four modes use the same optimized answer-count query. The table reports raw JSON bytes and median controller time including serialization after three warmups and eleven measured runs on local PostgreSQL 16 with Node 24.22.3. It excludes browser rendering and network transit.

| Request | JSON bytes | Median |
| --- | ---: | ---: |
| Full list with insights | 2,171,517 | 295.30 ms |
| First 12 attempts | 9,193 | 22.01 ms |
| Last 12 attempts | 9,188 | 20.89 ms |
| Unchanged grading poll | 46 | 8.46 ms |

## Reproduce the checks

From `learninghub/backend` install the locked dependencies, generate Prisma and use the normal backend test secrets. For the integration check use a disposable migrated PostgreSQL database on loopback, with `NODE_ENV=test`, `REDIS_ENABLED=false`, no replica and matching `DATABASE_URL` and `DIRECT_URL`. The script accepts names `engine_ci`, `test_db` or a name ending in `_test`. It deletes only its generated fixtures.

- `npm run test:grading` compiles the backend and races submissions and grade writes through PostgreSQL. Use a database with no other workers or pending tasks. The script exercises real PostgreSQL leases, rollback and retries with a stubbed model, notifications and background growth jobs. Passing and perfect-score XP and topic totals use real database writes.
- `npm run bench:scoring` compares the maximum calculation with the previous filter-and-sort algorithm. The script checks equality on each run. The policy suite also compares 400 seeded papers against exhaustive sorting.
- `node scripts/verify-production-api.cjs` runs the broader session and attempt scenarios against a local API at port 5000.

### Maximum calculation benchmark

This local synthetic benchmark used Node 24.22.3, 10 warmups and 25 measured runs per implementation, alternating execution order. Times are medians. They exclude database, model, queue, rendering and network time.

| Questions | Sections | Limit | Previous | Compiled |
| ---: | ---: | ---: | ---: | ---: |
| 500 | 20 | 5 | 0.142 ms | 0.011 ms |
| 5,000 | 100 | 10 | 5.476 ms | 0.139 ms |
| 20,000 | 200 | 20 | 54.141 ms | 0.717 ms |

Use request traces and database timings to evaluate end-to-end latency after rollout.

## Adaptive attempts

A paper enters adaptive delivery when either mode or difficulty is ADAPTIVE. Apply the additive production migration for `test_results.adaptiveState` before serving the new client. Existing completed attempts retain their scores. Open legacy attempts reconstruct confirmed evidence on resume. Version 1 stores the current question ID, ordered confirmed IDs and the original eligible pool size.

- Start or resume returns a one-item `questions` array plus `adaptive` with confirmed count, cap, minimum, theta and standard error. Adaptive questions and adaptive-next read the same cursor. Numerical options are private answer keys.
- Each step locks the learner's attempt. A second statement reads answers, the ordered pool of item parameters and the requested item's grading key. PostgreSQL updates the answer, revision and cursor together. Confirmed answers are immutable. A matching retry returns the latest cursor or final result. Conflicting revisions return HTTP 409 with the saved draft.
- The 17-point EAP calculation uses only confirmed answers. The selector scans the ordered pool once, evaluating information once per remaining type and difficulty pair. Its time is O(n + 17k) for n items and k confirmed answers. The server needs O(n) working memory. The student receives one new item and at most 15 confirmed answers.
- Finishing before the smaller of five answers or pool exhaustion records an abandoned attempt with `incomplete=true`. The learner receives feedback and uses an attempt. Scored history, XP, mastery and practice evidence exclude it. Manual finish and timeout count only confirmed answers. A final score uses the existing normalized ability scale and pass threshold.
- To audit old adaptive difficulty values, run the following read-only query against the relevant environment. Runtime clamps legacy inputs to the model range. Check source scales before changing imported data.

```sql
SELECT t.id, count(*) AS outside_range
FROM tests t JOIN questions q ON q."testId" = t.id
WHERE (t.mode = 'ADAPTIVE' OR t.difficulty = 'ADAPTIVE')
  AND q.difficulty NOT BETWEEN 0 AND 1
GROUP BY t.id;
```

## Practice ranking

`GET /api/v1/recommendations/next-test` accepts an optional examId and limit from 1 to 20. An explicit exam takes precedence over the stored preference. Finalized, answered questions supply evidence. Three or more answers and accuracy below 60% qualify a topic for targeted practice.

One SQL query ranks eligible tests before applying the limit. Each question contributes the largest matching accuracy deficit once. Summed deficits divided by question count determine relevance. Ties prefer more matches, fresh tests, easier difficulty, practice mode, fewer questions and finally stable ID. The public matchScore is the percentage of matching questions. Evidence contains the topic and observed correct and attempted counts. Cached results expire after 60 seconds and are partitioned by user, focus and limit.

## Verification

Use the disposable database and environment described above. Run `npm run test:adaptive`, `npm run test:recommendations` and `node scripts/benchmark-adaptive.cjs` from the backend. The benchmark uses 200 multiple-choice items, four options each, five warm-up attempts and 20 measured attempts of ten steps each. It reports serialized start bytes and the median and p95 service time including local PostgreSQL. Network transit and finalization are outside the measurement.
