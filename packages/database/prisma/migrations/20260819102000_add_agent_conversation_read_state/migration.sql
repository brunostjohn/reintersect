-- AlterTable
ALTER TABLE "MemberAgentConversation" ADD COLUMN     "lastRespondedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "MemberAgentConversationRead" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "lastReadAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberAgentConversationRead_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MemberAgentConversationRead_conversationId_idx" ON "MemberAgentConversationRead"("conversationId");

-- CreateIndex
CREATE UNIQUE INDEX "MemberAgentConversationRead_memberId_conversationId_key" ON "MemberAgentConversationRead"("memberId", "conversationId");

-- AddForeignKey
ALTER TABLE "MemberAgentConversationRead" ADD CONSTRAINT "MemberAgentConversationRead_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationRead" ADD CONSTRAINT "MemberAgentConversationRead_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
