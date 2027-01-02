CREATE TABLE "student_social_identities" (
    "provider" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "userId" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY ("provider", "subject")
);
CREATE UNIQUE INDEX "student_social_identities_userId_provider_key" ON "student_social_identities"("userId", "provider");

CREATE TABLE "social_challenges" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "provider" TEXT NOT NULL,
    "verifier" TEXT,
    "nonce" TEXT,
    "subject" TEXT,
    "email" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "social_challenges_expiresAt_idx" ON "social_challenges"("expiresAt");
