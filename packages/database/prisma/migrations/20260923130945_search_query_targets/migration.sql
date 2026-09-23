-- Search history records decision, file, agent conversation, and action selections plus the surface that searched.
ALTER TABLE "SearchQuery" ADD COLUMN "selectedDecisionId" TEXT,
ADD COLUMN "selectedFileUploadId" TEXT,
ADD COLUMN "selectedAgentConversationId" TEXT,
ADD COLUMN "selectedActionId" TEXT,
ADD COLUMN "surface" TEXT NOT NULL DEFAULT 'palette';

CREATE INDEX "SearchQuery_memberId_surface_createdAt_idx" ON "SearchQuery"("memberId", "surface", "createdAt" DESC);

ALTER TABLE "SearchQuery" ADD CONSTRAINT "SearchQuery_selectedDecisionId_fkey" FOREIGN KEY ("selectedDecisionId") REFERENCES "TeamMessageBoardPostDecision"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SearchQuery" ADD CONSTRAINT "SearchQuery_selectedFileUploadId_fkey" FOREIGN KEY ("selectedFileUploadId") REFERENCES "fileUploads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SearchQuery" ADD CONSTRAINT "SearchQuery_selectedAgentConversationId_fkey" FOREIGN KEY ("selectedAgentConversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
