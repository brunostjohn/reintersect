CREATE INDEX "AgentConversation_reply_purpose_parent_deleted_desc_idx" ON "MemberAgentConversation"("initiatedFromReplyId", "purpose", "parentId", "deletedAt", "createdAt" DESC, "id");

CREATE INDEX "AgentMemory_org_aboutMember_current_createdAt_idx" ON "AgentMemory"("organizationId", "aboutMemberId", "supersededAt", "forgottenAt", "retiredAt", "createdAt" DESC, "id");
