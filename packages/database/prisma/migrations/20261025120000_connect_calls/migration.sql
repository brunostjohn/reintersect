-- AlterEnum
ALTER TYPE "CallParticipantKind" ADD VALUE 'external';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ConnectObjectKind" ADD VALUE 'call';
ALTER TYPE "ConnectObjectKind" ADD VALUE 'callSummary';

-- AlterTable
ALTER TABLE "CallParticipant" ADD COLUMN     "actorId" TEXT;

-- AlterTable
ALTER TABLE "ConnectReplica" ADD COLUMN     "callMirrorId" TEXT;

-- AlterTable
ALTER TABLE "TeamMessageBoardPostEvent" ADD COLUMN     "actorId" TEXT,
ADD COLUMN     "callMirrorId" TEXT;

-- CreateTable
CREATE TABLE "ConnectCallMirror" (
    "id" TEXT NOT NULL,
    "originPeerId" TEXT NOT NULL,
    "originCallId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "createdByActorId" TEXT,
    "originWorkspaceName" TEXT NOT NULL,
    "status" "CallStatus" NOT NULL,
    "title" TEXT,
    "scheduledFor" TIMESTAMP(3),
    "durationMinutes" INTEGER,
    "timeZone" TEXT,
    "startedAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "endReason" "CallEndReason",
    "durationSeconds" INTEGER,
    "presentCount" INTEGER NOT NULL DEFAULT 0,
    "processingStatus" "CallProcessingStatus" NOT NULL DEFAULT 'pending',
    "degraded" BOOLEAN NOT NULL DEFAULT false,
    "degradedGapMinutes" INTEGER,
    "people" JSONB NOT NULL DEFAULT '[]',
    "summary" JSONB,
    "summaryAt" TIMESTAMP(3),
    "recapDeletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConnectCallMirror_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ConnectCallMirror_postId_createdAt_idx" ON "ConnectCallMirror"("postId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "ConnectCallMirror_teamId_status_idx" ON "ConnectCallMirror"("teamId", "status");

-- CreateIndex
CREATE INDEX "ConnectCallMirror_organizationId_status_scheduledFor_idx" ON "ConnectCallMirror"("organizationId", "status", "scheduledFor");

-- CreateIndex
CREATE INDEX "ConnectCallMirror_originPeerId_idx" ON "ConnectCallMirror"("originPeerId");

-- CreateIndex
CREATE INDEX "ConnectCallMirror_createdByActorId_idx" ON "ConnectCallMirror"("createdByActorId");

-- CreateIndex
CREATE UNIQUE INDEX "ConnectCallMirror_originCallId_teamId_key" ON "ConnectCallMirror"("originCallId", "teamId");

-- CreateIndex
CREATE INDEX "CallParticipant_actorId_idx" ON "CallParticipant"("actorId");

-- CreateIndex
CREATE UNIQUE INDEX "ConnectReplica_callMirrorId_key" ON "ConnectReplica"("callMirrorId");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostEvent_actorId_idx" ON "TeamMessageBoardPostEvent"("actorId");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostEvent_callMirrorId_idx" ON "TeamMessageBoardPostEvent"("callMirrorId");

-- AddForeignKey
ALTER TABLE "CallParticipant" ADD CONSTRAINT "CallParticipant_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "Actor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConnectReplica" ADD CONSTRAINT "ConnectReplica_callMirrorId_fkey" FOREIGN KEY ("callMirrorId") REFERENCES "ConnectCallMirror"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConnectCallMirror" ADD CONSTRAINT "ConnectCallMirror_originPeerId_fkey" FOREIGN KEY ("originPeerId") REFERENCES "TeamConnectionPeer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConnectCallMirror" ADD CONSTRAINT "ConnectCallMirror_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConnectCallMirror" ADD CONSTRAINT "ConnectCallMirror_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConnectCallMirror" ADD CONSTRAINT "ConnectCallMirror_postId_fkey" FOREIGN KEY ("postId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConnectCallMirror" ADD CONSTRAINT "ConnectCallMirror_createdByActorId_fkey" FOREIGN KEY ("createdByActorId") REFERENCES "Actor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostEvent" ADD CONSTRAINT "TeamMessageBoardPostEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "Actor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostEvent" ADD CONSTRAINT "TeamMessageBoardPostEvent_callMirrorId_fkey" FOREIGN KEY ("callMirrorId") REFERENCES "ConnectCallMirror"("id") ON DELETE SET NULL ON UPDATE CASCADE;

