-- CreateIndex
CREATE INDEX CONCURRENTLY IF NOT EXISTS "ActivityItem_snoozedUntil_idx" ON "ActivityItem"("snoozedUntil");
