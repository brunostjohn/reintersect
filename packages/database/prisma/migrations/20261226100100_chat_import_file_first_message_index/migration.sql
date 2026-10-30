-- CreateIndex
CREATE INDEX CONCURRENTLY IF NOT EXISTS "ChatImportFile_importId_firstMessageId_idx" ON "ChatImportFile"("importId", "firstMessageId");
