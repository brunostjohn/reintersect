/*
  Warnings:

  - You are about to drop the column `resolutionId` on the `TeamMessageBoardPost` table. All the data in the column will be lost.
  - You are about to drop the column `resolutionId` on the `TeamMessageBoardPostComment` table. All the data in the column will be lost.
  - You are about to drop the `TeamMessageBoardPostCommentResolution` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `TeamMessageBoardPostResolution` table. If the table is not empty, all the data it contains will be lost.
  - A unique constraint covering the columns `[currentDecisionId]` on the table `TeamMessageBoardPost` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[latestDecisionRunId]` on the table `TeamMessageBoardPost` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateEnum
CREATE TYPE "DecisionGenerationStatus" AS ENUM ('queued', 'gathering', 'extracting', 'composing', 'publishing', 'published', 'insufficient', 'failed', 'superseded');

-- CreateEnum
CREATE TYPE "DecisionParticipantRole" AS ENUM ('action_owner', 'contributor');

-- DropForeignKey
ALTER TABLE "TeamMessageBoardPost" DROP CONSTRAINT "TeamMessageBoardPost_resolutionId_fkey";

-- DropForeignKey
ALTER TABLE "TeamMessageBoardPostComment" DROP CONSTRAINT "TeamMessageBoardPostComment_resolutionId_fkey";

-- DropForeignKey
ALTER TABLE "TeamMessageBoardPostCommentResolution" DROP CONSTRAINT "TeamMessageBoardPostCommentResolution_resolutionAuthorId_fkey";

-- DropForeignKey
ALTER TABLE "TeamMessageBoardPostResolution" DROP CONSTRAINT "TeamMessageBoardPostResolution_resolutionAuthorId_fkey";

-- DropIndex
DROP INDEX "TeamMessageBoardPost_resolutionId_key";

-- DropIndex
DROP INDEX "TeamMessageBoardPostComment_resolutionId_key";

-- AlterTable
ALTER TABLE "TeamMessageBoardPost" DROP COLUMN "resolutionId",
ADD COLUMN     "currentDecisionId" TEXT,
ADD COLUMN     "latestDecisionRunId" TEXT;

-- AlterTable
ALTER TABLE "TeamMessageBoardPostComment" DROP COLUMN "resolutionId";

-- DropTable
DROP TABLE "TeamMessageBoardPostCommentResolution";

-- DropTable
DROP TABLE "TeamMessageBoardPostResolution";

-- CreateTable
CREATE TABLE "TeamMessageBoardPostDecision" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "sourceRunId" TEXT NOT NULL,
    "titleText" TEXT NOT NULL,
    "document" JSONB NOT NULL,
    "summaryText" TEXT NOT NULL,
    "resolvedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeamMessageBoardPostDecision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamMessageBoardPostDecisionParticipant" (
    "id" TEXT NOT NULL,
    "decisionId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "role" "DecisionParticipantRole" NOT NULL,
    "rank" INTEGER NOT NULL,

    CONSTRAINT "TeamMessageBoardPostDecisionParticipant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamMessageBoardPostDecisionRun" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "requestedByMemberId" TEXT,
    "status" "DecisionGenerationStatus" NOT NULL DEFAULT 'queued',
    "failureReason" TEXT,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TeamMessageBoardPostDecisionRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamMessageBoardPostDecisionRunPrivate" (
    "runId" TEXT NOT NULL,
    "anchorReplyId" TEXT,
    "failureCode" TEXT,
    "pipelineVersion" TEXT NOT NULL,
    "gatherVersion" TEXT,
    "extractionPromptVersion" TEXT,
    "extractionModel" TEXT,
    "compositionPromptVersion" TEXT,
    "compositionModel" TEXT,
    "conversation" JSONB,
    "extraction" JSONB,
    "composition" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TeamMessageBoardPostDecisionRunPrivate_pkey" PRIMARY KEY ("runId")
);

-- CreateIndex
CREATE UNIQUE INDEX "TeamMessageBoardPostDecision_sourceRunId_key" ON "TeamMessageBoardPostDecision"("sourceRunId");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostDecision_postId_createdAt_idx" ON "TeamMessageBoardPostDecision"("postId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostDecision_resolvedById_idx" ON "TeamMessageBoardPostDecision"("resolvedById");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostDecisionParticipant_memberId_idx" ON "TeamMessageBoardPostDecisionParticipant"("memberId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamMessageBoardPostDecisionParticipant_decisionId_memberId_key" ON "TeamMessageBoardPostDecisionParticipant"("decisionId", "memberId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamMessageBoardPostDecisionParticipant_decisionId_rank_key" ON "TeamMessageBoardPostDecisionParticipant"("decisionId", "rank");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostDecisionRun_postId_idx" ON "TeamMessageBoardPostDecisionRun"("postId");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostDecisionRun_requestedByMemberId_idx" ON "TeamMessageBoardPostDecisionRun"("requestedByMemberId");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostDecisionRunPrivate_anchorReplyId_idx" ON "TeamMessageBoardPostDecisionRunPrivate"("anchorReplyId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamMessageBoardPost_currentDecisionId_key" ON "TeamMessageBoardPost"("currentDecisionId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamMessageBoardPost_latestDecisionRunId_key" ON "TeamMessageBoardPost"("latestDecisionRunId");

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPost" ADD CONSTRAINT "TeamMessageBoardPost_currentDecisionId_fkey" FOREIGN KEY ("currentDecisionId") REFERENCES "TeamMessageBoardPostDecision"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPost" ADD CONSTRAINT "TeamMessageBoardPost_latestDecisionRunId_fkey" FOREIGN KEY ("latestDecisionRunId") REFERENCES "TeamMessageBoardPostDecisionRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostDecision" ADD CONSTRAINT "TeamMessageBoardPostDecision_postId_fkey" FOREIGN KEY ("postId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostDecision" ADD CONSTRAINT "TeamMessageBoardPostDecision_sourceRunId_fkey" FOREIGN KEY ("sourceRunId") REFERENCES "TeamMessageBoardPostDecisionRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostDecision" ADD CONSTRAINT "TeamMessageBoardPostDecision_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostDecisionParticipant" ADD CONSTRAINT "TeamMessageBoardPostDecisionParticipant_decisionId_fkey" FOREIGN KEY ("decisionId") REFERENCES "TeamMessageBoardPostDecision"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostDecisionParticipant" ADD CONSTRAINT "TeamMessageBoardPostDecisionParticipant_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostDecisionRun" ADD CONSTRAINT "TeamMessageBoardPostDecisionRun_postId_fkey" FOREIGN KEY ("postId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostDecisionRun" ADD CONSTRAINT "TeamMessageBoardPostDecisionRun_requestedByMemberId_fkey" FOREIGN KEY ("requestedByMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostDecisionRunPrivate" ADD CONSTRAINT "TeamMessageBoardPostDecisionRunPrivate_runId_fkey" FOREIGN KEY ("runId") REFERENCES "TeamMessageBoardPostDecisionRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostDecisionRunPrivate" ADD CONSTRAINT "TeamMessageBoardPostDecisionRunPrivate_anchorReplyId_fkey" FOREIGN KEY ("anchorReplyId") REFERENCES "TeamMessageBoardPostComment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
