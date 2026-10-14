-- CreateIndex
CREATE INDEX CONCURRENTLY IF NOT EXISTS "Notification_memberId_isRead_isArchived_type_createdAt_idx" ON "Notification"("memberId", "isRead", "isArchived", "notificationType", "createdAt" DESC, "id");
