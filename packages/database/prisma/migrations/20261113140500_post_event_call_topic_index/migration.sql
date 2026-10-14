-- CreateIndex
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS "TeamMessageBoardPostEvent_rootPostId_callId_callTopicIndex_key" ON "TeamMessageBoardPostEvent"("rootPostId", "callId", "callTopicIndex");
