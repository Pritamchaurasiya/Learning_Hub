ALTER TABLE "test_results" ADD COLUMN "draftRevision" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "adaptiveSummary" JSONB;
