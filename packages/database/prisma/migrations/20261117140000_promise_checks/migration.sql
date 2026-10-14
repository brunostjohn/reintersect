-- The re-read of a promise before it comes due: one row per promise that says what the last check
-- read and decided. Server-only. Additive: two enums, one table and five nullable columns on
-- "MemberPromise", no backfill.
-- CreateEnum
CREATE TYPE "MemberPromiseCheckVerdict" AS ENUM ('stands', 'moved', 'closed', 'done', 'notPromise');

-- CreateTable
CREATE TABLE "MemberPromiseCheck" (
    "promiseId" TEXT NOT NULL,
    "checkKey" TEXT NOT NULL,
    "verdict" "MemberPromiseCheckVerdict" NOT NULL,
    "kind" TEXT,
    "confidence" DOUBLE PRECISION,
    "evidenceKey" TEXT,
    "evidenceByMemberId" TEXT,
    "readThroughAt" TIMESTAMP(3) NOT NULL,
    "messageCount" INTEGER NOT NULL,
    "undoneAt" TIMESTAMP(3),
    "undoneById" TEXT,
    "extractorVersion" TEXT NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MemberPromiseCheck_pkey" PRIMARY KEY ("promiseId")
);

-- CreateIndex
CREATE INDEX "MemberPromiseCheck_checkedAt_idx" ON "MemberPromiseCheck"("checkedAt");

-- AddForeignKey
ALTER TABLE "MemberPromiseCheck" ADD CONSTRAINT "MemberPromiseCheck_promiseId_fkey" FOREIGN KEY ("promiseId") REFERENCES "MemberPromise"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateEnum
CREATE TYPE "MemberPromiseClosedKind" AS ENUM ('joke', 'conditional', 'noise');

-- AlterTable
ALTER TABLE "MemberPromise" ADD COLUMN "closedEvidenceSource" "MemberPromiseSource",
ADD COLUMN "closedEvidenceMessageId" TEXT,
ADD COLUMN "closedKind" "MemberPromiseClosedKind",
ADD COLUMN "movedFromDueAt" TIMESTAMP(3),
ADD COLUMN "movedAt" TIMESTAMP(3);
