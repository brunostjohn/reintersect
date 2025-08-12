-- CreateIndex
CREATE INDEX "MemberChatMessage_id_idx" ON "MemberChatMessage"("id");

-- CreateIndex
CREATE INDEX "MemberChatMessageReaction_id_idx" ON "MemberChatMessageReaction"("id");

-- CreateIndex
CREATE INDEX "MemberFavourite_id_idx" ON "MemberFavourite"("id");

-- CreateIndex
CREATE INDEX "Team_id_idx" ON "Team"("id");

-- CreateIndex
CREATE INDEX "TeamMember_id_idx" ON "TeamMember"("id");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPost_id_idx" ON "TeamMessageBoardPost"("id");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostComment_id_idx" ON "TeamMessageBoardPostComment"("id");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostCommentReaction_id_idx" ON "TeamMessageBoardPostCommentReaction"("id");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostReaction_id_idx" ON "TeamMessageBoardPostReaction"("id");

-- CreateIndex
CREATE INDEX "TeamPin_id_idx" ON "TeamPin"("id");

-- CreateIndex
CREATE INDEX "account_id_idx" ON "account"("id");

-- CreateIndex
CREATE INDEX "apikey_id_idx" ON "apikey"("id");

-- CreateIndex
CREATE INDEX "invitation_id_idx" ON "invitation"("id");

-- CreateIndex
CREATE INDEX "member_id_idx" ON "member"("id");

-- CreateIndex
CREATE INDEX "organization_id_idx" ON "organization"("id");

-- CreateIndex
CREATE INDEX "passkey_id_idx" ON "passkey"("id");

-- CreateIndex
CREATE INDEX "ssoProvider_id_idx" ON "ssoProvider"("id");

-- CreateIndex
CREATE INDEX "subscription_id_idx" ON "subscription"("id");

-- CreateIndex
CREATE INDEX "twoFactor_id_idx" ON "twoFactor"("id");

-- CreateIndex
CREATE INDEX "user_id_idx" ON "user"("id");

-- CreateIndex
CREATE INDEX "verification_id_idx" ON "verification"("id");
