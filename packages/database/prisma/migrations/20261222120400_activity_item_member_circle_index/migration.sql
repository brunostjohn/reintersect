-- CreateIndex
CREATE INDEX CONCURRENTLY IF NOT EXISTS "ActivityItem_memberId_circleId_idx" ON "ActivityItem"("memberId", "circleId");
