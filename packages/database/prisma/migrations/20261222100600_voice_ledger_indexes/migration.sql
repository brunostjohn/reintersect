SET LOCAL lock_timeout = '5s';
-- CreateIndex
CREATE INDEX "CircleAgentTurn_sourceReplyId_idx" ON "CircleAgentTurn"("sourceReplyId");

-- CreateIndex
CREATE INDEX "ProactiveMessage_anchorMessageId_idx" ON "ProactiveMessage"("anchorMessageId");
