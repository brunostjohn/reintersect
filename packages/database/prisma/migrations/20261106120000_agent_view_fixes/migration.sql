-- AlterEnum
ALTER TYPE "AgentTaskKind" ADD VALUE 'Monitor';

-- AlterTable
ALTER TABLE "MemberAgentConversationCodingRepository" ADD COLUMN     "branchHanded" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "MemberAgentConversationTask" ADD COLUMN     "harnessAgentId" TEXT;

-- CreateTable
CREATE TABLE "MemberAgentConversationAssistantItemOutput" (
    "itemId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "output" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MemberAgentConversationAssistantItemOutput_pkey" PRIMARY KEY ("itemId")
);

-- CreateIndex
CREATE INDEX "MemberAgentConversationAssistantItemOutput_conversationId_idx" ON "MemberAgentConversationAssistantItemOutput"("conversationId");

-- CreateIndex
CREATE INDEX "AgentTask_conversationId_harnessAgentId_idx" ON "MemberAgentConversationTask"("conversationId", "harnessAgentId");

-- AddForeignKey
ALTER TABLE "MemberAgentConversationAssistantItemOutput" ADD CONSTRAINT "MemberAgentConversationAssistantItemOutput_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "MemberAgentConversationAssistantItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationAssistantItemOutput" ADD CONSTRAINT "MemberAgentConversationAssistantItemOutput_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

