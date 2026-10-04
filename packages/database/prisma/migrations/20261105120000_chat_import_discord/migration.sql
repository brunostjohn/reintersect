-- Rename the Slack import core to the provider-neutral chat import.
ALTER TYPE "SlackImportSource" RENAME TO "ChatImportSource";
ALTER TYPE "SlackImportStatus" RENAME TO "ChatImportStatus";
ALTER TYPE "SlackImportWizardStep" RENAME TO "ChatImportWizardStep";
ALTER TYPE "SlackImportTrackStatus" RENAME TO "ChatImportTrackStatus";
ALTER TYPE "SlackImportStage" RENAME TO "ChatImportStage";
ALTER TYPE "SlackImportFailureCode" RENAME TO "ChatImportFailureCode";
ALTER TYPE "SlackImportChannelDecision" RENAME TO "ChatImportChannelDecision";
ALTER TYPE "SlackImportFoldSkipReason" RENAME TO "ChatImportFoldSkipReason";
ALTER TYPE "SlackImportChannelSkipReason" RENAME TO "ChatImportChannelSkipReason";
ALTER TYPE "SlackImportInviteDecision" RENAME TO "ChatImportInviteDecision";
ALTER TYPE "SlackImportInviteStatus" RENAME TO "ChatImportInviteStatus";
ALTER TYPE "SlackImportExportPartStatus" RENAME TO "ChatImportExportPartStatus";
ALTER TYPE "SlackImportFileStatus" RENAME TO "ChatImportFileStatus";
ALTER TYPE "SlackImportFileSkipReason" RENAME TO "ChatImportFileSkipReason";
ALTER TYPE "SlackArchiveMessageKind" RENAME TO "ChatArchiveMessageKind";
ALTER TYPE "ChatImportFailureCode" RENAME VALUE 'slackAccessDenied' TO 'accessDenied';
ALTER TYPE "ChatImportFailureCode" RENAME VALUE 'slackAuthRevoked' TO 'authRevoked';
ALTER TYPE "ChatImportFailureCode" RENAME VALUE 'slackScopeMissing' TO 'scopeMissing';
ALTER TYPE "ChatImportFailureCode" RENAME VALUE 'slackEnterpriseUnsupported' TO 'enterpriseUnsupported';
ALTER TYPE "ChatImportFailureCode" RENAME VALUE 'slackRateLimited' TO 'rateLimited';
ALTER TYPE "ChatImportFailureCode" RENAME VALUE 'slackUnavailable' TO 'providerUnavailable';
ALTER TYPE "UploadLocation" RENAME VALUE 'SlackArchive' TO 'ChatArchive';

ALTER TABLE "SlackImport" RENAME TO "ChatImport";
ALTER TABLE "SlackImportPrivate" RENAME TO "ChatImportPrivate";
ALTER TABLE "SlackImportGroup" RENAME TO "ChatImportGroup";
ALTER TABLE "SlackImportChannel" RENAME TO "ChatImportChannel";
ALTER TABLE "SlackImportPerson" RENAME TO "ChatImportPerson";
ALTER TABLE "SlackImportPersonContact" RENAME TO "ChatImportPersonContact";
ALTER TABLE "SlackImportExportPart" RENAME TO "ChatImportExportPart";
ALTER TABLE "SlackImportFile" RENAME TO "ChatImportFile";
ALTER TABLE "SlackImportBookmark" RENAME TO "ChatImportBookmark";
ALTER TABLE "SlackArchiveMessage" RENAME TO "ChatArchiveMessage";
ALTER TABLE "SlackArchiveMessageFile" RENAME TO "ChatArchiveMessageFile";
ALTER TABLE "SlackImportDirectMessage" RENAME TO "ChatImportDirectMessage";
ALTER TABLE "SlackImportSharedTeam" RENAME TO "ChatImportSharedTeam";

ALTER TABLE "ChatImport" RENAME COLUMN "slackTeamId" TO "sourceWorkspaceId";
ALTER TABLE "ChatImport" RENAME COLUMN "slackTeamName" TO "sourceWorkspaceName";
ALTER TABLE "ChatImport" RENAME COLUMN "slackTeamDomain" TO "sourceWorkspaceDomain";
ALTER TABLE "ChatImport" RENAME COLUMN "slackEmailDomain" TO "sourceEmailDomain";
ALTER TABLE "ChatImport" RENAME COLUMN "slackTeamIconUrl" TO "sourceWorkspaceIconUrl";
ALTER TABLE "ChatImportPrivate" RENAME COLUMN "slackUserId" TO "sourceUserId";
ALTER TABLE "ChatImportChannel" RENAME COLUMN "slackChannelId" TO "sourceChannelId";
ALTER TABLE "ChatImportChannel" RENAME COLUMN "memberSlackIds" TO "memberSourceIds";
ALTER TABLE "ChatImportChannel" RENAME COLUMN "slackCreatedAt" TO "sourceCreatedAt";
ALTER TABLE "ChatImportChannel" RENAME COLUMN "pinnedMessageTs" TO "pinnedMessageIds";
ALTER TABLE "ChatImportPerson" RENAME COLUMN "slackUserId" TO "sourceUserId";
ALTER TABLE "ChatImportPerson" RENAME COLUMN "slackTeamId" TO "sourceWorkspaceId";
ALTER TABLE "ChatImportSharedTeam" RENAME COLUMN "slackTeamId" TO "sourceWorkspaceId";
ALTER TABLE "ChatImportExportPart" RENAME COLUMN "slackTeamId" TO "sourceWorkspaceId";
ALTER TABLE "ChatImportFile" RENAME COLUMN "slackFileId" TO "sourceFileId";
ALTER TABLE "ChatImportFile" RENAME COLUMN "urlPrivateDownload" TO "downloadUrl";
ALTER TABLE "ChatImportBookmark" RENAME COLUMN "slackChannelId" TO "sourceChannelId";
ALTER TABLE "ChatImportBookmark" RENAME COLUMN "slackBookmarkId" TO "sourceBookmarkId";
ALTER TABLE "ChatArchiveMessage" RENAME COLUMN "slackChannelId" TO "sourceChannelId";
ALTER TABLE "ChatArchiveMessage" RENAME COLUMN "slackChannelName" TO "sourceChannelName";
ALTER TABLE "ChatArchiveMessage" RENAME COLUMN "ts" TO "sourceMessageId";
ALTER TABLE "ChatArchiveMessage" RENAME COLUMN "threadTs" TO "sourceThreadId";
ALTER TABLE "ChatArchiveMessage" RENAME COLUMN "authorSlackUserId" TO "authorSourceUserId";
ALTER TABLE "ChatArchiveMessageFile" RENAME COLUMN "slackFileId" TO "sourceFileId";
ALTER TABLE "ChatImportDirectMessage" RENAME COLUMN "slackDmId" TO "sourceDmId";
ALTER TABLE "ChatImportDirectMessage" RENAME COLUMN "fromSlackUserId" TO "fromSourceUserId";
ALTER TABLE "ChatImportDirectMessage" RENAME COLUMN "toSlackUserId" TO "toSourceUserId";
ALTER TABLE "ChatImportDirectMessage" RENAME COLUMN "ts" TO "sourceMessageId";

ALTER TABLE "ChatArchiveMessage" RENAME CONSTRAINT "SlackArchiveMessage_authorId_fkey" TO "ChatArchiveMessage_authorId_fkey";
ALTER TABLE "ChatArchiveMessage" RENAME CONSTRAINT "SlackArchiveMessage_commentId_fkey" TO "ChatArchiveMessage_commentId_fkey";
ALTER TABLE "ChatArchiveMessage" RENAME CONSTRAINT "SlackArchiveMessage_importId_fkey" TO "ChatArchiveMessage_importId_fkey";
ALTER TABLE "ChatArchiveMessage" RENAME CONSTRAINT "SlackArchiveMessage_organizationId_fkey" TO "ChatArchiveMessage_organizationId_fkey";
ALTER TABLE "ChatArchiveMessage" RENAME CONSTRAINT "SlackArchiveMessage_pkey" TO "ChatArchiveMessage_pkey";
ALTER TABLE "ChatArchiveMessage" RENAME CONSTRAINT "SlackArchiveMessage_postId_fkey" TO "ChatArchiveMessage_postId_fkey";
ALTER TABLE "ChatArchiveMessage" RENAME CONSTRAINT "SlackArchiveMessage_teamId_fkey" TO "ChatArchiveMessage_teamId_fkey";
ALTER TABLE "ChatArchiveMessageFile" RENAME CONSTRAINT "SlackArchiveMessageFile_fileUploadId_fkey" TO "ChatArchiveMessageFile_fileUploadId_fkey";
ALTER TABLE "ChatArchiveMessageFile" RENAME CONSTRAINT "SlackArchiveMessageFile_importId_fkey" TO "ChatArchiveMessageFile_importId_fkey";
ALTER TABLE "ChatArchiveMessageFile" RENAME CONSTRAINT "SlackArchiveMessageFile_messageId_fkey" TO "ChatArchiveMessageFile_messageId_fkey";
ALTER TABLE "ChatArchiveMessageFile" RENAME CONSTRAINT "SlackArchiveMessageFile_pkey" TO "ChatArchiveMessageFile_pkey";
ALTER TABLE "ChatImport" RENAME CONSTRAINT "SlackImport_circlesConfirmedByMemberId_fkey" TO "ChatImport_circlesConfirmedByMemberId_fkey";
ALTER TABLE "ChatImport" RENAME CONSTRAINT "SlackImport_createdByMemberId_fkey" TO "ChatImport_createdByMemberId_fkey";
ALTER TABLE "ChatImport" RENAME CONSTRAINT "SlackImport_organizationId_fkey" TO "ChatImport_organizationId_fkey";
ALTER TABLE "ChatImport" RENAME CONSTRAINT "SlackImport_pkey" TO "ChatImport_pkey";
ALTER TABLE "ChatImportBookmark" RENAME CONSTRAINT "SlackImportBookmark_importId_fkey" TO "ChatImportBookmark_importId_fkey";
ALTER TABLE "ChatImportBookmark" RENAME CONSTRAINT "SlackImportBookmark_pkey" TO "ChatImportBookmark_pkey";
ALTER TABLE "ChatImportBookmark" RENAME CONSTRAINT "SlackImportBookmark_teamBookmarkId_fkey" TO "ChatImportBookmark_teamBookmarkId_fkey";
ALTER TABLE "ChatImportChannel" RENAME CONSTRAINT "SlackImportChannel_foldedPostId_fkey" TO "ChatImportChannel_foldedPostId_fkey";
ALTER TABLE "ChatImportChannel" RENAME CONSTRAINT "SlackImportChannel_groupId_fkey" TO "ChatImportChannel_groupId_fkey";
ALTER TABLE "ChatImportChannel" RENAME CONSTRAINT "SlackImportChannel_importId_fkey" TO "ChatImportChannel_importId_fkey";
ALTER TABLE "ChatImportChannel" RENAME CONSTRAINT "SlackImportChannel_pkey" TO "ChatImportChannel_pkey";
ALTER TABLE "ChatImportDirectMessage" RENAME CONSTRAINT "SlackImportDirectMessage_importId_fkey" TO "ChatImportDirectMessage_importId_fkey";
ALTER TABLE "ChatImportDirectMessage" RENAME CONSTRAINT "SlackImportDirectMessage_materializedMessageId_fkey" TO "ChatImportDirectMessage_materializedMessageId_fkey";
ALTER TABLE "ChatImportDirectMessage" RENAME CONSTRAINT "SlackImportDirectMessage_pkey" TO "ChatImportDirectMessage_pkey";
ALTER TABLE "ChatImportExportPart" RENAME CONSTRAINT "SlackImportExportPart_importId_fkey" TO "ChatImportExportPart_importId_fkey";
ALTER TABLE "ChatImportExportPart" RENAME CONSTRAINT "SlackImportExportPart_pkey" TO "ChatImportExportPart_pkey";
ALTER TABLE "ChatImportExportPart" RENAME CONSTRAINT "SlackImportExportPart_uploadedByMemberId_fkey" TO "ChatImportExportPart_uploadedByMemberId_fkey";
ALTER TABLE "ChatImportFile" RENAME CONSTRAINT "SlackImportFile_fileUploadId_fkey" TO "ChatImportFile_fileUploadId_fkey";
ALTER TABLE "ChatImportFile" RENAME CONSTRAINT "SlackImportFile_importId_fkey" TO "ChatImportFile_importId_fkey";
ALTER TABLE "ChatImportFile" RENAME CONSTRAINT "SlackImportFile_pkey" TO "ChatImportFile_pkey";
ALTER TABLE "ChatImportGroup" RENAME CONSTRAINT "SlackImportGroup_importId_fkey" TO "ChatImportGroup_importId_fkey";
ALTER TABLE "ChatImportGroup" RENAME CONSTRAINT "SlackImportGroup_pkey" TO "ChatImportGroup_pkey";
ALTER TABLE "ChatImportGroup" RENAME CONSTRAINT "SlackImportGroup_teamId_fkey" TO "ChatImportGroup_teamId_fkey";
ALTER TABLE "ChatImportPerson" RENAME CONSTRAINT "SlackImportPerson_actorId_fkey" TO "ChatImportPerson_actorId_fkey";
ALTER TABLE "ChatImportPerson" RENAME CONSTRAINT "SlackImportPerson_importId_fkey" TO "ChatImportPerson_importId_fkey";
ALTER TABLE "ChatImportPerson" RENAME CONSTRAINT "SlackImportPerson_matchedMemberId_fkey" TO "ChatImportPerson_matchedMemberId_fkey";
ALTER TABLE "ChatImportPerson" RENAME CONSTRAINT "SlackImportPerson_matchedUserId_fkey" TO "ChatImportPerson_matchedUserId_fkey";
ALTER TABLE "ChatImportPerson" RENAME CONSTRAINT "SlackImportPerson_pkey" TO "ChatImportPerson_pkey";
ALTER TABLE "ChatImportPersonContact" RENAME CONSTRAINT "SlackImportPersonContact_personId_fkey" TO "ChatImportPersonContact_personId_fkey";
ALTER TABLE "ChatImportPersonContact" RENAME CONSTRAINT "SlackImportPersonContact_pkey" TO "ChatImportPersonContact_pkey";
ALTER TABLE "ChatImportPrivate" RENAME CONSTRAINT "SlackImportPrivate_importId_fkey" TO "ChatImportPrivate_importId_fkey";
ALTER TABLE "ChatImportPrivate" RENAME CONSTRAINT "SlackImportPrivate_pkey" TO "ChatImportPrivate_pkey";
ALTER TABLE "ChatImportSharedTeam" RENAME CONSTRAINT "SlackImportSharedTeam_importId_fkey" TO "ChatImportSharedTeam_importId_fkey";
ALTER TABLE "ChatImportSharedTeam" RENAME CONSTRAINT "SlackImportSharedTeam_pkey" TO "ChatImportSharedTeam_pkey";
ALTER INDEX "SlackArchiveMessage_authorId_idx" RENAME TO "ChatArchiveMessage_authorId_idx";
ALTER INDEX "SlackArchiveMessage_commentId_key" RENAME TO "ChatArchiveMessage_commentId_key";
ALTER INDEX "SlackArchiveMessage_importId_slackChannelId_threadTs_create_idx" RENAME TO "ChatArchiveMessage_importId_sourceChannelId_sourceThreadId__idx";
ALTER INDEX "SlackArchiveMessage_importId_slackChannelId_ts_key" RENAME TO "ChatArchiveMessage_importId_sourceChannelId_sourceMessageId_key";
ALTER INDEX "SlackArchiveMessage_postId_key" RENAME TO "ChatArchiveMessage_postId_key";
ALTER INDEX "SlackArchiveMessage_teamId_createdAt_idx" RENAME TO "ChatArchiveMessage_teamId_createdAt_idx";
ALTER INDEX "SlackArchiveMessage_teamId_slackChannelId_createdAt_idx" RENAME TO "ChatArchiveMessage_teamId_sourceChannelId_createdAt_idx";
ALTER INDEX "SlackArchiveMessageFile_fileUploadId_idx" RENAME TO "ChatArchiveMessageFile_fileUploadId_idx";
ALTER INDEX "SlackArchiveMessageFile_importId_slackFileId_idx" RENAME TO "ChatArchiveMessageFile_importId_sourceFileId_idx";
ALTER INDEX "SlackArchiveMessageFile_messageId_slackFileId_key" RENAME TO "ChatArchiveMessageFile_messageId_sourceFileId_key";
ALTER INDEX "SlackImport_activeOrganizationId_key" RENAME TO "ChatImport_activeOrganizationId_key";
ALTER INDEX "SlackImport_organizationId_createdAt_idx" RENAME TO "ChatImport_organizationId_createdAt_idx";
ALTER INDEX "SlackImport_status_updatedAt_idx" RENAME TO "ChatImport_status_updatedAt_idx";
ALTER INDEX "SlackImportBookmark_importId_slackBookmarkId_key" RENAME TO "ChatImportBookmark_importId_sourceBookmarkId_key";
ALTER INDEX "SlackImportBookmark_teamBookmarkId_key" RENAME TO "ChatImportBookmark_teamBookmarkId_key";
ALTER INDEX "SlackImportChannel_foldedPostId_key" RENAME TO "ChatImportChannel_foldedPostId_key";
ALTER INDEX "SlackImportChannel_groupId_idx" RENAME TO "ChatImportChannel_groupId_idx";
ALTER INDEX "SlackImportChannel_importId_slackChannelId_key" RENAME TO "ChatImportChannel_importId_sourceChannelId_key";
ALTER INDEX "SlackImportDirectMessage_importId_fromSlackUserId_toSlackUs_idx" RENAME TO "ChatImportDirectMessage_importId_fromSourceUserId_toSourceU_idx";
ALTER INDEX "SlackImportDirectMessage_importId_slackDmId_ts_key" RENAME TO "ChatImportDirectMessage_importId_sourceDmId_sourceMessageId_key";
ALTER INDEX "SlackImportDirectMessage_materializedMessageId_key" RENAME TO "ChatImportDirectMessage_materializedMessageId_key";
ALTER INDEX "SlackImportExportPart_importId_createdAt_idx" RENAME TO "ChatImportExportPart_importId_createdAt_idx";
ALTER INDEX "SlackImportExportPart_objectKey_key" RENAME TO "ChatImportExportPart_objectKey_key";
ALTER INDEX "SlackImportExportPart_uploadedByMemberId_idx" RENAME TO "ChatImportExportPart_uploadedByMemberId_idx";
ALTER INDEX "SlackImportFile_fileUploadId_key" RENAME TO "ChatImportFile_fileUploadId_key";
ALTER INDEX "SlackImportFile_importId_slackFileId_key" RENAME TO "ChatImportFile_importId_sourceFileId_key";
ALTER INDEX "SlackImportFile_importId_status_priority_messageAt_idx" RENAME TO "ChatImportFile_importId_status_priority_messageAt_idx";
ALTER INDEX "SlackImportGroup_importId_position_idx" RENAME TO "ChatImportGroup_importId_position_idx";
ALTER INDEX "SlackImportGroup_teamId_idx" RENAME TO "ChatImportGroup_teamId_idx";
ALTER INDEX "SlackImportPerson_actorId_key" RENAME TO "ChatImportPerson_actorId_key";
ALTER INDEX "SlackImportPerson_importId_slackUserId_key" RENAME TO "ChatImportPerson_importId_sourceUserId_key";
ALTER INDEX "SlackImportPerson_matchedMemberId_idx" RENAME TO "ChatImportPerson_matchedMemberId_idx";
ALTER INDEX "SlackImportPerson_matchedUserId_idx" RENAME TO "ChatImportPerson_matchedUserId_idx";
ALTER INDEX "SlackImportPerson_slackTeamId_idx" RENAME TO "ChatImportPerson_sourceWorkspaceId_idx";
ALTER INDEX "SlackImportPersonContact_email_idx" RENAME TO "ChatImportPersonContact_email_idx";

-- Discord as a second chat import provider.
CREATE TYPE "ChatImportProvider" AS ENUM ('slack', 'discord');
CREATE TYPE "ChatImportChannelKind" AS ENUM ('text', 'announcement', 'forum', 'media', 'voice', 'stage');
ALTER TYPE "ChatImportFailureCode" ADD VALUE 'missingPermissions';
ALTER TYPE "ChatImportFailureCode" ADD VALUE 'botRemoved';
ALTER TYPE "ChatImportFailureCode" ADD VALUE 'exportMarkdownRendered';
ALTER TYPE "ChatImportInviteStatus" ADD VALUE 'joined';

ALTER TABLE "ChatImport" ADD COLUMN "provider" "ChatImportProvider";
UPDATE "ChatImport" SET "provider" = 'slack';
ALTER TABLE "ChatImport" ALTER COLUMN "provider" SET NOT NULL;
ALTER TABLE "ChatImport"
  ADD COLUMN "joinToken" TEXT,
  ADD COLUMN "joinLinkDisabledAt" TIMESTAMP(3),
  ADD COLUMN "joinedCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "botLeftAt" TIMESTAMP(3),
  ADD COLUMN "historyChannelsTotal" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "historyChannelsDone" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "historyChannelsFailed" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "announcementPermalink" TEXT;
CREATE UNIQUE INDEX "ChatImport_joinToken_key" ON "ChatImport"("joinToken");

ALTER TABLE "ChatImportChannel"
  ADD COLUMN "kind" "ChatImportChannelKind" NOT NULL DEFAULT 'text',
  ADD COLUMN "categoryName" TEXT,
  ADD COLUMN "sourceParentId" TEXT,
  ADD COLUMN "postCount" INTEGER,
  ADD COLUMN "historyCrawledAt" TIMESTAMP(3);

ALTER TABLE "ChatImportPerson" ADD COLUMN "username" TEXT;

ALTER TABLE "ChatArchiveMessage"
  ADD COLUMN "replyToSourceMessageId" TEXT,
  ADD COLUMN "threadTitle" TEXT;

ALTER TABLE "ChatArchiveMessage" ADD COLUMN "provider" "ChatImportProvider";
UPDATE "ChatArchiveMessage" AS m SET "provider" = i."provider" FROM "ChatImport" AS i WHERE i."id" = m."importId";
ALTER TABLE "ChatArchiveMessage" ALTER COLUMN "provider" SET NOT NULL;

ALTER TABLE "ChatImport" ADD COLUMN "slackBotConnected" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "ChatImportPrivate" ADD COLUMN "botTokenEnvelope" TEXT;

ALTER TABLE "ChatImportPerson" ADD COLUMN "suggestedMemberId" TEXT;
CREATE INDEX "ChatImportPerson_suggestedMemberId_idx" ON "ChatImportPerson"("suggestedMemberId");
ALTER TABLE "ChatImportPerson" ADD CONSTRAINT "ChatImportPerson_suggestedMemberId_fkey" FOREIGN KEY ("suggestedMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "ChatArchiveMessage_replyTo_idx" ON "ChatArchiveMessage"("importId", "sourceChannelId", "replyToSourceMessageId");

ALTER TABLE "ChatArchiveMessage"
  ADD COLUMN "chainThreadId" TEXT,
  ADD COLUMN "replyChainCheckedAt" TIMESTAMP(3);
CREATE INDEX "ChatArchiveMessage_chainThread_idx" ON "ChatArchiveMessage"("importId", "sourceChannelId", "chainThreadId");
