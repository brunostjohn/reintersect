-- DM parity with circle chat: inline replies, call/system rows, and upload links. Additive only;
-- the kind default keeps every existing row a plain message without a table rewrite.
-- CreateEnum
CREATE TYPE "MemberChatMessageKind" AS ENUM ('message', 'call', 'system', 'moveLink');

-- AlterTable
ALTER TABLE "MemberChatMessage" ADD COLUMN "kind" "MemberChatMessageKind" NOT NULL DEFAULT 'message',
ADD COLUMN "callId" TEXT,
ADD COLUMN "systemData" JSONB,
ADD COLUMN "replyToMessageId" TEXT;

-- AlterTable
ALTER TABLE "fileUploads" ADD COLUMN "memberChatMessageId" TEXT;

-- CreateIndex
CREATE INDEX "MemberChatMessage_replyToMessageId_idx" ON "MemberChatMessage"("replyToMessageId");

-- CreateIndex
CREATE INDEX "MemberChatMessage_callId_idx" ON "MemberChatMessage"("callId");

-- AddForeignKey
ALTER TABLE "MemberChatMessage" ADD CONSTRAINT "MemberChatMessage_replyToMessageId_fkey" FOREIGN KEY ("replyToMessageId") REFERENCES "MemberChatMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fileUploads" ADD CONSTRAINT "fileUploads_memberChatMessageId_fkey" FOREIGN KEY ("memberChatMessageId") REFERENCES "MemberChatMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;
