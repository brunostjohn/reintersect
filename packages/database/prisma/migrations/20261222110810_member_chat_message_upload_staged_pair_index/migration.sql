-- CreateIndex
CREATE INDEX CONCURRENTLY IF NOT EXISTS "MemberChatMessage_fromMemberId_toMemberId_uploadStaged_idx" ON "MemberChatMessage"("fromMemberId", "toMemberId", "uploadStaged", "createdAt");
