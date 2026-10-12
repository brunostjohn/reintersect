-- CreateIndex
CREATE INDEX "AgentConversation_purpose_parentId_deletedAt_createdAt_idx" ON "MemberAgentConversation"("purpose", "parentId", "deletedAt", "createdAt" DESC, "id");

