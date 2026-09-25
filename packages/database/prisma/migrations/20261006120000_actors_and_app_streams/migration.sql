-- CreateEnum
CREATE TYPE "ActorKind" AS ENUM ('member', 'app');

-- CreateEnum
CREATE TYPE "AppStreamDelivery" AS ENUM ('digest', 'instant');

-- CreateEnum
CREATE TYPE "AppStreamFailureReason" AS ENUM ('invalid_json', 'unsupported_content_type', 'unrecognized_payload', 'invalid_document', 'unsupported_node', 'empty', 'payload_too_large', 'rate_limited', 'invalid_signature');

-- CreateTable
CREATE TABLE "Actor" (
    "id" TEXT NOT NULL,
    "kind" "ActorKind" NOT NULL,
    "memberId" TEXT,
    "appStreamId" TEXT,
    "personaKey" TEXT,
    "displayName" TEXT,
    "avatarUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Actor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AppStream" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "avatarKey" TEXT,
    "avatarUrl" TEXT,
    "avatarToolkitSlug" TEXT,
    "delivery" "AppStreamDelivery" NOT NULL DEFAULT 'digest',
    "remember" BOOLEAN NOT NULL DEFAULT false,
    "revokedAt" TIMESTAMP(3),
    "createdByMemberId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "lastEventAt" TIMESTAMP(3),
    "eventCount" INTEGER NOT NULL DEFAULT 0,
    "lastFailureAt" TIMESTAMP(3),
    "lastFailureReason" "AppStreamFailureReason",

    CONSTRAINT "AppStream_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AppStreamSecret" (
    "appStreamId" TEXT NOT NULL,
    "nonce" TEXT NOT NULL,
    "rotatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppStreamSecret_pkey" PRIMARY KEY ("appStreamId")
);

-- CreateTable
CREATE TABLE "AppStreamSubscription" (
    "id" TEXT NOT NULL,
    "appStreamId" TEXT NOT NULL,
    "teamMemberId" TEXT NOT NULL,
    "subscribed" BOOLEAN NOT NULL DEFAULT true,
    "lastSeenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AppStreamSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Actor_memberId_key" ON "Actor"("memberId");

-- CreateIndex
CREATE UNIQUE INDEX "Actor_appStreamId_personaKey_key" ON "Actor"("appStreamId", "personaKey");

-- CreateIndex
CREATE INDEX "AppStream_teamId_createdAt_idx" ON "AppStream"("teamId", "createdAt");

-- CreateIndex
CREATE INDEX "AppStreamSubscription_teamMemberId_idx" ON "AppStreamSubscription"("teamMemberId");

-- CreateIndex
CREATE UNIQUE INDEX "AppStreamSubscription_appStreamId_teamMemberId_key" ON "AppStreamSubscription"("appStreamId", "teamMemberId");

-- AddForeignKey
ALTER TABLE "Actor" ADD CONSTRAINT "Actor_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Actor" ADD CONSTRAINT "Actor_appStreamId_fkey" FOREIGN KEY ("appStreamId") REFERENCES "AppStream"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppStream" ADD CONSTRAINT "AppStream_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppStream" ADD CONSTRAINT "AppStream_createdByMemberId_fkey" FOREIGN KEY ("createdByMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppStreamSecret" ADD CONSTRAINT "AppStreamSecret_appStreamId_fkey" FOREIGN KEY ("appStreamId") REFERENCES "AppStream"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppStreamSubscription" ADD CONSTRAINT "AppStreamSubscription_appStreamId_fkey" FOREIGN KEY ("appStreamId") REFERENCES "AppStream"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppStreamSubscription" ADD CONSTRAINT "AppStreamSubscription_teamMemberId_fkey" FOREIGN KEY ("teamMemberId") REFERENCES "TeamMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "TeamMessageBoardPost" ADD COLUMN     "appEventCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "appStreamId" TEXT,
ADD COLUMN     "appThreadKey" TEXT,
ADD COLUMN     "engagedAt" TIMESTAMP(3),
ADD COLUMN     "lastAppActivityAt" TIMESTAMP(3),
ADD COLUMN     "promotedAt" TIMESTAMP(3),
ADD COLUMN     "promotedByMemberId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "TeamMessageBoardPost_appStreamId_appThreadKey_key" ON "TeamMessageBoardPost"("appStreamId", "appThreadKey");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPost_appStreamId_lastAppActivityAt_idx" ON "TeamMessageBoardPost"("appStreamId", "lastAppActivityAt" DESC);

-- CreateIndex
CREATE INDEX "TeamMessageBoardPost_teamId_lastAppActivityAt_idx" ON "TeamMessageBoardPost"("teamId", "lastAppActivityAt" DESC);

-- CreateIndex
CREATE INDEX "TeamMessageBoardPost_appStreamId_createdAt_idx" ON "TeamMessageBoardPost"("appStreamId", "createdAt");

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPost" ADD CONSTRAINT "TeamMessageBoardPost_appStreamId_fkey" FOREIGN KEY ("appStreamId") REFERENCES "AppStream"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPost" ADD CONSTRAINT "TeamMessageBoardPost_promotedByMemberId_fkey" FOREIGN KEY ("promotedByMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill one member actor per member, sharing the member's id
INSERT INTO "Actor" ("id", "kind", "memberId", "createdAt")
SELECT "id", 'member', "id", "createdAt" FROM "member"
ON CONFLICT ("id") DO NOTHING;

-- RepointForeignKey
ALTER TABLE "TeamMessageBoardPost" DROP CONSTRAINT "TeamMessageBoardPost_authorId_fkey";
ALTER TABLE "TeamMessageBoardPost" ADD CONSTRAINT "TeamMessageBoardPost_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "Actor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- RepointForeignKey
ALTER TABLE "TeamMessageBoardPostComment" DROP CONSTRAINT "TeamMessageBoardPostComment_authorId_fkey";
ALTER TABLE "TeamMessageBoardPostComment" ADD CONSTRAINT "TeamMessageBoardPostComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "Actor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- RenameColumn and RepointForeignKey
ALTER TABLE "TeamMessageBoardActivity" DROP CONSTRAINT "TeamMessageBoardActivity_actorMemberId_fkey";
ALTER TABLE "TeamMessageBoardActivity" RENAME COLUMN "actorMemberId" TO "actorId";
ALTER TABLE "TeamMessageBoardActivity" ADD CONSTRAINT "TeamMessageBoardActivity_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "Actor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Pin the actor shape: member actors mirror their member, app actors are stream personas
ALTER TABLE "Actor" ADD CONSTRAINT "Actor_shape_check" CHECK (
    ("kind" = 'member' AND "memberId" = "id" AND "appStreamId" IS NULL AND "personaKey" IS NULL)
    OR ("kind" = 'app' AND "memberId" IS NULL AND "appStreamId" IS NOT NULL AND "personaKey" IS NOT NULL)
);
