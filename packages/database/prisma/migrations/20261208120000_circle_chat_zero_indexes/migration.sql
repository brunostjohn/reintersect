-- DropIndex
DROP INDEX "ConversationMember_memberId_idx";

-- DropIndex
DROP INDEX "ConversationStatusChange_postId_createdAt_idx";

-- DropIndex
DROP INDEX "MemberAgentConversationEvent_parentId_idx";

-- CreateIndex
CREATE INDEX "AgentConversation_memberId_lastRespondedAt_idx" ON "MemberAgentConversation"("memberId", "parentId", "deletedAt", "lastRespondedAt" DESC, "id");

-- CreateIndex
CREATE INDEX "MemberAgentConversationEvent_parentId_id_idx" ON "MemberAgentConversationEvent"("parentId", "id");

-- CreateIndex
CREATE INDEX "ConversationMember_memberId_waitingOn_waitingSince_id_idx" ON "ConversationMember"("memberId", "waitingOn", "waitingSince" DESC, "id");

-- CreateIndex
CREATE INDEX "ConversationMember_teamId_lastMessageAt_id_idx" ON "ConversationMember"("teamId", "lastMessageAt" DESC, "id");

-- CreateIndex
CREATE INDEX "ConversationStatusChange_postId_createdAt_id_idx" ON "ConversationStatusChange"("postId", "createdAt" DESC, "id");
