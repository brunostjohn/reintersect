-- CreateIndex
CREATE INDEX CONCURRENTLY IF NOT EXISTS "fileUploads_commentId_idx" ON "fileUploads"("commentId");
