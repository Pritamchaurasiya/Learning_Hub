-- A review belongs to one original graded answer. Deleting that answer clears its schedule.
CREATE TABLE "study_reviews" (
    "answerId" TEXT NOT NULL,
    "stage" INTEGER NOT NULL,
    "revision" INTEGER NOT NULL,
    "dueAt" TIMESTAMP(3),
    CONSTRAINT "study_reviews_pkey" PRIMARY KEY ("answerId"),
    CONSTRAINT "study_reviews_answerId_fkey" FOREIGN KEY ("answerId")
        REFERENCES "test_attempt_answers"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
