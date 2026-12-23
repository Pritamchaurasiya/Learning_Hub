BEGIN;
-- Only new, pending responses enter the queue. Never enqueue historical attempts.
CREATE TABLE "subjective_grade_tasks" (
    "answerId" TEXT PRIMARY KEY REFERENCES "test_attempt_answers"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "availableAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,
    "leaseId" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0 CHECK ("attempts" >= 0),
    "prompt" TEXT NOT NULL,
    "points" INTEGER NOT NULL,
    "passingScore" INTEGER NOT NULL,
    CHECK ("leaseId" IS NULL OR "availableAt" IS NOT NULL)
);
CREATE INDEX "idx_grade_tasks_due" ON "subjective_grade_tasks" ("availableAt", "answerId");
COMMIT;
