# Assessment scoring and grade consistency

The standard test submission path and its offline replay share one marking policy. Adaptive ability estimates stay in the adaptive engine.

## What gets counted

- Use paper order, with the question ID as the tie breaker. Only an answered question consumes a section slot. Keep excess answers for review and exclude them from scoring and grading.
- The maximum for a capped section is the sum of its K largest point values. A bounded min-heap keeps the smallest retained value at the root. Once full, the heap replaces the root only for a larger value and adjusts the running sum by the difference. Uncapped questions contribute directly.
- For Q questions and S sections, compilation costs O(S + Q log(K + 1)) time for maximum positive limit K and O(S + sum of retained sizes) space. Without limits the pass is linear. Question and option maps avoid repeated scans. Multiselect comparison counts normalized IDs with a frequency map.
- The numeric matcher accepts a signed decimal or scientific notation. The tolerance is the larger of 0.001 and 1% of the absolute key. A fallback explanation containing multiple numbers is ambiguous. Authors should supply a single explicit answer key.
- Sum raw marks, including negative marks, then apply the timeout factor once and round down. Clamp the result to the attempt maximum. Multiply by 100 before division for the percentage. A zero-point paper cannot pass.

## Transactions and retries

1. Read the published paper and compile section maxima before locking the attempt. A submission locks the result row, reconciles saved drafts and writes the result and answers atomically. An offline sync also locks the learner before the first insert. Repeated submissions replay saved answers.
2. After commit, send identifiers to the queue. An HTTP request and a worker use the same grading service. The writer supplies a repeatable-read snapshot of the submitted answer, current score and count of resolved answers. A learner can grade only their own completed or timed-out submission. Staff must supply the attempt ID to work on another learner's response. The server checks the original text and requires an eligible subjective answer.
3. Call the model outside the transaction. Concurrent callers in the same process share one pending promise per answer. A retry of a resolved answer reads the stored rubric.
4. Under PostgreSQL READ COMMITTED, lock only the target result row, then conditionally update the still-ungraded answer. Check the text, question, points and pending or review marker. A losing worker reloads the winner. The successful worker aggregates marks and resolved count in PostgreSQL, reapplies the shared policy using the saved denominator and current pass threshold, and commits the new result.
5. Notify the learner after commit. The resolved count serves as a revision while answers move once from pending to resolved. The client accepts a late rubric without rolling back a newer total. Events for a different attempt are ignored.

For example, two answers worth 7 and 9 with a penalty of 2 give 14/25. A timed-out attempt keeps 10/25. Both totals are independent of worker completion order.

## Failure handling and deployment

A failed model evaluation leaves correctness unset and marks the response for review. An enqueue failure or exhausted worker retries can only replace a pending marker. A late error cannot erase a successful grade. The learner can request another evaluation from the result screen. Existing feedback markers work without a schema migration.

Deploy updated queue consumers before producers that send only IDs. Older jobs carrying text can be processed by the new worker. Drain ID-only jobs before rolling consumers back. Without Redis, the in-process fallback is best effort. A crash between submission and dispatch can leave an answer pending until a retry. Separate processes may each call the model, but only one grade is saved. Socket delivery is best effort. Reload the saved result to reconcile missed events. An editable regrading workflow would require a persistent revision counter.

The stored maximum is fixed at submission. Question definitions and the pass threshold are not versioned. Avoid changing published papers during active grading. Submission-time analytics omit pending grades. This change does not retroactively issue achievements or repair historical grades.

## Reproduce the checks

From `learninghub/backend` install the locked dependencies, generate Prisma and use the normal backend test secrets. For the integration check use a disposable migrated PostgreSQL database on loopback, with `NODE_ENV=test`, `REDIS_ENABLED=false`, no replica and matching `DATABASE_URL` and `DIRECT_URL`. The script accepts names `engine_ci`, `test_db` or a name ending in `_test`. It deletes only its generated fixtures.

- `npm run test:grading` compiles the backend and races submissions and grade writes through PostgreSQL. It stubs the model, queue transport, notifications and growth side effects.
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
