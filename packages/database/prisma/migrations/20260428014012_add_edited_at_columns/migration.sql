-- DropForeignKey
ALTER TABLE "MemberChatMessageReaction" DROP CONSTRAINT "MemberChatMessageReaction_messageId_fkey";

-- AlterTable
ALTER TABLE "MemberChatMessage" ADD COLUMN     "editedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "TeamMessageBoardPost" ADD COLUMN     "editedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "TeamMessageBoardPostComment" ADD COLUMN     "editedAt" TIMESTAMP(3);

-- AddForeignKey
ALTER TABLE "MemberChatMessageReaction" ADD CONSTRAINT "MemberChatMessageReaction_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "MemberChatMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
