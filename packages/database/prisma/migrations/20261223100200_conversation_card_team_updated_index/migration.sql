-- CreateIndex
CREATE INDEX CONCURRENTLY IF NOT EXISTS "ConversationCard_teamId_updatedAt_idx" ON "ConversationCard"("teamId", "updatedAt");
