/*
  Warnings:

  - A unique constraint covering the columns `[teamId,memberId]` on the table `TeamMember` will be added. If there are existing duplicate values, this will fail.

*/
-- DropIndex
DROP INDEX "MemberChatConversation_fromMemberId_idx";

-- DropIndex
DROP INDEX "MemberChatConversation_fromMemberId_toMemberId_idx";

-- DropIndex
DROP INDEX "MemberChatConversation_id_idx";

-- DropIndex
DROP INDEX "MemberChatMessage_fromMemberId_idx";

-- DropIndex
DROP INDEX "MemberChatMessage_fromMemberId_toMemberId_idx";

-- DropIndex
DROP INDEX "MemberChatMessage_id_idx";

-- DropIndex
DROP INDEX "MemberChatMessage_toMemberId_idx";

-- DropIndex
DROP INDEX "MemberChatMessageReaction_id_idx";

-- DropIndex
DROP INDEX "MemberChatMessageReaction_messageId_idx";

-- DropIndex
DROP INDEX "MemberFavourite_id_idx";

-- DropIndex
DROP INDEX "Notification_id_idx";

-- DropIndex
DROP INDEX "Notification_memberId_idx";

-- DropIndex
DROP INDEX "OAuthAccessToken_id_idx";

-- DropIndex
DROP INDEX "OAuthApplication_clientId_idx";

-- DropIndex
DROP INDEX "OAuthApplication_id_idx";

-- DropIndex
DROP INDEX "OAuthApplication_id_key";

-- DropIndex
DROP INDEX "OAuthConsent_id_idx";

-- DropIndex
DROP INDEX "SearchQuery_id_idx";

-- DropIndex
DROP INDEX "Team_id_idx";

-- DropIndex
DROP INDEX "Team_orgId_idx";

-- DropIndex
DROP INDEX "Team_slug_idx";

-- DropIndex
DROP INDEX "TeamMember_id_idx";

-- DropIndex
DROP INDEX "TeamMember_memberId_idx";

-- DropIndex
DROP INDEX "TeamMember_teamId_idx";

-- DropIndex
DROP INDEX "TeamMember_teamId_memberId_disabled_idx";

-- DropIndex
DROP INDEX "TeamMember_teamId_memberId_idx";

-- DropIndex
DROP INDEX "TeamMessageBoardPost_id_idx";

-- DropIndex
DROP INDEX "TeamMessageBoardPostComment_id_idx";

-- DropIndex
DROP INDEX "TeamMessageBoardPostComment_postId_idx";

-- DropIndex
DROP INDEX "TeamMessageBoardPostCommentReaction_createdByTeamMemberId_idx";

-- DropIndex
DROP INDEX "TeamMessageBoardPostCommentReaction_id_idx";

-- DropIndex
DROP INDEX "TeamMessageBoardPostCommentResolution_id_idx";

-- DropIndex
DROP INDEX "TeamMessageBoardPostCommentThreadSubscriber_commentId_idx";

-- DropIndex
DROP INDEX "TeamMessageBoardPostCommentThreadSubscriber_id_idx";

-- DropIndex
DROP INDEX "TeamMessageBoardPostReaction_createdByTeamMemberId_idx";

-- DropIndex
DROP INDEX "TeamMessageBoardPostReaction_id_idx";

-- DropIndex
DROP INDEX "TeamMessageBoardPostResolution_id_idx";

-- DropIndex
DROP INDEX "TeamMessageBoardPostSubscriber_id_idx";

-- DropIndex
DROP INDEX "TeamMessageBoardPostSubscriber_postId_idx";

-- DropIndex
DROP INDEX "TeamMessageBoardPostTopCommenter_postId_idx";

-- DropIndex
DROP INDEX "TeamPin_id_idx";

-- DropIndex
DROP INDEX "account_id_idx";

-- DropIndex
DROP INDEX "apikey_id_idx";

-- DropIndex
DROP INDEX "fileUploads_id_idx";

-- DropIndex
DROP INDEX "fileUploads_status_idx";

-- DropIndex
DROP INDEX "fileUploads_uploadLocation_locationId_idx";

-- DropIndex
DROP INDEX "invitation_id_idx";

-- DropIndex
DROP INDEX "jwks_id_idx";

-- DropIndex
DROP INDEX "jwks_id_key";

-- DropIndex
DROP INDEX "member_id_idx";

-- DropIndex
DROP INDEX "member_organizationId_idx";

-- DropIndex
DROP INDEX "member_organizationId_userId_idx";

-- DropIndex
DROP INDEX "member_slug_idx";

-- DropIndex
DROP INDEX "member_userId_idx";

-- DropIndex
DROP INDEX "organization_id_idx";

-- DropIndex
DROP INDEX "passkey_id_idx";

-- DropIndex
DROP INDEX "ssoProvider_id_idx";

-- DropIndex
DROP INDEX "subscription_id_idx";

-- DropIndex
DROP INDEX "twoFactor_id_idx";

-- DropIndex
DROP INDEX "user_id_idx";

-- DropIndex
DROP INDEX "verification_id_idx";

-- DropIndex
DROP INDEX "waitlist_id_idx";

-- CreateIndex
CREATE INDEX "Notification_deleteKeys_idx" ON "Notification" USING GIN ("deleteKeys");

-- CreateIndex
CREATE INDEX "SearchQuery_memberId_createdAt_idx" ON "SearchQuery"("memberId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Team_orgId_visibility_idx" ON "Team"("orgId", "visibility");

-- CreateIndex
CREATE UNIQUE INDEX "TeamMember_teamId_memberId_key" ON "TeamMember"("teamId", "memberId");

-- CreateIndex
CREATE INDEX "fileUploads_status_updatedAt_idx" ON "fileUploads"("status", "updatedAt");

-- CreateIndex
CREATE INDEX "fileUploads_uploadLocation_locationId_status_idx" ON "fileUploads"("uploadLocation", "locationId", "status");

-- CreateIndex
CREATE INDEX "waitlist_createdAt_idx" ON "waitlist"("createdAt" DESC);
