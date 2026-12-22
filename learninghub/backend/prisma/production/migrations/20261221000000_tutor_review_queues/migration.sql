BEGIN;
CREATE TABLE "tutor_review_queues" (
  "userId" TEXT NOT NULL,
  "revision" INTEGER NOT NULL CHECK ("revision" > 0),
  "cards" JSONB NOT NULL CHECK (jsonb_typeof("cards") = 'array' AND jsonb_array_length("cards") <= 100),
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "tutor_review_queues_pkey" PRIMARY KEY ("userId"),
  CONSTRAINT "tutor_review_queues_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
COMMIT;
