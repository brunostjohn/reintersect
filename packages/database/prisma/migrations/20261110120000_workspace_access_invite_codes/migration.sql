-- CreateEnum
CREATE TYPE "WaitlistSource" AS ENUM ('landing', 'app', 'retool');

-- CreateEnum
CREATE TYPE "WorkspaceAccessVia" AS ENUM ('retool', 'invite_code', 'referral', 'connect', 'email_domain', 'open_signup', 'grandfathered', 'legacy');

-- AlterTable
ALTER TABLE "waitlist" ADD COLUMN     "approvedBy" TEXT,
ADD COLUMN     "approvedVia" "WorkspaceAccessVia",
ADD COLUMN     "inviteCodeId" TEXT,
ADD COLUMN     "name" TEXT,
ADD COLUMN     "source" "WaitlistSource" NOT NULL DEFAULT 'landing',
ADD COLUMN     "userId" TEXT,
ADD COLUMN     "youreInSentAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "invite_code" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "organizationId" TEXT,
    "maxUses" INTEGER,
    "useCount" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "note" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "invite_code_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "approved_email_domain" (
    "id" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "note" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "approved_email_domain_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "invite_code_code_key" ON "invite_code"("code");

-- CreateIndex
CREATE UNIQUE INDEX "invite_code_organizationId_key" ON "invite_code"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "approved_email_domain_domain_key" ON "approved_email_domain"("domain");

-- CreateIndex
CREATE UNIQUE INDEX "waitlist_userId_key" ON "waitlist"("userId");

-- CreateIndex
CREATE INDEX "waitlist_inviteCodeId_idx" ON "waitlist"("inviteCodeId");

-- AddForeignKey
ALTER TABLE "waitlist" ADD CONSTRAINT "waitlist_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "waitlist" ADD CONSTRAINT "waitlist_inviteCodeId_fkey" FOREIGN KEY ("inviteCodeId") REFERENCES "invite_code"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invite_code" ADD CONSTRAINT "invite_code_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill
INSERT INTO "invite_code" ("id", "code", "organizationId", "maxUses", "updatedAt")
SELECT
  md5(random()::text || clock_timestamp()::text || o."id"),
  (
    SELECT string_agg(
      substr('23456789ABCDEFGHJKMNPQRSTUVWXYZ', floor(random() * 31)::int + 1, 1),
      ''
    )
    FROM generate_series(1, 8) AS draw
    WHERE o."id" IS NOT NULL
  ),
  o."id",
  3,
  CURRENT_TIMESTAMP
FROM "organization" AS o
ON CONFLICT DO NOTHING;

-- Backfill
UPDATE "waitlist" AS w
SET "userId" = u."id"
FROM "user" AS u
WHERE w."userId" IS NULL
  AND w."email" = lower(u."email");

-- Backfill
INSERT INTO "waitlist" ("id", "email", "accepted", "acceptedAt", "approvedVia", "source", "userId", "name", "updatedAt")
SELECT DISTINCT ON (lower(u."email"))
  md5(random()::text || clock_timestamp()::text || u."id"),
  lower(u."email"),
  true,
  CURRENT_TIMESTAMP,
  'grandfathered'::"WorkspaceAccessVia",
  'app'::"WaitlistSource",
  u."id",
  u."name",
  CURRENT_TIMESTAMP
FROM "user" AS u
WHERE EXISTS (
  SELECT 1 FROM "member" AS m WHERE m."userId" = u."id" AND m."role" LIKE '%owner%'
)
ORDER BY lower(u."email"), u."createdAt"
ON CONFLICT ("email") DO UPDATE SET
  "accepted" = true,
  "acceptedAt" = COALESCE("waitlist"."acceptedAt", EXCLUDED."acceptedAt"),
  "approvedVia" = EXCLUDED."approvedVia",
  "userId" = EXCLUDED."userId",
  "name" = EXCLUDED."name";

-- Backfill
UPDATE "waitlist" AS w
SET "accepted" = false, "acceptedAt" = NULL
WHERE w."accepted" = true
  AND EXISTS (SELECT 1 FROM "member" AS m WHERE m."userId" = w."userId")
  AND NOT EXISTS (
    SELECT 1 FROM "member" AS m WHERE m."userId" = w."userId" AND m."role" LIKE '%owner%'
  );

-- Backfill
UPDATE "waitlist"
SET "approvedVia" = 'legacy'
WHERE "accepted" = true AND "approvedVia" IS NULL;
