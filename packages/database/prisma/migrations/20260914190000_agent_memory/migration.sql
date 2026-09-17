-- CreateEnum
CREATE TYPE "AgentMemoryScopeKind" AS ENUM ('member', 'circle', 'workspace', 'repository');

-- CreateEnum
CREATE TYPE "AgentMemoryKind" AS ENUM ('personal', 'preference', 'profile', 'work_state', 'knowledge', 'commitment', 'decision');

-- CreateEnum
CREATE TYPE "AgentMemorySourceKind" AS ENUM ('agentConversation', 'codingCommand', 'post', 'reply', 'decision', 'manual');

-- DropForeignKey
ALTER TABLE "MemberAgentConversationSystemCoreMemory" DROP CONSTRAINT "MemberAgentConversationSystemCoreMemory_memberId_fkey";

-- DropIndex
DROP INDEX "MemberAgentConversationEvent_conversationId_sortPath_idx";

-- DropIndex
DROP INDEX "TeamMessageBoardPostEvent_rootPostId_sortPath_idx";

-- DropTable
DROP TABLE "MemberAgentConversationSystemCoreMemory";

-- CreateTable
CREATE TABLE "AgentMemory" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "scopeKind" "AgentMemoryScopeKind" NOT NULL,
    "scopeKey" TEXT NOT NULL,
    "memberId" TEXT,
    "teamId" TEXT,
    "repositoryId" TEXT,
    "repositoryFullName" TEXT,
    "repositoryAvailable" BOOLEAN NOT NULL DEFAULT true,
    "kind" "AgentMemoryKind" NOT NULL,
    "text" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "aboutMemberId" TEXT,
    "validUntil" TIMESTAMP(3),
    "supersededAt" TIMESTAMP(3),
    "supersededById" TEXT,
    "forgottenAt" TIMESTAMP(3),
    "forgottenByMemberId" TEXT,
    "forgottenReason" TEXT,
    "retractedReason" TEXT,
    "extractionVersion" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AgentMemory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgentMemoryProvenance" (
    "id" TEXT NOT NULL,
    "memoryId" TEXT NOT NULL,
    "sourceKind" "AgentMemorySourceKind" NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "authorMemberId" TEXT,
    "conversationId" TEXT,
    "userMessageId" TEXT,
    "assistantMessageId" TEXT,
    "eventId" TEXT,
    "codingCommandId" TEXT,
    "postId" TEXT,
    "replyId" TEXT,
    "decisionId" TEXT,
    "quote" TEXT,
    "observedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentMemoryProvenance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgentMemoryScopeProfile" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "scopeKind" "AgentMemoryScopeKind" NOT NULL,
    "scopeKey" TEXT NOT NULL,
    "memberId" TEXT,
    "teamId" TEXT,
    "repositoryId" TEXT,
    "repositoryFullName" TEXT,
    "summary" TEXT NOT NULL DEFAULT '',
    "summaryKind" TEXT,
    "summaryModel" TEXT,
    "summaryVersion" TEXT,
    "factsRevision" INTEGER NOT NULL DEFAULT 0,
    "summarizedRevision" INTEGER NOT NULL DEFAULT -1,
    "refreshFailures" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AgentMemoryScopeProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgentMemoryConversationCursor" (
    "conversationId" TEXT NOT NULL,
    "lastExtractedEventId" TEXT,
    "lastExtractedSortPath" TEXT,
    "lastWindowHash" TEXT,
    "lastExtractedAt" TIMESTAMP(3),
    "extractionVersion" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastFailureAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AgentMemoryConversationCursor_pkey" PRIMARY KEY ("conversationId")
);

-- CreateTable
CREATE TABLE "AgentMemoryPostCursor" (
    "postId" TEXT NOT NULL,
    "lastExtractedEventId" TEXT,
    "lastExtractedSortPath" TEXT,
    "lastWindowHash" TEXT,
    "lastExtractedAt" TIMESTAMP(3),
    "extractionVersion" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastFailureAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AgentMemoryPostCursor_pkey" PRIMARY KEY ("postId")
);

-- CreateIndex
CREATE INDEX "AgentMemory_organizationId_scopeKey_supersededAt_forgottenA_idx" ON "AgentMemory"("organizationId", "scopeKey", "supersededAt", "forgottenAt", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "AgentMemory_organizationId_scopeKey_contentHash_idx" ON "AgentMemory"("organizationId", "scopeKey", "contentHash");

-- CreateIndex
CREATE INDEX "AgentMemory_memberId_createdAt_idx" ON "AgentMemory"("memberId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "AgentMemory_teamId_createdAt_idx" ON "AgentMemory"("teamId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "AgentMemory_organizationId_repositoryId_createdAt_idx" ON "AgentMemory"("organizationId", "repositoryId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "AgentMemory_supersededById_idx" ON "AgentMemory"("supersededById");

-- CreateIndex
CREATE INDEX "AgentMemory_forgottenByMemberId_idx" ON "AgentMemory"("forgottenByMemberId");

-- CreateIndex
CREATE INDEX "AgentMemoryProvenance_conversationId_createdAt_idx" ON "AgentMemoryProvenance"("conversationId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "AgentMemoryProvenance_assistantMessageId_idx" ON "AgentMemoryProvenance"("assistantMessageId");

-- CreateIndex
CREATE INDEX "AgentMemoryProvenance_userMessageId_idx" ON "AgentMemoryProvenance"("userMessageId");

-- CreateIndex
CREATE INDEX "AgentMemoryProvenance_memoryId_createdAt_idx" ON "AgentMemoryProvenance"("memoryId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "AgentMemoryProvenance_authorMemberId_idx" ON "AgentMemoryProvenance"("authorMemberId");

-- CreateIndex
CREATE INDEX "AgentMemoryProvenance_postId_idx" ON "AgentMemoryProvenance"("postId");

-- CreateIndex
CREATE INDEX "AgentMemoryProvenance_replyId_idx" ON "AgentMemoryProvenance"("replyId");

-- CreateIndex
CREATE INDEX "AgentMemoryProvenance_decisionId_idx" ON "AgentMemoryProvenance"("decisionId");

-- CreateIndex
CREATE INDEX "AgentMemoryProvenance_codingCommandId_idx" ON "AgentMemoryProvenance"("codingCommandId");

-- CreateIndex
CREATE UNIQUE INDEX "AgentMemoryProvenance_memoryId_sourceKey_key" ON "AgentMemoryProvenance"("memoryId", "sourceKey");

-- CreateIndex
CREATE INDEX "AgentMemoryScopeProfile_memberId_idx" ON "AgentMemoryScopeProfile"("memberId");

-- CreateIndex
CREATE INDEX "AgentMemoryScopeProfile_teamId_idx" ON "AgentMemoryScopeProfile"("teamId");

-- CreateIndex
CREATE INDEX "AgentMemoryScopeProfile_scopeKind_summarizedRevision_idx" ON "AgentMemoryScopeProfile"("scopeKind", "summarizedRevision");

-- CreateIndex
CREATE UNIQUE INDEX "AgentMemoryScopeProfile_organizationId_scopeKey_key" ON "AgentMemoryScopeProfile"("organizationId", "scopeKey");

-- CreateIndex
CREATE INDEX "AgentMemoryConversationCursor_lastExtractedAt_idx" ON "AgentMemoryConversationCursor"("lastExtractedAt");

-- CreateIndex
CREATE UNIQUE INDEX "MemberAgentConversationEvent_conversationId_sortPath_key" ON "MemberAgentConversationEvent"("conversationId", "sortPath");

-- CreateIndex
CREATE UNIQUE INDEX "TeamMessageBoardPostEvent_rootPostId_sortPath_key" ON "TeamMessageBoardPostEvent"("rootPostId", "sortPath");

-- AddForeignKey
ALTER TABLE "AgentMemory" ADD CONSTRAINT "AgentMemory_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentMemory" ADD CONSTRAINT "AgentMemory_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentMemory" ADD CONSTRAINT "AgentMemory_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentMemory" ADD CONSTRAINT "AgentMemory_supersededById_fkey" FOREIGN KEY ("supersededById") REFERENCES "AgentMemory"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentMemory" ADD CONSTRAINT "AgentMemory_forgottenByMemberId_fkey" FOREIGN KEY ("forgottenByMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentMemoryProvenance" ADD CONSTRAINT "AgentMemoryProvenance_memoryId_fkey" FOREIGN KEY ("memoryId") REFERENCES "AgentMemory"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentMemoryProvenance" ADD CONSTRAINT "AgentMemoryProvenance_authorMemberId_fkey" FOREIGN KEY ("authorMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentMemoryProvenance" ADD CONSTRAINT "AgentMemoryProvenance_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentMemoryProvenance" ADD CONSTRAINT "AgentMemoryProvenance_userMessageId_fkey" FOREIGN KEY ("userMessageId") REFERENCES "MemberAgentConversationUserMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentMemoryProvenance" ADD CONSTRAINT "AgentMemoryProvenance_assistantMessageId_fkey" FOREIGN KEY ("assistantMessageId") REFERENCES "MemberAgentConversationAssistantMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentMemoryProvenance" ADD CONSTRAINT "AgentMemoryProvenance_codingCommandId_fkey" FOREIGN KEY ("codingCommandId") REFERENCES "MemberAgentConversationCodingCommand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentMemoryProvenance" ADD CONSTRAINT "AgentMemoryProvenance_postId_fkey" FOREIGN KEY ("postId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentMemoryProvenance" ADD CONSTRAINT "AgentMemoryProvenance_replyId_fkey" FOREIGN KEY ("replyId") REFERENCES "TeamMessageBoardPostComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentMemoryProvenance" ADD CONSTRAINT "AgentMemoryProvenance_decisionId_fkey" FOREIGN KEY ("decisionId") REFERENCES "TeamMessageBoardPostDecision"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentMemoryScopeProfile" ADD CONSTRAINT "AgentMemoryScopeProfile_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentMemoryScopeProfile" ADD CONSTRAINT "AgentMemoryScopeProfile_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentMemoryScopeProfile" ADD CONSTRAINT "AgentMemoryScopeProfile_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentMemoryConversationCursor" ADD CONSTRAINT "AgentMemoryConversationCursor_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentMemoryPostCursor" ADD CONSTRAINT "AgentMemoryPostCursor_postId_fkey" FOREIGN KEY ("postId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Scope shape: exactly one scope column is set and scopeKey mirrors it
ALTER TABLE "AgentMemory" ADD CONSTRAINT "AgentMemory_scope_check" CHECK (
  ("scopeKind" = 'member' AND "memberId" IS NOT NULL AND "teamId" IS NULL AND "repositoryId" IS NULL AND "scopeKey" = 'member:' || "memberId")
  OR ("scopeKind" = 'circle' AND "teamId" IS NOT NULL AND "memberId" IS NULL AND "repositoryId" IS NULL AND "scopeKey" = 'circle:' || "teamId")
  OR ("scopeKind" = 'workspace' AND "memberId" IS NULL AND "teamId" IS NULL AND "repositoryId" IS NULL AND "scopeKey" = 'workspace:' || "organizationId")
  OR ("scopeKind" = 'repository' AND "repositoryId" IS NOT NULL AND "memberId" IS NULL AND "teamId" IS NULL AND "scopeKey" = 'repository:' || "repositoryId")
);

ALTER TABLE "AgentMemoryScopeProfile" ADD CONSTRAINT "AgentMemoryScopeProfile_scope_check" CHECK (
  ("scopeKind" = 'member' AND "memberId" IS NOT NULL AND "teamId" IS NULL AND "repositoryId" IS NULL AND "scopeKey" = 'member:' || "memberId")
  OR ("scopeKind" = 'circle' AND "teamId" IS NOT NULL AND "memberId" IS NULL AND "repositoryId" IS NULL AND "scopeKey" = 'circle:' || "teamId")
  OR ("scopeKind" = 'workspace' AND "memberId" IS NULL AND "teamId" IS NULL AND "repositoryId" IS NULL AND "scopeKey" = 'workspace:' || "organizationId")
  OR ("scopeKind" = 'repository' AND "repositoryId" IS NOT NULL AND "memberId" IS NULL AND "teamId" IS NULL AND "scopeKey" = 'repository:' || "repositoryId")
);

-- One current memory per scope and text; superseded and forgotten rows may repeat
CREATE UNIQUE INDEX "AgentMemory_current_scope_content_key"
  ON "AgentMemory"("organizationId", "scopeKey", "contentHash")
  WHERE "supersededAt" IS NULL AND "forgottenAt" IS NULL;
