-- CreateEnum
CREATE TYPE "AgentReviewCommentSide" AS ENUM ('additions', 'deletions');

-- CreateTable
CREATE TABLE "MemberAgentConversationReviewComment" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "side" "AgentReviewCommentSide" NOT NULL,
    "startLine" INTEGER NOT NULL,
    "endLine" INTEGER NOT NULL,
    "excerpt" TEXT[],
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberAgentConversationReviewComment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ReviewComment_memberId_conversationId_createdAt_idx" ON "MemberAgentConversationReviewComment"("memberId", "conversationId", "createdAt");

-- CreateIndex
CREATE INDEX "ReviewComment_conversationId_idx" ON "MemberAgentConversationReviewComment"("conversationId");

-- AddForeignKey
ALTER TABLE "MemberAgentConversationReviewComment" ADD CONSTRAINT "ReviewComment_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationReviewComment" ADD CONSTRAINT "ReviewComment_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

