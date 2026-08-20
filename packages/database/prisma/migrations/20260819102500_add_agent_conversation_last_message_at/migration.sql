-- AlterTable
ALTER TABLE "MemberAgentConversation" ADD COLUMN     "lastMessageAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateIndex
CREATE INDEX "MemberAgentConversation_memberId_lastMessageAt_idx" ON "MemberAgentConversation"("memberId", "lastMessageAt");
