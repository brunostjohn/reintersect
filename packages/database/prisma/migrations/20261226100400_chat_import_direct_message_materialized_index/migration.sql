-- CreateIndex
CREATE INDEX CONCURRENTLY IF NOT EXISTS "ChatImportDirectMessage_importId_materializedAt_idx" ON "ChatImportDirectMessage"("importId", "materializedAt");
