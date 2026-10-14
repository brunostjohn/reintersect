-- CreateIndex
CREATE INDEX CONCURRENTLY IF NOT EXISTS "TeamMessageBoardPostComment_replyToMessageId_idx" ON "TeamMessageBoardPostComment"("replyToMessageId");
