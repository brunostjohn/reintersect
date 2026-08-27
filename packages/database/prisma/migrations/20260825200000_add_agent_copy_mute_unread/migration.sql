-- AlterTable
ALTER TABLE "MemberAgentConversation" ADD COLUMN     "copiedFromId" TEXT;

-- AlterTable
ALTER TABLE "MemberAgentConversationRead" ADD COLUMN     "markedUnreadAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "MemberAgentConversationMute" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MemberAgentConversationMute_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MemberAgentConversationMute_memberId_conversationId_key" ON "MemberAgentConversationMute"("memberId", "conversationId");

-- CreateIndex
CREATE INDEX "MemberAgentConversationMute_conversationId_idx" ON "MemberAgentConversationMute"("conversationId");

-- CreateIndex
CREATE INDEX "MemberAgentConversation_copiedFromId_idx" ON "MemberAgentConversation"("copiedFromId");

-- AddForeignKey
ALTER TABLE "MemberAgentConversation" ADD CONSTRAINT "MemberAgentConversation_copiedFromId_fkey" FOREIGN KEY ("copiedFromId") REFERENCES "MemberAgentConversation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationMute" ADD CONSTRAINT "MemberAgentConversationMute_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationMute" ADD CONSTRAINT "MemberAgentConversationMute_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
