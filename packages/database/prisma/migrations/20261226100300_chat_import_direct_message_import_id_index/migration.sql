-- CreateIndex
CREATE INDEX CONCURRENTLY IF NOT EXISTS "ChatImportDirectMessage_importId_id_idx" ON "ChatImportDirectMessage"("importId", "id");
