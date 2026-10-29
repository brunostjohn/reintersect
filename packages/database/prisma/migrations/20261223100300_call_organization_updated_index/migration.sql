-- CreateIndex
CREATE INDEX CONCURRENTLY IF NOT EXISTS "Call_organizationId_updatedAt_idx" ON "Call"("organizationId", "updatedAt");
