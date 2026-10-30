-- CreateIndex
CREATE INDEX CONCURRENTLY IF NOT EXISTS "ChatArchiveMessage_importId_id_idx" ON "ChatArchiveMessage"("importId", "id");
