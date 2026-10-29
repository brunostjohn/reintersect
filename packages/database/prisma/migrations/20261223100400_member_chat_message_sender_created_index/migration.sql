-- CreateIndex
CREATE INDEX CONCURRENTLY IF NOT EXISTS "MemberChatMessage_fromMemberId_createdAt_idx" ON "MemberChatMessage"("fromMemberId", "createdAt");
