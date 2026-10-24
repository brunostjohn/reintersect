SET LOCAL lock_timeout = '5s';
-- CreateEnum
CREATE TYPE "CircleAgentLevel" AS ENUM ('mentions', 'low', 'medium', 'high');

-- CreateEnum
CREATE TYPE "ProactiveOutcome" AS ENUM ('acted', 'replied', 'dismissed', 'ignored');

-- CreateEnum
CREATE TYPE "ProactiveSignal" AS ENUM ('helpful', 'unhelpful', 'dismissed', 'replied', 'acted', 'ignored');

-- AlterTable
ALTER TABLE "App" ADD COLUMN     "system" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "ProactiveFeedbackEvent" ADD COLUMN     "signal" "ProactiveSignal",
ALTER COLUMN "memberId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "ProactiveMessage" ADD COLUMN     "anchorMessageId" TEXT,
ADD COLUMN     "mentionedMemberIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "outcome" "ProactiveOutcome",
ADD COLUMN     "scoredAt" TIMESTAMP(3),
ADD COLUMN     "turnId" TEXT;

-- AlterTable
ALTER TABLE "Team" ADD COLUMN     "agentLevel" "CircleAgentLevel";

-- CreateIndex
CREATE INDEX "ProactiveMessage_teamId_kind_createdAt_idx" ON "ProactiveMessage"("teamId", "kind", "createdAt");

-- CreateIndex
CREATE INDEX "ProactiveMessage_scoredAt_createdAt_idx" ON "ProactiveMessage"("scoredAt", "createdAt");
