-- CreateEnum
CREATE TYPE "ActivityRequestRecordKind" AS ENUM ('settled', 'dismissed');

-- AlterTable
ALTER TABLE "ActivityItem" ADD COLUMN     "deletedAt" TIMESTAMP(3),
ADD COLUMN     "deletedThroughKey" TEXT COLLATE "C",
ADD COLUMN     "deleteUndo" JSONB,
ADD COLUMN     "hasOpenRequest" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "lastRepliedKey" TEXT COLLATE "C",
ADD COLUMN     "lastStreamKey" TEXT COLLATE "C",
ADD COLUMN     "lastSummaryAt" TIMESTAMP(3),
ADD COLUMN     "manualUnread" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "openRequests" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "readAt" TIMESTAMP(3),
ADD COLUMN     "readThroughKey" TEXT COLLATE "C",
ADD COLUMN     "summary" TEXT,
ADD COLUMN     "summaryGenerationCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "summaryRevision" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "unavailableAt" TIMESTAMP(3),
ADD COLUMN     "unread" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "ActivityRequestRecord" (
    "memberId" TEXT NOT NULL,
    "requestIdentity" TEXT NOT NULL,
    "kind" "ActivityRequestRecordKind" NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ActivityRequestRecord_pkey" PRIMARY KEY ("memberId","requestIdentity")
);
