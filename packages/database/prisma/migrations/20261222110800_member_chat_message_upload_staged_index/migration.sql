-- CreateIndex
CREATE INDEX CONCURRENTLY IF NOT EXISTS "MemberChatMessage_uploadStaged_createdAt_idx" ON "MemberChatMessage"("uploadStaged", "createdAt");
