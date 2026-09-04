-- AlterTable
ALTER TABLE "MemberChatConversation" ADD COLUMN     "markedUnreadAt" TIMESTAMP(3),
ADD COLUMN     "notificationsMutedAt" TIMESTAMP(3);
