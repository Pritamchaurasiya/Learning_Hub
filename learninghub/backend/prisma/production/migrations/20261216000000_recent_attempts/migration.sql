-- Cover the per-student sort including the tie-breaker for simultaneous starts.
CREATE INDEX IF NOT EXISTS "idx_result_user_recent"
ON "test_results" ("userId", "startedAt" DESC, "id" DESC);
