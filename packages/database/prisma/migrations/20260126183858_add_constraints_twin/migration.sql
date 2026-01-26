/*
  Warnings:

  - A unique constraint covering the columns `[resolutionId]` on the table `TeamMessageBoardPost` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[resolutionId]` on the table `TeamMessageBoardPostComment` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `updatedAt` to the `invitation` table without a default value. This is not possible if the table is not empty.
  - Added the required column `updatedAt` to the `subscription` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "deleteKeys" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "TeamMessageBoardPost" ADD COLUMN     "resolutionId" TEXT;

-- AlterTable
ALTER TABLE "TeamMessageBoardPostComment" ADD COLUMN     "resolutionId" TEXT;

-- AlterTable
ALTER TABLE "invitation" ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL;

-- AlterTable
ALTER TABLE "subscription" ADD COLUMN     "cancelAt" TIMESTAMP(3),
ADD COLUMN     "canceledAt" TIMESTAMP(3),
ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "endedAt" TIMESTAMP(3),
ADD COLUMN     "trialEnd" TIMESTAMP(3),
ADD COLUMN     "trialStart" TIMESTAMP(3),
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL;

-- CreateTable
CREATE TABLE "MemberChatConversation" (
    "id" TEXT NOT NULL,
    "fromMemberId" TEXT NOT NULL,
    "toMemberId" TEXT NOT NULL,
    "lastReadMessageId" TEXT,
    "unreadCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberChatConversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamMessageBoardPostResolution" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "resolutionText" TEXT NOT NULL,
    "resolutionDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolutionAuthorId" TEXT NOT NULL,

    CONSTRAINT "TeamMessageBoardPostResolution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamMessageBoardPostCommentThreadSubscriber" (
    "id" TEXT NOT NULL,
    "commentId" TEXT NOT NULL,
    "teamMemberId" TEXT NOT NULL,
    "receiveNotifications" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "TeamMessageBoardPostCommentThreadSubscriber_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamMessageBoardPostCommentResolution" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "resolutionText" TEXT NOT NULL,
    "resolutionDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolutionAuthorId" TEXT NOT NULL,

    CONSTRAINT "TeamMessageBoardPostCommentResolution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "waitlist" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "accepted" BOOLEAN NOT NULL DEFAULT false,
    "acceptedAt" TIMESTAMP(3),

    CONSTRAINT "waitlist_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MemberChatConversation_id_idx" ON "MemberChatConversation"("id");

-- CreateIndex
CREATE INDEX "MemberChatConversation_fromMemberId_idx" ON "MemberChatConversation"("fromMemberId");

-- CreateIndex
CREATE INDEX "MemberChatConversation_toMemberId_idx" ON "MemberChatConversation"("toMemberId");

-- CreateIndex
CREATE INDEX "MemberChatConversation_fromMemberId_toMemberId_idx" ON "MemberChatConversation"("fromMemberId", "toMemberId");

-- CreateIndex
CREATE UNIQUE INDEX "MemberChatConversation_fromMemberId_toMemberId_key" ON "MemberChatConversation"("fromMemberId", "toMemberId");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostResolution_id_idx" ON "TeamMessageBoardPostResolution"("id");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostResolution_resolutionAuthorId_idx" ON "TeamMessageBoardPostResolution"("resolutionAuthorId");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostCommentThreadSubscriber_id_idx" ON "TeamMessageBoardPostCommentThreadSubscriber"("id");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostCommentThreadSubscriber_commentId_idx" ON "TeamMessageBoardPostCommentThreadSubscriber"("commentId");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostCommentThreadSubscriber_teamMemberId_idx" ON "TeamMessageBoardPostCommentThreadSubscriber"("teamMemberId");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostCommentThreadSubscriber_commentId_teamM_idx" ON "TeamMessageBoardPostCommentThreadSubscriber"("commentId", "teamMemberId");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostCommentResolution_id_idx" ON "TeamMessageBoardPostCommentResolution"("id");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostCommentResolution_resolutionAuthorId_idx" ON "TeamMessageBoardPostCommentResolution"("resolutionAuthorId");

-- CreateIndex
CREATE INDEX "waitlist_id_idx" ON "waitlist"("id");

-- CreateIndex
CREATE INDEX "waitlist_email_idx" ON "waitlist"("email");

-- CreateIndex
CREATE UNIQUE INDEX "TeamMessageBoardPost_resolutionId_key" ON "TeamMessageBoardPost"("resolutionId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamMessageBoardPostComment_resolutionId_key" ON "TeamMessageBoardPostComment"("resolutionId");

-- AddForeignKey
ALTER TABLE "MemberChatConversation" ADD CONSTRAINT "MemberChatConversation_fromMemberId_fkey" FOREIGN KEY ("fromMemberId") REFERENCES "member"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberChatConversation" ADD CONSTRAINT "MemberChatConversation_toMemberId_fkey" FOREIGN KEY ("toMemberId") REFERENCES "member"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberChatConversation" ADD CONSTRAINT "MemberChatConversation_lastReadMessageId_fkey" FOREIGN KEY ("lastReadMessageId") REFERENCES "MemberChatMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPost" ADD CONSTRAINT "TeamMessageBoardPost_resolutionId_fkey" FOREIGN KEY ("resolutionId") REFERENCES "TeamMessageBoardPostResolution"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostResolution" ADD CONSTRAINT "TeamMessageBoardPostResolution_resolutionAuthorId_fkey" FOREIGN KEY ("resolutionAuthorId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostComment" ADD CONSTRAINT "TeamMessageBoardPostComment_resolutionId_fkey" FOREIGN KEY ("resolutionId") REFERENCES "TeamMessageBoardPostCommentResolution"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostCommentThreadSubscriber" ADD CONSTRAINT "TeamMessageBoardPostCommentThreadSubscriber_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "TeamMessageBoardPostComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostCommentThreadSubscriber" ADD CONSTRAINT "TeamMessageBoardPostCommentThreadSubscriber_teamMemberId_fkey" FOREIGN KEY ("teamMemberId") REFERENCES "TeamMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostCommentResolution" ADD CONSTRAINT "TeamMessageBoardPostCommentResolution_resolutionAuthorId_fkey" FOREIGN KEY ("resolutionAuthorId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;
