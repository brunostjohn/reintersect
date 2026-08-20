-- CreateEnum
CREATE TYPE "SharePermission" AS ENUM ('read', 'readReactComment', 'readReactCommentWrite');

-- DropForeignKey
ALTER TABLE "MemberAgentConversationMessage" DROP CONSTRAINT "MemberAgentConversationMessage_memberAgentConversationId_fkey";

-- DropForeignKey
ALTER TABLE "MemberAgentConversation" DROP CONSTRAINT "MemberAgentConversation_memberId_fkey";

-- DropForeignKey
ALTER TABLE "MemberAgentConversation" DROP CONSTRAINT "MemberAgentConversation_parentId_fkey";

-- DropForeignKey
ALTER TABLE "MemberAgentConversationSummary" DROP CONSTRAINT "MemberAgentConversationSummary_memberAgentConversationId_fkey";

-- DropForeignKey
ALTER TABLE "MemberAgentConversationArtifact" DROP CONSTRAINT "MemberAgentConversationArtifact_memberAgentConversationId_fkey";

-- DropForeignKey
ALTER TABLE "SharedCircleToMemberAgentConversation" DROP CONSTRAINT "SharedCircleToMemberAgentConversation_conversationId_fkey";

-- DropForeignKey
ALTER TABLE "SharedMemberToMemberAgentConversation" DROP CONSTRAINT "SharedMemberToMemberAgentConversation_conversationId_fkey";

-- DropForeignKey
ALTER TABLE "SharedMemberToMemberAgentConversation" DROP CONSTRAINT "SharedMemberToMemberAgentConversation_memberId_fkey";

-- AlterTable
ALTER TABLE "MemberAgentConversation" ADD COLUMN     "eventCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "messageCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "organizationId" TEXT NOT NULL,
ADD COLUMN     "generationRequestedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "SharedCircleToMemberAgentConversation" ADD COLUMN     "permission" "SharePermission" NOT NULL,
ADD COLUMN     "grantedById" TEXT,
ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL;

-- AlterTable
ALTER TABLE "SharedMemberToMemberAgentConversation" ADD COLUMN     "permission" "SharePermission" NOT NULL,
ADD COLUMN     "grantedById" TEXT,
ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL;

-- DropTable
DROP TABLE "MemberAgentConversationMessage";

-- CreateTable
CREATE TABLE "MemberAgentConversationEvent" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "sortPath" TEXT NOT NULL,
    "userMessageId" TEXT,
    "assistantMessageId" TEXT,
    "systemEventId" TEXT,

    CONSTRAINT "MemberAgentConversationEvent_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "MemberAgentConversationEvent_exactly_one_content_check" CHECK (num_nonnulls("userMessageId", "assistantMessageId", "systemEventId") = 1)
);

-- CreateTable
CREATE TABLE "MemberAgentConversationUserMessage" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberAgentConversationUserMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberAgentConversationAssistantMessage" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "triggeredById" TEXT,
    "message" JSONB NOT NULL,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "modelProvider" "ModelProvider",
    "modelId" TEXT,
    "reasoningEffort" "ReasoningEffort",
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberAgentConversationAssistantMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberAgentConversationSystemEvent" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "actorId" TEXT,
    "kind" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberAgentConversationSystemEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MemberAgentConversationEvent_userMessageId_key" ON "MemberAgentConversationEvent"("userMessageId");

-- CreateIndex
CREATE UNIQUE INDEX "MemberAgentConversationEvent_assistantMessageId_key" ON "MemberAgentConversationEvent"("assistantMessageId");

-- CreateIndex
CREATE UNIQUE INDEX "MemberAgentConversationEvent_systemEventId_key" ON "MemberAgentConversationEvent"("systemEventId");

-- CreateIndex
CREATE INDEX "MemberAgentConversationEvent_conversationId_sortPath_idx" ON "MemberAgentConversationEvent"("conversationId", "sortPath");

-- CreateIndex
CREATE INDEX "MemberAgentConversationUserMessage_conversationId_idx" ON "MemberAgentConversationUserMessage"("conversationId");

-- CreateIndex
CREATE INDEX "MemberAgentConversationUserMessage_authorId_idx" ON "MemberAgentConversationUserMessage"("authorId");

-- CreateIndex
CREATE INDEX "MemberAgentConversationAssistantMessage_conversationId_idx" ON "MemberAgentConversationAssistantMessage"("conversationId");

-- CreateIndex
CREATE INDEX "MemberAgentConversationAssistantMessage_triggeredById_idx" ON "MemberAgentConversationAssistantMessage"("triggeredById");

-- CreateIndex
CREATE INDEX "MemberAgentConversationSystemEvent_conversationId_idx" ON "MemberAgentConversationSystemEvent"("conversationId");

-- CreateIndex
CREATE INDEX "MemberAgentConversationSystemEvent_actorId_idx" ON "MemberAgentConversationSystemEvent"("actorId");

-- CreateIndex
CREATE INDEX "MemberAgentConversationSummary_memberAgentConversationId_idx" ON "MemberAgentConversationSummary"("memberAgentConversationId");

-- CreateIndex
CREATE INDEX "MemberAgentConversationArtifact_memberAgentConversationId_idx" ON "MemberAgentConversationArtifact"("memberAgentConversationId");

-- CreateIndex
CREATE UNIQUE INDEX "MemberFavourite_ownerId_memberAgentConversationId_key" ON "MemberFavourite"("ownerId", "memberAgentConversationId");

-- CreateIndex
CREATE INDEX "MemberFavourite_memberAgentConversationId_idx" ON "MemberFavourite"("memberAgentConversationId");

-- CreateIndex
CREATE INDEX "SharedMemberToMemberAgentConversation_conversationId_idx" ON "SharedMemberToMemberAgentConversation"("conversationId");

-- CreateIndex
CREATE UNIQUE INDEX "SharedMemberToMemberAgentConversation_memberId_conversation_key" ON "SharedMemberToMemberAgentConversation"("memberId", "conversationId");

-- CreateIndex
CREATE INDEX "SharedMemberToMemberAgentConversation_grantedById_idx" ON "SharedMemberToMemberAgentConversation"("grantedById");

-- CreateIndex
CREATE INDEX "SharedCircleToMemberAgentConversation_grantedById_idx" ON "SharedCircleToMemberAgentConversation"("grantedById");

-- AddForeignKey
ALTER TABLE "MemberAgentConversation" ADD CONSTRAINT "MemberAgentConversation_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversation" ADD CONSTRAINT "MemberAgentConversation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversation" ADD CONSTRAINT "MemberAgentConversation_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationSummary" ADD CONSTRAINT "MemberAgentConversationSummary_memberAgentConversationId_fkey" FOREIGN KEY ("memberAgentConversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationArtifact" ADD CONSTRAINT "MemberAgentConversationArtifact_memberAgentConversationId_fkey" FOREIGN KEY ("memberAgentConversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SharedMemberToMemberAgentConversation" ADD CONSTRAINT "SharedMemberToMemberAgentConversation_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SharedMemberToMemberAgentConversation" ADD CONSTRAINT "SharedMemberToMemberAgentConversation_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SharedMemberToMemberAgentConversation" ADD CONSTRAINT "SharedMemberToMemberAgentConversation_grantedById_fkey" FOREIGN KEY ("grantedById") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SharedCircleToMemberAgentConversation" ADD CONSTRAINT "SharedCircleToMemberAgentConversation_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SharedCircleToMemberAgentConversation" ADD CONSTRAINT "SharedCircleToMemberAgentConversation_grantedById_fkey" FOREIGN KEY ("grantedById") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationEvent" ADD CONSTRAINT "MemberAgentConversationEvent_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationEvent" ADD CONSTRAINT "MemberAgentConversationEvent_userMessageId_fkey" FOREIGN KEY ("userMessageId") REFERENCES "MemberAgentConversationUserMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationEvent" ADD CONSTRAINT "MemberAgentConversationEvent_assistantMessageId_fkey" FOREIGN KEY ("assistantMessageId") REFERENCES "MemberAgentConversationAssistantMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationEvent" ADD CONSTRAINT "MemberAgentConversationEvent_systemEventId_fkey" FOREIGN KEY ("systemEventId") REFERENCES "MemberAgentConversationSystemEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationUserMessage" ADD CONSTRAINT "MemberAgentConversationUserMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationUserMessage" ADD CONSTRAINT "MemberAgentConversationUserMessage_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationAssistantMessage" ADD CONSTRAINT "MemberAgentConversationAssistantMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationAssistantMessage" ADD CONSTRAINT "MemberAgentConversationAssistantMessage_triggeredById_fkey" FOREIGN KEY ("triggeredById") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationSystemEvent" ADD CONSTRAINT "MemberAgentConversationSystemEvent_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationSystemEvent" ADD CONSTRAINT "MemberAgentConversationSystemEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;
