-- CreateEnum
CREATE TYPE "CircleAgentCheckBackStatus" AS ENUM ('pending', 'done', 'cancelled');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "CircleAgentActionKind" ADD VALUE 'bookmark';
ALTER TYPE "CircleAgentActionKind" ADD VALUE 'checkBack';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "CircleAgentOutcome" ADD VALUE 'reaction';
ALTER TYPE "CircleAgentOutcome" ADD VALUE 'chat';
ALTER TYPE "CircleAgentOutcome" ADD VALUE 'pointer';

-- AlterEnum
ALTER TYPE "CircleAgentTrigger" ADD VALUE 'checkBack';

-- AlterTable
ALTER TABLE "CircleAgentTurn" ADD COLUMN     "chatConversationId" TEXT;

UPDATE "CircleAgentTurn" SET "chatConversationId" = 'c' || substr(md5(random()::text || "id"), 1, 24) WHERE "chatConversationId" IS NULL;

ALTER TABLE "CircleAgentTurn" ALTER COLUMN "chatConversationId" SET NOT NULL;

-- AlterTable
ALTER TABLE "MemberAgentConversation" ADD COLUMN     "initiatedFromReplyId" TEXT;

-- AlterTable
ALTER TABLE "TeamMessageBoardPostCommentReaction" ADD COLUMN     "actorId" TEXT,
ALTER COLUMN "createdByTeamMemberId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "TeamMessageBoardPostReaction" ADD COLUMN     "actorId" TEXT,
ALTER COLUMN "createdByTeamMemberId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "organization" ADD COLUMN     "circleAgentProvider" "ModelProvider";

-- CreateTable
CREATE TABLE "CircleAgentCheckBack" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "threadRootId" TEXT,
    "requestedByMemberId" TEXT NOT NULL,
    "promiseReplyId" TEXT NOT NULL,
    "about" TEXT NOT NULL,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "status" "CircleAgentCheckBackStatus" NOT NULL DEFAULT 'pending',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "firedAt" TIMESTAMP(3),

    CONSTRAINT "CircleAgentCheckBack_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CircleAgentWorkspaceModel" (
    "organizationId" TEXT NOT NULL,
    "provider" "ModelProvider" NOT NULL,
    "modelId" TEXT NOT NULL,
    "reasoningEffort" "ReasoningEffort",
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CircleAgentWorkspaceModel_pkey" PRIMARY KEY ("organizationId","provider")
);

-- CreateTable
CREATE TABLE "CircleAgentMemberModel" (
    "memberId" TEXT NOT NULL,
    "provider" "ModelProvider" NOT NULL,
    "modelId" TEXT NOT NULL,
    "reasoningEffort" "ReasoningEffort",
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CircleAgentMemberModel_pkey" PRIMARY KEY ("memberId")
);

-- CreateIndex
CREATE INDEX "CircleAgentCheckBack_postId_threadRootId_status_idx" ON "CircleAgentCheckBack"("postId", "threadRootId", "status");

-- CreateIndex
CREATE INDEX "CircleAgentCheckBack_organizationId_idx" ON "CircleAgentCheckBack"("organizationId");

-- CreateIndex
CREATE INDEX "CircleAgentCheckBack_requestedByMemberId_idx" ON "CircleAgentCheckBack"("requestedByMemberId");

-- CreateIndex
CREATE INDEX "MemberAgentConversation_initiatedFromReplyId_idx" ON "MemberAgentConversation"("initiatedFromReplyId");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostCommentReaction_actorId_commentId_idx" ON "TeamMessageBoardPostCommentReaction"("actorId", "commentId");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostReaction_actorId_postId_idx" ON "TeamMessageBoardPostReaction"("actorId", "postId");

-- AddForeignKey
ALTER TABLE "MemberAgentConversation" ADD CONSTRAINT "MemberAgentConversation_initiatedFromReplyId_fkey" FOREIGN KEY ("initiatedFromReplyId") REFERENCES "TeamMessageBoardPostComment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CircleAgentCheckBack" ADD CONSTRAINT "CircleAgentCheckBack_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CircleAgentCheckBack" ADD CONSTRAINT "CircleAgentCheckBack_postId_fkey" FOREIGN KEY ("postId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CircleAgentCheckBack" ADD CONSTRAINT "CircleAgentCheckBack_requestedByMemberId_fkey" FOREIGN KEY ("requestedByMemberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CircleAgentWorkspaceModel" ADD CONSTRAINT "CircleAgentWorkspaceModel_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CircleAgentMemberModel" ADD CONSTRAINT "CircleAgentMemberModel_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostReaction" ADD CONSTRAINT "TeamMessageBoardPostReaction_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "Actor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostCommentReaction" ADD CONSTRAINT "TeamMessageBoardPostCommentReaction_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "Actor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddCheckConstraint
ALTER TABLE "TeamMessageBoardPostReaction" ADD CONSTRAINT "TeamMessageBoardPostReaction_author_check" CHECK (num_nonnulls("createdByTeamMemberId", "actorId") = 1);

-- AddCheckConstraint
ALTER TABLE "TeamMessageBoardPostCommentReaction" ADD CONSTRAINT "TeamMessageBoardPostCommentReaction_author_check" CHECK (num_nonnulls("createdByTeamMemberId", "actorId") = 1);
