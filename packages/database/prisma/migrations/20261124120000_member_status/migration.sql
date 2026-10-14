-- CreateEnum
CREATE TYPE "MemberPresenceOverride" AS ENUM ('idle', 'dnd', 'invisible');

-- AlterTable
ALTER TABLE "member" ADD COLUMN     "presenceOverride" "MemberPresenceOverride",
ADD COLUMN     "presenceOverrideUntil" TIMESTAMP(3),
ADD COLUMN     "customStatusEmoji" TEXT,
ADD COLUMN     "customStatusText" TEXT,
ADD COLUMN     "customStatusUntil" TIMESTAMP(3),
ADD COLUMN     "dndCallsRing" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "inCallSince" TIMESTAMP(3);
