-- AlterTable
ALTER TABLE "MemberAgentConversationParticipant" ADD COLUMN     "sharedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "MemberAgentConversationParticipant_conversationId_sharedAt_idx" ON "MemberAgentConversationParticipant"("conversationId", "sharedAt");
