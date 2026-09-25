ALTER TYPE "TeamMessageBoardPostEventKind" ADD VALUE 'agentExecutionStarted';

ALTER TABLE "TeamMessageBoardPostEvent" ADD COLUMN "agentConversationId" TEXT;

CREATE UNIQUE INDEX "TeamMessageBoardPostEvent_agentConversationId_key" ON "TeamMessageBoardPostEvent"("agentConversationId");

ALTER TABLE "TeamMessageBoardPostEvent" ADD CONSTRAINT "TeamMessageBoardPostEvent_agentConversationId_fkey" FOREIGN KEY ("agentConversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
