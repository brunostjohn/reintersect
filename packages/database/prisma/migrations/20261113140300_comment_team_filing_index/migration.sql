-- CreateIndex
CREATE INDEX CONCURRENTLY IF NOT EXISTS "TeamMessageBoardPostComment_teamId_filing_createdAt_idx" ON "TeamMessageBoardPostComment"("teamId", "filing", "createdAt");
