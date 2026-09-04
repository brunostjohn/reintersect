-- CreateEnum
CREATE TYPE "AgentQueuedMessageKind" AS ENUM ('Queued', 'Steer');

-- CreateEnum
CREATE TYPE "AgentQueuedMessageStatus" AS ENUM ('Pending', 'Claimed', 'Consumed');

-- AlterTable
ALTER TABLE "MemberAgentConversation" ADD COLUMN "todos" JSONB;

-- AlterTable
ALTER TABLE "MemberAgentConversation" ADD COLUMN "queuePausedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "MemberAgentConversationQueuedMessage" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "kind" "AgentQueuedMessageKind" NOT NULL DEFAULT 'Queued',
    "status" "AgentQueuedMessageStatus" NOT NULL DEFAULT 'Pending',
    "content" JSONB NOT NULL,
    "position" TEXT NOT NULL,
    "eventId" TEXT,
    "claimId" TEXT,
    "claimedAt" TIMESTAMP(3),
    "consumedAt" TIMESTAMP(3),
    "drainAttempts" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberAgentConversationQueuedMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MemberAgentConversationQueuedMessage_eventId_key" ON "MemberAgentConversationQueuedMessage"("eventId");

-- CreateIndex
CREATE INDEX "QueuedMessage_conversationId_status_kind_position_idx" ON "MemberAgentConversationQueuedMessage"("conversationId", "status", "kind", "position");

-- CreateIndex
CREATE INDEX "QueuedMessage_conversationId_kind_status_createdAt_idx" ON "MemberAgentConversationQueuedMessage"("conversationId", "kind", "status", "createdAt");

-- CreateIndex
CREATE INDEX "QueuedMessage_status_claimedAt_idx" ON "MemberAgentConversationQueuedMessage"("status", "claimedAt");

-- CreateIndex
CREATE INDEX "QueuedMessage_authorId_idx" ON "MemberAgentConversationQueuedMessage"("authorId");

-- AddForeignKey
ALTER TABLE "MemberAgentConversationQueuedMessage" ADD CONSTRAINT "MemberAgentConversationQueuedMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationQueuedMessage" ADD CONSTRAINT "MemberAgentConversationQueuedMessage_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationQueuedMessage" ADD CONSTRAINT "MemberAgentConversationQueuedMessage_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "MemberAgentConversationEvent"("id") ON DELETE SET NULL ON UPDATE CASCADE;
