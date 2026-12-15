-- Match the existing fractional negativeMarks policy. Existing integer values are exact doubles.
ALTER TABLE "test_results" ALTER COLUMN "score" TYPE DOUBLE PRECISION;
ALTER TABLE "test_attempt_answers" ALTER COLUMN "marksObtained" TYPE DOUBLE PRECISION;
