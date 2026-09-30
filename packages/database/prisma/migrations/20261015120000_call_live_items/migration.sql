-- CreateEnum
CREATE TYPE "CallLiveItemKind" AS ENUM ('note', 'action', 'ask', 'agreement');

-- CreateEnum
CREATE TYPE "CallLiveItemStatus" AS ENUM ('open', 'dismissed');

-- CreateTable
CREATE TABLE "CallLiveItem" (
    "id" TEXT NOT NULL,
    "callId" TEXT NOT NULL,
    "kind" "CallLiveItemKind" NOT NULL,
    "status" "CallLiveItemStatus" NOT NULL DEFAULT 'open',
    "text" TEXT NOT NULL,
    "quote" TEXT NOT NULL,
    "speakerParticipantId" TEXT NOT NULL,
    "ownerParticipantId" TEXT,
    "addresseeMemberId" TEXT,
    "transcriptVersion" INTEGER NOT NULL,
    "segmentSeq" INTEGER NOT NULL,
    "atMs" INTEGER NOT NULL,
    "memoryId" TEXT,
    "dismissedById" TEXT,
    "dismissedAt" TIMESTAMP(3),
    "reassignedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CallLiveItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CallLiveItem_callId_createdAt_idx" ON "CallLiveItem"("callId", "createdAt");

-- CreateIndex
CREATE INDEX "CallLiveItem_speakerParticipantId_idx" ON "CallLiveItem"("speakerParticipantId");

-- CreateIndex
CREATE INDEX "CallLiveItem_ownerParticipantId_idx" ON "CallLiveItem"("ownerParticipantId");

-- AddForeignKey
ALTER TABLE "CallLiveItem" ADD CONSTRAINT "CallLiveItem_callId_fkey" FOREIGN KEY ("callId") REFERENCES "Call"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallLiveItem" ADD CONSTRAINT "CallLiveItem_speakerParticipantId_fkey" FOREIGN KEY ("speakerParticipantId") REFERENCES "CallParticipant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallLiveItem" ADD CONSTRAINT "CallLiveItem_ownerParticipantId_fkey" FOREIGN KEY ("ownerParticipantId") REFERENCES "CallParticipant"("id") ON DELETE SET NULL ON UPDATE CASCADE;
