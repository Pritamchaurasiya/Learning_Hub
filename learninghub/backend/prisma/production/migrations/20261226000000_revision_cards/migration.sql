-- CreateTable
CREATE TABLE "revision_cards" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "card_type" TEXT NOT NULL,
    "front" TEXT NOT NULL,
    "back" TEXT NOT NULL,
    "explanation" TEXT NOT NULL DEFAULT '',
    "topic" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "difficulty" DOUBLE PRECISION NOT NULL DEFAULT 0.5,
    "interval_days" INTEGER NOT NULL DEFAULT 1,
    "ease_factor" DOUBLE PRECISION NOT NULL DEFAULT 2.5,
    "repetitions" INTEGER NOT NULL DEFAULT 0,
    "lapses" INTEGER NOT NULL DEFAULT 0,
    "stability" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "last_quality" INTEGER NOT NULL DEFAULT 0,
    "last_reviewed_at" TIMESTAMP(3),
    "next_review_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revision" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "revision_cards_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "revision_cards_userId_next_review_at_idx" ON "revision_cards"("userId", "next_review_at");

-- CreateIndex
CREATE UNIQUE INDEX "revision_cards_userId_fingerprint_key" ON "revision_cards"("userId", "fingerprint");

-- AddForeignKey
ALTER TABLE "revision_cards" ADD CONSTRAINT "revision_cards_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
