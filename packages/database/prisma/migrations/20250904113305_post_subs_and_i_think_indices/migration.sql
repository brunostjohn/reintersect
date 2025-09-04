-- CreateTable
CREATE TABLE "TeamMessageBoardPostSubscriber" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "receiveNotifications" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "TeamMessageBoardPostSubscriber_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostSubscriber_id_idx" ON "TeamMessageBoardPostSubscriber"("id");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostSubscriber_postId_idx" ON "TeamMessageBoardPostSubscriber"("postId");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostSubscriber_memberId_idx" ON "TeamMessageBoardPostSubscriber"("memberId");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostSubscriber_postId_memberId_idx" ON "TeamMessageBoardPostSubscriber"("postId", "memberId");

-- CreateIndex
CREATE INDEX "MemberChatMessage_fromMemberId_idx" ON "MemberChatMessage"("fromMemberId");

-- CreateIndex
CREATE INDEX "MemberChatMessage_toMemberId_idx" ON "MemberChatMessage"("toMemberId");

-- CreateIndex
CREATE INDEX "MemberChatMessage_fromMemberId_toMemberId_idx" ON "MemberChatMessage"("fromMemberId", "toMemberId");

-- CreateIndex
CREATE INDEX "MemberChatMessageReaction_messageId_idx" ON "MemberChatMessageReaction"("messageId");

-- CreateIndex
CREATE INDEX "MemberChatMessageReaction_memberId_idx" ON "MemberChatMessageReaction"("memberId");

-- CreateIndex
CREATE INDEX "MemberChatMessageReaction_messageId_memberId_idx" ON "MemberChatMessageReaction"("messageId", "memberId");

-- CreateIndex
CREATE INDEX "Team_slug_idx" ON "Team"("slug");

-- CreateIndex
CREATE INDEX "Team_orgId_idx" ON "Team"("orgId");

-- CreateIndex
CREATE INDEX "Team_slug_orgId_idx" ON "Team"("slug", "orgId");

-- CreateIndex
CREATE INDEX "TeamMember_teamId_idx" ON "TeamMember"("teamId");

-- CreateIndex
CREATE INDEX "TeamMember_memberId_idx" ON "TeamMember"("memberId");

-- CreateIndex
CREATE INDEX "TeamMember_teamId_memberId_idx" ON "TeamMember"("teamId", "memberId");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostComment_postId_idx" ON "TeamMessageBoardPostComment"("postId");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostCommentReaction_createdByMemberId_idx" ON "TeamMessageBoardPostCommentReaction"("createdByMemberId");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostCommentReaction_commentId_idx" ON "TeamMessageBoardPostCommentReaction"("commentId");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostCommentReaction_createdByMemberId_comme_idx" ON "TeamMessageBoardPostCommentReaction"("createdByMemberId", "commentId");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostReaction_createdByMemberId_idx" ON "TeamMessageBoardPostReaction"("createdByMemberId");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostReaction_postId_idx" ON "TeamMessageBoardPostReaction"("postId");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostReaction_createdByMemberId_postId_idx" ON "TeamMessageBoardPostReaction"("createdByMemberId", "postId");

-- CreateIndex
CREATE INDEX "member_organizationId_idx" ON "member"("organizationId");

-- CreateIndex
CREATE INDEX "member_userId_idx" ON "member"("userId");

-- CreateIndex
CREATE INDEX "member_organizationId_userId_idx" ON "member"("organizationId", "userId");

-- CreateIndex
CREATE INDEX "member_slug_idx" ON "member"("slug");

-- CreateIndex
CREATE INDEX "member_slug_organizationId_idx" ON "member"("slug", "organizationId");

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostSubscriber" ADD CONSTRAINT "TeamMessageBoardPostSubscriber_postId_fkey" FOREIGN KEY ("postId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostSubscriber" ADD CONSTRAINT "TeamMessageBoardPostSubscriber_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "TeamMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;
