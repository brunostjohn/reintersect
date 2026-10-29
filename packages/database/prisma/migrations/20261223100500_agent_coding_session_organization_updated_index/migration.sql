-- CreateIndex
CREATE INDEX CONCURRENTLY IF NOT EXISTS "AgentCodingSession_organizationId_updatedAt_idx" ON "AgentCodingSession"("organizationId", "updatedAt");
