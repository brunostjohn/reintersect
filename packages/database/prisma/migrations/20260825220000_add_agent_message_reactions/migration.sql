-- CreateTable
CREATE TABLE "MemberAgentConversationMessageReaction" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "userMessageId" TEXT,
    "assistantMessageId" TEXT,
    "emoji" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberAgentConversationMessageReaction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MemberAgentConversationMessageReaction_userMessageId_create_idx" ON "MemberAgentConversationMessageReaction"("userMessageId", "createdAt" ASC);

-- CreateIndex
CREATE INDEX "MemberAgentConversationMessageReaction_assistantMessageId_c_idx" ON "MemberAgentConversationMessageReaction"("assistantMessageId", "createdAt" ASC);

-- CreateIndex
CREATE INDEX "MemberAgentConversationMessageReaction_memberId_idx" ON "MemberAgentConversationMessageReaction"("memberId");

-- AddForeignKey
ALTER TABLE "MemberAgentConversationMessageReaction" ADD CONSTRAINT "MemberAgentConversationMessageReaction_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationMessageReaction" ADD CONSTRAINT "MemberAgentConversationMessageReaction_userMessageId_fkey" FOREIGN KEY ("userMessageId") REFERENCES "MemberAgentConversationUserMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationMessageReaction" ADD CONSTRAINT "MemberAgentConversationMessageReaction_assistantMessageId_fkey" FOREIGN KEY ("assistantMessageId") REFERENCES "MemberAgentConversationAssistantMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
