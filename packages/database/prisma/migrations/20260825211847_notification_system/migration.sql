-- CreateEnum
CREATE TYPE "TeamNotificationMode" AS ENUM ('all', 'relevant');

-- CreateEnum
CREATE TYPE "PostNotificationPreference" AS ENUM ('default', 'following', 'muted');

-- AlterTable
ALTER TABLE "TeamMember" ADD COLUMN     "notificationMode" "TeamNotificationMode",
ADD COLUMN     "notificationsMutedAt" TIMESTAMP(3),
ADD COLUMN     "notificationsMutedUntil" TIMESTAMP(3);

UPDATE "TeamMember" SET "notificationMode" = 'relevant', "subscribed" = false;

-- AlterTable
ALTER TABLE "TeamMessageBoardPostCommentThreadSubscriber" ADD COLUMN     "notificationsMuted" BOOLEAN;

-- AlterTable
ALTER TABLE "TeamMessageBoardPostSubscriber" ADD COLUMN     "hasUnreadActivity" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "lastSeenActivityId" TEXT,
ADD COLUMN     "notificationPreference" "PostNotificationPreference";

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostSubscriber_teamMemberId_hasUnreadActivi_idx" ON "TeamMessageBoardPostSubscriber"("teamMemberId", "hasUnreadActivity");
