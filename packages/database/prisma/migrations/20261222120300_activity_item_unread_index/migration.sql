-- CreateIndex
CREATE INDEX CONCURRENTLY IF NOT EXISTS "ActivityItem_memberId_unread_deletedAt_idx" ON "ActivityItem"("memberId", "unread", "deletedAt");
