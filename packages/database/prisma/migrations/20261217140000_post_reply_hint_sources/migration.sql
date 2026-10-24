-- CreateTable
CREATE TABLE "PostReplyHintSource" (
    "id" TEXT NOT NULL,
    "hintId" TEXT NOT NULL,
    "memoryId" TEXT NOT NULL,
    "messageId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PostReplyHintSource_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PostReplyHintSource_messageId_idx" ON "PostReplyHintSource"("messageId");

-- CreateIndex
CREATE UNIQUE INDEX "PostReplyHintSource_hintId_memoryId_key" ON "PostReplyHintSource"("hintId", "memoryId");

-- AddForeignKey
ALTER TABLE "PostReplyHintSource" ADD CONSTRAINT "PostReplyHintSource_hintId_fkey" FOREIGN KEY ("hintId") REFERENCES "PostReplyHint"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostReplyHintSource" ADD CONSTRAINT "PostReplyHintSource_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "TeamMessageBoardPostComment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
