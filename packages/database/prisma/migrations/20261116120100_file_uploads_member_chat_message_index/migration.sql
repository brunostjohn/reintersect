-- CreateIndex
CREATE INDEX CONCURRENTLY IF NOT EXISTS "fileUploads_memberChatMessageId_idx" ON "fileUploads"("memberChatMessageId");
