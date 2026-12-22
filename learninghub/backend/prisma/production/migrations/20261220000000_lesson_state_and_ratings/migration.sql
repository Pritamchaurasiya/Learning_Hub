BEGIN;

-- CreateTable
CREATE TABLE "lesson_states" (
    "userId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "notes" TEXT NOT NULL DEFAULT '',
    "progress" INTEGER NOT NULL DEFAULT 0 CHECK ("progress" BETWEEN 0 AND 100),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lesson_states_pkey" PRIMARY KEY ("userId","itemId")
);

-- CreateTable
CREATE TABLE "practice_ratings" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "testId" TEXT NOT NULL,
    "rating" INTEGER NOT NULL CHECK ("rating" BETWEEN 1 AND 5),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "practice_ratings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "lesson_states_itemId_idx" ON "lesson_states"("itemId");

-- CreateIndex
CREATE INDEX "practice_ratings_testId_updatedAt_idx" ON "practice_ratings"("testId", "updatedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "practice_ratings_userId_testId_key" ON "practice_ratings"("userId", "testId");

-- AddForeignKey
ALTER TABLE "lesson_states" ADD CONSTRAINT "lesson_states_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_states" ADD CONSTRAINT "lesson_states_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "study_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practice_ratings" ADD CONSTRAINT "practice_ratings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practice_ratings" ADD CONSTRAINT "practice_ratings_testId_fkey" FOREIGN KEY ("testId") REFERENCES "tests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
