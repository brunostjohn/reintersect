-- CreateIndex
CREATE INDEX CONCURRENTLY IF NOT EXISTS "TeamMessageBoardPostComment_authorId_uploadStaged_idx" ON "TeamMessageBoardPostComment"("authorId", "uploadStaged", "teamId", "createdAt");
