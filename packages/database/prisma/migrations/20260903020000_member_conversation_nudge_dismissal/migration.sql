-- CreateEnum
CREATE TYPE "ConversationNudgeKind" AS ENUM ('decide', 'execute');

-- CreateTable
CREATE TABLE "MemberConversationNudgeDismissal" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "nudge" "ConversationNudgeKind" NOT NULL,
    "dismissedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MemberConversationNudgeDismissal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MemberConversationNudgeDismissal_postId_idx" ON "MemberConversationNudgeDismissal"("postId");

-- CreateIndex
CREATE UNIQUE INDEX "MemberConversationNudgeDismissal_memberId_postId_nudge_key" ON "MemberConversationNudgeDismissal"("memberId", "postId", "nudge");

-- AddForeignKey
ALTER TABLE "MemberConversationNudgeDismissal" ADD CONSTRAINT "MemberConversationNudgeDismissal_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberConversationNudgeDismissal" ADD CONSTRAINT "MemberConversationNudgeDismissal_postId_fkey" FOREIGN KEY ("postId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;
