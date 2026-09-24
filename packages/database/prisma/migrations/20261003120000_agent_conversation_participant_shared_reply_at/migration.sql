-- AlterTable
ALTER TABLE "MemberAgentConversationParticipant" ADD COLUMN     "sharedReplyAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "MemberAgentConversationParticipant_conversationId_sharedRep_idx" ON "MemberAgentConversationParticipant"("conversationId", "sharedReplyAt");
