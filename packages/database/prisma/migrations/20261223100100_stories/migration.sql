-- CreateEnum
CREATE TYPE "StoryAudienceKind" AS ENUM ('workspace', 'circle', 'pair', 'agentChat', 'member');

-- CreateEnum
CREATE TYPE "StoryGateKind" AS ENUM ('story', 'circle', 'pair', 'agentChat', 'member');

-- CreateEnum
CREATE TYPE "StoryPhase" AS ENUM ('discussing', 'waiting', 'doing', 'done', 'quiet');

-- CreateEnum
CREATE TYPE "StorySourceKind" AS ENUM ('conversation', 'call', 'decision', 'agentChat', 'dmWindow', 'codingSession');

-- CreateEnum
CREATE TYPE "StorySourceState" AS ENUM ('active', 'removed', 'gone');

-- CreateEnum
CREATE TYPE "StoryAssignedRule" AS ENUM ('explicit', 'similar', 'judge', 'cluster', 'person', 'derived');

-- CreateEnum
CREATE TYPE "StoryActorKind" AS ENUM ('agent', 'person');

-- CreateEnum
CREATE TYPE "StoryAgentRunKind" AS ENUM ('prompt', 'steer');

-- CreateEnum
CREATE TYPE "StoryAgentRunState" AS ENUM ('queued', 'gathering', 'streaming', 'applied', 'empty', 'failed', 'undone', 'undoConflict', 'superseded');

-- CreateEnum
CREATE TYPE "StoryGuidanceKind" AS ENUM ('instruction', 'preference', 'fact');

-- CreateEnum
CREATE TYPE "StoryGuidanceStatus" AS ENUM ('active', 'retired');

-- CreateEnum
CREATE TYPE "StorySteerKind" AS ENUM ('edit', 'highlight', 'prompt', 'sourceAdded', 'sourceRemoved', 'merge', 'split', 'rename', 'dismiss', 'restore', 'statusSet', 'guidanceEdit', 'gateChanged');

-- CreateEnum
CREATE TYPE "StoryCorrectionKind" AS ENUM ('merge', 'split', 'rename', 'addSource', 'removeSource', 'dismiss', 'restore', 'statusSet');

-- CreateEnum
CREATE TYPE "StoryRevisionReason" AS ENUM ('created', 'scheduled', 'urgent', 'manual', 'correction', 'distill', 'agentPrompt', 'steer', 'edit', 'merge');

-- CreateEnum
CREATE TYPE "StoryMomentKind" AS ENUM ('decision', 'agreed', 'call');

-- CreateEnum
CREATE TYPE "StoryBlockOwner" AS ENUM ('writer', 'requested', 'person');

-- CreateEnum
CREATE TYPE "StoryBriefStatus" AS ENUM ('pending', 'ready', 'failed');

-- CreateEnum
CREATE TYPE "StoryUnitVerdict" AS ENUM ('oneOff', 'smallTalk');

-- CreateEnum
CREATE TYPE "StoryTaskKind" AS ENUM ('theme', 'assign', 'write', 'segment', 'steer', 'distill', 'brief', 'label');

-- AlterTable
ALTER TABLE "AgentMemoryProvenance" ADD COLUMN     "storyId" TEXT,
ADD COLUMN     "storySteerId" TEXT;

-- AlterTable
ALTER TABLE "PublicLink" ADD COLUMN     "storyId" TEXT;

-- CreateTable
CREATE TABLE "Story" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "audienceKind" "StoryAudienceKind" NOT NULL,
    "audienceTeamId" TEXT,
    "audiencePairAId" TEXT,
    "audiencePairBId" TEXT,
    "audienceAgentConversationId" TEXT,
    "audienceMemberId" TEXT,
    "emoji" TEXT,
    "title" TEXT NOT NULL DEFAULT '',
    "titleSource" "ConversationChangeSource" NOT NULL DEFAULT 'machine',
    "phase" "StoryPhase" NOT NULL DEFAULT 'discussing',
    "phaseRank" INTEGER NOT NULL DEFAULT 2,
    "phaseSource" "ConversationChangeSource" NOT NULL DEFAULT 'machine',
    "phaseChangedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "waitingOnMemberIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "waitingOnLabel" TEXT,
    "waitingOnPersonIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "waitingOnProbablePersonIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "whereStands" TEXT,
    "whereStandsSources" JSONB,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastActivityAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdByKind" "StoryActorKind" NOT NULL,
    "createdByMemberId" TEXT,
    "dismissedAt" TIMESTAMP(3),
    "dismissedByMemberId" TEXT,
    "archivedAt" TIMESTAMP(3),
    "mergedIntoStoryId" TEXT,
    "updateRequestedAt" TIMESTAMP(3),
    "readThroughAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Story_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoryState" (
    "storyId" TEXT NOT NULL,
    "docRevision" INTEGER NOT NULL DEFAULT 0,
    "lastEditedAt" TIMESTAMP(3),
    "lastEditedByMemberId" TEXT,
    "lastWrittenAt" TIMESTAMP(3),
    "writingSince" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoryState_pkey" PRIMARY KEY ("storyId")
);

-- CreateTable
CREATE TABLE "StorySource" (
    "id" TEXT NOT NULL,
    "storyId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "kind" "StorySourceKind" NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "postId" TEXT,
    "callId" TEXT,
    "decisionId" TEXT,
    "agentConversationId" TEXT,
    "codingSessionId" TEXT,
    "dmMemberAId" TEXT,
    "dmMemberBId" TEXT,
    "dmFirstMessageId" TEXT,
    "dmLastMessageId" TEXT,
    "gateKind" "StoryGateKind" NOT NULL DEFAULT 'story',
    "gateKey" TEXT NOT NULL DEFAULT 'story',
    "gateTeamId" TEXT,
    "gateAgentConversationId" TEXT,
    "gatePairAId" TEXT,
    "gatePairBId" TEXT,
    "gateMemberId" TEXT,
    "assignedBy" "ConversationChangeSource" NOT NULL,
    "assignedRule" "StoryAssignedRule" NOT NULL,
    "assignedByMemberId" TEXT,
    "score" DOUBLE PRECISION,
    "state" "StorySourceState" NOT NULL DEFAULT 'active',
    "stateChangedAt" TIMESTAMP(3),
    "stateChangedByMemberId" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "lastActivityAt" TIMESTAMP(3) NOT NULL,
    "momentKind" "StoryMomentKind",
    "momentTitle" TEXT,
    "evidenceAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StorySource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoryPhaseChange" (
    "id" TEXT NOT NULL,
    "storyId" TEXT NOT NULL,
    "phase" "StoryPhase" NOT NULL,
    "fromPhase" "StoryPhase",
    "source" "ConversationChangeSource" NOT NULL,
    "memberId" TEXT,
    "why" TEXT,
    "at" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoryPhaseChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoryRevision" (
    "id" TEXT NOT NULL,
    "storyId" TEXT NOT NULL,
    "gateKind" "StoryGateKind" NOT NULL DEFAULT 'story',
    "gateKey" TEXT NOT NULL DEFAULT 'story',
    "gateTeamId" TEXT,
    "gateAgentConversationId" TEXT,
    "gatePairAId" TEXT,
    "gatePairBId" TEXT,
    "gateMemberId" TEXT,
    "actorKind" "StoryActorKind" NOT NULL,
    "memberId" TEXT,
    "reason" "StoryRevisionReason" NOT NULL,
    "summary" TEXT NOT NULL,
    "model" TEXT,
    "promptVersion" TEXT,
    "costUsd" DOUBLE PRECISION,
    "latencyMs" INTEGER,
    "throughAt" TIMESTAMP(3),
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoryRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoryReaction" (
    "id" TEXT NOT NULL,
    "storyId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "emoji" TEXT NOT NULL,
    "anchor" JSONB,
    "anchorKey" TEXT NOT NULL DEFAULT 'story',
    "gateKind" "StoryGateKind" NOT NULL DEFAULT 'story',
    "gateKey" TEXT NOT NULL DEFAULT 'story',
    "gateTeamId" TEXT,
    "gateAgentConversationId" TEXT,
    "gatePairAId" TEXT,
    "gatePairBId" TEXT,
    "gateMemberId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoryReaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoryAgentRun" (
    "id" TEXT NOT NULL,
    "storyId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "kind" "StoryAgentRunKind" NOT NULL,
    "state" "StoryAgentRunState" NOT NULL DEFAULT 'queued',
    "promptBlockId" TEXT,
    "anchor" JSONB,
    "instruction" TEXT NOT NULL,
    "gateKind" "StoryGateKind" NOT NULL DEFAULT 'story',
    "gateKey" TEXT NOT NULL DEFAULT 'story',
    "gateTeamId" TEXT,
    "gateAgentConversationId" TEXT,
    "gatePairAId" TEXT,
    "gatePairBId" TEXT,
    "gateMemberId" TEXT,
    "segmentBlockIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "writeIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "retryOfRunId" TEXT,
    "attempt" INTEGER NOT NULL DEFAULT 1,
    "error" TEXT,
    "undoRequestedAt" TIMESTAMP(3),
    "settledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoryAgentRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoryGuidance" (
    "id" TEXT NOT NULL,
    "storyId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "gateKind" "StoryGateKind" NOT NULL DEFAULT 'story',
    "gateKey" TEXT NOT NULL DEFAULT 'story',
    "gateTeamId" TEXT,
    "gateAgentConversationId" TEXT,
    "gatePairAId" TEXT,
    "gatePairBId" TEXT,
    "gateMemberId" TEXT,
    "kind" "StoryGuidanceKind" NOT NULL,
    "text" TEXT NOT NULL,
    "authorKind" "StoryActorKind" NOT NULL,
    "authorMemberId" TEXT,
    "steerIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "assertedAt" TIMESTAMP(3),
    "status" "StoryGuidanceStatus" NOT NULL DEFAULT 'active',
    "retiredReason" TEXT,
    "editedAt" TIMESTAMP(3),
    "editedByMemberId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoryGuidance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberStoryBrief" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "signatureKey" TEXT NOT NULL,
    "windowEndedAt" TIMESTAMP(3) NOT NULL,
    "status" "StoryBriefStatus" NOT NULL DEFAULT 'pending',
    "sentences" JSONB NOT NULL DEFAULT '[]',
    "model" TEXT,
    "promptVersion" TEXT,
    "costUsd" DOUBLE PRECISION,
    "latencyMs" INTEGER,
    "copiedFromBriefId" TEXT,
    "generatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberStoryBrief_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberStoryRead" (
    "memberId" TEXT NOT NULL,
    "storyId" TEXT NOT NULL,
    "readAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberStoryRead_pkey" PRIMARY KEY ("memberId","storyId")
);

-- CreateTable
CREATE TABLE "StoryActivityDay" (
    "id" TEXT NOT NULL,
    "storyId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "gateKind" "StoryGateKind" NOT NULL DEFAULT 'story',
    "gateKey" TEXT NOT NULL DEFAULT 'story',
    "gateTeamId" TEXT,
    "gateAgentConversationId" TEXT,
    "gatePairAId" TEXT,
    "gatePairBId" TEXT,
    "gateMemberId" TEXT,
    "count" INTEGER NOT NULL,

    CONSTRAINT "StoryActivityDay_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoryMemoryFact" (
    "id" TEXT NOT NULL,
    "storyId" TEXT NOT NULL,
    "memoryId" TEXT NOT NULL,
    "gateKind" "StoryGateKind" NOT NULL DEFAULT 'story',
    "gateKey" TEXT NOT NULL DEFAULT 'story',
    "gateTeamId" TEXT,
    "gateAgentConversationId" TEXT,
    "gatePairAId" TEXT,
    "gatePairBId" TEXT,
    "gateMemberId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoryMemoryFact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StorySteer" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "storyId" TEXT NOT NULL,
    "kind" "StorySteerKind" NOT NULL,
    "memberId" TEXT,
    "gateKey" TEXT NOT NULL DEFAULT 'story',
    "blockId" TEXT,
    "region" TEXT,
    "anchor" JSONB,
    "instruction" TEXT,
    "beforeText" TEXT,
    "afterText" TEXT,
    "runId" TEXT,
    "relatedStoryId" TEXT,
    "sourceRef" TEXT,
    "outcome" TEXT,
    "distilledAt" TIMESTAMP(3),
    "guidanceIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StorySteer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoryRevisionOp" (
    "id" TEXT NOT NULL,
    "revisionId" TEXT NOT NULL,
    "storyId" TEXT NOT NULL,
    "blockId" TEXT NOT NULL,
    "opKind" TEXT NOT NULL,
    "gateKey" TEXT NOT NULL DEFAULT 'story',
    "beforeJson" JSONB,
    "afterJson" JSONB,
    "why" TEXT,
    "evidence" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoryRevisionOp_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoryUnit" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "kind" "StorySourceKind" NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "gateKey" TEXT NOT NULL,
    "roomKey" TEXT NOT NULL,
    "eligible" BOOLEAN NOT NULL,
    "ineligibleReason" TEXT,
    "textHash" TEXT,
    "embedding" DOUBLE PRECISION[] DEFAULT ARRAY[]::DOUBLE PRECISION[],
    "embeddingModel" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "lastActivityAt" TIMESTAMP(3) NOT NULL,
    "participantIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "entityKeys" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "resourceKeys" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "verdict" "StoryUnitVerdict",
    "verdictUnitCount" INTEGER,
    "judgedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoryUnit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoryUnitCursor" (
    "organizationId" TEXT NOT NULL,
    "feed" TEXT NOT NULL,
    "cursor" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoryUnitCursor_pkey" PRIMARY KEY ("organizationId","feed")
);

-- CreateTable
CREATE TABLE "StoryThemeProfile" (
    "storyId" TEXT NOT NULL,
    "centroid" DOUBLE PRECISION[] DEFAULT ARRAY[]::DOUBLE PRECISION[],
    "unitCount" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoryThemeProfile_pkey" PRIMARY KEY ("storyId")
);

-- CreateTable
CREATE TABLE "StoryCorrection" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "storyId" TEXT NOT NULL,
    "kind" "StoryCorrectionKind" NOT NULL,
    "memberId" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoryCorrection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoryTaskLog" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "storyId" TEXT,
    "task" "StoryTaskKind" NOT NULL,
    "model" TEXT NOT NULL,
    "promptVersion" TEXT NOT NULL,
    "input" JSONB,
    "output" JSONB,
    "outcome" TEXT NOT NULL,
    "problems" JSONB,
    "costUsd" DOUBLE PRECISION,
    "latencyMs" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoryTaskLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoryBlockOrigin" (
    "storyId" TEXT NOT NULL,
    "blockId" TEXT NOT NULL,
    "createdByKind" "StoryActorKind" NOT NULL,
    "owner" "StoryBlockOwner" NOT NULL,
    "createdByMemberId" TEXT,
    "createdByAgentWriteId" TEXT,
    "requestedByMemberId" TEXT,
    "humanAuthored" BOOLEAN NOT NULL DEFAULT false,
    "lastHumanEditAt" TIMESTAMP(3),
    "lastHumanEditorIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "lastAgentEditAt" TIMESTAMP(3),
    "lastAgentWriteId" TEXT,
    "removedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoryBlockOrigin_pkey" PRIMARY KEY ("storyId","blockId")
);

-- CreateTable
CREATE TABLE "StoryDoc" (
    "storyId" TEXT NOT NULL,
    "secretSalt" TEXT NOT NULL,
    "fenceToken" INTEGER NOT NULL DEFAULT 0,
    "sealed" BOOLEAN NOT NULL DEFAULT true,
    "ownerReplicaKey" TEXT,
    "absorbedIntoStoryId" TEXT,
    "updateSeq" INTEGER NOT NULL DEFAULT 0,
    "snapshotSeq" INTEGER NOT NULL DEFAULT 0,
    "nextViewEpoch" INTEGER NOT NULL DEFAULT 1,
    "lensVersion" INTEGER NOT NULL,
    "schemaFingerprint" TEXT NOT NULL,
    "lastFlushedAt" TIMESTAMP(3),
    "appliedWrites" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoryDoc_pkey" PRIMARY KEY ("storyId")
);

-- CreateTable
CREATE TABLE "StoryDocUpdate" (
    "storyId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "updateBase64" TEXT NOT NULL,
    "fenceToken" INTEGER NOT NULL,
    "memberIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "agentWriteIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoryDocUpdate_pkey" PRIMARY KEY ("storyId","seq")
);

-- CreateTable
CREATE TABLE "StoryDocSnapshot" (
    "storyId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "stateBase64" TEXT NOT NULL,
    "fenceToken" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoryDocSnapshot_pkey" PRIMARY KEY ("storyId")
);

-- CreateTable
CREATE TABLE "StoryView" (
    "id" TEXT NOT NULL,
    "storyId" TEXT NOT NULL,
    "signatureHash" TEXT NOT NULL,
    "gates" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "epoch" INTEGER NOT NULL,
    "stateBase64" TEXT,
    "base" JSONB,
    "coreSeq" INTEGER,
    "lensVersion" INTEGER NOT NULL,
    "fenceToken" INTEGER NOT NULL,
    "lastActiveAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoryView_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoryGate" (
    "storyId" TEXT NOT NULL,
    "gate" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoryGate_pkey" PRIMARY KEY ("storyId","gate")
);

-- CreateIndex
CREATE INDEX "Story_organizationId_phaseRank_lastActivityAt_id_idx" ON "Story"("organizationId", "phaseRank", "lastActivityAt", "id");

-- CreateIndex
CREATE INDEX "Story_organizationId_live_phaseRank_lastActivityAt_idx" ON "Story"("organizationId", "dismissedAt", "mergedIntoStoryId", "archivedAt", "phaseRank", "lastActivityAt", "id");

-- CreateIndex
CREATE INDEX "Story_organizationId_live_lastActivityAt_idx" ON "Story"("organizationId", "dismissedAt", "mergedIntoStoryId", "archivedAt", "lastActivityAt", "id");

-- CreateIndex
CREATE INDEX "Story_audienceTeamId_idx" ON "Story"("audienceTeamId");

-- CreateIndex
CREATE INDEX "Story_audienceAgentConversationId_idx" ON "Story"("audienceAgentConversationId");

-- CreateIndex
CREATE INDEX "Story_mergedIntoStoryId_idx" ON "Story"("mergedIntoStoryId");

-- CreateIndex
CREATE INDEX "Story_createdByMemberId_idx" ON "Story"("createdByMemberId");

-- CreateIndex
CREATE INDEX "StorySource_storyId_state_lastActivityAt_id_idx" ON "StorySource"("storyId", "state", "lastActivityAt", "id");

-- CreateIndex
CREATE INDEX "StorySource_storyId_state_kind_lastActivityAt_id_idx" ON "StorySource"("storyId", "state", "kind", "lastActivityAt", "id");

-- CreateIndex
CREATE INDEX "StorySource_storyId_momentKind_occurredAt_idx" ON "StorySource"("storyId", "momentKind", "occurredAt");

-- CreateIndex
CREATE INDEX "StorySource_postId_state_lastActivityAt_id_idx" ON "StorySource"("postId", "state", "lastActivityAt", "id");

-- CreateIndex
CREATE INDEX "StorySource_callId_idx" ON "StorySource"("callId");

-- CreateIndex
CREATE INDEX "StorySource_decisionId_idx" ON "StorySource"("decisionId");

-- CreateIndex
CREATE INDEX "StorySource_agentConversationId_idx" ON "StorySource"("agentConversationId");

-- CreateIndex
CREATE INDEX "StorySource_codingSessionId_idx" ON "StorySource"("codingSessionId");

-- CreateIndex
CREATE INDEX "StorySource_organizationId_kind_idx" ON "StorySource"("organizationId", "kind");

-- CreateIndex
CREATE INDEX "StorySource_gateTeamId_idx" ON "StorySource"("gateTeamId");

-- CreateIndex
CREATE INDEX "StorySource_gateAgentConversationId_idx" ON "StorySource"("gateAgentConversationId");

-- CreateIndex
CREATE UNIQUE INDEX "StorySource_storyId_sourceKey_key" ON "StorySource"("storyId", "sourceKey");

-- CreateIndex
CREATE INDEX "StoryPhaseChange_storyId_at_id_idx" ON "StoryPhaseChange"("storyId", "at", "id");

-- CreateIndex
CREATE INDEX "StoryRevision_storyId_at_id_idx" ON "StoryRevision"("storyId", "at", "id");

-- CreateIndex
CREATE INDEX "StoryRevision_gateTeamId_idx" ON "StoryRevision"("gateTeamId");

-- CreateIndex
CREATE INDEX "StoryRevision_gateAgentConversationId_idx" ON "StoryRevision"("gateAgentConversationId");

-- CreateIndex
CREATE INDEX "StoryReaction_memberId_idx" ON "StoryReaction"("memberId");

-- CreateIndex
CREATE INDEX "StoryReaction_storyId_createdAt_id_idx" ON "StoryReaction"("storyId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "StoryReaction_gateTeamId_idx" ON "StoryReaction"("gateTeamId");

-- CreateIndex
CREATE INDEX "StoryReaction_gateAgentConversationId_idx" ON "StoryReaction"("gateAgentConversationId");

-- CreateIndex
CREATE UNIQUE INDEX "StoryReaction_storyId_memberId_emoji_anchorKey_key" ON "StoryReaction"("storyId", "memberId", "emoji", "anchorKey");

-- CreateIndex
CREATE INDEX "StoryAgentRun_storyId_memberId_createdAt_id_idx" ON "StoryAgentRun"("storyId", "memberId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "StoryAgentRun_memberId_idx" ON "StoryAgentRun"("memberId");

-- CreateIndex
CREATE INDEX "StoryAgentRun_gateTeamId_idx" ON "StoryAgentRun"("gateTeamId");

-- CreateIndex
CREATE INDEX "StoryAgentRun_gateAgentConversationId_idx" ON "StoryAgentRun"("gateAgentConversationId");

-- CreateIndex
CREATE INDEX "StoryGuidance_storyId_status_createdAt_id_idx" ON "StoryGuidance"("storyId", "status", "createdAt", "id");

-- CreateIndex
CREATE INDEX "StoryGuidance_gateTeamId_idx" ON "StoryGuidance"("gateTeamId");

-- CreateIndex
CREATE INDEX "StoryGuidance_gateAgentConversationId_idx" ON "StoryGuidance"("gateAgentConversationId");

-- CreateIndex
CREATE INDEX "MemberStoryBrief_memberId_createdAt_idx" ON "MemberStoryBrief"("memberId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "MemberStoryBrief_memberId_organizationId_windowEndedAt_id_idx" ON "MemberStoryBrief"("memberId", "organizationId", "windowEndedAt" DESC, "id");

-- CreateIndex
CREATE INDEX "MemberStoryBrief_organizationId_signatureKey_windowEndedAt_idx" ON "MemberStoryBrief"("organizationId", "signatureKey", "windowEndedAt");

-- CreateIndex
CREATE UNIQUE INDEX "MemberStoryBrief_memberId_windowEndedAt_key" ON "MemberStoryBrief"("memberId", "windowEndedAt");

-- CreateIndex
CREATE INDEX "MemberStoryRead_storyId_idx" ON "MemberStoryRead"("storyId");

-- CreateIndex
CREATE INDEX "StoryActivityDay_gateTeamId_idx" ON "StoryActivityDay"("gateTeamId");

-- CreateIndex
CREATE INDEX "StoryActivityDay_gateAgentConversationId_idx" ON "StoryActivityDay"("gateAgentConversationId");

-- CreateIndex
CREATE UNIQUE INDEX "StoryActivityDay_storyId_day_gateKey_key" ON "StoryActivityDay"("storyId", "day", "gateKey");

-- CreateIndex
CREATE INDEX "StoryActivityDay_storyId_day_id_idx" ON "StoryActivityDay"("storyId", "day", "id");

-- CreateIndex
CREATE INDEX "StoryMemoryFact_memoryId_idx" ON "StoryMemoryFact"("memoryId");

-- CreateIndex
CREATE INDEX "StoryMemoryFact_gateTeamId_idx" ON "StoryMemoryFact"("gateTeamId");

-- CreateIndex
CREATE INDEX "StoryMemoryFact_gateAgentConversationId_idx" ON "StoryMemoryFact"("gateAgentConversationId");

-- CreateIndex
CREATE UNIQUE INDEX "StoryMemoryFact_storyId_memoryId_key" ON "StoryMemoryFact"("storyId", "memoryId");

-- CreateIndex
CREATE INDEX "StoryMemoryFact_storyId_createdAt_id_idx" ON "StoryMemoryFact"("storyId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "StorySteer_storyId_createdAt_idx" ON "StorySteer"("storyId", "createdAt");

-- CreateIndex
CREATE INDEX "StorySteer_storyId_distilledAt_idx" ON "StorySteer"("storyId", "distilledAt");

-- CreateIndex
CREATE INDEX "StoryRevisionOp_storyId_blockId_idx" ON "StoryRevisionOp"("storyId", "blockId");

-- CreateIndex
CREATE INDEX "StoryRevisionOp_revisionId_idx" ON "StoryRevisionOp"("revisionId");

-- CreateIndex
CREATE INDEX "StoryUnit_organizationId_roomKey_lastActivityAt_idx" ON "StoryUnit"("organizationId", "roomKey", "lastActivityAt");

-- CreateIndex
CREATE UNIQUE INDEX "StoryUnit_organizationId_sourceKey_key" ON "StoryUnit"("organizationId", "sourceKey");

-- CreateIndex
CREATE INDEX "StoryCorrection_storyId_createdAt_idx" ON "StoryCorrection"("storyId", "createdAt");

-- CreateIndex
CREATE INDEX "StoryTaskLog_organizationId_task_createdAt_idx" ON "StoryTaskLog"("organizationId", "task", "createdAt");

-- CreateIndex
CREATE INDEX "StoryView_storyId_lastActiveAt_idx" ON "StoryView"("storyId", "lastActiveAt");

-- CreateIndex
CREATE UNIQUE INDEX "StoryView_storyId_signatureHash_key" ON "StoryView"("storyId", "signatureHash");

-- CreateIndex
CREATE UNIQUE INDEX "StoryView_storyId_epoch_key" ON "StoryView"("storyId", "epoch");

-- CreateIndex
CREATE INDEX "AgentMemoryProvenance_storyId_idx" ON "AgentMemoryProvenance"("storyId");

-- CreateIndex
CREATE UNIQUE INDEX "PublicLink_storyId_key" ON "PublicLink"("storyId");

-- AddForeignKey
ALTER TABLE "AgentMemoryProvenance" ADD CONSTRAINT "AgentMemoryProvenance_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "Story"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PublicLink" ADD CONSTRAINT "PublicLink_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "Story"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Story" ADD CONSTRAINT "Story_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Story" ADD CONSTRAINT "Story_audienceTeamId_fkey" FOREIGN KEY ("audienceTeamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Story" ADD CONSTRAINT "Story_audienceAgentConversationId_fkey" FOREIGN KEY ("audienceAgentConversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Story" ADD CONSTRAINT "Story_createdByMemberId_fkey" FOREIGN KEY ("createdByMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Story" ADD CONSTRAINT "Story_mergedIntoStoryId_fkey" FOREIGN KEY ("mergedIntoStoryId") REFERENCES "Story"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoryState" ADD CONSTRAINT "StoryState_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "Story"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StorySource" ADD CONSTRAINT "StorySource_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "Story"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StorySource" ADD CONSTRAINT "StorySource_postId_fkey" FOREIGN KEY ("postId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StorySource" ADD CONSTRAINT "StorySource_callId_fkey" FOREIGN KEY ("callId") REFERENCES "Call"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StorySource" ADD CONSTRAINT "StorySource_decisionId_fkey" FOREIGN KEY ("decisionId") REFERENCES "TeamMessageBoardPostDecision"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StorySource" ADD CONSTRAINT "StorySource_agentConversationId_fkey" FOREIGN KEY ("agentConversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StorySource" ADD CONSTRAINT "StorySource_codingSessionId_fkey" FOREIGN KEY ("codingSessionId") REFERENCES "AgentCodingSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StorySource" ADD CONSTRAINT "StorySource_gateTeamId_fkey" FOREIGN KEY ("gateTeamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StorySource" ADD CONSTRAINT "StorySource_gateAgentConversationId_fkey" FOREIGN KEY ("gateAgentConversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoryPhaseChange" ADD CONSTRAINT "StoryPhaseChange_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "Story"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoryRevision" ADD CONSTRAINT "StoryRevision_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "Story"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoryRevision" ADD CONSTRAINT "StoryRevision_gateTeamId_fkey" FOREIGN KEY ("gateTeamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoryRevision" ADD CONSTRAINT "StoryRevision_gateAgentConversationId_fkey" FOREIGN KEY ("gateAgentConversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoryReaction" ADD CONSTRAINT "StoryReaction_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "Story"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoryReaction" ADD CONSTRAINT "StoryReaction_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoryReaction" ADD CONSTRAINT "StoryReaction_gateTeamId_fkey" FOREIGN KEY ("gateTeamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoryReaction" ADD CONSTRAINT "StoryReaction_gateAgentConversationId_fkey" FOREIGN KEY ("gateAgentConversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoryAgentRun" ADD CONSTRAINT "StoryAgentRun_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "Story"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoryAgentRun" ADD CONSTRAINT "StoryAgentRun_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoryAgentRun" ADD CONSTRAINT "StoryAgentRun_gateTeamId_fkey" FOREIGN KEY ("gateTeamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoryAgentRun" ADD CONSTRAINT "StoryAgentRun_gateAgentConversationId_fkey" FOREIGN KEY ("gateAgentConversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoryGuidance" ADD CONSTRAINT "StoryGuidance_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "Story"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoryGuidance" ADD CONSTRAINT "StoryGuidance_gateTeamId_fkey" FOREIGN KEY ("gateTeamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoryGuidance" ADD CONSTRAINT "StoryGuidance_gateAgentConversationId_fkey" FOREIGN KEY ("gateAgentConversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberStoryBrief" ADD CONSTRAINT "MemberStoryBrief_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberStoryRead" ADD CONSTRAINT "MemberStoryRead_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberStoryRead" ADD CONSTRAINT "MemberStoryRead_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "Story"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoryActivityDay" ADD CONSTRAINT "StoryActivityDay_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "Story"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoryActivityDay" ADD CONSTRAINT "StoryActivityDay_gateTeamId_fkey" FOREIGN KEY ("gateTeamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoryActivityDay" ADD CONSTRAINT "StoryActivityDay_gateAgentConversationId_fkey" FOREIGN KEY ("gateAgentConversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoryMemoryFact" ADD CONSTRAINT "StoryMemoryFact_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "Story"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoryMemoryFact" ADD CONSTRAINT "StoryMemoryFact_memoryId_fkey" FOREIGN KEY ("memoryId") REFERENCES "AgentMemory"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoryMemoryFact" ADD CONSTRAINT "StoryMemoryFact_gateTeamId_fkey" FOREIGN KEY ("gateTeamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoryMemoryFact" ADD CONSTRAINT "StoryMemoryFact_gateAgentConversationId_fkey" FOREIGN KEY ("gateAgentConversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StorySteer" ADD CONSTRAINT "StorySteer_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "Story"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoryRevisionOp" ADD CONSTRAINT "StoryRevisionOp_revisionId_fkey" FOREIGN KEY ("revisionId") REFERENCES "StoryRevision"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoryThemeProfile" ADD CONSTRAINT "StoryThemeProfile_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "Story"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoryCorrection" ADD CONSTRAINT "StoryCorrection_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "Story"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoryBlockOrigin" ADD CONSTRAINT "StoryBlockOrigin_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "Story"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoryDoc" ADD CONSTRAINT "StoryDoc_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "Story"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoryDocUpdate" ADD CONSTRAINT "StoryDocUpdate_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "StoryDoc"("storyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoryDocSnapshot" ADD CONSTRAINT "StoryDocSnapshot_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "StoryDoc"("storyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoryView" ADD CONSTRAINT "StoryView_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "StoryDoc"("storyId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoryGate" ADD CONSTRAINT "StoryGate_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "StoryDoc"("storyId") ON DELETE CASCADE ON UPDATE CASCADE;

