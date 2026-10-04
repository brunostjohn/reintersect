-- AlterTable
ALTER TABLE "MemberAgentConversationTask" ADD COLUMN     "subagentConversationId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "AgentTask_subagentConversationId_key" ON "MemberAgentConversationTask"("subagentConversationId");

-- AddForeignKey
ALTER TABLE "MemberAgentConversationTask" ADD CONSTRAINT "AgentTask_subagentConversationId_fkey" FOREIGN KEY ("subagentConversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
