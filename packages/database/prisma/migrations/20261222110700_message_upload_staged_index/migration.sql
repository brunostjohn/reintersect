-- CreateIndex
CREATE INDEX CONCURRENTLY IF NOT EXISTS "TeamMessageBoardPostComment_uploadStaged_createdAt_idx" ON "TeamMessageBoardPostComment"("uploadStaged", "createdAt");
