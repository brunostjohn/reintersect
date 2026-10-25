-- CreateTable
CREATE TABLE "MemberAgentConversationPin" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "position" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberAgentConversationPin_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MemberAgentConversationPin_memberId_position_idx" ON "MemberAgentConversationPin"("memberId", "position");

-- CreateIndex
CREATE INDEX "MemberAgentConversationPin_conversationId_idx" ON "MemberAgentConversationPin"("conversationId");

-- CreateIndex
CREATE UNIQUE INDEX "MemberAgentConversationPin_memberId_conversationId_key" ON "MemberAgentConversationPin"("memberId", "conversationId");

-- AddForeignKey
ALTER TABLE "MemberAgentConversationPin" ADD CONSTRAINT "MemberAgentConversationPin_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationPin" ADD CONSTRAINT "MemberAgentConversationPin_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
