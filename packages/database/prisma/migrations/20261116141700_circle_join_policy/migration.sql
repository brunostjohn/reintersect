-- CreateEnum
CREATE TYPE "TeamJoinPolicy" AS ENUM ('open', 'default', 'everyone');

-- AlterTable
ALTER TABLE "Team" ADD COLUMN "joinPolicy" "TeamJoinPolicy" NOT NULL DEFAULT 'open';
