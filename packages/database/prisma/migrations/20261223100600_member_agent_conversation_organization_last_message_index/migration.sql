-- CreateIndex
CREATE INDEX CONCURRENTLY IF NOT EXISTS "MemberAgentConversation_organizationId_lastMessageAt_idx" ON "MemberAgentConversation"("organizationId", "lastMessageAt");
