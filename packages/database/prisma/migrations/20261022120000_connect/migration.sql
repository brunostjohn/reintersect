-- CreateEnum
CREATE TYPE "TeamConnectionStatus" AS ENUM ('pending', 'active', 'paused', 'revoked');

-- CreateEnum
CREATE TYPE "ConnectPeerKind" AS ENUM ('reintersect', 'slack');

-- CreateEnum
CREATE TYPE "ConnectPeerRole" AS ENUM ('host', 'peer');

-- CreateEnum
CREATE TYPE "ConnectPeerStatus" AS ENUM ('invited', 'active', 'paused', 'disconnected', 'revoked', 'gone');

-- CreateEnum
CREATE TYPE "ConnectBackfill" AS ENUM ('none', 'days30', 'all');

-- CreateEnum
CREATE TYPE "ConnectObjectKind" AS ENUM ('post', 'reply', 'decision');

-- CreateEnum
CREATE TYPE "ConnectOp" AS ENUM ('insert', 'update', 'delete', 'backfill');

-- CreateEnum
CREATE TYPE "ConnectDeliveryState" AS ENUM ('pending', 'delivered', 'skipped', 'dead', 'cancelled');

-- CreateEnum
CREATE TYPE "ConnectReplicaState" AS ENUM ('live', 'removedLocally', 'retracted');

-- CreateEnum
CREATE TYPE "SlackInstallationStatus" AS ENUM ('pendingChannel', 'active', 'revoked');

-- AlterEnum
ALTER TYPE "ActorKind" ADD VALUE 'external';

-- AlterEnum
BEGIN;
CREATE TYPE "TeamVisibility_new" AS ENUM ('public', 'private');
ALTER TABLE "public"."Team" ALTER COLUMN "visibility" DROP DEFAULT;
ALTER TABLE "Team" ALTER COLUMN "visibility" TYPE "TeamVisibility_new" USING ("visibility"::text::"TeamVisibility_new");
ALTER TABLE "SlackImportGroup" ALTER COLUMN "createVisibility" TYPE "TeamVisibility_new" USING ("createVisibility"::text::"TeamVisibility_new");
ALTER TYPE "TeamVisibility" RENAME TO "TeamVisibility_old";
ALTER TYPE "TeamVisibility_new" RENAME TO "TeamVisibility";
DROP TYPE "public"."TeamVisibility_old";
ALTER TABLE "Team" ALTER COLUMN "visibility" SET DEFAULT 'private';
COMMIT;

-- AlterTable
ALTER TABLE "Actor" ADD COLUMN     "claimedByMemberId" TEXT,
ADD COLUMN     "externalUserId" TEXT,
ADD COLUMN     "externalWorkspaceName" TEXT,
ADD COLUMN     "profileRefreshedAt" TIMESTAMP(3),
ADD COLUMN     "sourcePeerId" TEXT;

-- AlterTable
ALTER TABLE "SlackImportChannel" ADD COLUMN     "reconnectAfterImport" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "sharedWithTeamIds" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "SlackImportPerson" ADD COLUMN     "slackTeamId" TEXT;

-- AlterTable
ALTER TABLE "Team" ADD COLUMN     "external" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "TeamMessageBoardPostComment" ADD COLUMN     "internal" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "TeamConnection" (
    "id" TEXT NOT NULL,
    "status" "TeamConnectionStatus" NOT NULL DEFAULT 'pending',
    "createdByMemberId" TEXT,
    "hostPeerId" TEXT,
    "pausedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TeamConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamConnectionPeer" (
    "id" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "kind" "ConnectPeerKind" NOT NULL,
    "role" "ConnectPeerRole" NOT NULL,
    "status" "ConnectPeerStatus" NOT NULL DEFAULT 'invited',
    "statusReason" TEXT,
    "teamId" TEXT,
    "organizationId" TEXT,
    "displayName" TEXT NOT NULL,
    "avatarUrl" TEXT,
    "slackInstallationId" TEXT,
    "slackChannelId" TEXT,
    "slackChannelName" TEXT,
    "backfill" "ConnectBackfill" NOT NULL DEFAULT 'days30',
    "pausedUntil" TIMESTAMP(3),
    "joinedAt" TIMESTAMP(3),
    "disconnectedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TeamConnectionPeer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConnectInvite" (
    "id" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "createdByMemberId" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "consumedByPeerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConnectInvite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConnectDelivery" (
    "id" BIGSERIAL NOT NULL,
    "connectionId" TEXT NOT NULL,
    "sourcePeerId" TEXT NOT NULL,
    "targetPeerId" TEXT NOT NULL,
    "objectKind" "ConnectObjectKind" NOT NULL,
    "op" "ConnectOp" NOT NULL,
    "sourceRowId" TEXT NOT NULL,
    "sourceRootId" TEXT NOT NULL,
    "externalEventId" TEXT,
    "state" "ConnectDeliveryState" NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "attemptStartedAt" TIMESTAMP(3),
    "lastErrorCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "ConnectDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConnectObject" (
    "id" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "originPeerId" TEXT NOT NULL,
    "kind" "ConnectObjectKind" NOT NULL,
    "originRowId" TEXT NOT NULL,
    "rootObjectId" TEXT,
    "parentObjectId" TEXT,
    "retractedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConnectObject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConnectReplica" (
    "id" TEXT NOT NULL,
    "objectId" TEXT NOT NULL,
    "peerId" TEXT NOT NULL,
    "postId" TEXT,
    "commentId" TEXT,
    "slackTs" TEXT,
    "slackAnchorTs" TEXT,
    "contentHash" TEXT,
    "burstState" JSONB,
    "state" "ConnectReplicaState" NOT NULL DEFAULT 'live',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConnectReplica_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SlackInstallation" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "slackTeamId" TEXT NOT NULL,
    "slackTeamName" TEXT NOT NULL,
    "slackTeamDomain" TEXT,
    "slackTeamIconUrl" TEXT,
    "slackEnterpriseId" TEXT,
    "appId" TEXT NOT NULL,
    "botId" TEXT NOT NULL,
    "botUserId" TEXT NOT NULL,
    "scopes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "SlackInstallationStatus" NOT NULL DEFAULT 'pendingChannel',
    "installedBySlackUserId" TEXT NOT NULL,
    "lastEventAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SlackInstallation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SlackInstallationSecret" (
    "installationId" TEXT NOT NULL,
    "tokenEnvelope" TEXT NOT NULL,
    "rotatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SlackInstallationSecret_pkey" PRIMARY KEY ("installationId")
);

-- CreateTable
CREATE TABLE "ConnectSlackEvent" (
    "id" TEXT NOT NULL,
    "installationId" TEXT NOT NULL,
    "payload" JSONB,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConnectSlackEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamConnectionSecret" (
    "connectionId" TEXT NOT NULL,
    "linkNonce" TEXT NOT NULL,
    "rotatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeamConnectionSecret_pkey" PRIMARY KEY ("connectionId")
);

-- CreateTable
CREATE TABLE "ConnectLaneLease" (
    "peerId" TEXT NOT NULL,
    "owner" TEXT NOT NULL,
    "leaseUntil" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConnectLaneLease_pkey" PRIMARY KEY ("peerId")
);

-- CreateIndex
CREATE UNIQUE INDEX "TeamConnectionPeer_teamId_key" ON "TeamConnectionPeer"("teamId");

-- CreateIndex
CREATE INDEX "TeamConnectionPeer_slackInstallationId_slackChannelId_idx" ON "TeamConnectionPeer"("slackInstallationId", "slackChannelId");

-- CreateIndex
CREATE INDEX "TeamConnectionPeer_connectionId_status_idx" ON "TeamConnectionPeer"("connectionId", "status");

-- CreateIndex
CREATE INDEX "ConnectInvite_connectionId_idx" ON "ConnectInvite"("connectionId");

-- CreateIndex
CREATE INDEX "ConnectDelivery_targetPeerId_state_id_idx" ON "ConnectDelivery"("targetPeerId", "state", "id");

-- CreateIndex
CREATE INDEX "ConnectDelivery_state_finishedAt_idx" ON "ConnectDelivery"("state", "finishedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ConnectDelivery_sourcePeerId_targetPeerId_externalEventId_key" ON "ConnectDelivery"("sourcePeerId", "targetPeerId", "externalEventId");

-- CreateIndex
CREATE INDEX "ConnectObject_rootObjectId_idx" ON "ConnectObject"("rootObjectId");

-- CreateIndex
CREATE INDEX "ConnectObject_parentObjectId_idx" ON "ConnectObject"("parentObjectId");

-- CreateIndex
CREATE UNIQUE INDEX "ConnectObject_originPeerId_originRowId_key" ON "ConnectObject"("originPeerId", "originRowId");

-- CreateIndex
CREATE UNIQUE INDEX "ConnectReplica_postId_key" ON "ConnectReplica"("postId");

-- CreateIndex
CREATE UNIQUE INDEX "ConnectReplica_commentId_key" ON "ConnectReplica"("commentId");

-- CreateIndex
CREATE UNIQUE INDEX "ConnectReplica_objectId_peerId_key" ON "ConnectReplica"("objectId", "peerId");

-- CreateIndex
CREATE UNIQUE INDEX "ConnectReplica_peerId_slackTs_key" ON "ConnectReplica"("peerId", "slackTs");

-- CreateIndex
CREATE INDEX "SlackInstallation_slackTeamId_idx" ON "SlackInstallation"("slackTeamId");

-- CreateIndex
CREATE UNIQUE INDEX "SlackInstallation_organizationId_slackTeamId_key" ON "SlackInstallation"("organizationId", "slackTeamId");

-- CreateIndex
CREATE INDEX "ConnectSlackEvent_receivedAt_idx" ON "ConnectSlackEvent"("receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Actor_sourcePeerId_externalUserId_key" ON "Actor"("sourcePeerId", "externalUserId");

-- CreateIndex
CREATE INDEX "SlackImportPerson_slackTeamId_idx" ON "SlackImportPerson"("slackTeamId");

-- AddForeignKey
ALTER TABLE "Actor" ADD CONSTRAINT "Actor_sourcePeerId_fkey" FOREIGN KEY ("sourcePeerId") REFERENCES "TeamConnectionPeer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Actor" ADD CONSTRAINT "Actor_claimedByMemberId_fkey" FOREIGN KEY ("claimedByMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamConnection" ADD CONSTRAINT "TeamConnection_createdByMemberId_fkey" FOREIGN KEY ("createdByMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamConnectionPeer" ADD CONSTRAINT "TeamConnectionPeer_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "TeamConnection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamConnectionPeer" ADD CONSTRAINT "TeamConnectionPeer_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamConnectionPeer" ADD CONSTRAINT "TeamConnectionPeer_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamConnectionPeer" ADD CONSTRAINT "TeamConnectionPeer_slackInstallationId_fkey" FOREIGN KEY ("slackInstallationId") REFERENCES "SlackInstallation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConnectInvite" ADD CONSTRAINT "ConnectInvite_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "TeamConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConnectInvite" ADD CONSTRAINT "ConnectInvite_createdByMemberId_fkey" FOREIGN KEY ("createdByMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConnectDelivery" ADD CONSTRAINT "ConnectDelivery_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "TeamConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConnectDelivery" ADD CONSTRAINT "ConnectDelivery_sourcePeerId_fkey" FOREIGN KEY ("sourcePeerId") REFERENCES "TeamConnectionPeer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConnectDelivery" ADD CONSTRAINT "ConnectDelivery_targetPeerId_fkey" FOREIGN KEY ("targetPeerId") REFERENCES "TeamConnectionPeer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConnectObject" ADD CONSTRAINT "ConnectObject_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "TeamConnection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConnectObject" ADD CONSTRAINT "ConnectObject_originPeerId_fkey" FOREIGN KEY ("originPeerId") REFERENCES "TeamConnectionPeer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConnectReplica" ADD CONSTRAINT "ConnectReplica_objectId_fkey" FOREIGN KEY ("objectId") REFERENCES "ConnectObject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConnectReplica" ADD CONSTRAINT "ConnectReplica_peerId_fkey" FOREIGN KEY ("peerId") REFERENCES "TeamConnectionPeer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConnectReplica" ADD CONSTRAINT "ConnectReplica_postId_fkey" FOREIGN KEY ("postId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConnectReplica" ADD CONSTRAINT "ConnectReplica_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "TeamMessageBoardPostComment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlackInstallation" ADD CONSTRAINT "SlackInstallation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlackInstallationSecret" ADD CONSTRAINT "SlackInstallationSecret_installationId_fkey" FOREIGN KEY ("installationId") REFERENCES "SlackInstallation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConnectSlackEvent" ADD CONSTRAINT "ConnectSlackEvent_installationId_fkey" FOREIGN KEY ("installationId") REFERENCES "SlackInstallation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamConnectionSecret" ADD CONSTRAINT "TeamConnectionSecret_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "TeamConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConnectLaneLease" ADD CONSTRAINT "ConnectLaneLease_peerId_fkey" FOREIGN KEY ("peerId") REFERENCES "TeamConnectionPeer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

