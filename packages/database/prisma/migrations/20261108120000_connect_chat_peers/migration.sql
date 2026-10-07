-- Generalise the Slack Connect peer into a provider-neutral chat peer (Slack | Discord),
-- and add channel rosters, Discord webhook secrets and signed-in viewer sessions.
CREATE TYPE "ConnectChatProvider" AS ENUM ('slack', 'discord');
CREATE TYPE "ConnectChatChannelKind" AS ENUM ('text', 'announcement', 'forum', 'media');
CREATE TYPE "ConnectChannelMemberState" AS ENUM ('present', 'left');
ALTER TYPE "SlackInstallationStatus" RENAME TO "ConnectChatInstallationStatus";
ALTER TYPE "ConnectPeerKind" ADD VALUE 'discord';

DROP INDEX IF EXISTS "TeamConnectionPeer_live_slack_channel_key";

ALTER TABLE "SlackInstallation" RENAME TO "ConnectChatInstallation";
ALTER TABLE "ConnectChatInstallation" RENAME COLUMN "slackTeamId" TO "externalWorkspaceId";
ALTER TABLE "ConnectChatInstallation" RENAME COLUMN "slackTeamName" TO "externalWorkspaceName";
ALTER TABLE "ConnectChatInstallation" RENAME COLUMN "slackTeamDomain" TO "externalWorkspaceDomain";
ALTER TABLE "ConnectChatInstallation" RENAME COLUMN "slackTeamIconUrl" TO "externalWorkspaceIconUrl";
ALTER TABLE "ConnectChatInstallation" RENAME COLUMN "installedBySlackUserId" TO "installedByExternalUserId";
ALTER TABLE "ConnectChatInstallation" ALTER COLUMN "botId" DROP NOT NULL;
ALTER TABLE "ConnectChatInstallation" ADD COLUMN "provider" "ConnectChatProvider" NOT NULL DEFAULT 'slack';
ALTER TABLE "ConnectChatInstallation" ALTER COLUMN "provider" DROP DEFAULT;
ALTER TABLE "ConnectChatInstallation" RENAME CONSTRAINT "SlackInstallation_pkey" TO "ConnectChatInstallation_pkey";
ALTER TABLE "ConnectChatInstallation" RENAME CONSTRAINT "SlackInstallation_organizationId_fkey" TO "ConnectChatInstallation_organizationId_fkey";
DROP INDEX "SlackInstallation_organizationId_slackTeamId_key";
DROP INDEX "SlackInstallation_slackTeamId_idx";
CREATE UNIQUE INDEX "ConnectChatInstallation_organizationId_provider_externalWor_key" ON "ConnectChatInstallation"("organizationId", "provider", "externalWorkspaceId");
CREATE INDEX "ConnectChatInstallation_provider_externalWorkspaceId_idx" ON "ConnectChatInstallation"("provider", "externalWorkspaceId");

ALTER TABLE "SlackInstallationSecret" RENAME TO "ConnectChatInstallationSecret";
ALTER TABLE "ConnectChatInstallationSecret" RENAME CONSTRAINT "SlackInstallationSecret_pkey" TO "ConnectChatInstallationSecret_pkey";
ALTER TABLE "ConnectChatInstallationSecret" RENAME CONSTRAINT "SlackInstallationSecret_installationId_fkey" TO "ConnectChatInstallationSecret_installationId_fkey";

ALTER TABLE "ConnectSlackEvent" RENAME TO "ConnectChatEvent";
ALTER TABLE "ConnectChatEvent" ADD COLUMN "provider" "ConnectChatProvider" NOT NULL DEFAULT 'slack';
ALTER TABLE "ConnectChatEvent" ALTER COLUMN "provider" DROP DEFAULT;
ALTER TABLE "ConnectChatEvent" RENAME CONSTRAINT "ConnectSlackEvent_pkey" TO "ConnectChatEvent_pkey";
ALTER TABLE "ConnectChatEvent" RENAME CONSTRAINT "ConnectSlackEvent_installationId_fkey" TO "ConnectChatEvent_installationId_fkey";
ALTER INDEX "ConnectSlackEvent_receivedAt_idx" RENAME TO "ConnectChatEvent_receivedAt_idx";

ALTER TABLE "TeamConnectionPeer" RENAME COLUMN "slackInstallationId" TO "chatInstallationId";
ALTER TABLE "TeamConnectionPeer" RENAME COLUMN "slackChannelId" TO "chatChannelId";
ALTER TABLE "TeamConnectionPeer" RENAME COLUMN "slackChannelName" TO "chatChannelName";
ALTER TABLE "TeamConnectionPeer" RENAME COLUMN "slackNoticeTs" TO "chatNoticeMessageId";
ALTER TABLE "TeamConnectionPeer" ADD COLUMN "chatChannelKind" "ConnectChatChannelKind",
ADD COLUMN "chatDefaultTagId" TEXT,
ADD COLUMN "chatCursorMessageId" TEXT,
ADD COLUMN "rosterCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "rosterSyncedAt" TIMESTAMP(3),
ADD COLUMN "rosterFrozenAt" TIMESTAMP(3);
UPDATE "TeamConnectionPeer" SET "chatChannelKind" = 'text' WHERE "kind" = 'slack';
UPDATE "TeamConnectionPeer" SET "statusReason" = 'stayed_on_chat' WHERE "statusReason" = 'stayed_in_slack';
ALTER TABLE "TeamConnectionPeer" RENAME CONSTRAINT "TeamConnectionPeer_slackInstallationId_fkey" TO "TeamConnectionPeer_chatInstallationId_fkey";
ALTER INDEX "TeamConnectionPeer_slackInstallationId_slackChannelId_idx" RENAME TO "TeamConnectionPeer_chatInstallationId_chatChannelId_idx";

ALTER TABLE "ConnectReplica" RENAME COLUMN "slackTs" TO "chatMessageId";
ALTER TABLE "ConnectReplica" RENAME COLUMN "slackAnchorTs" TO "chatAnchorId";
ALTER TABLE "ConnectReplica" ADD COLUMN "chatThreadId" TEXT;
ALTER INDEX "ConnectReplica_peerId_slackTs_key" RENAME TO "ConnectReplica_peerId_chatMessageId_key";
UPDATE "ConnectReplica"
SET "burstState" = ("burstState" - 'anchorTs' - 'memberTs')
  || jsonb_build_object('anchorId', "burstState" -> 'anchorTs', 'memberIds', "burstState" -> 'memberTs')
WHERE "burstState" ? 'anchorTs';

CREATE TABLE "ConnectChatPeerSecret" (
    "peerId" TEXT NOT NULL,
    "webhookId" TEXT NOT NULL,
    "webhookTokenEnvelope" TEXT NOT NULL,
    "rotatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConnectChatPeerSecret_pkey" PRIMARY KEY ("peerId")
);

CREATE TABLE "ConnectChannelMember" (
    "id" TEXT NOT NULL,
    "peerId" TEXT NOT NULL,
    "externalUserId" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "avatarUrl" TEXT,
    "isBot" BOOLEAN NOT NULL DEFAULT false,
    "state" "ConnectChannelMemberState" NOT NULL DEFAULT 'present',
    "joinedAt" TIMESTAMP(3),
    "leftAt" TIMESTAMP(3),
    "forgottenAt" TIMESTAMP(3),
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConnectChannelMember_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ConnectViewerSession" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "peerId" TEXT NOT NULL,
    "provider" "ConnectChatProvider" NOT NULL,
    "externalUserId" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "avatarUrl" TEXT,
    "linkNonceHash" TEXT NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConnectViewerSession_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ConnectChannelMember_peerId_state_displayName_idx" ON "ConnectChannelMember"("peerId", "state", "displayName");
CREATE INDEX "ConnectChannelMember_actorId_idx" ON "ConnectChannelMember"("actorId");
CREATE UNIQUE INDEX "ConnectChannelMember_peerId_externalUserId_key" ON "ConnectChannelMember"("peerId", "externalUserId");
CREATE UNIQUE INDEX "ConnectViewerSession_tokenHash_key" ON "ConnectViewerSession"("tokenHash");
CREATE INDEX "ConnectViewerSession_connectionId_idx" ON "ConnectViewerSession"("connectionId");
CREATE INDEX "ConnectViewerSession_peerId_externalUserId_idx" ON "ConnectViewerSession"("peerId", "externalUserId");
CREATE INDEX "ConnectViewerSession_expiresAt_idx" ON "ConnectViewerSession"("expiresAt");

ALTER TABLE "ConnectChatPeerSecret" ADD CONSTRAINT "ConnectChatPeerSecret_peerId_fkey" FOREIGN KEY ("peerId") REFERENCES "TeamConnectionPeer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ConnectChannelMember" ADD CONSTRAINT "ConnectChannelMember_peerId_fkey" FOREIGN KEY ("peerId") REFERENCES "TeamConnectionPeer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ConnectChannelMember" ADD CONSTRAINT "ConnectChannelMember_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "Actor"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ConnectViewerSession" ADD CONSTRAINT "ConnectViewerSession_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "TeamConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ConnectViewerSession" ADD CONSTRAINT "ConnectViewerSession_peerId_fkey" FOREIGN KEY ("peerId") REFERENCES "TeamConnectionPeer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- db-object connect_capture_call sha256:bff8a453835f1492695fe327ea5c924dc440020ec66d05a93d2704fc0dee2a24
CREATE OR REPLACE FUNCTION "connect_capture_call"() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF connect_capture_skipped() THEN
    RETURN NULL;
  END IF;

  IF TG_OP = 'INSERT' THEN
    PERFORM connect_enqueue(NEW."teamId", 'call', NEW."id", NEW."postId", 'insert');

    RETURN NULL;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF NOT EXISTS (SELECT 1 FROM "Team" WHERE "id" = OLD."teamId")
      OR NOT EXISTS (SELECT 1 FROM "TeamMessageBoardPost" WHERE "id" = OLD."postId")
      OR NOT EXISTS (SELECT 1 FROM "member" WHERE "id" = OLD."createdById") THEN
      RETURN NULL;
    END IF;

    PERFORM connect_enqueue(OLD."teamId", 'call', OLD."id", OLD."postId", 'delete');

    RETURN NULL;
  END IF;

  IF OLD."status" IS DISTINCT FROM NEW."status" OR OLD."title" IS DISTINCT FROM NEW."title" OR OLD."scheduledFor" IS DISTINCT FROM NEW."scheduledFor" OR OLD."durationMinutes" IS DISTINCT FROM NEW."durationMinutes" OR OLD."timeZone" IS DISTINCT FROM NEW."timeZone" OR OLD."startedAt" IS DISTINCT FROM NEW."startedAt" OR OLD."endedAt" IS DISTINCT FROM NEW."endedAt" OR OLD."shareToken" IS DISTINCT FROM NEW."shareToken" THEN
    PERFORM connect_enqueue_coalesced(NEW."teamId", 'call', NEW."id", NEW."postId", NULL);
  ELSIF OLD."presentCount" IS DISTINCT FROM NEW."presentCount" OR OLD."processingStatus" IS DISTINCT FROM NEW."processingStatus" OR OLD."degraded" IS DISTINCT FROM NEW."degraded" OR OLD."summary" IS DISTINCT FROM NEW."summary" OR OLD."recapDeletedAt" IS DISTINCT FROM NEW."recapDeletedAt" THEN
    PERFORM connect_enqueue_coalesced(NEW."teamId", 'call', NEW."id", NEW."postId", 'reintersect');
  END IF;

  IF OLD."summary" IS DISTINCT FROM NEW."summary" OR OLD."recapDeletedAt" IS DISTINCT FROM NEW."recapDeletedAt" THEN
    PERFORM connect_enqueue_coalesced(NEW."teamId", 'callSummary', NEW."id", NEW."postId", 'slack');
    PERFORM connect_enqueue_coalesced(NEW."teamId", 'callSummary', NEW."id", NEW."postId", 'discord');
  END IF;

  RETURN NULL;
END;
$fn$;

-- db-object connect_capture_post_resolution sha256:da9324c76f4f2010ecae6ac905a43f61bac509c29b43448fffac3390745221f8
CREATE OR REPLACE FUNCTION "connect_capture_post_resolution"() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF connect_capture_skipped() THEN
    RETURN NULL;
  END IF;

  IF EXISTS (
    SELECT 1 FROM "TeamConnectionPeer"
    WHERE "teamId" = NEW."teamId" AND "role" = 'host'
  ) THEN
    PERFORM connect_enqueue_coalesced(NEW."teamId", 'decision', NEW."id", NEW."id", 'slack');
    PERFORM connect_enqueue_coalesced(NEW."teamId", 'decision', NEW."id", NEW."id", 'discord');
  END IF;

  RETURN NULL;
END;
$fn$;

-- db-object TeamConnectionPeer_live_chat_channel_key sha256:54cc96fa2f2ad40d1c75a9e13a1ce123a73a9cab242241b7535bc974c2f917b8
DROP INDEX IF EXISTS "TeamConnectionPeer_live_chat_channel_key";
CREATE UNIQUE INDEX "TeamConnectionPeer_live_chat_channel_key" ON "TeamConnectionPeer" ("chatInstallationId", "chatChannelId") WHERE "chatChannelId" IS NOT NULL AND "status" IN ('invited', 'active', 'paused');
