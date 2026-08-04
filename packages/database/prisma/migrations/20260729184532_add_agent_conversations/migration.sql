-- CreateEnum
CREATE TYPE "ReasoningEffort" AS ENUM ('low', 'medium', 'high', 'max', 'xhigh');

-- CreateEnum
CREATE TYPE "ConversationType" AS ENUM ('reintersect', 'claudeCode', 'codex');

-- CreateEnum
CREATE TYPE "ArtifactType" AS ENUM ('link');

-- AlterTable
ALTER TABLE "MemberFavourite" ADD COLUMN     "memberAgentConversationId" TEXT;

-- CreateTable
CREATE TABLE "MemberAgentConversation" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "parentId" TEXT,
    "conversationType" "ConversationType",
    "title" TEXT,
    "modelProvider" "ModelProvider",
    "modelId" TEXT,
    "harnessState" JSONB,
    "reasoningEffort" "ReasoningEffort",
    "contextWindow" INTEGER,
    "ongoingStreamId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "initiatedFromPostId" TEXT,

    CONSTRAINT "MemberAgentConversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberAgentConversationSummary" (
    "id" TEXT NOT NULL,
    "memberAgentConversationId" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "MemberAgentConversationSummary_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberAgentConversationSystemCoreMemory" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "summary" TEXT NOT NULL DEFAULT '',
    "revision" INTEGER NOT NULL DEFAULT 0,
    "summarizedRevision" INTEGER NOT NULL DEFAULT -1,
    "summaryInputHash" TEXT,
    "refreshRevision" INTEGER,
    "refreshInputHash" TEXT,
    "refreshToken" TEXT,
    "refreshStartedAt" TIMESTAMP(3),
    "pendingMutations" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberAgentConversationSystemCoreMemory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberAgentConversationArtifact" (
    "id" TEXT NOT NULL,
    "memberAgentConversationId" TEXT NOT NULL,
    "artifactType" "ArtifactType" NOT NULL,
    "artifactData" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "MemberAgentConversationArtifact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SharedMemberToMemberAgentConversation" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,

    CONSTRAINT "SharedMemberToMemberAgentConversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SharedCircleToMemberAgentConversation" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,

    CONSTRAINT "SharedCircleToMemberAgentConversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberAgentConversationMessage" (
    "id" TEXT NOT NULL,
    "memberAgentConversationId" TEXT NOT NULL,
    "message" JSONB NOT NULL,
    "modelProvider" "ModelProvider",
    "modelId" TEXT,
    "reasoningEffort" "ReasoningEffort",
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberAgentConversationMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MemberAgentConversation_memberId_idx" ON "MemberAgentConversation"("memberId");

-- CreateIndex
CREATE INDEX "MemberAgentConversation_parentId_idx" ON "MemberAgentConversation"("parentId");

-- CreateIndex
CREATE INDEX "MemberAgentConversation_memberId_createdAt_idx" ON "MemberAgentConversation"("memberId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "MemberAgentConversationSystemCoreMemory_memberId_key" ON "MemberAgentConversationSystemCoreMemory"("memberId");

-- CreateIndex
CREATE INDEX "SharedCircleToMemberAgentConversation_conversationId_idx" ON "SharedCircleToMemberAgentConversation"("conversationId");

-- CreateIndex
CREATE UNIQUE INDEX "SharedCircleToMemberAgentConversation_teamId_conversationId_key" ON "SharedCircleToMemberAgentConversation"("teamId", "conversationId");

-- CreateIndex
CREATE INDEX "MemberAgentConversationMessage_memberAgentConversationId_cr_idx" ON "MemberAgentConversationMessage"("memberAgentConversationId", "createdAt");

-- AddForeignKey
ALTER TABLE "MemberAgentConversation" ADD CONSTRAINT "MemberAgentConversation_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversation" ADD CONSTRAINT "MemberAgentConversation_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "MemberAgentConversation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversation" ADD CONSTRAINT "MemberAgentConversation_initiatedFromPostId_fkey" FOREIGN KEY ("initiatedFromPostId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationSummary" ADD CONSTRAINT "MemberAgentConversationSummary_memberAgentConversationId_fkey" FOREIGN KEY ("memberAgentConversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationSystemCoreMemory" ADD CONSTRAINT "MemberAgentConversationSystemCoreMemory_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationArtifact" ADD CONSTRAINT "MemberAgentConversationArtifact_memberAgentConversationId_fkey" FOREIGN KEY ("memberAgentConversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SharedMemberToMemberAgentConversation" ADD CONSTRAINT "SharedMemberToMemberAgentConversation_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SharedMemberToMemberAgentConversation" ADD CONSTRAINT "SharedMemberToMemberAgentConversation_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SharedCircleToMemberAgentConversation" ADD CONSTRAINT "SharedCircleToMemberAgentConversation_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SharedCircleToMemberAgentConversation" ADD CONSTRAINT "SharedCircleToMemberAgentConversation_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationMessage" ADD CONSTRAINT "MemberAgentConversationMessage_memberAgentConversationId_fkey" FOREIGN KEY ("memberAgentConversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberFavourite" ADD CONSTRAINT "MemberFavourite_memberAgentConversationId_fkey" FOREIGN KEY ("memberAgentConversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
