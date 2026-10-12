-- DropIndex
DROP INDEX "MemberAgentConversation_initiatedFromReplyId_idx";

-- DropIndex
DROP INDEX "MemberAgentConversationParticipant_memberId_lastParticipate_idx";

-- CreateIndex
CREATE INDEX "AgentMemory_teamId_scopeKind_current_createdAt_idx" ON "AgentMemory"("teamId", "scopeKind", "supersededAt", "forgottenAt", "retiredAt", "createdAt" DESC, "id");

-- CreateIndex
CREATE INDEX "Call_organizationId_recapSharedById_recapSharedAt_idx" ON "Call"("organizationId", "recapSharedById", "recapSharedAt" DESC, "id");

-- CreateIndex
CREATE INDEX "ConnectorImport_organizationId_teamId_createdAt_idx" ON "ConnectorImport"("organizationId", "teamId", "createdAt" DESC, "id");

-- CreateIndex
CREATE INDEX "ConnectorResource_org_provider_goneAt_updated_idx" ON "ConnectorResource"("organizationId", "provider", "goneAt", "externalUpdatedAt" DESC, "id");

-- CreateIndex
CREATE INDEX "ConnectorResource_organizationId_externalRef_id_idx" ON "ConnectorResource"("organizationId", "externalRef", "id");

-- CreateIndex
CREATE INDEX "AgentConversation_initiatedFromReplyId_purpose_idx" ON "MemberAgentConversation"("initiatedFromReplyId", "purpose", "parentId", "deletedAt", "createdAt", "id");

-- CreateIndex
CREATE INDEX "AgentConversation_memberId_purpose_createdAt_idx" ON "MemberAgentConversation"("memberId", "purpose", "createdAt" DESC, "id");

-- CreateIndex
CREATE INDEX "AgentConversationEvent_conversationId_parentId_sortPath_idx" ON "MemberAgentConversationEvent"("conversationId", "parentId", "sortPath" DESC, "id");

-- CreateIndex
CREATE INDEX "AgentConversationParticipant_memberId_lastParticipatedAt_idx" ON "MemberAgentConversationParticipant"("memberId", "lastParticipatedAt" DESC, "id");

