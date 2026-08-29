-- CreateEnum
CREATE TYPE "AgentConversationPurpose" AS ENUM ('chat', 'execute');

-- AlterTable
ALTER TABLE "MemberAgentConversation" ADD COLUMN "purpose" "AgentConversationPurpose" NOT NULL DEFAULT 'chat';

-- CreateIndex
CREATE INDEX "MemberAgentConversation_initiatedFromPostId_createdAt_idx" ON "MemberAgentConversation"("initiatedFromPostId", "createdAt" DESC);
