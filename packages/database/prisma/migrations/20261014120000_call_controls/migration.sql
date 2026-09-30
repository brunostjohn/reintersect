-- AlterTable
ALTER TABLE "Call" ADD COLUMN     "offRecordSince" TIMESTAMP(3),
ADD COLUMN     "recapDeletedAt" TIMESTAMP(3),
ADD COLUMN     "recapDeletedById" TEXT,
ADD COLUMN     "scheduleSequence" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "CallInvite" ADD COLUMN     "recapSentById" TEXT;

-- CreateTable
CREATE TABLE "CallOffRecordPeriod" (
    "id" TEXT NOT NULL,
    "callId" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),
    "startedById" TEXT NOT NULL,
    "endedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CallOffRecordPeriod_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CallOffRecordPeriod_callId_startedAt_idx" ON "CallOffRecordPeriod"("callId", "startedAt");

-- AddForeignKey
ALTER TABLE "CallOffRecordPeriod" ADD CONSTRAINT "CallOffRecordPeriod_callId_fkey" FOREIGN KEY ("callId") REFERENCES "Call"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterEnum
ALTER TYPE "TeamMessageBoardPostEventKind" ADD VALUE 'callMoved';

-- AlterTable
ALTER TABLE "TeamMessageBoardPostEvent" ADD COLUMN     "callScheduledFor" TIMESTAMP(3);
