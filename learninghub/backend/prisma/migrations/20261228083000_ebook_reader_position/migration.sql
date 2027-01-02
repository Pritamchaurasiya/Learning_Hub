-- Keep legacy/development databases aligned when the ebook progress table exists.
ALTER TABLE IF EXISTS "ebook_reading_progress"
  ADD COLUMN "lastBlock" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "lastBlockFraction" DOUBLE PRECISION NOT NULL DEFAULT 0.0;
