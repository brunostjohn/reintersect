-- Slack import: wizard state, the private download queue, the read-only archive, and imported actors.
ALTER TABLE "Actor" DROP CONSTRAINT "Actor_shape_check";
ALTER TABLE "Actor" ADD CONSTRAINT "Actor_shape_check" CHECK (
    ("kind" = 'member' AND "memberId" = "id" AND "appStreamId" IS NULL AND "personaKey" IS NULL)
    OR ("kind" = 'app' AND "memberId" IS NULL AND "appStreamId" IS NOT NULL AND "personaKey" IS NOT NULL)
    OR ("kind" = 'imported' AND "memberId" IS NULL AND "appStreamId" IS NULL AND "personaKey" IS NULL AND "displayName" IS NOT NULL)
);

-- CreateEnum
CREATE TYPE "SlackImportSource" AS ENUM ('oauth', 'export');

-- CreateEnum
CREATE TYPE "SlackImportStatus" AS ENUM ('active', 'completed', 'cancelled', 'failed');

-- CreateEnum
CREATE TYPE "SlackImportWizardStep" AS ENUM ('connect', 'circles', 'people', 'announce', 'extras', 'export', 'done');

-- CreateEnum
CREATE TYPE "SlackImportTrackStatus" AS ENUM ('idle', 'queued', 'running', 'completed', 'failed', 'skipped');

-- CreateEnum
CREATE TYPE "SlackImportStage" AS ENUM ('oauth', 'snapshot', 'proposal', 'export', 'messages', 'extras', 'files', 'finalize');

-- CreateEnum
CREATE TYPE "SlackImportFailureCode" AS ENUM ('slackAccessDenied', 'slackAuthRevoked', 'slackScopeMissing', 'slackEnterpriseUnsupported', 'slackRateLimited', 'slackUnavailable', 'exportInvalid', 'exportWorkspaceMismatch', 'exportTooLarge', 'storageUnavailable', 'internal');

-- CreateEnum
CREATE TYPE "SlackImportChannelDecision" AS ENUM ('keep', 'merge', 'skip');

-- CreateEnum
CREATE TYPE "SlackImportChannelSkipReason" AS ENUM ('archived', 'empty', 'botFeed', 'private', 'user');

-- CreateEnum
CREATE TYPE "SlackImportInviteDecision" AS ENUM ('invite', 'skip', 'existing', 'excluded');

-- CreateEnum
CREATE TYPE "SlackImportInviteStatus" AS ENUM ('notInvited', 'invited', 'failed', 'alreadyMember');

-- CreateEnum
CREATE TYPE "SlackImportExportPartStatus" AS ENUM ('reserved', 'uploaded', 'inspecting', 'inspected', 'importing', 'imported', 'failed');

-- CreateEnum
CREATE TYPE "SlackImportFileStatus" AS ENUM ('pending', 'downloading', 'uploaded', 'skipped', 'failed');

-- CreateEnum
CREATE TYPE "SlackImportFileSkipReason" AS ENUM ('tombstone', 'hiddenByLimit', 'external', 'tooLarge', 'quotaExceeded', 'notFound', 'forbidden');

-- CreateEnum
CREATE TYPE "SlackArchiveMessageKind" AS ENUM ('message', 'threadParent', 'threadReply', 'broadcast');

-- AlterEnum
ALTER TYPE "UploadLocation" ADD VALUE 'SlackArchive';

-- CreateTable
CREATE TABLE "SlackImport" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "activeOrganizationId" TEXT,
    "createdByMemberId" TEXT,
    "source" "SlackImportSource" NOT NULL,
    "status" "SlackImportStatus" NOT NULL DEFAULT 'active',
    "wizardStep" "SlackImportWizardStep" NOT NULL DEFAULT 'connect',
    "slackTeamId" TEXT,
    "slackTeamName" TEXT,
    "slackTeamDomain" TEXT,
    "slackEmailDomain" TEXT,
    "slackTeamIconUrl" TEXT,
    "connectedAt" TIMESTAMP(3),
    "tokenRevokedAt" TIMESTAMP(3),
    "windowDays" INTEGER NOT NULL DEFAULT 90,
    "windowStartAt" TIMESTAMP(3),
    "windowEndAt" TIMESTAMP(3),
    "includeBookmarks" BOOLEAN NOT NULL DEFAULT true,
    "includePins" BOOLEAN NOT NULL DEFAULT true,
    "includeEmoji" BOOLEAN NOT NULL DEFAULT true,
    "circlesConfirmedAt" TIMESTAMP(3),
    "peopleConfirmedAt" TIMESTAMP(3),
    "announcedAt" TIMESTAMP(3),
    "optionsConfirmedAt" TIMESTAMP(3),
    "snapshotStatus" "SlackImportTrackStatus" NOT NULL DEFAULT 'idle',
    "proposalStatus" "SlackImportTrackStatus" NOT NULL DEFAULT 'idle',
    "extrasStatus" "SlackImportTrackStatus" NOT NULL DEFAULT 'idle',
    "messagesStatus" "SlackImportTrackStatus" NOT NULL DEFAULT 'idle',
    "filesStatus" "SlackImportTrackStatus" NOT NULL DEFAULT 'idle',
    "channelCount" INTEGER NOT NULL DEFAULT 0,
    "personCount" INTEGER NOT NULL DEFAULT 0,
    "invitedCount" INTEGER NOT NULL DEFAULT 0,
    "messagesImported" INTEGER NOT NULL DEFAULT 0,
    "threadsImported" INTEGER NOT NULL DEFAULT 0,
    "repliesImported" INTEGER NOT NULL DEFAULT 0,
    "conversationsPromoted" INTEGER NOT NULL DEFAULT 0,
    "filesTotal" INTEGER NOT NULL DEFAULT 0,
    "filesDownloaded" INTEGER NOT NULL DEFAULT 0,
    "filesSkipped" INTEGER NOT NULL DEFAULT 0,
    "filesFailed" INTEGER NOT NULL DEFAULT 0,
    "filesBytes" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "bookmarksImported" INTEGER NOT NULL DEFAULT 0,
    "customEmojiCount" INTEGER NOT NULL DEFAULT 0,
    "customEmojiImported" INTEGER NOT NULL DEFAULT 0,
    "customEmojiSkipped" INTEGER NOT NULL DEFAULT 0,
    "keepExport" BOOLEAN NOT NULL DEFAULT true,
    "huddleTranscriptCount" INTEGER NOT NULL DEFAULT 0,
    "groupDmCount" INTEGER NOT NULL DEFAULT 0,
    "dmMessagesImported" INTEGER NOT NULL DEFAULT 0,
    "dmConversationsImported" INTEGER NOT NULL DEFAULT 0,
    "avatarsImported" INTEGER NOT NULL DEFAULT 0,
    "logoAppliedAt" TIMESTAMP(3),
    "detectedIntegrations" JSONB NOT NULL DEFAULT '[]',
    "failedStage" "SlackImportStage",
    "failureCode" "SlackImportFailureCode",
    "rateLimitedUntil" TIMESTAMP(3),
    "filesNextRunAt" TIMESTAMP(3),
    "filesEstimatedEndAt" TIMESTAMP(3),
    "messagesStartedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "dismissedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SlackImport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SlackImportPrivate" (
    "importId" TEXT NOT NULL,
    "tokenEnvelope" TEXT,
    "slackUserId" TEXT,
    "tokenScopes" TEXT,
    "emojiManifest" JSONB,
    "proposalPromptVersion" TEXT,
    "proposalModel" TEXT,
    "proposalSource" TEXT,
    "proposalCostUsd" DOUBLE PRECISION,
    "proposalRequestCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SlackImportPrivate_pkey" PRIMARY KEY ("importId")
);

-- CreateTable
CREATE TABLE "SlackImportGroup" (
    "id" TEXT NOT NULL,
    "importId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "emoji" TEXT NOT NULL,
    "isGeneral" BOOLEAN NOT NULL DEFAULT false,
    "proposedReason" TEXT,
    "position" INTEGER NOT NULL,
    "confirmed" BOOLEAN NOT NULL DEFAULT false,
    "teamId" TEXT,
    "promotionCompletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SlackImportGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SlackImportChannel" (
    "id" TEXT NOT NULL,
    "importId" TEXT NOT NULL,
    "slackChannelId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "topic" TEXT NOT NULL DEFAULT '',
    "purpose" TEXT NOT NULL DEFAULT '',
    "memberCount" INTEGER,
    "memberSlackIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "isPrivate" BOOLEAN NOT NULL DEFAULT false,
    "isGeneral" BOOLEAN NOT NULL DEFAULT false,
    "slackCreatedAt" TIMESTAMP(3),
    "activeDaysInWindow" INTEGER,
    "newestMessageAt" TIMESTAMP(3),
    "decision" "SlackImportChannelDecision" NOT NULL DEFAULT 'keep',
    "skipReason" "SlackImportChannelSkipReason",
    "proposedReason" TEXT,
    "groupId" TEXT,
    "pinnedMessageTs" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "messagesImported" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SlackImportChannel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SlackImportPerson" (
    "id" TEXT NOT NULL,
    "importId" TEXT NOT NULL,
    "slackUserId" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "realName" TEXT NOT NULL DEFAULT '',
    "title" TEXT NOT NULL DEFAULT '',
    "avatarUrl" TEXT,
    "avatarKey" TEXT,
    "isBot" BOOLEAN NOT NULL DEFAULT false,
    "isDeleted" BOOLEAN NOT NULL DEFAULT false,
    "isGuest" BOOLEAN NOT NULL DEFAULT false,
    "isAdmin" BOOLEAN NOT NULL DEFAULT false,
    "isPlaceholder" BOOLEAN NOT NULL DEFAULT false,
    "tz" TEXT,
    "matchedUserId" TEXT,
    "matchedMemberId" TEXT,
    "actorId" TEXT,
    "inviteDecision" "SlackImportInviteDecision" NOT NULL DEFAULT 'skip',
    "inviteStatus" "SlackImportInviteStatus" NOT NULL DEFAULT 'notInvited',
    "invitationId" TEXT,
    "invitedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SlackImportPerson_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SlackImportPersonContact" (
    "personId" TEXT NOT NULL,
    "email" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SlackImportPersonContact_pkey" PRIMARY KEY ("personId")
);

-- CreateTable
CREATE TABLE "SlackImportExportPart" (
    "id" TEXT NOT NULL,
    "importId" TEXT NOT NULL,
    "uploadedByMemberId" TEXT,
    "objectKey" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "sizeBytes" DOUBLE PRECISION NOT NULL,
    "status" "SlackImportExportPartStatus" NOT NULL DEFAULT 'reserved',
    "failureCode" "SlackImportFailureCode",
    "slackTeamId" TEXT,
    "channelCount" INTEGER,
    "dayFileCount" INTEGER,
    "newestMessageAt" TIMESTAMP(3),
    "uploadedAt" TIMESTAMP(3),
    "inspectedAt" TIMESTAMP(3),
    "importedAt" TIMESTAMP(3),
    "objectDeletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SlackImportExportPart_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SlackImportFile" (
    "id" TEXT NOT NULL,
    "importId" TEXT NOT NULL,
    "slackFileId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mimetype" TEXT NOT NULL,
    "filetype" TEXT,
    "sizeBytes" DOUBLE PRECISION NOT NULL,
    "mode" TEXT,
    "isExternal" BOOLEAN NOT NULL DEFAULT false,
    "urlPrivateDownload" TEXT,
    "permalink" TEXT,
    "firstMessageId" TEXT NOT NULL,
    "messageAt" TIMESTAMP(3) NOT NULL,
    "priority" INTEGER NOT NULL DEFAULT 1,
    "status" "SlackImportFileStatus" NOT NULL DEFAULT 'pending',
    "skipReason" "SlackImportFileSkipReason",
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3),
    "lastErrorCode" TEXT,
    "fileUploadId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SlackImportFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SlackImportBookmark" (
    "id" TEXT NOT NULL,
    "importId" TEXT NOT NULL,
    "slackChannelId" TEXT NOT NULL,
    "slackBookmarkId" TEXT NOT NULL,
    "teamBookmarkId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SlackImportBookmark_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SlackArchiveMessage" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "importId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "slackChannelId" TEXT NOT NULL,
    "slackChannelName" TEXT NOT NULL,
    "ts" TEXT NOT NULL,
    "threadTs" TEXT,
    "kind" "SlackArchiveMessageKind" NOT NULL,
    "authorId" TEXT,
    "authorSlackUserId" TEXT,
    "content" JSONB,
    "plainText" TEXT NOT NULL,
    "reactions" JSONB NOT NULL DEFAULT '[]',
    "replyCount" INTEGER NOT NULL DEFAULT 0,
    "latestReplyAt" TIMESTAMP(3),
    "editedAt" TIMESTAMP(3),
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "outsideWindow" BOOLEAN NOT NULL DEFAULT false,
    "postId" TEXT,
    "commentId" TEXT,
    "promotedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL,
    "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SlackArchiveMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SlackArchiveMessageFile" (
    "id" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "importId" TEXT NOT NULL,
    "slackFileId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "mimetype" TEXT NOT NULL,
    "sizeBytes" DOUBLE PRECISION NOT NULL,
    "mode" TEXT,
    "permalink" TEXT,
    "status" "SlackImportFileStatus" NOT NULL,
    "fileUploadId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SlackArchiveMessageFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SlackImportDirectMessage" (
    "id" TEXT NOT NULL,
    "importId" TEXT NOT NULL,
    "slackDmId" TEXT NOT NULL,
    "fromSlackUserId" TEXT NOT NULL,
    "toSlackUserId" TEXT NOT NULL,
    "ts" TEXT NOT NULL,
    "content" JSONB,
    "plainText" TEXT NOT NULL,
    "reactions" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "materializedMessageId" TEXT,
    "materializedAt" TIMESTAMP(3),

    CONSTRAINT "SlackImportDirectMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SlackImport_activeOrganizationId_key" ON "SlackImport"("activeOrganizationId");

-- CreateIndex
CREATE INDEX "SlackImport_organizationId_createdAt_idx" ON "SlackImport"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "SlackImport_status_updatedAt_idx" ON "SlackImport"("status", "updatedAt");

-- CreateIndex
CREATE INDEX "SlackImportGroup_importId_position_idx" ON "SlackImportGroup"("importId", "position");

-- CreateIndex
CREATE INDEX "SlackImportGroup_teamId_idx" ON "SlackImportGroup"("teamId");

-- CreateIndex
CREATE INDEX "SlackImportChannel_groupId_idx" ON "SlackImportChannel"("groupId");

-- CreateIndex
CREATE UNIQUE INDEX "SlackImportChannel_importId_slackChannelId_key" ON "SlackImportChannel"("importId", "slackChannelId");

-- CreateIndex
CREATE UNIQUE INDEX "SlackImportPerson_actorId_key" ON "SlackImportPerson"("actorId");

-- CreateIndex
CREATE INDEX "SlackImportPerson_matchedUserId_idx" ON "SlackImportPerson"("matchedUserId");

-- CreateIndex
CREATE INDEX "SlackImportPerson_matchedMemberId_idx" ON "SlackImportPerson"("matchedMemberId");

-- CreateIndex
CREATE UNIQUE INDEX "SlackImportPerson_importId_slackUserId_key" ON "SlackImportPerson"("importId", "slackUserId");

-- CreateIndex
CREATE INDEX "SlackImportPersonContact_email_idx" ON "SlackImportPersonContact"("email");

-- CreateIndex
CREATE UNIQUE INDEX "SlackImportExportPart_objectKey_key" ON "SlackImportExportPart"("objectKey");

-- CreateIndex
CREATE INDEX "SlackImportExportPart_importId_createdAt_idx" ON "SlackImportExportPart"("importId", "createdAt");

-- CreateIndex
CREATE INDEX "SlackImportExportPart_uploadedByMemberId_idx" ON "SlackImportExportPart"("uploadedByMemberId");

-- CreateIndex
CREATE UNIQUE INDEX "SlackImportFile_fileUploadId_key" ON "SlackImportFile"("fileUploadId");

-- CreateIndex
CREATE INDEX "SlackImportFile_importId_status_priority_messageAt_idx" ON "SlackImportFile"("importId", "status", "priority", "messageAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "SlackImportFile_importId_slackFileId_key" ON "SlackImportFile"("importId", "slackFileId");

-- CreateIndex
CREATE UNIQUE INDEX "SlackImportBookmark_teamBookmarkId_key" ON "SlackImportBookmark"("teamBookmarkId");

-- CreateIndex
CREATE UNIQUE INDEX "SlackImportBookmark_importId_slackBookmarkId_key" ON "SlackImportBookmark"("importId", "slackBookmarkId");

-- CreateIndex
CREATE UNIQUE INDEX "SlackArchiveMessage_postId_key" ON "SlackArchiveMessage"("postId");

-- CreateIndex
CREATE UNIQUE INDEX "SlackArchiveMessage_commentId_key" ON "SlackArchiveMessage"("commentId");

-- CreateIndex
CREATE INDEX "SlackArchiveMessage_teamId_createdAt_idx" ON "SlackArchiveMessage"("teamId", "createdAt");

-- CreateIndex
CREATE INDEX "SlackArchiveMessage_teamId_slackChannelId_createdAt_idx" ON "SlackArchiveMessage"("teamId", "slackChannelId", "createdAt");

-- CreateIndex
CREATE INDEX "SlackArchiveMessage_importId_slackChannelId_threadTs_create_idx" ON "SlackArchiveMessage"("importId", "slackChannelId", "threadTs", "createdAt");

-- CreateIndex
CREATE INDEX "SlackArchiveMessage_authorId_idx" ON "SlackArchiveMessage"("authorId");

-- CreateIndex
CREATE UNIQUE INDEX "SlackArchiveMessage_importId_slackChannelId_ts_key" ON "SlackArchiveMessage"("importId", "slackChannelId", "ts");

-- CreateIndex
CREATE INDEX "SlackArchiveMessageFile_importId_slackFileId_idx" ON "SlackArchiveMessageFile"("importId", "slackFileId");

-- CreateIndex
CREATE INDEX "SlackArchiveMessageFile_fileUploadId_idx" ON "SlackArchiveMessageFile"("fileUploadId");

-- CreateIndex
CREATE UNIQUE INDEX "SlackArchiveMessageFile_messageId_slackFileId_key" ON "SlackArchiveMessageFile"("messageId", "slackFileId");

-- CreateIndex
CREATE UNIQUE INDEX "SlackImportDirectMessage_materializedMessageId_key" ON "SlackImportDirectMessage"("materializedMessageId");

-- CreateIndex
CREATE INDEX "SlackImportDirectMessage_importId_fromSlackUserId_toSlackUs_idx" ON "SlackImportDirectMessage"("importId", "fromSlackUserId", "toSlackUserId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "SlackImportDirectMessage_importId_slackDmId_ts_key" ON "SlackImportDirectMessage"("importId", "slackDmId", "ts");

-- AddForeignKey
ALTER TABLE "SlackImport" ADD CONSTRAINT "SlackImport_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlackImport" ADD CONSTRAINT "SlackImport_createdByMemberId_fkey" FOREIGN KEY ("createdByMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlackImportPrivate" ADD CONSTRAINT "SlackImportPrivate_importId_fkey" FOREIGN KEY ("importId") REFERENCES "SlackImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlackImportGroup" ADD CONSTRAINT "SlackImportGroup_importId_fkey" FOREIGN KEY ("importId") REFERENCES "SlackImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlackImportGroup" ADD CONSTRAINT "SlackImportGroup_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlackImportChannel" ADD CONSTRAINT "SlackImportChannel_importId_fkey" FOREIGN KEY ("importId") REFERENCES "SlackImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlackImportChannel" ADD CONSTRAINT "SlackImportChannel_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "SlackImportGroup"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlackImportPerson" ADD CONSTRAINT "SlackImportPerson_importId_fkey" FOREIGN KEY ("importId") REFERENCES "SlackImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlackImportPerson" ADD CONSTRAINT "SlackImportPerson_matchedUserId_fkey" FOREIGN KEY ("matchedUserId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlackImportPerson" ADD CONSTRAINT "SlackImportPerson_matchedMemberId_fkey" FOREIGN KEY ("matchedMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlackImportPerson" ADD CONSTRAINT "SlackImportPerson_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "Actor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlackImportPersonContact" ADD CONSTRAINT "SlackImportPersonContact_personId_fkey" FOREIGN KEY ("personId") REFERENCES "SlackImportPerson"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlackImportExportPart" ADD CONSTRAINT "SlackImportExportPart_importId_fkey" FOREIGN KEY ("importId") REFERENCES "SlackImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlackImportExportPart" ADD CONSTRAINT "SlackImportExportPart_uploadedByMemberId_fkey" FOREIGN KEY ("uploadedByMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlackImportFile" ADD CONSTRAINT "SlackImportFile_importId_fkey" FOREIGN KEY ("importId") REFERENCES "SlackImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlackImportFile" ADD CONSTRAINT "SlackImportFile_fileUploadId_fkey" FOREIGN KEY ("fileUploadId") REFERENCES "fileUploads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlackImportBookmark" ADD CONSTRAINT "SlackImportBookmark_importId_fkey" FOREIGN KEY ("importId") REFERENCES "SlackImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlackImportBookmark" ADD CONSTRAINT "SlackImportBookmark_teamBookmarkId_fkey" FOREIGN KEY ("teamBookmarkId") REFERENCES "TeamBookmark"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlackArchiveMessage" ADD CONSTRAINT "SlackArchiveMessage_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlackArchiveMessage" ADD CONSTRAINT "SlackArchiveMessage_importId_fkey" FOREIGN KEY ("importId") REFERENCES "SlackImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlackArchiveMessage" ADD CONSTRAINT "SlackArchiveMessage_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlackArchiveMessage" ADD CONSTRAINT "SlackArchiveMessage_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "SlackImportPerson"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlackArchiveMessage" ADD CONSTRAINT "SlackArchiveMessage_postId_fkey" FOREIGN KEY ("postId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlackArchiveMessage" ADD CONSTRAINT "SlackArchiveMessage_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "TeamMessageBoardPostComment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlackArchiveMessageFile" ADD CONSTRAINT "SlackArchiveMessageFile_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "SlackArchiveMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlackArchiveMessageFile" ADD CONSTRAINT "SlackArchiveMessageFile_importId_fkey" FOREIGN KEY ("importId") REFERENCES "SlackImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlackArchiveMessageFile" ADD CONSTRAINT "SlackArchiveMessageFile_fileUploadId_fkey" FOREIGN KEY ("fileUploadId") REFERENCES "fileUploads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlackImportDirectMessage" ADD CONSTRAINT "SlackImportDirectMessage_importId_fkey" FOREIGN KEY ("importId") REFERENCES "SlackImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SlackImportDirectMessage" ADD CONSTRAINT "SlackImportDirectMessage_materializedMessageId_fkey" FOREIGN KEY ("materializedMessageId") REFERENCES "MemberChatMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;
