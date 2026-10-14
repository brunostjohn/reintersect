-- CreateIndex
CREATE INDEX CONCURRENTLY IF NOT EXISTS "fileUploads_teamId_status_createdAt_idx" ON "fileUploads"("teamId", "status", "createdAt" DESC);
