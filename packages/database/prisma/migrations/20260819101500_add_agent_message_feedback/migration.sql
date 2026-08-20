-- CreateEnum
CREATE TYPE "AgentMessageFeedbackRating" AS ENUM ('Up', 'Down');

-- CreateTable
CREATE TABLE "MemberAgentConversationMessageFeedback" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "assistantMessageId" TEXT NOT NULL,
    "rating" "AgentMessageFeedbackRating" NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberAgentConversationMessageFeedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MemberAgentConversationMessageFeedback_assistantMessageId_idx" ON "MemberAgentConversationMessageFeedback"("assistantMessageId");

-- CreateIndex
CREATE UNIQUE INDEX "MemberAgentConversationMessageFeedback_memberId_assistantMe_key" ON "MemberAgentConversationMessageFeedback"("memberId", "assistantMessageId");

-- AddForeignKey
ALTER TABLE "MemberAgentConversationMessageFeedback" ADD CONSTRAINT "MemberAgentConversationMessageFeedback_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationMessageFeedback" ADD CONSTRAINT "MemberAgentConversationMessageFeedback_assistantMessageId_fkey" FOREIGN KEY ("assistantMessageId") REFERENCES "MemberAgentConversationAssistantMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

