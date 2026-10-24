SET LOCAL lock_timeout = '5s';
-- CreateEnum
CREATE TYPE "CircleAgentNoteAudience" AS ENUM ('workspace', 'circle');

-- CreateEnum
CREATE TYPE "CircleAgentNoteKind" AS ENUM ('watching', 'hunch', 'followUp', 'fact', 'instruction', 'preference');

-- CreateEnum
CREATE TYPE "CircleAgentNoteStatus" AS ENUM ('active', 'done');

-- CreateEnum
CREATE TYPE "CircleAgentNoteAuthorKind" AS ENUM ('agent', 'member');

-- CreateEnum
CREATE TYPE "CircleAgentScheduleStatus" AS ENUM ('active', 'paused');

-- CreateEnum
CREATE TYPE "CircleAgentSchedulePauseReason" AS ENUM ('circleShared');

-- CreateEnum
CREATE TYPE "CircleAgentWatchVerdict" AS ENUM ('match', 'noMatch', 'unavailable');

-- CreateEnum
CREATE TYPE "ProactiveReadSource" AS ENUM ('composio', 'mcp', 'integration');

-- CreateTable
CREATE TABLE "CircleAgentNote" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "audience" "CircleAgentNoteAudience" NOT NULL,
    "teamId" TEXT,
    "kind" "CircleAgentNoteKind" NOT NULL,
    "text" TEXT NOT NULL,
    "status" "CircleAgentNoteStatus" NOT NULL DEFAULT 'active',
    "doneAt" TIMESTAMP(3),
    "anchorPostId" TEXT,
    "anchorTeamId" TEXT,
    "anchorMemberId" TEXT,
    "expiresAt" TIMESTAMP(3),
    "sourceTurnId" TEXT,
    "sourcePostId" TEXT,
    "requestedByMemberId" TEXT,
    "authorKind" "CircleAgentNoteAuthorKind" NOT NULL,
    "authorMemberId" TEXT,
    "editedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CircleAgentNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CircleAgentRoutine" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "instruction" TEXT NOT NULL,
    "weekdays" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "monthDay" INTEGER,
    "minuteOfDay" INTEGER NOT NULL,
    "timeZone" TEXT NOT NULL,
    "status" "CircleAgentScheduleStatus" NOT NULL DEFAULT 'active',
    "pausedReason" "CircleAgentSchedulePauseReason",
    "nextRunAt" TIMESTAMP(3),
    "lastRunAt" TIMESTAMP(3),
    "lastPostedAt" TIMESTAMP(3),
    "runCount" INTEGER NOT NULL DEFAULT 0,
    "createdByMemberId" TEXT,
    "sourceTurnId" TEXT,
    "sourcePostId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CircleAgentRoutine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CircleAgentWatch" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "terms" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "CircleAgentScheduleStatus" NOT NULL DEFAULT 'active',
    "pausedReason" "CircleAgentSchedulePauseReason",
    "lastHitAt" TIMESTAMP(3),
    "hitCount" INTEGER NOT NULL DEFAULT 0,
    "createdByMemberId" TEXT,
    "sourceTurnId" TEXT,
    "sourcePostId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CircleAgentWatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CircleAgentWatchHit" (
    "id" TEXT NOT NULL,
    "watchId" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "messageIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "searchScore" DOUBLE PRECISION NOT NULL,
    "verdict" "CircleAgentWatchVerdict" NOT NULL,
    "jevScore" DOUBLE PRECISION,
    "questionsVersion" TEXT NOT NULL,
    "firedAt" TIMESTAMP(3),
    "turnSourceKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CircleAgentWatchHit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CircleAgentWatchSweep" (
    "organizationId" TEXT NOT NULL,
    "checkedThroughAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CircleAgentWatchSweep_pkey" PRIMARY KEY ("organizationId")
);

-- CreateTable
CREATE TABLE "MemberProactiveReadGrant" (
    "memberId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "source" "ProactiveReadSource" NOT NULL,
    "key" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MemberProactiveReadGrant_pkey" PRIMARY KEY ("memberId","source","key")
);

-- CreateIndex
CREATE INDEX "CircleAgentNote_teamId_status_createdAt_id_idx" ON "CircleAgentNote"("teamId", "status", "createdAt", "id");

-- CreateIndex
CREATE INDEX "CircleAgentNote_organizationId_audience_status_createdAt_id_idx" ON "CircleAgentNote"("organizationId", "audience", "status", "createdAt", "id");

-- CreateIndex
CREATE INDEX "CircleAgentNote_anchorTeamId_status_idx" ON "CircleAgentNote"("anchorTeamId", "status");

-- CreateIndex
CREATE INDEX "CircleAgentNote_status_expiresAt_idx" ON "CircleAgentNote"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "CircleAgentNote_status_doneAt_idx" ON "CircleAgentNote"("status", "doneAt");

-- CreateIndex
CREATE INDEX "CircleAgentNote_anchorPostId_idx" ON "CircleAgentNote"("anchorPostId");

-- CreateIndex
CREATE INDEX "CircleAgentNote_anchorMemberId_idx" ON "CircleAgentNote"("anchorMemberId");

-- CreateIndex
CREATE INDEX "CircleAgentNote_sourceTurnId_idx" ON "CircleAgentNote"("sourceTurnId");

-- CreateIndex
CREATE INDEX "CircleAgentNote_sourcePostId_idx" ON "CircleAgentNote"("sourcePostId");

-- CreateIndex
CREATE INDEX "CircleAgentNote_requestedByMemberId_idx" ON "CircleAgentNote"("requestedByMemberId");

-- CreateIndex
CREATE INDEX "CircleAgentNote_authorMemberId_idx" ON "CircleAgentNote"("authorMemberId");

-- CreateIndex
CREATE INDEX "CircleAgentRoutine_status_nextRunAt_idx" ON "CircleAgentRoutine"("status", "nextRunAt");

-- CreateIndex
CREATE INDEX "CircleAgentRoutine_teamId_createdAt_id_idx" ON "CircleAgentRoutine"("teamId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "CircleAgentRoutine_organizationId_createdAt_id_idx" ON "CircleAgentRoutine"("organizationId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "CircleAgentRoutine_createdByMemberId_idx" ON "CircleAgentRoutine"("createdByMemberId");

-- CreateIndex
CREATE INDEX "CircleAgentRoutine_sourceTurnId_idx" ON "CircleAgentRoutine"("sourceTurnId");

-- CreateIndex
CREATE INDEX "CircleAgentRoutine_sourcePostId_idx" ON "CircleAgentRoutine"("sourcePostId");

-- CreateIndex
CREATE INDEX "CircleAgentWatch_organizationId_status_idx" ON "CircleAgentWatch"("organizationId", "status");

-- CreateIndex
CREATE INDEX "CircleAgentWatch_teamId_createdAt_id_idx" ON "CircleAgentWatch"("teamId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "CircleAgentWatch_organizationId_createdAt_id_idx" ON "CircleAgentWatch"("organizationId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "CircleAgentWatch_createdByMemberId_idx" ON "CircleAgentWatch"("createdByMemberId");

-- CreateIndex
CREATE INDEX "CircleAgentWatch_sourceTurnId_idx" ON "CircleAgentWatch"("sourceTurnId");

-- CreateIndex
CREATE INDEX "CircleAgentWatch_sourcePostId_idx" ON "CircleAgentWatch"("sourcePostId");

-- CreateIndex
CREATE INDEX "CircleAgentWatchHit_watchId_createdAt_idx" ON "CircleAgentWatchHit"("watchId", "createdAt");

-- CreateIndex
CREATE INDEX "CircleAgentWatchHit_postId_idx" ON "CircleAgentWatchHit"("postId");

-- CreateIndex
CREATE UNIQUE INDEX "CircleAgentWatchHit_watchId_postId_key" ON "CircleAgentWatchHit"("watchId", "postId");

-- CreateIndex
CREATE INDEX "MemberProactiveReadGrant_organizationId_idx" ON "MemberProactiveReadGrant"("organizationId");

-- AddForeignKey
ALTER TABLE "CircleAgentNote" ADD CONSTRAINT "CircleAgentNote_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CircleAgentNote" ADD CONSTRAINT "CircleAgentNote_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CircleAgentNote" ADD CONSTRAINT "CircleAgentNote_anchorPostId_fkey" FOREIGN KEY ("anchorPostId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CircleAgentNote" ADD CONSTRAINT "CircleAgentNote_anchorTeamId_fkey" FOREIGN KEY ("anchorTeamId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CircleAgentNote" ADD CONSTRAINT "CircleAgentNote_anchorMemberId_fkey" FOREIGN KEY ("anchorMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CircleAgentNote" ADD CONSTRAINT "CircleAgentNote_sourceTurnId_fkey" FOREIGN KEY ("sourceTurnId") REFERENCES "CircleAgentTurn"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CircleAgentNote" ADD CONSTRAINT "CircleAgentNote_sourcePostId_fkey" FOREIGN KEY ("sourcePostId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CircleAgentNote" ADD CONSTRAINT "CircleAgentNote_requestedByMemberId_fkey" FOREIGN KEY ("requestedByMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CircleAgentNote" ADD CONSTRAINT "CircleAgentNote_authorMemberId_fkey" FOREIGN KEY ("authorMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CircleAgentRoutine" ADD CONSTRAINT "CircleAgentRoutine_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CircleAgentRoutine" ADD CONSTRAINT "CircleAgentRoutine_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CircleAgentRoutine" ADD CONSTRAINT "CircleAgentRoutine_createdByMemberId_fkey" FOREIGN KEY ("createdByMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CircleAgentRoutine" ADD CONSTRAINT "CircleAgentRoutine_sourceTurnId_fkey" FOREIGN KEY ("sourceTurnId") REFERENCES "CircleAgentTurn"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CircleAgentRoutine" ADD CONSTRAINT "CircleAgentRoutine_sourcePostId_fkey" FOREIGN KEY ("sourcePostId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CircleAgentWatch" ADD CONSTRAINT "CircleAgentWatch_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CircleAgentWatch" ADD CONSTRAINT "CircleAgentWatch_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CircleAgentWatch" ADD CONSTRAINT "CircleAgentWatch_createdByMemberId_fkey" FOREIGN KEY ("createdByMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CircleAgentWatch" ADD CONSTRAINT "CircleAgentWatch_sourceTurnId_fkey" FOREIGN KEY ("sourceTurnId") REFERENCES "CircleAgentTurn"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CircleAgentWatch" ADD CONSTRAINT "CircleAgentWatch_sourcePostId_fkey" FOREIGN KEY ("sourcePostId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CircleAgentWatchHit" ADD CONSTRAINT "CircleAgentWatchHit_watchId_fkey" FOREIGN KEY ("watchId") REFERENCES "CircleAgentWatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CircleAgentWatchHit" ADD CONSTRAINT "CircleAgentWatchHit_postId_fkey" FOREIGN KEY ("postId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CircleAgentWatchSweep" ADD CONSTRAINT "CircleAgentWatchSweep_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberProactiveReadGrant" ADD CONSTRAINT "MemberProactiveReadGrant_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberProactiveReadGrant" ADD CONSTRAINT "MemberProactiveReadGrant_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
