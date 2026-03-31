-- CreateIndex
CREATE INDEX "MemberChatMessage_fromMemberId_toMemberId_createdAt_idx" ON "MemberChatMessage"("fromMemberId", "toMemberId", "createdAt" ASC);

-- CreateIndex
CREATE INDEX "MemberChatMessage_toMemberId_fromMemberId_createdAt_idx" ON "MemberChatMessage"("toMemberId", "fromMemberId", "createdAt" ASC);

-- CreateIndex
CREATE INDEX "MemberFavourite_ownerId_idx" ON "MemberFavourite"("ownerId");

-- CreateIndex
CREATE INDEX "MemberFavourite_personId_idx" ON "MemberFavourite"("personId");

-- CreateIndex
CREATE INDEX "MemberFavourite_teamId_idx" ON "MemberFavourite"("teamId");

-- CreateIndex
CREATE INDEX "Notification_memberId_isRead_isArchived_createdAt_idx" ON "Notification"("memberId", "isRead", "isArchived", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Notification_memberId_isArchived_createdAt_idx" ON "Notification"("memberId", "isArchived", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "TeamMember_teamId_disabled_createdAt_idx" ON "TeamMember"("teamId", "disabled", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "TeamMember_memberId_disabled_idx" ON "TeamMember"("memberId", "disabled");

-- CreateIndex
CREATE INDEX "TeamMember_teamId_memberId_disabled_idx" ON "TeamMember"("teamId", "memberId", "disabled");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPost_teamId_createdAt_idx" ON "TeamMessageBoardPost"("teamId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "TeamMessageBoardPost_authorId_createdAt_idx" ON "TeamMessageBoardPost"("authorId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostComment_postId_repliesToId_createdAt_idx" ON "TeamMessageBoardPostComment"("postId", "repliesToId", "createdAt" ASC);

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostComment_postId_createdAt_idx" ON "TeamMessageBoardPostComment"("postId", "createdAt" ASC);

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostComment_authorId_createdAt_idx" ON "TeamMessageBoardPostComment"("authorId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostComment_repliesToId_createdAt_idx" ON "TeamMessageBoardPostComment"("repliesToId", "createdAt" ASC);

-- CreateIndex
CREATE INDEX "account_userId_idx" ON "account"("userId");

-- CreateIndex
CREATE INDEX "account_providerId_accountId_idx" ON "account"("providerId", "accountId");

-- CreateIndex
CREATE INDEX "apikey_userId_idx" ON "apikey"("userId");

-- CreateIndex
CREATE INDEX "apikey_key_idx" ON "apikey"("key");

-- CreateIndex
CREATE INDEX "invitation_organizationId_status_idx" ON "invitation"("organizationId", "status");

-- CreateIndex
CREATE INDEX "invitation_email_status_idx" ON "invitation"("email", "status");

-- CreateIndex
CREATE INDEX "member_organizationId_deactivated_createdAt_idx" ON "member"("organizationId", "deactivated", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "member_userId_deactivated_idx" ON "member"("userId", "deactivated");

-- CreateIndex
CREATE INDEX "member_organizationId_userId_deactivated_idx" ON "member"("organizationId", "userId", "deactivated");

-- CreateIndex
CREATE INDEX "passkey_userId_idx" ON "passkey"("userId");

-- CreateIndex
CREATE INDEX "passkey_credentialID_idx" ON "passkey"("credentialID");

-- CreateIndex
CREATE INDEX "ssoProvider_userId_idx" ON "ssoProvider"("userId");

-- CreateIndex
CREATE INDEX "ssoProvider_domain_idx" ON "ssoProvider"("domain");

-- CreateIndex
CREATE INDEX "subscription_referenceId_status_createdAt_idx" ON "subscription"("referenceId", "status", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "twoFactor_userId_idx" ON "twoFactor"("userId");

-- CreateIndex
CREATE INDEX "verification_identifier_expiresAt_idx" ON "verification"("identifier", "expiresAt");
