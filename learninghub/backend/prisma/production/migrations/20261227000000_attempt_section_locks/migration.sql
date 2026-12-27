ALTER TABLE "test_results"
ADD COLUMN "lockedSectionIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
