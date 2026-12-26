CREATE TABLE "firebase_identities" (
    "projectId" TEXT NOT NULL,
    "uid" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "firebase_identities_pkey" PRIMARY KEY ("projectId", "uid"),
    CONSTRAINT "firebase_identities_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "firebase_identities_userId_key" ON "firebase_identities"("userId");
