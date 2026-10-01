CREATE INDEX "MemberAgentConversationAssistantMessage_conversationId_crea_idx" ON "MemberAgentConversationAssistantMessage"("conversationId", "createdAt" DESC NULLS LAST, "id" ASC NULLS FIRST);

DROP INDEX "MemberAgentConversationAssistantMessage_conversationId_idx";
