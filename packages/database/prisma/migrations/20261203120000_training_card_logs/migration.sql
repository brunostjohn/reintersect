-- AlterEnum
ALTER TYPE "ConversationCorrectionKind" ADD VALUE 'start_conversation';
ALTER TYPE "ConversationCorrectionKind" ADD VALUE 'delete_conversation';
ALTER TYPE "ConversationCorrectionKind" ADD VALUE 'remove_status';

-- AlterEnum
ALTER TYPE "CardTaskOutcome" ADD VALUE 'overridden';

-- CreateEnum
CREATE TYPE "CircleTaskKind" AS ENUM ('status_proposal', 'consolidate');

-- CreateEnum
CREATE TYPE "CircleTaskLogOutcome" AS ENUM ('applied', 'logged', 'failed');

-- DropForeignKey
ALTER TABLE "ConversationStatusChange" DROP CONSTRAINT "ConversationStatusChange_postId_fkey";

-- DropForeignKey
ALTER TABLE "CardTaskLog" DROP CONSTRAINT "CardTaskLog_postId_fkey";

-- AlterTable
ALTER TABLE "CircleStatus" ADD COLUMN     "proposedLabel" TEXT,
ADD COLUMN     "requestKey" TEXT;

-- AlterTable
ALTER TABLE "ConversationStatusChange" ALTER COLUMN "postId" DROP NOT NULL,
ADD COLUMN     "conversationId" TEXT;

-- AlterTable
ALTER TABLE "ConversationCorrection" ADD COLUMN     "agreedStatement" TEXT,
ADD COLUMN     "fromStatusLabel" TEXT;

-- AlterTable
ALTER TABLE "CardTaskLog" ALTER COLUMN "postId" DROP NOT NULL,
ADD COLUMN     "conversationId" TEXT,
ADD COLUMN     "rulesVersion" TEXT,
ADD COLUMN     "firstOutput" JSONB,
ADD COLUMN     "firstProblems" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "problems" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "repaired" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "lineRetryAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "ProactiveFeedbackEvent" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "proactiveMessageId" TEXT,
    "proactiveId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "kind" "ProactiveCase" NOT NULL,
    "postId" TEXT,
    "memberId" TEXT NOT NULL,
    "feedback" "ProactiveFeedback",
    "dismissed" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProactiveFeedbackEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CircleTaskLog" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "task" "CircleTaskKind" NOT NULL,
    "role" "PlacementRole" NOT NULL,
    "pass" TEXT NOT NULL,
    "requestKey" TEXT NOT NULL,
    "day" TEXT,
    "provider" TEXT NOT NULL,
    "pipeline" TEXT NOT NULL,
    "model" TEXT,
    "reasoning" TEXT,
    "promptName" TEXT NOT NULL,
    "promptVersion" TEXT NOT NULL,
    "rulesVersion" TEXT NOT NULL,
    "contractVersion" TEXT NOT NULL,
    "privacy" BOOLEAN NOT NULL,
    "postIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "messageIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "aliases" JSONB,
    "input" JSONB NOT NULL,
    "firstOutput" JSONB,
    "firstProblems" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "output" JSONB,
    "problems" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "repaired" BOOLEAN NOT NULL DEFAULT false,
    "reviewed" JSONB,
    "outcome" "CircleTaskLogOutcome" NOT NULL,
    "fallbackReason" TEXT,
    "latencyMs" INTEGER,
    "costUsd" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CircleTaskLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommentReactionRemoval" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "commentId" TEXT NOT NULL,
    "reactionId" TEXT NOT NULL,
    "emoji" TEXT NOT NULL,
    "anchor" JSONB,
    "reactorMemberId" TEXT,
    "reactorActorId" TEXT,
    "removedByMemberId" TEXT,
    "source" TEXT NOT NULL,
    "reactedAt" TIMESTAMP(3) NOT NULL,
    "removedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommentReactionRemoval_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ConversationStatusChange_conversationId_idx" ON "ConversationStatusChange"("conversationId");

-- CreateIndex
CREATE INDEX "CardTaskLog_conversationId_idx" ON "CardTaskLog"("conversationId");

-- CreateIndex
CREATE INDEX "ProactiveFeedbackEvent_teamId_createdAt_idx" ON "ProactiveFeedbackEvent"("teamId", "createdAt");

-- CreateIndex
CREATE INDEX "ProactiveFeedbackEvent_proactiveId_idx" ON "ProactiveFeedbackEvent"("proactiveId");

-- CreateIndex
CREATE INDEX "ProactiveFeedbackEvent_proactiveMessageId_idx" ON "ProactiveFeedbackEvent"("proactiveMessageId");

-- CreateIndex
CREATE INDEX "CircleTaskLog_teamId_createdAt_idx" ON "CircleTaskLog"("teamId", "createdAt");

-- CreateIndex
CREATE INDEX "CircleTaskLog_requestKey_idx" ON "CircleTaskLog"("requestKey");

-- CreateIndex
CREATE INDEX "CircleTaskLog_postIds_idx" ON "CircleTaskLog" USING GIN ("postIds");

-- CreateIndex
CREATE INDEX "CircleTaskLog_messageIds_idx" ON "CircleTaskLog" USING GIN ("messageIds");

-- CreateIndex
CREATE INDEX "CommentReactionRemoval_teamId_removedAt_idx" ON "CommentReactionRemoval"("teamId", "removedAt");

-- CreateIndex
CREATE INDEX "CommentReactionRemoval_commentId_idx" ON "CommentReactionRemoval"("commentId");

-- AddForeignKey
ALTER TABLE "ConversationStatusChange" ADD CONSTRAINT "ConversationStatusChange_postId_fkey" FOREIGN KEY ("postId") REFERENCES "ConversationCard"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProactiveFeedbackEvent" ADD CONSTRAINT "ProactiveFeedbackEvent_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProactiveFeedbackEvent" ADD CONSTRAINT "ProactiveFeedbackEvent_proactiveMessageId_fkey" FOREIGN KEY ("proactiveMessageId") REFERENCES "ProactiveMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CardTaskLog" ADD CONSTRAINT "CardTaskLog_postId_fkey" FOREIGN KEY ("postId") REFERENCES "ConversationCard"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CircleTaskLog" ADD CONSTRAINT "CircleTaskLog_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommentReactionRemoval" ADD CONSTRAINT "CommentReactionRemoval_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommentReactionRemoval" ADD CONSTRAINT "CommentReactionRemoval_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "TeamMessageBoardPostComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
