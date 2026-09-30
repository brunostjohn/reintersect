-- CreateEnum
CREATE TYPE "CallStatus" AS ENUM ('scheduled', 'live', 'ended', 'cancelled');

-- CreateEnum
CREATE TYPE "CallEndReason" AS ENUM ('roomFinished', 'endedByMember', 'maxDuration', 'neverJoined');

-- CreateEnum
CREATE TYPE "CallParticipantKind" AS ENUM ('member', 'guest', 'agent');

-- CreateEnum
CREATE TYPE "CallProcessingStatus" AS ENUM ('pending', 'transcribing', 'summarizing', 'ready', 'skipped', 'failed');

-- AlterEnum
ALTER TYPE "AgentMemorySourceKind" ADD VALUE 'call';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "TeamMessageBoardPostEventKind" ADD VALUE 'callStarted';
ALTER TYPE "TeamMessageBoardPostEventKind" ADD VALUE 'callEnded';

-- AlterTable
ALTER TABLE "AgentMemoryProvenance" ADD COLUMN     "callId" TEXT;

-- AlterTable
ALTER TABLE "TeamMessageBoardPost" ADD COLUMN     "liveCallId" TEXT;

-- AlterTable
ALTER TABLE "TeamMessageBoardPostEvent" ADD COLUMN     "callId" TEXT;

-- CreateTable
CREATE TABLE "Call" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "status" "CallStatus" NOT NULL DEFAULT 'scheduled',
    "scheduledFor" TIMESTAMP(3),
    "durationMinutes" INTEGER,
    "timeZone" TEXT,
    "note" TEXT,
    "shareToken" TEXT NOT NULL,
    "roomName" TEXT NOT NULL,
    "roomSid" TEXT,
    "startedAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "endedById" TEXT,
    "endReason" "CallEndReason",
    "durationSeconds" INTEGER,
    "lastMemberLeftAt" TIMESTAMP(3),
    "presentCount" INTEGER NOT NULL DEFAULT 0,
    "presentMemberCount" INTEGER NOT NULL DEFAULT 0,
    "timelineOriginMs" BIGINT,
    "transcriptVersion" INTEGER NOT NULL DEFAULT 0,
    "processingStatus" "CallProcessingStatus" NOT NULL DEFAULT 'pending',
    "processingFailure" TEXT,
    "degraded" BOOLEAN NOT NULL DEFAULT false,
    "degradedGapMinutes" INTEGER,
    "summary" JSONB,
    "summaryPromptVersion" TEXT,
    "summaryTranscriptVersion" INTEGER,
    "summaryModel" TEXT,
    "summaryAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Call_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CallParticipant" (
    "id" TEXT NOT NULL,
    "callId" TEXT NOT NULL,
    "kind" "CallParticipantKind" NOT NULL,
    "identity" TEXT NOT NULL,
    "memberId" TEXT,
    "guestName" TEXT,
    "guestEmail" TEXT,
    "inviteId" TEXT,
    "invitedAt" TIMESTAMP(3),
    "present" BOOLEAN NOT NULL DEFAULT false,
    "firstJoinedAt" TIMESTAMP(3),
    "lastJoinedAt" TIMESTAMP(3),
    "lastLeftAt" TIMESTAMP(3),
    "joinCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CallParticipant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CallParticipantSession" (
    "id" TEXT NOT NULL,
    "callId" TEXT NOT NULL,
    "participantId" TEXT NOT NULL,
    "participantSid" TEXT NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL,
    "leftAt" TIMESTAMP(3),
    "leftReason" TEXT,

    CONSTRAINT "CallParticipantSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CallGuestCredential" (
    "participantId" TEXT NOT NULL,
    "secretHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CallGuestCredential_pkey" PRIMARY KEY ("participantId")
);

-- CreateTable
CREATE TABLE "CallInvite" (
    "id" TEXT NOT NULL,
    "callId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "invitedById" TEXT NOT NULL,
    "tokenHash" TEXT,
    "sentAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "participantId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CallInvite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CallChatMessage" (
    "id" TEXT NOT NULL,
    "callId" TEXT NOT NULL,
    "participantId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CallChatMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CallListenSession" (
    "id" TEXT NOT NULL,
    "callId" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),
    "endReason" TEXT,
    "pausedMs" INTEGER NOT NULL DEFAULT 0,
    "segmentCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CallListenSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CallTranscriptSegment" (
    "id" TEXT NOT NULL,
    "callId" TEXT NOT NULL,
    "transcriptVersion" INTEGER NOT NULL,
    "seq" INTEGER NOT NULL,
    "participantId" TEXT NOT NULL,
    "listenSessionId" TEXT NOT NULL,
    "trackSid" TEXT NOT NULL,
    "startMs" INTEGER NOT NULL,
    "endMs" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "confidence" DOUBLE PRECISION,
    "wordCount" INTEGER NOT NULL,

    CONSTRAINT "CallTranscriptSegment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Call_shareToken_key" ON "Call"("shareToken");

-- CreateIndex
CREATE UNIQUE INDEX "Call_roomName_key" ON "Call"("roomName");

-- CreateIndex
CREATE INDEX "Call_postId_createdAt_idx" ON "Call"("postId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Call_teamId_status_idx" ON "Call"("teamId", "status");

-- CreateIndex
CREATE INDEX "Call_organizationId_status_scheduledFor_idx" ON "Call"("organizationId", "status", "scheduledFor");

-- CreateIndex
CREATE INDEX "Call_createdById_idx" ON "Call"("createdById");

-- CreateIndex
CREATE INDEX "CallParticipant_callId_present_idx" ON "CallParticipant"("callId", "present");

-- CreateIndex
CREATE INDEX "CallParticipant_memberId_idx" ON "CallParticipant"("memberId");

-- CreateIndex
CREATE INDEX "CallParticipant_inviteId_idx" ON "CallParticipant"("inviteId");

-- CreateIndex
CREATE UNIQUE INDEX "CallParticipant_callId_identity_key" ON "CallParticipant"("callId", "identity");

-- CreateIndex
CREATE UNIQUE INDEX "CallParticipantSession_participantSid_key" ON "CallParticipantSession"("participantSid");

-- CreateIndex
CREATE INDEX "CallParticipantSession_callId_leftAt_idx" ON "CallParticipantSession"("callId", "leftAt");

-- CreateIndex
CREATE INDEX "CallParticipantSession_participantId_idx" ON "CallParticipantSession"("participantId");

-- CreateIndex
CREATE UNIQUE INDEX "CallInvite_tokenHash_key" ON "CallInvite"("tokenHash");

-- CreateIndex
CREATE INDEX "CallInvite_invitedById_idx" ON "CallInvite"("invitedById");

-- CreateIndex
CREATE UNIQUE INDEX "CallInvite_callId_email_key" ON "CallInvite"("callId", "email");

-- CreateIndex
CREATE INDEX "CallChatMessage_callId_createdAt_idx" ON "CallChatMessage"("callId", "createdAt");

-- CreateIndex
CREATE INDEX "CallChatMessage_participantId_idx" ON "CallChatMessage"("participantId");

-- CreateIndex
CREATE INDEX "CallTranscriptSegment_callId_transcriptVersion_startMs_idx" ON "CallTranscriptSegment"("callId", "transcriptVersion", "startMs");

-- CreateIndex
CREATE INDEX "CallTranscriptSegment_participantId_idx" ON "CallTranscriptSegment"("participantId");

-- CreateIndex
CREATE UNIQUE INDEX "CallTranscriptSegment_callId_transcriptVersion_seq_key" ON "CallTranscriptSegment"("callId", "transcriptVersion", "seq");

-- CreateIndex
CREATE INDEX "AgentMemoryProvenance_callId_idx" ON "AgentMemoryProvenance"("callId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamMessageBoardPost_liveCallId_key" ON "TeamMessageBoardPost"("liveCallId");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostEvent_callId_idx" ON "TeamMessageBoardPostEvent"("callId");

-- AddForeignKey
ALTER TABLE "AgentMemoryProvenance" ADD CONSTRAINT "AgentMemoryProvenance_callId_fkey" FOREIGN KEY ("callId") REFERENCES "Call"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Call" ADD CONSTRAINT "Call_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Call" ADD CONSTRAINT "Call_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Call" ADD CONSTRAINT "Call_postId_fkey" FOREIGN KEY ("postId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Call" ADD CONSTRAINT "Call_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Call" ADD CONSTRAINT "Call_endedById_fkey" FOREIGN KEY ("endedById") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallParticipant" ADD CONSTRAINT "CallParticipant_callId_fkey" FOREIGN KEY ("callId") REFERENCES "Call"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallParticipant" ADD CONSTRAINT "CallParticipant_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallParticipant" ADD CONSTRAINT "CallParticipant_inviteId_fkey" FOREIGN KEY ("inviteId") REFERENCES "CallInvite"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallParticipantSession" ADD CONSTRAINT "CallParticipantSession_callId_fkey" FOREIGN KEY ("callId") REFERENCES "Call"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallParticipantSession" ADD CONSTRAINT "CallParticipantSession_participantId_fkey" FOREIGN KEY ("participantId") REFERENCES "CallParticipant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallGuestCredential" ADD CONSTRAINT "CallGuestCredential_participantId_fkey" FOREIGN KEY ("participantId") REFERENCES "CallParticipant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallInvite" ADD CONSTRAINT "CallInvite_callId_fkey" FOREIGN KEY ("callId") REFERENCES "Call"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallInvite" ADD CONSTRAINT "CallInvite_invitedById_fkey" FOREIGN KEY ("invitedById") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallChatMessage" ADD CONSTRAINT "CallChatMessage_callId_fkey" FOREIGN KEY ("callId") REFERENCES "Call"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallChatMessage" ADD CONSTRAINT "CallChatMessage_participantId_fkey" FOREIGN KEY ("participantId") REFERENCES "CallParticipant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallTranscriptSegment" ADD CONSTRAINT "CallTranscriptSegment_callId_fkey" FOREIGN KEY ("callId") REFERENCES "Call"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallTranscriptSegment" ADD CONSTRAINT "CallTranscriptSegment_participantId_fkey" FOREIGN KEY ("participantId") REFERENCES "CallParticipant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPost" ADD CONSTRAINT "TeamMessageBoardPost_liveCallId_fkey" FOREIGN KEY ("liveCallId") REFERENCES "Call"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostEvent" ADD CONSTRAINT "TeamMessageBoardPostEvent_callId_fkey" FOREIGN KEY ("callId") REFERENCES "Call"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "Call" ADD COLUMN "processingAttempt" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "CallChatReaction" (
    "id" TEXT NOT NULL,
    "callId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "participantId" TEXT NOT NULL,
    "emoji" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CallChatReaction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CallChatReaction_callId_idx" ON "CallChatReaction"("callId");

-- CreateIndex
CREATE INDEX "CallChatReaction_messageId_idx" ON "CallChatReaction"("messageId");

-- CreateIndex
CREATE INDEX "CallChatReaction_participantId_idx" ON "CallChatReaction"("participantId");

-- CreateIndex
CREATE UNIQUE INDEX "CallChatReaction_messageId_participantId_emoji_key" ON "CallChatReaction"("messageId", "participantId", "emoji");

-- AddForeignKey
ALTER TABLE "CallChatReaction" ADD CONSTRAINT "CallChatReaction_callId_fkey" FOREIGN KEY ("callId") REFERENCES "Call"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallChatReaction" ADD CONSTRAINT "CallChatReaction_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "CallChatMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallChatReaction" ADD CONSTRAINT "CallChatReaction_participantId_fkey" FOREIGN KEY ("participantId") REFERENCES "CallParticipant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateEnum
CREATE TYPE "CallRsvp" AS ENUM ('going', 'maybe', 'declined');

-- CreateEnum
CREATE TYPE "CallRsvpSource" AS ENUM ('app', 'email', 'calendar');

-- AlterTable
ALTER TABLE "Call" ADD COLUMN "title" TEXT;

-- AlterTable
ALTER TABLE "CallParticipant" ADD COLUMN "rsvp" "CallRsvp",
ADD COLUMN "rsvpAt" TIMESTAMP(3),
ADD COLUMN "rsvpSource" "CallRsvpSource";

-- AlterTable
ALTER TABLE "CallInvite" ADD COLUMN "rsvp" "CallRsvp",
ADD COLUMN "rsvpAt" TIMESTAMP(3),
ADD COLUMN "rsvpSource" "CallRsvpSource",
ADD COLUMN "recapTokenHash" TEXT,
ADD COLUMN "recapSentAt" TIMESTAMP(3),
ADD COLUMN "recapExpiresAt" TIMESTAMP(3),
ADD COLUMN "recapOpenedAt" TIMESTAMP(3);

-- CreateIndex
CREATE UNIQUE INDEX "CallInvite_recapTokenHash_key" ON "CallInvite"("recapTokenHash");

-- AlterTable
ALTER TABLE "Call" ADD COLUMN "recapShareToken" TEXT,
ADD COLUMN "recapSharedAt" TIMESTAMP(3),
ADD COLUMN "recapSharedById" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Call_recapShareToken_key" ON "Call"("recapShareToken");

-- AlterTable
ALTER TABLE "AgentMemoryProvenance" ADD COLUMN "callTranscriptVersion" INTEGER,
ADD COLUMN "callSegmentSeq" INTEGER,
ADD COLUMN "callSegmentStartMs" INTEGER;

-- CreateIndex
CREATE INDEX "AgentMemoryProvenance_callId_callTranscriptVersion_idx" ON "AgentMemoryProvenance"("callId", "callTranscriptVersion");

-- CreateIndex
CREATE UNIQUE INDEX "CallListenSession_runId_key" ON "CallListenSession"("runId");

-- CreateIndex
CREATE INDEX "CallListenSession_callId_startedAt_idx" ON "CallListenSession"("callId", "startedAt");

-- CreateIndex
CREATE INDEX "CallTranscriptSegment_listenSessionId_idx" ON "CallTranscriptSegment"("listenSessionId");

-- AddForeignKey
ALTER TABLE "CallListenSession" ADD CONSTRAINT "CallListenSession_callId_fkey" FOREIGN KEY ("callId") REFERENCES "Call"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallTranscriptSegment" ADD CONSTRAINT "CallTranscriptSegment_listenSessionId_fkey" FOREIGN KEY ("listenSessionId") REFERENCES "CallListenSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "AgentMemory" ADD COLUMN "keptAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "AgentMemory_organizationId_keptAt_idx" ON "AgentMemory"("organizationId", "keptAt");
