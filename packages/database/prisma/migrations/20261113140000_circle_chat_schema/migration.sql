-- CreateEnum
CREATE TYPE "TeamKind" AS ENUM ('chat', 'posts');

-- CreateEnum
CREATE TYPE "CircleStreamEntryKind" AS ENUM ('message', 'conversation', 'call');

-- CreateEnum
CREATE TYPE "MessageFiling" AS ENUM ('pending', 'machine', 'explicit', 'corrected');

-- CreateEnum
CREATE TYPE "ConversationPhase" AS ENUM ('discussing', 'waiting', 'agreed', 'decided', 'doing', 'done', 'quiet');

-- CreateEnum
CREATE TYPE "ConversationChangeSource" AS ENUM ('machine', 'person');

-- CreateEnum
CREATE TYPE "CircleStatusState" AS ENUM ('proposed', 'active', 'dismissed', 'removed');

-- CreateEnum
CREATE TYPE "PlacementSource" AS ENUM ('structurer', 'thread', 'pane', 'person', 'agent', 'call');

-- CreateEnum
CREATE TYPE "PlacementRole" AS ENUM ('primary', 'shadow');

-- CreateEnum
CREATE TYPE "PlacementOutcome" AS ENUM ('applied', 'logged', 'skipped_explicit', 'skipped_person', 'stale', 'failed', 'unavailable');

-- CreateEnum
CREATE TYPE "ConversationCorrectionKind" AS ENUM ('move', 'unfile', 'merge', 'unmerge', 'split', 'rename', 'status_override', 'dismiss_agreed', 'confirm_agreed');

-- CreateEnum
CREATE TYPE "ProactiveCase" AS ENUM ('reopens', 'same_topic', 'answerable', 'stuck');

-- CreateEnum
CREATE TYPE "ProactiveFeedback" AS ENUM ('helpful', 'unhelpful');

-- CreateEnum
CREATE TYPE "ChatNotificationMode" AS ENUM ('everything', 'conversations', 'mentions');

-- CreateEnum
CREATE TYPE "CardTaskKind" AS ENUM ('title', 'line', 'status', 'settled', 'status_proposal', 'proactive');

-- CreateEnum
CREATE TYPE "CardTaskOutcome" AS ENUM ('applied', 'logged', 'skipped_person', 'stale', 'failed', 'unavailable');

-- CreateEnum
CREATE TYPE "StructuringTombstoneKind" AS ENUM ('message', 'conversation');

-- AlterEnum
ALTER TYPE "ConversationNudgeKind" ADD VALUE 'agreed';

-- AlterEnum
ALTER TYPE "TeamMessageBoardPostEventKind" ADD VALUE 'callTopic';

-- AlterTable
ALTER TABLE "fileUploads" ADD COLUMN     "commentId" TEXT,
ADD COLUMN     "teamId" TEXT;

-- AlterTable
ALTER TABLE "Team" ADD COLUMN     "kind" "TeamKind" NOT NULL DEFAULT 'chat',
ADD COLUMN     "latestStreamEntryId" TEXT;

-- AlterTable
ALTER TABLE "TeamMessageBoardPost" ADD COLUMN     "fromChat" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "mergedIntoPostId" TEXT;

-- AlterTable
ALTER TABLE "TeamMessageBoardPostComment" ADD COLUMN     "filing" "MessageFiling" NOT NULL DEFAULT 'explicit',
ADD COLUMN     "replyToMessageId" TEXT,
ADD COLUMN     "teamId" TEXT,
ALTER COLUMN "postId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "TeamMessageBoardPostEvent" ADD COLUMN     "callTopicIndex" INTEGER;

-- AlterTable
ALTER TABLE "TeamMember" ADD COLUMN     "chatNotificationMode" "ChatNotificationMode" NOT NULL DEFAULT 'conversations',
ADD COLUMN     "chatReadEntryId" TEXT;

-- CreateTable
CREATE TABLE "CircleStreamEntry" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "kind" "CircleStreamEntryKind" NOT NULL,
    "messageId" TEXT,
    "postId" TEXT,
    "callId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CircleStreamEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConversationCard" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "titleText" TEXT NOT NULL,
    "titleSource" "ConversationChangeSource" NOT NULL DEFAULT 'machine',
    "phase" "ConversationPhase" NOT NULL DEFAULT 'discussing',
    "circleStatusId" TEXT,
    "phaseSource" "ConversationChangeSource" NOT NULL DEFAULT 'machine',
    "phaseChangedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "whereStands" TEXT,
    "waitingWhy" TEXT,
    "agreedStatement" TEXT,
    "agreedMessageId" TEXT,
    "agreedEvidenceMessageIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "agreedAt" TIMESTAMP(3),
    "agreedProposalScore" DOUBLE PRECISION,
    "openQuestions" JSONB NOT NULL DEFAULT '[]',
    "lastMessageAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConversationCard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConversationMember" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "participant" BOOLEAN NOT NULL DEFAULT false,
    "waitingOn" BOOLEAN NOT NULL DEFAULT false,
    "waitingSince" TIMESTAMP(3),
    "messageCount" INTEGER NOT NULL DEFAULT 0,
    "lastMessageAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConversationMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CircleStatus" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "phase" "ConversationPhase" NOT NULL,
    "label" TEXT NOT NULL,
    "icon" TEXT,
    "state" "CircleStatusState" NOT NULL DEFAULT 'proposed',
    "examplePostIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "position" INTEGER NOT NULL DEFAULT 0,
    "reviewedByMemberId" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CircleStatus_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConversationStatusChange" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "fromPhase" "ConversationPhase",
    "toPhase" "ConversationPhase" NOT NULL,
    "fromStatusId" TEXT,
    "toStatusId" TEXT,
    "source" "ConversationChangeSource" NOT NULL,
    "actorMemberId" TEXT,
    "why" TEXT,
    "whyMessageId" TEXT,
    "evidenceMessageIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "waitingOnMemberIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "evidenceAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConversationStatusChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProactiveMessage" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "kind" "ProactiveCase" NOT NULL,
    "postId" TEXT,
    "decisionId" TEXT,
    "relatedPostId" TEXT,
    "citations" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "dismissedAt" TIMESTAMP(3),
    "dismissedByMemberId" TEXT,
    "feedback" "ProactiveFeedback",
    "feedbackAt" TIMESTAMP(3),
    "feedbackByMemberId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProactiveMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MessagePlacementLog" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "requestKey" TEXT NOT NULL,
    "pass" TEXT NOT NULL,
    "role" "PlacementRole" NOT NULL,
    "pipeline" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "tier" INTEGER,
    "model" TEXT,
    "promptVersion" TEXT,
    "rulesVersion" TEXT,
    "scorerVersion" TEXT,
    "contractVersion" TEXT NOT NULL,
    "candidates" JSONB NOT NULL DEFAULT '[]',
    "chosen" TEXT,
    "confidence" DOUBLE PRECISION,
    "provisional" BOOLEAN NOT NULL DEFAULT false,
    "outcome" "PlacementOutcome" NOT NULL,
    "fallbackReason" TEXT,
    "filing" "MessageFiling",
    "source" "PlacementSource" NOT NULL,
    "actorId" TEXT,
    "correctionId" TEXT,
    "overridesPlacementId" TEXT,
    "batchId" TEXT,
    "batchPosition" INTEGER,
    "inBatchRef" TEXT,
    "latencyMs" INTEGER,
    "costUsd" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MessagePlacementLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConversationCorrection" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "kind" "ConversationCorrectionKind" NOT NULL,
    "actorId" TEXT,
    "messageIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "fromPostId" TEXT,
    "toPostId" TEXT,
    "fromPhase" "ConversationPhase",
    "toPhase" "ConversationPhase",
    "fromStatusId" TEXT,
    "toStatusId" TEXT,
    "fromTitle" TEXT,
    "toTitle" TEXT,
    "cardRevision" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConversationCorrection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StructuringTombstone" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "kind" "StructuringTombstoneKind" NOT NULL,
    "entityId" TEXT NOT NULL,
    "deletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "exportedAt" TIMESTAMP(3),

    CONSTRAINT "StructuringTombstone_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CardTaskLog" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "cardRevision" INTEGER NOT NULL,
    "task" "CardTaskKind" NOT NULL,
    "role" "PlacementRole" NOT NULL,
    "requestKey" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "pipeline" TEXT NOT NULL,
    "model" TEXT,
    "promptVersion" TEXT NOT NULL,
    "contractVersion" TEXT NOT NULL,
    "input" JSONB NOT NULL,
    "output" JSONB,
    "outcome" "CardTaskOutcome" NOT NULL,
    "fallbackReason" TEXT,
    "latencyMs" INTEGER,
    "costUsd" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CardTaskLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CircleStreamEntry_messageId_key" ON "CircleStreamEntry"("messageId");

-- CreateIndex
CREATE UNIQUE INDEX "CircleStreamEntry_postId_key" ON "CircleStreamEntry"("postId");

-- CreateIndex
CREATE UNIQUE INDEX "CircleStreamEntry_callId_key" ON "CircleStreamEntry"("callId");

-- CreateIndex
CREATE INDEX "CircleStreamEntry_teamId_id_idx" ON "CircleStreamEntry"("teamId", "id");

-- CreateIndex
CREATE INDEX "ConversationCard_teamId_lastMessageAt_idx" ON "ConversationCard"("teamId", "lastMessageAt");

-- CreateIndex
CREATE INDEX "ConversationCard_teamId_phase_lastMessageAt_idx" ON "ConversationCard"("teamId", "phase", "lastMessageAt");

-- CreateIndex
CREATE INDEX "ConversationCard_teamId_phaseChangedAt_idx" ON "ConversationCard"("teamId", "phaseChangedAt");

-- CreateIndex
CREATE INDEX "ConversationCard_circleStatusId_idx" ON "ConversationCard"("circleStatusId");

-- CreateIndex
CREATE INDEX "ConversationCard_agreedMessageId_idx" ON "ConversationCard"("agreedMessageId");

-- CreateIndex
CREATE INDEX "ConversationMember_teamId_memberId_waitingOn_idx" ON "ConversationMember"("teamId", "memberId", "waitingOn");

-- CreateIndex
CREATE INDEX "ConversationMember_memberId_idx" ON "ConversationMember"("memberId");

-- CreateIndex
CREATE UNIQUE INDEX "ConversationMember_postId_memberId_key" ON "ConversationMember"("postId", "memberId");

-- CreateIndex
CREATE INDEX "CircleStatus_teamId_state_position_idx" ON "CircleStatus"("teamId", "state", "position");

-- CreateIndex
CREATE INDEX "CircleStatus_reviewedByMemberId_idx" ON "CircleStatus"("reviewedByMemberId");

-- CreateIndex
CREATE INDEX "ConversationStatusChange_postId_createdAt_idx" ON "ConversationStatusChange"("postId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "ConversationStatusChange_teamId_createdAt_idx" ON "ConversationStatusChange"("teamId", "createdAt");

-- CreateIndex
CREATE INDEX "ConversationStatusChange_toStatusId_idx" ON "ConversationStatusChange"("toStatusId");

-- CreateIndex
CREATE INDEX "ConversationStatusChange_actorMemberId_idx" ON "ConversationStatusChange"("actorMemberId");

-- CreateIndex
CREATE INDEX "ConversationStatusChange_whyMessageId_idx" ON "ConversationStatusChange"("whyMessageId");

-- CreateIndex
CREATE UNIQUE INDEX "ProactiveMessage_messageId_key" ON "ProactiveMessage"("messageId");

-- CreateIndex
CREATE INDEX "ProactiveMessage_teamId_createdAt_idx" ON "ProactiveMessage"("teamId", "createdAt");

-- CreateIndex
CREATE INDEX "ProactiveMessage_postId_idx" ON "ProactiveMessage"("postId");

-- CreateIndex
CREATE INDEX "ProactiveMessage_decisionId_idx" ON "ProactiveMessage"("decisionId");

-- CreateIndex
CREATE INDEX "ProactiveMessage_relatedPostId_idx" ON "ProactiveMessage"("relatedPostId");

-- CreateIndex
CREATE INDEX "ProactiveMessage_dismissedByMemberId_idx" ON "ProactiveMessage"("dismissedByMemberId");

-- CreateIndex
CREATE INDEX "ProactiveMessage_feedbackByMemberId_idx" ON "ProactiveMessage"("feedbackByMemberId");

-- CreateIndex
CREATE INDEX "MessagePlacementLog_teamId_createdAt_idx" ON "MessagePlacementLog"("teamId", "createdAt");

-- CreateIndex
CREATE INDEX "MessagePlacementLog_messageId_createdAt_idx" ON "MessagePlacementLog"("messageId", "createdAt");

-- CreateIndex
CREATE INDEX "MessagePlacementLog_actorId_idx" ON "MessagePlacementLog"("actorId");

-- CreateIndex
CREATE INDEX "MessagePlacementLog_correctionId_idx" ON "MessagePlacementLog"("correctionId");

-- CreateIndex
CREATE INDEX "MessagePlacementLog_batchId_idx" ON "MessagePlacementLog"("batchId");

-- CreateIndex
CREATE INDEX "MessagePlacementLog_overridesPlacementId_idx" ON "MessagePlacementLog"("overridesPlacementId");

-- CreateIndex
CREATE UNIQUE INDEX "MessagePlacementLog_requestKey_messageId_role_key" ON "MessagePlacementLog"("requestKey", "messageId", "role");

-- CreateIndex
CREATE INDEX "ConversationCorrection_teamId_createdAt_idx" ON "ConversationCorrection"("teamId", "createdAt");

-- CreateIndex
CREATE INDEX "ConversationCorrection_actorId_idx" ON "ConversationCorrection"("actorId");

-- CreateIndex
CREATE INDEX "StructuringTombstone_organizationId_deletedAt_idx" ON "StructuringTombstone"("organizationId", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "StructuringTombstone_kind_entityId_key" ON "StructuringTombstone"("kind", "entityId");

-- CreateIndex
CREATE INDEX "CardTaskLog_postId_cardRevision_idx" ON "CardTaskLog"("postId", "cardRevision");

-- CreateIndex
CREATE INDEX "CardTaskLog_teamId_createdAt_idx" ON "CardTaskLog"("teamId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CardTaskLog_requestKey_postId_task_role_key" ON "CardTaskLog"("requestKey", "postId", "task", "role");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPost_mergedIntoPostId_idx" ON "TeamMessageBoardPost"("mergedIntoPostId");

-- AddForeignKey
ALTER TABLE "CircleStreamEntry" ADD CONSTRAINT "CircleStreamEntry_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CircleStreamEntry" ADD CONSTRAINT "CircleStreamEntry_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "TeamMessageBoardPostComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CircleStreamEntry" ADD CONSTRAINT "CircleStreamEntry_postId_fkey" FOREIGN KEY ("postId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CircleStreamEntry" ADD CONSTRAINT "CircleStreamEntry_callId_fkey" FOREIGN KEY ("callId") REFERENCES "Call"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationCard" ADD CONSTRAINT "ConversationCard_id_fkey" FOREIGN KEY ("id") REFERENCES "TeamMessageBoardPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationCard" ADD CONSTRAINT "ConversationCard_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationCard" ADD CONSTRAINT "ConversationCard_circleStatusId_fkey" FOREIGN KEY ("circleStatusId") REFERENCES "CircleStatus"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationCard" ADD CONSTRAINT "ConversationCard_agreedMessageId_fkey" FOREIGN KEY ("agreedMessageId") REFERENCES "TeamMessageBoardPostComment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationMember" ADD CONSTRAINT "ConversationMember_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationMember" ADD CONSTRAINT "ConversationMember_postId_fkey" FOREIGN KEY ("postId") REFERENCES "ConversationCard"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationMember" ADD CONSTRAINT "ConversationMember_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CircleStatus" ADD CONSTRAINT "CircleStatus_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CircleStatus" ADD CONSTRAINT "CircleStatus_reviewedByMemberId_fkey" FOREIGN KEY ("reviewedByMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationStatusChange" ADD CONSTRAINT "ConversationStatusChange_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationStatusChange" ADD CONSTRAINT "ConversationStatusChange_postId_fkey" FOREIGN KEY ("postId") REFERENCES "ConversationCard"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationStatusChange" ADD CONSTRAINT "ConversationStatusChange_toStatusId_fkey" FOREIGN KEY ("toStatusId") REFERENCES "CircleStatus"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationStatusChange" ADD CONSTRAINT "ConversationStatusChange_actorMemberId_fkey" FOREIGN KEY ("actorMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationStatusChange" ADD CONSTRAINT "ConversationStatusChange_whyMessageId_fkey" FOREIGN KEY ("whyMessageId") REFERENCES "TeamMessageBoardPostComment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProactiveMessage" ADD CONSTRAINT "ProactiveMessage_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProactiveMessage" ADD CONSTRAINT "ProactiveMessage_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "TeamMessageBoardPostComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProactiveMessage" ADD CONSTRAINT "ProactiveMessage_postId_fkey" FOREIGN KEY ("postId") REFERENCES "ConversationCard"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProactiveMessage" ADD CONSTRAINT "ProactiveMessage_decisionId_fkey" FOREIGN KEY ("decisionId") REFERENCES "TeamMessageBoardPostDecision"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProactiveMessage" ADD CONSTRAINT "ProactiveMessage_relatedPostId_fkey" FOREIGN KEY ("relatedPostId") REFERENCES "ConversationCard"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProactiveMessage" ADD CONSTRAINT "ProactiveMessage_dismissedByMemberId_fkey" FOREIGN KEY ("dismissedByMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProactiveMessage" ADD CONSTRAINT "ProactiveMessage_feedbackByMemberId_fkey" FOREIGN KEY ("feedbackByMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessagePlacementLog" ADD CONSTRAINT "MessagePlacementLog_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessagePlacementLog" ADD CONSTRAINT "MessagePlacementLog_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "TeamMessageBoardPostComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessagePlacementLog" ADD CONSTRAINT "MessagePlacementLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "Actor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessagePlacementLog" ADD CONSTRAINT "MessagePlacementLog_correctionId_fkey" FOREIGN KEY ("correctionId") REFERENCES "ConversationCorrection"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessagePlacementLog" ADD CONSTRAINT "MessagePlacementLog_overridesPlacementId_fkey" FOREIGN KEY ("overridesPlacementId") REFERENCES "MessagePlacementLog"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationCorrection" ADD CONSTRAINT "ConversationCorrection_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationCorrection" ADD CONSTRAINT "ConversationCorrection_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "Actor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CardTaskLog" ADD CONSTRAINT "CardTaskLog_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CardTaskLog" ADD CONSTRAINT "CardTaskLog_postId_fkey" FOREIGN KEY ("postId") REFERENCES "ConversationCard"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fileUploads" ADD CONSTRAINT "fileUploads_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fileUploads" ADD CONSTRAINT "fileUploads_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "TeamMessageBoardPostComment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPost" ADD CONSTRAINT "TeamMessageBoardPost_mergedIntoPostId_fkey" FOREIGN KEY ("mergedIntoPostId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostComment" ADD CONSTRAINT "TeamMessageBoardPostComment_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostComment" ADD CONSTRAINT "TeamMessageBoardPostComment_replyToMessageId_fkey" FOREIGN KEY ("replyToMessageId") REFERENCES "TeamMessageBoardPostComment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

