-- CreateEnum
CREATE TYPE "MemberPromiseEventKind" AS ENUM ('created', 'done', 'dropped', 'reopened', 'lineDeleted');

-- CreateEnum
CREATE TYPE "DmTaskLogOutcome" AS ENUM ('logged', 'applied', 'belowCutoff', 'ignoredChange', 'repairFailed', 'skipped', 'failed');

-- AlterEnum
ALTER TYPE "StructuringTombstoneKind" ADD VALUE 'dmMessage';

-- AlterTable
ALTER TABLE "StructuringTombstone" ALTER COLUMN "teamId" DROP NOT NULL;

-- DropForeignKey
ALTER TABLE "MemberPromiseRevision" DROP CONSTRAINT "MemberPromiseRevision_promiseId_fkey";

-- AlterTable
ALTER TABLE "MemberPromiseRevision" ADD COLUMN     "organizationId" TEXT,
ADD COLUMN     "source" "MemberPromiseSource",
ADD COLUMN     "teamId" TEXT,
ADD COLUMN     "text" TEXT,
ADD COLUMN     "dueAt" TIMESTAMP(3),
ADD COLUMN     "taskLogId" TEXT;

-- AlterTable
ALTER TABLE "MemberPromiseCheck" ADD COLUMN     "modelVerdict" "MemberPromiseCheckVerdict";

-- CreateTable
CREATE TABLE "MemberPromiseEvent" (
    "id" TEXT NOT NULL,
    "promiseId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "source" "MemberPromiseSource" NOT NULL,
    "teamId" TEXT,
    "kind" "MemberPromiseEventKind" NOT NULL,
    "actorId" TEXT,
    "byReintersect" BOOLEAN NOT NULL DEFAULT false,
    "via" TEXT,
    "fromStatus" "MemberPromiseStatus",
    "toStatus" "MemberPromiseStatus",
    "sourceKey" TEXT NOT NULL,
    "lineMessageId" TEXT,
    "ownerMemberId" TEXT NOT NULL,
    "counterpartMemberIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "text" TEXT,
    "dueAt" TIMESTAMP(3),
    "confidence" DOUBLE PRECISION,
    "extractorVersion" TEXT,
    "taskLogId" TEXT,
    "checkRunId" TEXT,
    "closedEvidenceSource" "MemberPromiseSource",
    "closedEvidenceMessageId" TEXT,
    "closedKind" "MemberPromiseClosedKind",
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MemberPromiseEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberPromiseCheckRun" (
    "id" TEXT NOT NULL,
    "promiseId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "source" "MemberPromiseSource" NOT NULL,
    "teamId" TEXT,
    "lineMessageId" TEXT,
    "taskLogId" TEXT,
    "checkKey" TEXT NOT NULL,
    "verdict" "MemberPromiseCheckVerdict" NOT NULL,
    "modelVerdict" "MemberPromiseCheckVerdict",
    "kind" TEXT,
    "confidence" DOUBLE PRECISION,
    "evidenceKey" TEXT,
    "evidenceMessageId" TEXT,
    "evidenceByMemberId" TEXT,
    "readThroughAt" TIMESTAMP(3) NOT NULL,
    "messageCount" INTEGER NOT NULL,
    "extractorVersion" TEXT NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MemberPromiseCheckRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DmPairStateRun" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "memberAId" TEXT NOT NULL,
    "memberBId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "source" "ConversationChangeSource" NOT NULL,
    "actorMemberId" TEXT,
    "requestKey" TEXT,
    "settledTaskLogId" TEXT,
    "messageIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "waitingOnMemberIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "waitingEvidenceMessageIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "waitingSince" TIMESTAMP(3),
    "agreedMessageId" TEXT,
    "agreedStatement" TEXT,
    "agreedEvidenceMessageIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "agreedAt" TIMESTAMP(3),
    "agreedClearedAt" TIMESTAMP(3),
    "settledAskAt" TIMESTAMP(3),
    "settledHeardThroughAt" TIMESTAMP(3),
    "structuredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DmPairStateRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DmTaskLog" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "task" TEXT NOT NULL,
    "source" "MemberPromiseSource" NOT NULL,
    "pass" TEXT NOT NULL,
    "requestKey" TEXT NOT NULL,
    "pairMemberAId" TEXT,
    "pairMemberBId" TEXT,
    "pairStateRevision" INTEGER,
    "teamId" TEXT,
    "callId" TEXT,
    "promiseId" TEXT,
    "messageIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "aliases" JSONB,
    "provider" TEXT NOT NULL,
    "model" TEXT,
    "reasoning" TEXT,
    "promptName" TEXT NOT NULL,
    "promptVersion" TEXT NOT NULL,
    "contractVersion" TEXT NOT NULL,
    "privacy" BOOLEAN NOT NULL,
    "input" JSONB NOT NULL,
    "firstOutput" JSONB,
    "firstProblems" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "output" JSONB,
    "problems" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "repaired" BOOLEAN NOT NULL DEFAULT false,
    "outcome" "DmTaskLogOutcome" NOT NULL DEFAULT 'logged',
    "decision" JSONB,
    "confidence" DOUBLE PRECISION,
    "fallbackReason" TEXT,
    "latencyMs" INTEGER,
    "costUsd" DOUBLE PRECISION,
    "settledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DmTaskLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MemberPromiseRevision_organizationId_createdAt_idx" ON "MemberPromiseRevision"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "MemberPromiseEvent_organizationId_createdAt_idx" ON "MemberPromiseEvent"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "MemberPromiseEvent_promiseId_createdAt_idx" ON "MemberPromiseEvent"("promiseId", "createdAt");

-- CreateIndex
CREATE INDEX "MemberPromiseCheckRun_organizationId_createdAt_idx" ON "MemberPromiseCheckRun"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "MemberPromiseCheckRun_promiseId_checkedAt_idx" ON "MemberPromiseCheckRun"("promiseId", "checkedAt");

-- CreateIndex
CREATE INDEX "DmPairStateRun_organizationId_createdAt_idx" ON "DmPairStateRun"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "DmPairStateRun_memberAId_memberBId_revision_idx" ON "DmPairStateRun"("memberAId", "memberBId", "revision");

-- CreateIndex
CREATE INDEX "DmTaskLog_organizationId_createdAt_idx" ON "DmTaskLog"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "DmTaskLog_requestKey_idx" ON "DmTaskLog"("requestKey");

-- CreateIndex
CREATE INDEX "DmTaskLog_promiseId_idx" ON "DmTaskLog"("promiseId");
