-- CreateIndex
CREATE INDEX CONCURRENTLY IF NOT EXISTS "ActivityItem_memberId_deletedAt_lastEventAt_id_idx" ON "ActivityItem"("memberId", "deletedAt", "lastEventAt" DESC, "id");
