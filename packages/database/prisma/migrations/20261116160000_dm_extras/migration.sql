-- DM extras: promises (DMs, circle chat and calls), DM pair structuring state, Move to a circle
-- requests, follow-ups, @reintersect turns in DMs and pair-scoped memory. Additive only: new enum
-- values, tables and nullable columns, no backfill.
-- AlterEnum
ALTER TYPE "MemberChatMessageKind" ADD VALUE 'agent';

-- AlterEnum
ALTER TYPE "AgentMemoryScopeKind" ADD VALUE 'pair';

-- AlterEnum
ALTER TYPE "AgentMemorySourceKind" ADD VALUE 'directMessage';

-- AlterEnum
ALTER TYPE "ReferenceOccurrenceSource" ADD VALUE 'direct_message';

-- CreateEnum
CREATE TYPE "MemberPromiseSource" AS ENUM ('dm', 'circleChat', 'call');

-- CreateEnum
CREATE TYPE "MemberPromiseStatus" AS ENUM ('open', 'done', 'dropped', 'withdrawn');

-- CreateEnum
CREATE TYPE "MemberPromiseRevisionKind" AS ENUM ('revised', 'withdrawn', 'released');

-- CreateEnum
CREATE TYPE "DmMoveRequestStatus" AS ENUM ('pending', 'approved', 'declined');

-- CreateEnum
CREATE TYPE "FollowUpKind" AS ENUM ('noReplyBy', 'remindMe');

-- CreateEnum
CREATE TYPE "FollowUpStatus" AS ENUM ('pending', 'fired', 'answered', 'cancelled');

-- CreateEnum
CREATE TYPE "DmAgentTurnStatus" AS ENUM ('pending', 'acting', 'completed');

-- AlterTable
ALTER TABLE "AgentMemory" ADD COLUMN "pairMemberAId" TEXT,
ADD COLUMN "pairMemberBId" TEXT;

-- AlterTable
ALTER TABLE "AgentMemoryProvenance" ADD COLUMN "memberChatMessageId" TEXT;

-- AlterTable
ALTER TABLE "TeamMessageBoardPostComment" ADD COLUMN "saidAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "MemberChatMessage" ADD COLUMN "mentionedOutsideMemberIds" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "MemberAgentConversation" ADD COLUMN "initiatedFromDirectMessageId" TEXT;

-- AlterTable
ALTER TABLE "ReferenceOccurrence" ADD COLUMN "directMessageId" TEXT;

-- CreateTable
CREATE TABLE "MemberPromise" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "ownerMemberId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "dueAt" TIMESTAMP(3),
    "source" "MemberPromiseSource" NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "dmMessageId" TEXT,
    "chatMessageId" TEXT,
    "callId" TEXT,
    "teamId" TEXT,
    "postId" TEXT,
    "pairMemberAId" TEXT,
    "pairMemberBId" TEXT,
    "status" "MemberPromiseStatus" NOT NULL DEFAULT 'open',
    "statusChangedAt" TIMESTAMP(3),
    "statusChangedById" TEXT,
    "dueNotifiedAt" TIMESTAMP(3),
    "overdueNotifiedAt" TIMESTAMP(3),
    "confidence" DOUBLE PRECISION NOT NULL,
    "extractorVersion" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberPromise_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberPromiseCounterpart" (
    "id" TEXT NOT NULL,
    "promiseId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MemberPromiseCounterpart_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberPromiseRevision" (
    "id" TEXT NOT NULL,
    "promiseId" TEXT NOT NULL,
    "kind" "MemberPromiseRevisionKind" NOT NULL,
    "changeKey" TEXT NOT NULL,
    "byMemberId" TEXT NOT NULL,
    "previousSourceKey" TEXT NOT NULL,
    "previousText" TEXT NOT NULL,
    "previousDueAt" TIMESTAMP(3),
    "confidence" DOUBLE PRECISION NOT NULL,
    "extractorVersion" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MemberPromiseRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DmPairState" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "memberAId" TEXT NOT NULL,
    "memberBId" TEXT NOT NULL,
    "waitingOnMemberIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "waitingEvidenceMessageIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "waitingSince" TIMESTAMP(3),
    "agreedMessageId" TEXT,
    "agreedStatement" TEXT,
    "agreedEvidenceMessageIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "agreedAt" TIMESTAMP(3),
    "agreedClearedAt" TIMESTAMP(3),
    "settledAskAt" TIMESTAMP(3),
    "settledHeardThroughAt" TIMESTAMP(3),
    "structuredAt" TIMESTAMP(3),
    "promisesThroughAt" TIMESTAMP(3),
    "promisesThroughId" TEXT,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DmPairState_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DmMoveRequest" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "requesterMemberId" TEXT NOT NULL,
    "partnerMemberId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "messageIds" TEXT[],
    "title" TEXT NOT NULL,
    "preview" JSONB NOT NULL,
    "status" "DmMoveRequestStatus" NOT NULL DEFAULT 'pending',
    "decidedAt" TIMESTAMP(3),
    "postId" TEXT,
    "linkMessageId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DmMoveRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FollowUp" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "kind" "FollowUpKind" NOT NULL,
    "dmMessageId" TEXT,
    "chatMessageId" TEXT,
    "partnerMemberId" TEXT,
    "teamId" TEXT,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "status" "FollowUpStatus" NOT NULL DEFAULT 'pending',
    "firedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FollowUp_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DmAgentTurn" (
    "id" TEXT NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "sourceMessageId" TEXT NOT NULL,
    "fromMemberId" TEXT NOT NULL,
    "toMemberId" TEXT NOT NULL,
    "status" "DmAgentTurnStatus" NOT NULL DEFAULT 'pending',
    "outcome" TEXT,
    "plan" JSONB,
    "agentMessageId" TEXT NOT NULL,
    "runConversationId" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "DmAgentTurn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DmAgentAction" (
    "id" TEXT NOT NULL,
    "turnId" TEXT NOT NULL,
    "kind" "CircleAgentActionKind" NOT NULL,
    "effect" "CircleAgentActionEffect" NOT NULL,
    "toolkit" TEXT,
    "toolName" TEXT NOT NULL,
    "status" "CircleAgentActionStatus" NOT NULL DEFAULT 'started',
    "targetUrl" TEXT,
    "targetRef" TEXT,
    "failureCategory" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "DmAgentAction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DmAgentReaction" (
    "id" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "emoji" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DmAgentReaction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AgentMemory_pairMemberAId_pairMemberBId_createdAt_idx" ON "AgentMemory"("pairMemberAId", "pairMemberBId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "AgentMemory_pairMemberBId_idx" ON "AgentMemory"("pairMemberBId");

-- CreateIndex
CREATE INDEX "AgentMemoryProvenance_memberChatMessageId_idx" ON "AgentMemoryProvenance"("memberChatMessageId");

-- CreateIndex
CREATE UNIQUE INDEX "DmAgentTurn_sourceKey_key" ON "DmAgentTurn"("sourceKey");

-- CreateIndex
CREATE INDEX "DmAgentTurn_fromMemberId_toMemberId_createdAt_idx" ON "DmAgentTurn"("fromMemberId", "toMemberId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "DmAgentTurn_runConversationId_key" ON "DmAgentTurn"("runConversationId");

-- CreateIndex
CREATE INDEX "DmAgentAction_turnId_createdAt_idx" ON "DmAgentAction"("turnId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "DmAgentReaction_messageId_actorId_emoji_key" ON "DmAgentReaction"("messageId", "actorId", "emoji");

-- CreateIndex
CREATE INDEX "DmAgentReaction_messageId_createdAt_idx" ON "DmAgentReaction"("messageId", "createdAt" ASC);

-- CreateIndex
CREATE INDEX "DmAgentReaction_actorId_idx" ON "DmAgentReaction"("actorId");

-- CreateIndex
CREATE INDEX "MemberAgentConversation_initiatedFromDirectMessageId_idx" ON "MemberAgentConversation"("initiatedFromDirectMessageId");

-- CreateIndex
CREATE INDEX "ReferenceOccurrence_directMessageId_idx" ON "ReferenceOccurrence"("directMessageId");

-- CreateIndex
CREATE UNIQUE INDEX "MemberPromise_sourceKey_key" ON "MemberPromise"("sourceKey");

-- CreateIndex
CREATE INDEX "MemberPromise_ownerMemberId_status_dueAt_idx" ON "MemberPromise"("ownerMemberId", "status", "dueAt");

-- CreateIndex
CREATE INDEX "MemberPromise_status_dueAt_idx" ON "MemberPromise"("status", "dueAt");

-- CreateIndex
CREATE INDEX "MemberPromise_teamId_status_dueAt_idx" ON "MemberPromise"("teamId", "status", "dueAt");

-- CreateIndex
CREATE INDEX "MemberPromise_pairMemberAId_pairMemberBId_status_idx" ON "MemberPromise"("pairMemberAId", "pairMemberBId", "status");

-- CreateIndex
CREATE INDEX "MemberPromise_dmMessageId_idx" ON "MemberPromise"("dmMessageId");

-- CreateIndex
CREATE INDEX "MemberPromise_chatMessageId_idx" ON "MemberPromise"("chatMessageId");

-- CreateIndex
CREATE INDEX "MemberPromise_callId_idx" ON "MemberPromise"("callId");

-- CreateIndex
CREATE INDEX "MemberPromiseCounterpart_memberId_idx" ON "MemberPromiseCounterpart"("memberId");

-- CreateIndex
CREATE UNIQUE INDEX "MemberPromiseCounterpart_promiseId_memberId_key" ON "MemberPromiseCounterpart"("promiseId", "memberId");

-- CreateIndex
CREATE INDEX "MemberPromiseRevision_previousSourceKey_idx" ON "MemberPromiseRevision"("previousSourceKey");

-- CreateIndex
CREATE UNIQUE INDEX "MemberPromiseRevision_promiseId_changeKey_key" ON "MemberPromiseRevision"("promiseId", "changeKey");

-- CreateIndex
CREATE INDEX "DmPairState_memberBId_idx" ON "DmPairState"("memberBId");

-- CreateIndex
CREATE UNIQUE INDEX "DmPairState_memberAId_memberBId_key" ON "DmPairState"("memberAId", "memberBId");

-- CreateIndex
CREATE INDEX "DmMoveRequest_partnerMemberId_status_idx" ON "DmMoveRequest"("partnerMemberId", "status");

-- CreateIndex
CREATE INDEX "DmMoveRequest_requesterMemberId_status_idx" ON "DmMoveRequest"("requesterMemberId", "status");

-- CreateIndex
CREATE INDEX "DmMoveRequest_teamId_idx" ON "DmMoveRequest"("teamId");

-- CreateIndex
CREATE INDEX "FollowUp_status_dueAt_idx" ON "FollowUp"("status", "dueAt");

-- CreateIndex
CREATE INDEX "FollowUp_memberId_status_dueAt_idx" ON "FollowUp"("memberId", "status", "dueAt");

-- CreateIndex
CREATE INDEX "FollowUp_dmMessageId_idx" ON "FollowUp"("dmMessageId");

-- CreateIndex
CREATE INDEX "FollowUp_chatMessageId_idx" ON "FollowUp"("chatMessageId");

-- AddForeignKey
ALTER TABLE "AgentMemory" ADD CONSTRAINT "AgentMemory_pairMemberAId_fkey" FOREIGN KEY ("pairMemberAId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentMemory" ADD CONSTRAINT "AgentMemory_pairMemberBId_fkey" FOREIGN KEY ("pairMemberBId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentMemoryProvenance" ADD CONSTRAINT "AgentMemoryProvenance_memberChatMessageId_fkey" FOREIGN KEY ("memberChatMessageId") REFERENCES "MemberChatMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberPromise" ADD CONSTRAINT "MemberPromise_ownerMemberId_fkey" FOREIGN KEY ("ownerMemberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberPromise" ADD CONSTRAINT "MemberPromise_dmMessageId_fkey" FOREIGN KEY ("dmMessageId") REFERENCES "MemberChatMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberPromise" ADD CONSTRAINT "MemberPromise_chatMessageId_fkey" FOREIGN KEY ("chatMessageId") REFERENCES "TeamMessageBoardPostComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberPromise" ADD CONSTRAINT "MemberPromise_callId_fkey" FOREIGN KEY ("callId") REFERENCES "Call"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberPromise" ADD CONSTRAINT "MemberPromise_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberPromiseCounterpart" ADD CONSTRAINT "MemberPromiseCounterpart_promiseId_fkey" FOREIGN KEY ("promiseId") REFERENCES "MemberPromise"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberPromiseCounterpart" ADD CONSTRAINT "MemberPromiseCounterpart_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberPromiseRevision" ADD CONSTRAINT "MemberPromiseRevision_promiseId_fkey" FOREIGN KEY ("promiseId") REFERENCES "MemberPromise"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DmMoveRequest" ADD CONSTRAINT "DmMoveRequest_requesterMemberId_fkey" FOREIGN KEY ("requesterMemberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DmMoveRequest" ADD CONSTRAINT "DmMoveRequest_partnerMemberId_fkey" FOREIGN KEY ("partnerMemberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DmMoveRequest" ADD CONSTRAINT "DmMoveRequest_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUp" ADD CONSTRAINT "FollowUp_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUp" ADD CONSTRAINT "FollowUp_dmMessageId_fkey" FOREIGN KEY ("dmMessageId") REFERENCES "MemberChatMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUp" ADD CONSTRAINT "FollowUp_chatMessageId_fkey" FOREIGN KEY ("chatMessageId") REFERENCES "TeamMessageBoardPostComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DmAgentAction" ADD CONSTRAINT "DmAgentAction_turnId_fkey" FOREIGN KEY ("turnId") REFERENCES "DmAgentTurn"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DmAgentReaction" ADD CONSTRAINT "DmAgentReaction_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "MemberChatMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DmAgentReaction" ADD CONSTRAINT "DmAgentReaction_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "Actor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReferenceOccurrence" ADD CONSTRAINT "ReferenceOccurrence_directMessageId_fkey" FOREIGN KEY ("directMessageId") REFERENCES "MemberChatMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
