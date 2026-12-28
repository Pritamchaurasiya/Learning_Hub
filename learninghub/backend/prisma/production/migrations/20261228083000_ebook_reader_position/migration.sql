-- Persist the exact chapter-local reading position for cross-device resume.
ALTER TABLE "ebook_reading_progress"
  ADD COLUMN "lastBlock" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "lastBlockFraction" DOUBLE PRECISION NOT NULL DEFAULT 0.0;
