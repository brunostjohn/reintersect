-- CreateEnum
CREATE TYPE "MemberAgentConversationAssistantSegmentKind" AS ENUM ('chain', 'text', 'error', 'update', 'outcome', 'footer');

-- AlterTable
ALTER TABLE "MemberAgentConversationEvent" ADD COLUMN     "assistantSegmentId" TEXT,
ADD COLUMN     "parentId" TEXT;

-- AlterTable
ALTER TABLE "MemberAgentConversationAssistantMessage" ADD COLUMN     "completedAt" TIMESTAMP(3),
ADD COLUMN     "persistedParts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "persistedSteps" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "transcriptSummary" JSONB;

-- CreateTable
CREATE TABLE "MemberAgentConversationAssistantSegment" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "assistantMessageId" TEXT NOT NULL,
    "anchor" INTEGER NOT NULL,
    "kind" "MemberAgentConversationAssistantSegmentKind" NOT NULL,
    "complete" BOOLEAN NOT NULL DEFAULT false,
    "firstStepIndex" INTEGER NOT NULL,
    "lastStepIndex" INTEGER NOT NULL,
    "part" JSONB,
    "summary" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberAgentConversationAssistantSegment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberAgentConversationAssistantItem" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "assistantMessageId" TEXT NOT NULL,
    "segmentId" TEXT,
    "partIndex" INTEGER NOT NULL,
    "stepIndex" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "toolCallId" TEXT,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "preview" JSONB NOT NULL,

    CONSTRAINT "MemberAgentConversationAssistantItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberAgentConversationAssistantItemDetail" (
    "itemId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "part" JSONB NOT NULL,

    CONSTRAINT "MemberAgentConversationAssistantItemDetail_pkey" PRIMARY KEY ("itemId")
);

-- CreateIndex
CREATE INDEX "MemberAgentConversationAssistantSegment_conversationId_idx" ON "MemberAgentConversationAssistantSegment"("conversationId");

-- CreateIndex
CREATE UNIQUE INDEX "AssistantSegment_assistantMessageId_anchor_key" ON "MemberAgentConversationAssistantSegment"("assistantMessageId", "anchor");

-- CreateIndex
CREATE INDEX "MemberAgentConversationAssistantItem_segmentId_partIndex_idx" ON "MemberAgentConversationAssistantItem"("segmentId", "partIndex");

-- CreateIndex
CREATE INDEX "AssistantItem_assistantMessageId_toolCallId_idx" ON "MemberAgentConversationAssistantItem"("assistantMessageId", "toolCallId");

-- CreateIndex
CREATE INDEX "MemberAgentConversationAssistantItem_conversationId_idx" ON "MemberAgentConversationAssistantItem"("conversationId");

-- CreateIndex
CREATE UNIQUE INDEX "AssistantItem_assistantMessageId_partIndex_key" ON "MemberAgentConversationAssistantItem"("assistantMessageId", "partIndex");

-- CreateIndex
CREATE INDEX "MemberAgentConversationAssistantItemDetail_conversationId_idx" ON "MemberAgentConversationAssistantItemDetail"("conversationId");

-- CreateIndex
CREATE UNIQUE INDEX "MemberAgentConversationEvent_assistantSegmentId_key" ON "MemberAgentConversationEvent"("assistantSegmentId");

-- CreateIndex
CREATE INDEX "MemberAgentConversationEvent_parentId_idx" ON "MemberAgentConversationEvent"("parentId");

-- AddForeignKey
ALTER TABLE "MemberAgentConversationEvent" ADD CONSTRAINT "MemberAgentConversationEvent_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "MemberAgentConversationEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationEvent" ADD CONSTRAINT "MemberAgentConversationEvent_assistantSegmentId_fkey" FOREIGN KEY ("assistantSegmentId") REFERENCES "MemberAgentConversationAssistantSegment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationAssistantSegment" ADD CONSTRAINT "MemberAgentConversationAssistantSegment_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationAssistantSegment" ADD CONSTRAINT "MemberAgentConversationAssistantSegment_assistantMessageId_fkey" FOREIGN KEY ("assistantMessageId") REFERENCES "MemberAgentConversationAssistantMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationAssistantItem" ADD CONSTRAINT "MemberAgentConversationAssistantItem_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationAssistantItem" ADD CONSTRAINT "MemberAgentConversationAssistantItem_assistantMessageId_fkey" FOREIGN KEY ("assistantMessageId") REFERENCES "MemberAgentConversationAssistantMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationAssistantItem" ADD CONSTRAINT "MemberAgentConversationAssistantItem_segmentId_fkey" FOREIGN KEY ("segmentId") REFERENCES "MemberAgentConversationAssistantSegment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationAssistantItemDetail" ADD CONSTRAINT "MemberAgentConversationAssistantItemDetail_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "MemberAgentConversationAssistantItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationAssistantItemDetail" ADD CONSTRAINT "MemberAgentConversationAssistantItemDetail_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- DropCheckConstraint
ALTER TABLE "MemberAgentConversationEvent" DROP CONSTRAINT "MemberAgentConversationEvent_exactly_one_content_check";

-- AddCheckConstraint
ALTER TABLE "MemberAgentConversationEvent" ADD CONSTRAINT "MemberAgentConversationEvent_exactly_one_content_check" CHECK (num_nonnulls("userMessageId", "assistantMessageId", "systemEventId", "assistantSegmentId") = 1);

-- AddCheckConstraint
ALTER TABLE "MemberAgentConversationEvent" ADD CONSTRAINT "MemberAgentConversationEvent_segment_parent_check" CHECK (("assistantSegmentId" IS NULL) = ("parentId" IS NULL));
