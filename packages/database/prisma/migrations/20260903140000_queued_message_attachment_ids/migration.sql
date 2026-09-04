ALTER TABLE "MemberAgentConversationQueuedMessage"
ADD COLUMN "attachmentIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
