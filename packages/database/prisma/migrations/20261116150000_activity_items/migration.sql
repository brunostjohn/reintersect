-- CreateEnum
CREATE TYPE "ActivitySubjectKind" AS ENUM ('conversation', 'chatMessage', 'dm', 'agentChat', 'call', 'decision', 'promise', 'integration', 'appStream', 'moveRequest');

-- CreateEnum
CREATE TYPE "ActivityTier" AS ENUM ('needsYou', 'worthKnowing');

-- CreateEnum
CREATE TYPE "ActivityState" AS ENUM ('new', 'seen', 'done', 'snoozed');

-- CreateEnum
CREATE TYPE "ActivityReason" AS ENUM ('waitingOnYou', 'mentioned', 'repliedToYou', 'agreed', 'decided', 'decisionReview', 'inConversation', 'followingCircle', 'agentNeedsInput', 'agentFinished', 'agentApproval', 'agentQuestion', 'agentChanges', 'agentDone', 'agentFailed', 'agentStarted', 'agentShared', 'callSoon', 'callLive', 'callSummary', 'callRecapToSend', 'callScheduled', 'callMoved', 'callMissed', 'direct', 'appActivity', 'appAssigned', 'integrationLost', 'promiseDue', 'promiseOverdue', 'promiseTheirs', 'moveRequested', 'followUp', 'agentAnswered', 'movedFromDm');

-- CreateEnum
CREATE TYPE "ActivityVerb" AS ENUM ('reply', 'answer', 'makeDecision', 'readDecision', 'join', 'callBack', 'review', 'openSummary', 'approve', 'retry', 'readRecap', 'sendRecap', 'reconnect', 'markDone', 'nudge', 'openChat', 'openApp');

-- CreateEnum
CREATE TYPE "MemberBriefStatus" AS ENUM ('pending', 'ready');

-- CreateTable
CREATE TABLE "ActivityItem" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "subjectKey" TEXT NOT NULL,
    "subjectKind" "ActivitySubjectKind" NOT NULL,
    "subjectId" TEXT NOT NULL,
    "circleId" TEXT,
    "postId" TEXT,
    "title" TEXT,
    "titleByMachine" BOOLEAN NOT NULL DEFAULT false,
    "tier" "ActivityTier" NOT NULL,
    "reason" "ActivityReason" NOT NULL,
    "reasonActorId" TEXT,
    "reasonAt" TIMESTAMP(3) NOT NULL,
    "reasons" JSONB NOT NULL DEFAULT '[]',
    "sourceKeys" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "deleteKeys" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "primaryVerb" "ActivityVerb",
    "target" TEXT,
    "urgency" INTEGER NOT NULL DEFAULT 0,
    "state" "ActivityState" NOT NULL DEFAULT 'new',
    "snoozedUntil" TIMESTAMP(3),
    "snoozeUntilReply" BOOLEAN NOT NULL DEFAULT false,
    "snoozedReason" "ActivityReason",
    "seenAt" TIMESTAMP(3),
    "doneAt" TIMESTAMP(3),
    "lastEventAt" TIMESTAMP(3) NOT NULL,
    "newCount" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ActivityItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberActivityState" (
    "memberId" TEXT NOT NULL,
    "lastActiveAt" TIMESTAMP(3) NOT NULL,
    "awayStartedAt" TIMESTAMP(3),
    "awayEndedAt" TIMESTAMP(3),
    "homeLookedAt" TIMESTAMP(3),
    "homeSinceAt" TIMESTAMP(3),
    "caughtUpAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberActivityState_pkey" PRIMARY KEY ("memberId")
);

-- CreateTable
CREATE TABLE "MemberBrief" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "windowStartedAt" TIMESTAMP(3) NOT NULL,
    "windowEndedAt" TIMESTAMP(3) NOT NULL,
    "status" "MemberBriefStatus" NOT NULL DEFAULT 'pending',
    "sentences" JSONB NOT NULL DEFAULT '[]',
    "model" TEXT,
    "promptVersion" TEXT,
    "fallback" BOOLEAN NOT NULL DEFAULT false,
    "useful" BOOLEAN,
    "feedbackAt" TIMESTAMP(3),
    "costUsd" DOUBLE PRECISION,
    "latencyMs" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberBrief_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ActivityItem_memberId_tier_state_urgency_reasonAt_idx" ON "ActivityItem"("memberId", "tier", "state", "urgency" DESC, "reasonAt" DESC);

-- CreateIndex
CREATE INDEX "ActivityItem_memberId_state_lastEventAt_idx" ON "ActivityItem"("memberId", "state", "lastEventAt" DESC);

-- CreateIndex
CREATE INDEX "ActivityItem_state_snoozedUntil_idx" ON "ActivityItem"("state", "snoozedUntil");

-- CreateIndex
CREATE INDEX "ActivityItem_urgency_state_idx" ON "ActivityItem"("urgency", "state");

-- CreateIndex
CREATE INDEX "ActivityItem_sourceKeys_idx" ON "ActivityItem" USING GIN ("sourceKeys");

-- CreateIndex
CREATE INDEX "ActivityItem_deleteKeys_idx" ON "ActivityItem" USING GIN ("deleteKeys");

-- CreateIndex
CREATE INDEX "ActivityItem_circleId_idx" ON "ActivityItem"("circleId");

-- CreateIndex
CREATE INDEX "ActivityItem_postId_idx" ON "ActivityItem"("postId");

-- CreateIndex
CREATE INDEX "ActivityItem_reasonActorId_idx" ON "ActivityItem"("reasonActorId");

-- CreateIndex
CREATE UNIQUE INDEX "ActivityItem_memberId_subjectKey_key" ON "ActivityItem"("memberId", "subjectKey");

-- CreateIndex
CREATE INDEX "MemberBrief_memberId_createdAt_idx" ON "MemberBrief"("memberId", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "MemberBrief_memberId_windowEndedAt_key" ON "MemberBrief"("memberId", "windowEndedAt");

-- AddForeignKey
ALTER TABLE "ActivityItem" ADD CONSTRAINT "ActivityItem_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityItem" ADD CONSTRAINT "ActivityItem_circleId_fkey" FOREIGN KEY ("circleId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityItem" ADD CONSTRAINT "ActivityItem_postId_fkey" FOREIGN KEY ("postId") REFERENCES "ConversationCard"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityItem" ADD CONSTRAINT "ActivityItem_reasonActorId_fkey" FOREIGN KEY ("reasonActorId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberActivityState" ADD CONSTRAINT "MemberActivityState_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberBrief" ADD CONSTRAINT "MemberBrief_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;
