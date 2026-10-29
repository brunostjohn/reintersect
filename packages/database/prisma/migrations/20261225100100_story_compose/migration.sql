-- CreateEnum
CREATE TYPE "StoryComposeState" AS ENUM ('finding', 'writing', 'empty', 'failed');

-- AlterTable
ALTER TABLE "Story" ADD COLUMN     "composeState" "StoryComposeState",
ADD COLUMN     "composePrompt" TEXT,
ADD COLUMN     "composeFailure" TEXT,
ADD COLUMN     "composeRequestedByMemberId" TEXT;

-- CreateIndex
CREATE INDEX "Story_composeRequestedByMemberId_composeState_idx" ON "Story"("composeRequestedByMemberId", "composeState");
