-- CreateEnum
CREATE TYPE "AppPublishRequestStatus" AS ENUM ('Pending', 'Approved', 'Declined', 'Superseded');

-- CreateEnum
CREATE TYPE "AppDistribution" AS ENUM ('Private', 'Link');

-- CreateEnum
CREATE TYPE "AppHosting" AS ENUM ('SelfHosted', 'Hosted');

-- CreateEnum
CREATE TYPE "AppVersionStatus" AS ENUM ('Preview', 'Published', 'Superseded');

-- CreateEnum
CREATE TYPE "AppVersionAuthor" AS ENUM ('Member', 'GithubOidc');

-- CreateEnum
CREATE TYPE "AppEnvironment" AS ENUM ('Preview', 'Production');

-- CreateEnum
CREATE TYPE "AppInstallKind" AS ENUM ('Workspace', 'DevMember');

-- CreateEnum
CREATE TYPE "AppInstallStatus" AS ENUM ('Active', 'Suspended', 'Revoked', 'AwaitingReconsent');

-- CreateEnum
CREATE TYPE "AppDomainMethod" AS ENUM ('DnsTxt', 'WellKnown');

-- CreateEnum
CREATE TYPE "AppDeliveryClass" AS ENUM ('Interactive', 'Lifecycle');

-- CreateEnum
CREATE TYPE "AppDeliveryStatus" AS ENUM ('Pending', 'Delivered', 'Failed', 'Dead');

-- CreateEnum
CREATE TYPE "IntegrationBlockAudienceKind" AS ENUM ('Creator', 'Members', 'Admins');

-- CreateEnum
CREATE TYPE "IntegrationBlockSource" AS ENUM ('Slash', 'Agent', 'Api', 'MessageAction', 'Clone', 'Playground', 'Command');

-- CreateEnum
CREATE TYPE "AppInvocationKind" AS ENUM ('Command', 'MessageAction');

-- CreateEnum
CREATE TYPE "AppInvocationStatus" AS ENUM ('Running', 'Deferred', 'Answered', 'Failed');

-- CreateEnum
CREATE TYPE "AppInvocationVisibility" AS ENUM ('Public', 'Private');

-- CreateEnum
CREATE TYPE "AppMessageActionContext" AS ENUM ('Message', 'Thread', 'Conversation');

-- CreateEnum
CREATE TYPE "AppSearchObjectVisibility" AS ENUM ('Workspace', 'Circles');

-- CreateEnum
CREATE TYPE "McpRegistrationMode" AS ENUM ('Static', 'Cimd', 'Dcr', 'ReintersectAuth');

-- CreateEnum
CREATE TYPE "McpProtocolEra" AS ENUM ('Modern', 'Legacy');

-- CreateEnum
CREATE TYPE "McpConnectorStatus" AS ENUM ('Active', 'AwaitingReconsent', 'Disabled');

-- CreateEnum
CREATE TYPE "AgentToolApprovalStatus" AS ENUM ('Pending', 'Approved', 'Denied', 'Expired');

-- AlterEnum
ALTER TYPE "AgentMemorySourceKind" ADD VALUE 'app';

-- AlterEnum
ALTER TYPE "ConnectorResourceProvider" ADD VALUE 'Integration';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "UploadLocation" ADD VALUE 'IntegrationBlock';
ALTER TYPE "UploadLocation" ADD VALUE 'IntegrationBlockMirror';

-- AlterTable
ALTER TABLE "Actor" ADD COLUMN     "appInstallId" TEXT;

-- AlterTable
ALTER TABLE "AgentMemoryProvenance" ADD COLUMN     "appInstallId" TEXT,
ADD COLUMN     "externalTitle" TEXT;

-- AlterTable
ALTER TABLE "AppStream" ADD COLUMN     "appInstallId" TEXT;

-- AlterTable
ALTER TABLE "ConnectorResource" ADD COLUMN     "restricted" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "AppPublishRequest" (
    "id" TEXT NOT NULL,
    "appId" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "requestedByMemberId" TEXT NOT NULL,
    "conversationId" TEXT,
    "toolCallId" TEXT,
    "status" "AppPublishRequestStatus" NOT NULL DEFAULT 'Pending',
    "decidedByMemberId" TEXT,
    "decidedAt" TIMESTAMP(3),
    "publishedVersionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AppPublishRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "App" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "iconAssetId" TEXT,
    "organizationId" TEXT NOT NULL,
    "ownerMemberId" TEXT,
    "distribution" "AppDistribution" NOT NULL DEFAULT 'Private',
    "hosting" "AppHosting" NOT NULL DEFAULT 'SelfHosted',
    "endpointUrl" TEXT,
    "clientId" TEXT NOT NULL,
    "redirectUris" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "archivedAt" TIMESTAMP(3),

    CONSTRAINT "App_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AppSecret" (
    "appId" TEXT NOT NULL,
    "clientSecretHash" TEXT NOT NULL,
    "signingKeyEnvelope" TEXT NOT NULL,
    "previousSigningKeyEnvelope" TEXT,
    "previousSigningKeyExpiresAt" TIMESTAMP(3),
    "rotatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppSecret_pkey" PRIMARY KEY ("appId")
);

-- CreateTable
CREATE TABLE "AppVersion" (
    "id" TEXT NOT NULL,
    "appId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "manifest" JSONB NOT NULL,
    "manifestHash" TEXT NOT NULL,
    "accessDigest" TEXT NOT NULL,
    "bundleSha" TEXT,
    "compatDate" TEXT,
    "status" "AppVersionStatus" NOT NULL DEFAULT 'Preview',
    "createdVia" "AppVersionAuthor" NOT NULL,
    "createdByMemberId" TEXT,
    "githubRepository" TEXT,
    "githubRef" TEXT,
    "githubSha" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publishedAt" TIMESTAMP(3),

    CONSTRAINT "AppVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AppEnvVar" (
    "id" TEXT NOT NULL,
    "appId" TEXT NOT NULL,
    "environment" "AppEnvironment" NOT NULL,
    "key" TEXT NOT NULL,
    "valueEnvelope" TEXT NOT NULL,
    "isSecret" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AppEnvVar_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AppInstall" (
    "id" TEXT NOT NULL,
    "appId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "kind" "AppInstallKind" NOT NULL,
    "memberId" TEXT,
    "versionId" TEXT NOT NULL,
    "pinnedVersionId" TEXT,
    "installedByMemberId" TEXT,
    "scopes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "AppInstallStatus" NOT NULL DEFAULT 'Active',
    "deliveryFailingSince" TIMESTAMP(3),
    "deliveryDisabledAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AppInstall_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AppInstallConfig" (
    "installId" TEXT NOT NULL,
    "settings" JSONB NOT NULL DEFAULT '{}',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AppInstallConfig_pkey" PRIMARY KEY ("installId")
);

-- CreateTable
CREATE TABLE "AppAuthorizationCode" (
    "id" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "appId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "installId" TEXT,
    "redirectUri" TEXT NOT NULL,
    "codeChallenge" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppAuthorizationCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AppDomain" (
    "id" TEXT NOT NULL,
    "appId" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "method" "AppDomainMethod" NOT NULL,
    "token" TEXT NOT NULL,
    "verifiedAt" TIMESTAMP(3),
    "lastCheckedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AppDomain_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AppGithubTrust" (
    "id" TEXT NOT NULL,
    "appId" TEXT NOT NULL,
    "repository" TEXT NOT NULL,
    "repositoryId" TEXT NOT NULL,
    "ref" TEXT,
    "environment" TEXT,
    "defaultBranch" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppGithubTrust_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AppDelivery" (
    "id" TEXT NOT NULL,
    "appId" TEXT NOT NULL,
    "installId" TEXT,
    "versionId" TEXT NOT NULL,
    "class" "AppDeliveryClass" NOT NULL,
    "type" TEXT NOT NULL,
    "payload" JSONB,
    "status" "AppDeliveryStatus" NOT NULL DEFAULT 'Pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "attemptStartedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "responseStatus" INTEGER,
    "latencyMs" INTEGER,
    "deliveredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AppDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AppEventSubscription" (
    "id" TEXT NOT NULL,
    "installId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "teamId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppEventSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AppSearchObject" (
    "id" TEXT NOT NULL,
    "installId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "subtitle" TEXT,
    "body" TEXT,
    "visibility" "AppSearchObjectVisibility" NOT NULL,
    "circleIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "externalUpdatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AppSearchObject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IntegrationBlock" (
    "id" TEXT NOT NULL,
    "appId" TEXT NOT NULL,
    "installId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "teamId" TEXT,
    "postId" TEXT,
    "commentId" TEXT,
    "messageId" TEXT,
    "invocationId" TEXT,
    "blockType" TEXT NOT NULL,
    "tree" JSONB NOT NULL,
    "treeText" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "catalogVersion" INTEGER NOT NULL DEFAULT 1,
    "final" BOOLEAN NOT NULL DEFAULT false,
    "reopenable" BOOLEAN NOT NULL DEFAULT false,
    "renderedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "staleAfter" TIMESTAMP(3),
    "removedAt" TIMESTAMP(3),
    "createdByMemberId" TEXT,
    "insertSource" "IntegrationBlockSource" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IntegrationBlock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IntegrationBlockData" (
    "blockId" TEXT NOT NULL,
    "props" JSONB NOT NULL,
    "state" JSONB NOT NULL,
    "stateVersion" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IntegrationBlockData_pkey" PRIMARY KEY ("blockId")
);

-- CreateTable
CREATE TABLE "IntegrationBlockActionRef" (
    "blockId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "ref" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "args" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IntegrationBlockActionRef_pkey" PRIMARY KEY ("blockId","revision","ref")
);

-- CreateTable
CREATE TABLE "IntegrationBlockViewerValue" (
    "blockId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "input" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IntegrationBlockViewerValue_pkey" PRIMARY KEY ("blockId","memberId","input")
);

-- CreateTable
CREATE TABLE "IntegrationBlockAudienceSlot" (
    "id" TEXT NOT NULL,
    "blockId" TEXT NOT NULL,
    "slot" TEXT NOT NULL,
    "kind" "IntegrationBlockAudienceKind" NOT NULL,
    "creatorMemberId" TEXT,
    "tree" JSONB NOT NULL,
    "treeText" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IntegrationBlockAudienceSlot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IntegrationBlockAudienceMember" (
    "slotId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,

    CONSTRAINT "IntegrationBlockAudienceMember_pkey" PRIMARY KEY ("slotId","memberId")
);

-- CreateTable
CREATE TABLE "IntegrationBlockTally" (
    "blockId" TEXT NOT NULL,
    "input" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "voters" JSONB NOT NULL DEFAULT '[]',
    "restricted" BOOLEAN NOT NULL DEFAULT false,
    "slotId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IntegrationBlockTally_pkey" PRIMARY KEY ("blockId","input","value")
);

-- CreateTable
CREATE TABLE "IntegrationBlockMirror" (
    "id" TEXT NOT NULL,
    "originBlockId" TEXT NOT NULL,
    "peerId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "postId" TEXT,
    "commentId" TEXT,
    "appId" TEXT NOT NULL,
    "appName" TEXT NOT NULL,
    "appIconKey" TEXT,
    "originWorkspaceName" TEXT NOT NULL,
    "blockType" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "tree" JSONB NOT NULL,
    "revision" INTEGER NOT NULL,
    "final" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IntegrationBlockMirror_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AppInvocation" (
    "id" TEXT NOT NULL,
    "kind" "AppInvocationKind" NOT NULL,
    "name" TEXT NOT NULL,
    "appId" TEXT NOT NULL,
    "installId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "invokerMemberId" TEXT NOT NULL,
    "teamId" TEXT,
    "postId" TEXT,
    "partnerMemberId" TEXT,
    "targetCommentId" TEXT,
    "targetMessageId" TEXT,
    "options" JSONB,
    "optionsSummary" TEXT,
    "context" "AppMessageActionContext",
    "status" "AppInvocationStatus" NOT NULL DEFAULT 'Running',
    "visibility" "AppInvocationVisibility",
    "privateContent" JSONB,
    "notice" JSONB,
    "failureReason" TEXT,
    "failureMessage" TEXT,
    "resultCommentId" TEXT,
    "resultMessageId" TEXT,
    "dismissedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answeredAt" TIMESTAMP(3),

    CONSTRAINT "AppInvocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AppInvocationToken" (
    "invocationId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "respondBy" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppInvocationToken_pkey" PRIMARY KEY ("invocationId")
);

-- CreateTable
CREATE TABLE "ConnectorResourceMemberAccess" (
    "id" TEXT NOT NULL,
    "connectorResourceId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "granted" BOOLEAN NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConnectorResourceMemberAccess_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "McpConnector" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "appId" TEXT,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "resource" TEXT NOT NULL,
    "issuer" TEXT,
    "registrationMode" "McpRegistrationMode" NOT NULL,
    "staticClientId" TEXT,
    "scopesSupported" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "toolSnapshot" JSONB NOT NULL DEFAULT '[]',
    "toolSnapshotAt" TIMESTAMP(3),
    "ttlMs" INTEGER,
    "era" "McpProtocolEra" NOT NULL DEFAULT 'Modern',
    "discoverResult" JSONB,
    "allowlist" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "McpConnectorStatus" NOT NULL DEFAULT 'Active',
    "createdByMemberId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "McpConnector_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "McpConnectorSecret" (
    "connectorId" TEXT NOT NULL,
    "staticClientSecretEnvelope" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "McpConnectorSecret_pkey" PRIMARY KEY ("connectorId")
);

-- CreateTable
CREATE TABLE "McpConnection" (
    "id" TEXT NOT NULL,
    "connectorId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "grantedScopes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "tokenExpiresAt" TIMESTAMP(3),
    "refreshFailedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "McpConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "McpConnectionSecret" (
    "connectionId" TEXT NOT NULL,
    "credentialEnvelope" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "McpConnectionSecret_pkey" PRIMARY KEY ("connectionId")
);

-- CreateTable
CREATE TABLE "McpClientRegistration" (
    "id" TEXT NOT NULL,
    "issuer" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "clientSecretEnvelope" TEXT,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "McpClientRegistration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgentToolApproval" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "toolCallId" TEXT NOT NULL,
    "itemIndex" INTEGER NOT NULL DEFAULT 0,
    "memberId" TEXT NOT NULL,
    "appId" TEXT,
    "connectorId" TEXT,
    "toolName" TEXT NOT NULL,
    "argumentsDigest" TEXT NOT NULL,
    "status" "AgentToolApprovalStatus" NOT NULL DEFAULT 'Pending',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AgentToolApproval_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AppPublishRequest_organizationId_status_idx" ON "AppPublishRequest"("organizationId", "status");

-- CreateIndex
CREATE INDEX "AppPublishRequest_appId_status_idx" ON "AppPublishRequest"("appId", "status");

-- CreateIndex
CREATE INDEX "AppPublishRequest_versionId_idx" ON "AppPublishRequest"("versionId");

-- CreateIndex
CREATE INDEX "AppPublishRequest_requestedByMemberId_idx" ON "AppPublishRequest"("requestedByMemberId");

-- CreateIndex
CREATE INDEX "AppPublishRequest_decidedByMemberId_idx" ON "AppPublishRequest"("decidedByMemberId");

-- CreateIndex
CREATE INDEX "AppPublishRequest_publishedVersionId_idx" ON "AppPublishRequest"("publishedVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "App_slug_key" ON "App"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "App_clientId_key" ON "App"("clientId");

-- CreateIndex
CREATE INDEX "App_organizationId_createdAt_idx" ON "App"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "App_ownerMemberId_idx" ON "App"("ownerMemberId");

-- CreateIndex
CREATE INDEX "AppVersion_appId_status_idx" ON "AppVersion"("appId", "status");

-- CreateIndex
CREATE INDEX "AppVersion_createdByMemberId_idx" ON "AppVersion"("createdByMemberId");

-- CreateIndex
CREATE UNIQUE INDEX "AppVersion_appId_number_key" ON "AppVersion"("appId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "AppEnvVar_appId_environment_key_key" ON "AppEnvVar"("appId", "environment", "key");

-- CreateIndex
CREATE INDEX "AppInstall_organizationId_status_idx" ON "AppInstall"("organizationId", "status");

-- CreateIndex
CREATE INDEX "AppInstall_appId_status_idx" ON "AppInstall"("appId", "status");

-- CreateIndex
CREATE INDEX "AppInstall_memberId_idx" ON "AppInstall"("memberId");

-- CreateIndex
CREATE INDEX "AppInstall_installedByMemberId_idx" ON "AppInstall"("installedByMemberId");

-- CreateIndex
CREATE INDEX "AppInstall_versionId_idx" ON "AppInstall"("versionId");

-- CreateIndex
CREATE INDEX "AppInstall_pinnedVersionId_idx" ON "AppInstall"("pinnedVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "AppAuthorizationCode_codeHash_key" ON "AppAuthorizationCode"("codeHash");

-- CreateIndex
CREATE INDEX "AppAuthorizationCode_appId_idx" ON "AppAuthorizationCode"("appId");

-- CreateIndex
CREATE INDEX "AppAuthorizationCode_installId_idx" ON "AppAuthorizationCode"("installId");

-- CreateIndex
CREATE INDEX "AppAuthorizationCode_expiresAt_idx" ON "AppAuthorizationCode"("expiresAt");

-- CreateIndex
CREATE INDEX "AppDomain_domain_idx" ON "AppDomain"("domain");

-- CreateIndex
CREATE UNIQUE INDEX "AppDomain_appId_domain_key" ON "AppDomain"("appId", "domain");

-- CreateIndex
CREATE INDEX "AppGithubTrust_appId_idx" ON "AppGithubTrust"("appId");

-- CreateIndex
CREATE INDEX "AppGithubTrust_repositoryId_idx" ON "AppGithubTrust"("repositoryId");

-- CreateIndex
CREATE INDEX "AppDelivery_appId_createdAt_idx" ON "AppDelivery"("appId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "AppDelivery_installId_createdAt_idx" ON "AppDelivery"("installId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "AppDelivery_versionId_idx" ON "AppDelivery"("versionId");

-- CreateIndex
CREATE INDEX "AppEventSubscription_type_teamId_idx" ON "AppEventSubscription"("type", "teamId");

-- CreateIndex
CREATE INDEX "AppEventSubscription_teamId_idx" ON "AppEventSubscription"("teamId");

-- CreateIndex
CREATE UNIQUE INDEX "AppEventSubscription_installId_type_teamId_key" ON "AppEventSubscription"("installId", "type", "teamId");

-- CreateIndex
CREATE UNIQUE INDEX "AppSearchObject_installId_kind_externalId_key" ON "AppSearchObject"("installId", "kind", "externalId");

-- CreateIndex
CREATE INDEX "IntegrationBlock_postId_idx" ON "IntegrationBlock"("postId");

-- CreateIndex
CREATE INDEX "IntegrationBlock_commentId_idx" ON "IntegrationBlock"("commentId");

-- CreateIndex
CREATE INDEX "IntegrationBlock_messageId_idx" ON "IntegrationBlock"("messageId");

-- CreateIndex
CREATE INDEX "IntegrationBlock_invocationId_idx" ON "IntegrationBlock"("invocationId");

-- CreateIndex
CREATE INDEX "IntegrationBlock_teamId_createdAt_idx" ON "IntegrationBlock"("teamId", "createdAt");

-- CreateIndex
CREATE INDEX "IntegrationBlock_organizationId_createdAt_idx" ON "IntegrationBlock"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "IntegrationBlock_installId_idx" ON "IntegrationBlock"("installId");

-- CreateIndex
CREATE INDEX "IntegrationBlock_appId_blockType_idx" ON "IntegrationBlock"("appId", "blockType");

-- CreateIndex
CREATE INDEX "IntegrationBlock_createdByMemberId_idx" ON "IntegrationBlock"("createdByMemberId");

-- CreateIndex
CREATE INDEX "IntegrationBlockViewerValue_memberId_idx" ON "IntegrationBlockViewerValue"("memberId");

-- CreateIndex
CREATE INDEX "IntegrationBlockAudienceSlot_creatorMemberId_idx" ON "IntegrationBlockAudienceSlot"("creatorMemberId");

-- CreateIndex
CREATE UNIQUE INDEX "IntegrationBlockAudienceSlot_blockId_slot_key" ON "IntegrationBlockAudienceSlot"("blockId", "slot");

-- CreateIndex
CREATE INDEX "IntegrationBlockAudienceMember_memberId_idx" ON "IntegrationBlockAudienceMember"("memberId");

-- CreateIndex
CREATE INDEX "IntegrationBlockTally_slotId_idx" ON "IntegrationBlockTally"("slotId");

-- CreateIndex
CREATE INDEX "IntegrationBlockMirror_postId_idx" ON "IntegrationBlockMirror"("postId");

-- CreateIndex
CREATE INDEX "IntegrationBlockMirror_commentId_idx" ON "IntegrationBlockMirror"("commentId");

-- CreateIndex
CREATE INDEX "IntegrationBlockMirror_teamId_idx" ON "IntegrationBlockMirror"("teamId");

-- CreateIndex
CREATE UNIQUE INDEX "IntegrationBlockMirror_originBlockId_peerId_key" ON "IntegrationBlockMirror"("originBlockId", "peerId");

-- CreateIndex
CREATE UNIQUE INDEX "AppInvocation_resultCommentId_key" ON "AppInvocation"("resultCommentId");

-- CreateIndex
CREATE UNIQUE INDEX "AppInvocation_resultMessageId_key" ON "AppInvocation"("resultMessageId");

-- CreateIndex
CREATE INDEX "AppInvocation_invokerMemberId_createdAt_idx" ON "AppInvocation"("invokerMemberId", "createdAt");

-- CreateIndex
CREATE INDEX "AppInvocation_teamId_createdAt_idx" ON "AppInvocation"("teamId", "createdAt");

-- CreateIndex
CREATE INDEX "AppInvocation_status_createdAt_idx" ON "AppInvocation"("status", "createdAt");

-- CreateIndex
CREATE INDEX "AppInvocation_status_expiresAt_idx" ON "AppInvocation"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "AppInvocation_partnerMemberId_idx" ON "AppInvocation"("partnerMemberId");

-- CreateIndex
CREATE INDEX "AppInvocation_postId_idx" ON "AppInvocation"("postId");

-- CreateIndex
CREATE INDEX "AppInvocation_targetCommentId_idx" ON "AppInvocation"("targetCommentId");

-- CreateIndex
CREATE INDEX "AppInvocation_targetMessageId_idx" ON "AppInvocation"("targetMessageId");

-- CreateIndex
CREATE INDEX "AppInvocation_installId_idx" ON "AppInvocation"("installId");

-- CreateIndex
CREATE INDEX "AppInvocation_appId_idx" ON "AppInvocation"("appId");

-- CreateIndex
CREATE INDEX "AppInvocation_organizationId_idx" ON "AppInvocation"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "AppInvocationToken_tokenHash_key" ON "AppInvocationToken"("tokenHash");

-- CreateIndex
CREATE INDEX "ConnectorResourceMemberAccess_memberId_idx" ON "ConnectorResourceMemberAccess"("memberId");

-- CreateIndex
CREATE UNIQUE INDEX "ConnectorResourceMemberAccess_connectorResourceId_memberId_key" ON "ConnectorResourceMemberAccess"("connectorResourceId", "memberId");

-- CreateIndex
CREATE INDEX "McpConnector_appId_idx" ON "McpConnector"("appId");

-- CreateIndex
CREATE UNIQUE INDEX "McpConnector_organizationId_slug_key" ON "McpConnector"("organizationId", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "McpConnector_organizationId_appId_key" ON "McpConnector"("organizationId", "appId");

-- CreateIndex
CREATE INDEX "McpConnection_memberId_idx" ON "McpConnection"("memberId");

-- CreateIndex
CREATE UNIQUE INDEX "McpConnection_connectorId_memberId_key" ON "McpConnection"("connectorId", "memberId");

-- CreateIndex
CREATE INDEX "McpClientRegistration_issuer_createdAt_idx" ON "McpClientRegistration"("issuer", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "McpClientRegistration_issuer_clientId_key" ON "McpClientRegistration"("issuer", "clientId");

-- CreateIndex
CREATE INDEX "AgentToolApproval_memberId_status_idx" ON "AgentToolApproval"("memberId", "status");

-- CreateIndex
CREATE INDEX "AgentToolApproval_status_expiresAt_idx" ON "AgentToolApproval"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "AgentToolApproval_appId_idx" ON "AgentToolApproval"("appId");

-- CreateIndex
CREATE INDEX "AgentToolApproval_connectorId_idx" ON "AgentToolApproval"("connectorId");

-- CreateIndex
CREATE UNIQUE INDEX "AgentToolApproval_conversationId_toolCallId_itemIndex_key" ON "AgentToolApproval"("conversationId", "toolCallId", "itemIndex");

-- CreateIndex
CREATE UNIQUE INDEX "Actor_appInstallId_key" ON "Actor"("appInstallId");

-- CreateIndex
CREATE INDEX "AgentMemoryProvenance_appInstallId_idx" ON "AgentMemoryProvenance"("appInstallId");

-- CreateIndex
CREATE INDEX "AppStream_appInstallId_idx" ON "AppStream"("appInstallId");

-- CreateIndex
CREATE UNIQUE INDEX "AppStream_teamId_appInstallId_key" ON "AppStream"("teamId", "appInstallId");

-- AddForeignKey
ALTER TABLE "AgentMemoryProvenance" ADD CONSTRAINT "AgentMemoryProvenance_appInstallId_fkey" FOREIGN KEY ("appInstallId") REFERENCES "AppInstall"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppPublishRequest" ADD CONSTRAINT "AppPublishRequest_appId_fkey" FOREIGN KEY ("appId") REFERENCES "App"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppPublishRequest" ADD CONSTRAINT "AppPublishRequest_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "AppVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppPublishRequest" ADD CONSTRAINT "AppPublishRequest_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppPublishRequest" ADD CONSTRAINT "AppPublishRequest_requestedByMemberId_fkey" FOREIGN KEY ("requestedByMemberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppPublishRequest" ADD CONSTRAINT "AppPublishRequest_decidedByMemberId_fkey" FOREIGN KEY ("decidedByMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppPublishRequest" ADD CONSTRAINT "AppPublishRequest_publishedVersionId_fkey" FOREIGN KEY ("publishedVersionId") REFERENCES "AppVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Actor" ADD CONSTRAINT "Actor_appInstallId_fkey" FOREIGN KEY ("appInstallId") REFERENCES "AppInstall"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppStream" ADD CONSTRAINT "AppStream_appInstallId_fkey" FOREIGN KEY ("appInstallId") REFERENCES "AppInstall"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "App" ADD CONSTRAINT "App_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "App" ADD CONSTRAINT "App_ownerMemberId_fkey" FOREIGN KEY ("ownerMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppSecret" ADD CONSTRAINT "AppSecret_appId_fkey" FOREIGN KEY ("appId") REFERENCES "App"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppVersion" ADD CONSTRAINT "AppVersion_appId_fkey" FOREIGN KEY ("appId") REFERENCES "App"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppVersion" ADD CONSTRAINT "AppVersion_createdByMemberId_fkey" FOREIGN KEY ("createdByMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppEnvVar" ADD CONSTRAINT "AppEnvVar_appId_fkey" FOREIGN KEY ("appId") REFERENCES "App"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppInstall" ADD CONSTRAINT "AppInstall_appId_fkey" FOREIGN KEY ("appId") REFERENCES "App"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppInstall" ADD CONSTRAINT "AppInstall_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppInstall" ADD CONSTRAINT "AppInstall_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppInstall" ADD CONSTRAINT "AppInstall_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "AppVersion"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppInstall" ADD CONSTRAINT "AppInstall_pinnedVersionId_fkey" FOREIGN KEY ("pinnedVersionId") REFERENCES "AppVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppInstall" ADD CONSTRAINT "AppInstall_installedByMemberId_fkey" FOREIGN KEY ("installedByMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppInstallConfig" ADD CONSTRAINT "AppInstallConfig_installId_fkey" FOREIGN KEY ("installId") REFERENCES "AppInstall"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppAuthorizationCode" ADD CONSTRAINT "AppAuthorizationCode_appId_fkey" FOREIGN KEY ("appId") REFERENCES "App"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppAuthorizationCode" ADD CONSTRAINT "AppAuthorizationCode_installId_fkey" FOREIGN KEY ("installId") REFERENCES "AppInstall"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppDomain" ADD CONSTRAINT "AppDomain_appId_fkey" FOREIGN KEY ("appId") REFERENCES "App"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppGithubTrust" ADD CONSTRAINT "AppGithubTrust_appId_fkey" FOREIGN KEY ("appId") REFERENCES "App"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppDelivery" ADD CONSTRAINT "AppDelivery_appId_fkey" FOREIGN KEY ("appId") REFERENCES "App"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppDelivery" ADD CONSTRAINT "AppDelivery_installId_fkey" FOREIGN KEY ("installId") REFERENCES "AppInstall"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppDelivery" ADD CONSTRAINT "AppDelivery_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "AppVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppEventSubscription" ADD CONSTRAINT "AppEventSubscription_installId_fkey" FOREIGN KEY ("installId") REFERENCES "AppInstall"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppEventSubscription" ADD CONSTRAINT "AppEventSubscription_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppSearchObject" ADD CONSTRAINT "AppSearchObject_installId_fkey" FOREIGN KEY ("installId") REFERENCES "AppInstall"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntegrationBlock" ADD CONSTRAINT "IntegrationBlock_appId_fkey" FOREIGN KEY ("appId") REFERENCES "App"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntegrationBlock" ADD CONSTRAINT "IntegrationBlock_installId_fkey" FOREIGN KEY ("installId") REFERENCES "AppInstall"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntegrationBlock" ADD CONSTRAINT "IntegrationBlock_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntegrationBlock" ADD CONSTRAINT "IntegrationBlock_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntegrationBlock" ADD CONSTRAINT "IntegrationBlock_postId_fkey" FOREIGN KEY ("postId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntegrationBlock" ADD CONSTRAINT "IntegrationBlock_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "TeamMessageBoardPostComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntegrationBlock" ADD CONSTRAINT "IntegrationBlock_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "MemberChatMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntegrationBlock" ADD CONSTRAINT "IntegrationBlock_invocationId_fkey" FOREIGN KEY ("invocationId") REFERENCES "AppInvocation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntegrationBlock" ADD CONSTRAINT "IntegrationBlock_createdByMemberId_fkey" FOREIGN KEY ("createdByMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntegrationBlockData" ADD CONSTRAINT "IntegrationBlockData_blockId_fkey" FOREIGN KEY ("blockId") REFERENCES "IntegrationBlock"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntegrationBlockActionRef" ADD CONSTRAINT "IntegrationBlockActionRef_blockId_fkey" FOREIGN KEY ("blockId") REFERENCES "IntegrationBlock"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntegrationBlockViewerValue" ADD CONSTRAINT "IntegrationBlockViewerValue_blockId_fkey" FOREIGN KEY ("blockId") REFERENCES "IntegrationBlock"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntegrationBlockViewerValue" ADD CONSTRAINT "IntegrationBlockViewerValue_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntegrationBlockAudienceSlot" ADD CONSTRAINT "IntegrationBlockAudienceSlot_blockId_fkey" FOREIGN KEY ("blockId") REFERENCES "IntegrationBlock"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntegrationBlockAudienceSlot" ADD CONSTRAINT "IntegrationBlockAudienceSlot_creatorMemberId_fkey" FOREIGN KEY ("creatorMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntegrationBlockAudienceMember" ADD CONSTRAINT "IntegrationBlockAudienceMember_slotId_fkey" FOREIGN KEY ("slotId") REFERENCES "IntegrationBlockAudienceSlot"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntegrationBlockAudienceMember" ADD CONSTRAINT "IntegrationBlockAudienceMember_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntegrationBlockTally" ADD CONSTRAINT "IntegrationBlockTally_blockId_fkey" FOREIGN KEY ("blockId") REFERENCES "IntegrationBlock"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntegrationBlockTally" ADD CONSTRAINT "IntegrationBlockTally_slotId_fkey" FOREIGN KEY ("slotId") REFERENCES "IntegrationBlockAudienceSlot"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntegrationBlockMirror" ADD CONSTRAINT "IntegrationBlockMirror_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntegrationBlockMirror" ADD CONSTRAINT "IntegrationBlockMirror_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntegrationBlockMirror" ADD CONSTRAINT "IntegrationBlockMirror_postId_fkey" FOREIGN KEY ("postId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntegrationBlockMirror" ADD CONSTRAINT "IntegrationBlockMirror_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "TeamMessageBoardPostComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppInvocation" ADD CONSTRAINT "AppInvocation_appId_fkey" FOREIGN KEY ("appId") REFERENCES "App"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppInvocation" ADD CONSTRAINT "AppInvocation_installId_fkey" FOREIGN KEY ("installId") REFERENCES "AppInstall"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppInvocation" ADD CONSTRAINT "AppInvocation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppInvocation" ADD CONSTRAINT "AppInvocation_invokerMemberId_fkey" FOREIGN KEY ("invokerMemberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppInvocation" ADD CONSTRAINT "AppInvocation_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppInvocation" ADD CONSTRAINT "AppInvocation_postId_fkey" FOREIGN KEY ("postId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppInvocation" ADD CONSTRAINT "AppInvocation_partnerMemberId_fkey" FOREIGN KEY ("partnerMemberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppInvocation" ADD CONSTRAINT "AppInvocation_targetCommentId_fkey" FOREIGN KEY ("targetCommentId") REFERENCES "TeamMessageBoardPostComment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppInvocation" ADD CONSTRAINT "AppInvocation_targetMessageId_fkey" FOREIGN KEY ("targetMessageId") REFERENCES "MemberChatMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppInvocation" ADD CONSTRAINT "AppInvocation_resultCommentId_fkey" FOREIGN KEY ("resultCommentId") REFERENCES "TeamMessageBoardPostComment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppInvocation" ADD CONSTRAINT "AppInvocation_resultMessageId_fkey" FOREIGN KEY ("resultMessageId") REFERENCES "MemberChatMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppInvocationToken" ADD CONSTRAINT "AppInvocationToken_invocationId_fkey" FOREIGN KEY ("invocationId") REFERENCES "AppInvocation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConnectorResourceMemberAccess" ADD CONSTRAINT "ConnectorResourceMemberAccess_connectorResourceId_fkey" FOREIGN KEY ("connectorResourceId") REFERENCES "ConnectorResource"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConnectorResourceMemberAccess" ADD CONSTRAINT "ConnectorResourceMemberAccess_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "McpConnector" ADD CONSTRAINT "McpConnector_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "McpConnector" ADD CONSTRAINT "McpConnector_appId_fkey" FOREIGN KEY ("appId") REFERENCES "App"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "McpConnectorSecret" ADD CONSTRAINT "McpConnectorSecret_connectorId_fkey" FOREIGN KEY ("connectorId") REFERENCES "McpConnector"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "McpConnection" ADD CONSTRAINT "McpConnection_connectorId_fkey" FOREIGN KEY ("connectorId") REFERENCES "McpConnector"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "McpConnection" ADD CONSTRAINT "McpConnection_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "McpConnectionSecret" ADD CONSTRAINT "McpConnectionSecret_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "McpConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentToolApproval" ADD CONSTRAINT "AgentToolApproval_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentToolApproval" ADD CONSTRAINT "AgentToolApproval_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentToolApproval" ADD CONSTRAINT "AgentToolApproval_appId_fkey" FOREIGN KEY ("appId") REFERENCES "App"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentToolApproval" ADD CONSTRAINT "AgentToolApproval_connectorId_fkey" FOREIGN KEY ("connectorId") REFERENCES "McpConnector"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- db-object connect_capture_integration_block sha256:5c51e500d223f5ac9444498776d7f1f1d974de3c906e22692ba3b1e64aabcc20
CREATE OR REPLACE FUNCTION "connect_capture_integration_block"() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF connect_capture_skipped() OR NEW."teamId" IS NULL THEN
    RETURN NULL;
  END IF;

  IF NEW."commentId" IS NOT NULL
    AND EXISTS (SELECT 1 FROM "CircleStreamEntry" WHERE "messageId" = NEW."commentId") THEN
    PERFORM connect_enqueue_coalesced(NEW."teamId", 'message', NEW."commentId", NEW."commentId", NULL);
  ELSIF NEW."postId" IS NULL THEN
    RETURN NULL;
  ELSIF NEW."commentId" IS NULL THEN
    PERFORM connect_enqueue_coalesced(NEW."teamId", 'post', NEW."postId", NEW."postId", NULL);
  ELSE
    PERFORM connect_enqueue_coalesced(NEW."teamId", 'reply', NEW."commentId", NEW."postId", NULL);
  END IF;

  RETURN NULL;
END;
$fn$;

-- db-object Actor_shape_check sha256:e6eaffc5faf3d42664981ae211a8d411a71b50051d0e2f0c68cd1e5817a2d239
ALTER TABLE "Actor" DROP CONSTRAINT IF EXISTS "Actor_shape_check";
ALTER TABLE "Actor" ADD CONSTRAINT "Actor_shape_check" CHECK (("kind" = 'member' AND "memberId" = "id" AND "appStreamId" IS NULL AND "appInstallId" IS NULL AND "personaKey" IS NULL)
    OR ("kind" = 'app' AND "memberId" IS NULL AND "appStreamId" IS NOT NULL AND "appInstallId" IS NULL AND "personaKey" IS NOT NULL)
    OR ("kind" = 'app' AND "memberId" IS NULL AND "appStreamId" IS NULL AND "appInstallId" IS NOT NULL AND "personaKey" IS NULL)
    OR ("kind" = 'imported' AND "memberId" IS NULL AND "appStreamId" IS NULL AND "appInstallId" IS NULL AND "personaKey" IS NULL AND "displayName" IS NOT NULL)
    OR ("kind" = 'agent' AND "memberId" IS NULL AND "appStreamId" IS NULL AND "appInstallId" IS NULL AND "personaKey" IS NULL)
    OR ("kind" = 'external' AND "memberId" IS NULL AND "appStreamId" IS NULL AND "appInstallId" IS NULL AND "personaKey" IS NULL AND "sourcePeerId" IS NOT NULL AND "externalUserId" IS NOT NULL AND "displayName" IS NOT NULL));

-- db-object AppInstall_kind_check sha256:2edf27b3d1263ad760cce1d07c520252db3c7285dac29656ecbeab8434a007f1
ALTER TABLE "AppInstall" DROP CONSTRAINT IF EXISTS "AppInstall_kind_check";
ALTER TABLE "AppInstall" ADD CONSTRAINT "AppInstall_kind_check" CHECK (("kind" = 'Workspace' AND "memberId" IS NULL)
    OR ("kind" = 'DevMember' AND "memberId" IS NOT NULL));

-- db-object IntegrationBlock_host_check sha256:06dae4126ddbccb217680f405411d8486693efc806f33a0438814a909585881e
ALTER TABLE "IntegrationBlock" DROP CONSTRAINT IF EXISTS "IntegrationBlock_host_check";
ALTER TABLE "IntegrationBlock" ADD CONSTRAINT "IntegrationBlock_host_check" CHECK (("commentId" IS NULL OR "teamId" IS NOT NULL)
    AND ("postId" IS NULL OR "teamId" IS NOT NULL)
    AND ("messageId" IS NULL OR ("postId" IS NULL AND "teamId" IS NULL))
    AND ("invocationId" IS NULL OR ("postId" IS NULL AND "commentId" IS NULL AND "messageId" IS NULL)));

-- db-object AppInstall_live_workspace_key sha256:6baffb856a6d5be66a9f6503d3e60d42bb7debc6d80be9de86a5d367747e2f64
DROP INDEX IF EXISTS "AppInstall_live_workspace_key";
CREATE UNIQUE INDEX "AppInstall_live_workspace_key" ON "AppInstall" ("appId", "organizationId") WHERE "kind" = 'Workspace' AND "status" <> 'Revoked';

-- db-object AppInstall_live_dev_member_key sha256:555efbfcf0cfe62be88a9874775bb28d7cf4f00c5da8ab0d0f29960093d83f8c
DROP INDEX IF EXISTS "AppInstall_live_dev_member_key";
CREATE UNIQUE INDEX "AppInstall_live_dev_member_key" ON "AppInstall" ("appId", "memberId") WHERE "kind" = 'DevMember' AND "status" <> 'Revoked';

-- db-object AppVersion_published_key sha256:a662d6d15e34dd6e4bbb9c8e86116816673591714e8aa86a4e41b0ed5bbcceb7
DROP INDEX IF EXISTS "AppVersion_published_key";
CREATE UNIQUE INDEX "AppVersion_published_key" ON "AppVersion" ("appId") WHERE "status" = 'Published';

-- db-object AppEventSubscription_workspace_key sha256:fa7fb49a77fd1b3d429fac60b4567d83ec46d8cf411228bf77b3e9d9804bb1c8
DROP INDEX IF EXISTS "AppEventSubscription_workspace_key";
CREATE UNIQUE INDEX "AppEventSubscription_workspace_key" ON "AppEventSubscription" ("installId", "type") WHERE "teamId" IS NULL;

-- db-object AppDelivery_pending_due_idx sha256:3d2fa05d3b3afe8fc1f269d705caaed1a3419102c2dcd0857e63244d9b9ac544
DROP INDEX IF EXISTS "AppDelivery_pending_due_idx";
CREATE INDEX "AppDelivery_pending_due_idx" ON "AppDelivery" ("nextAttemptAt") WHERE "status" = 'Pending';

-- db-object connect_capture_integration_block_update sha256:fd869e88cf723b0c4f30debfd6db5785a2378c496b917c36240688b978f519e1
DROP TRIGGER IF EXISTS "connect_capture_integration_block_update" ON "IntegrationBlock";
CREATE TRIGGER "connect_capture_integration_block_update" AFTER UPDATE OF "revision", "summary", "final" ON "IntegrationBlock" FOR EACH ROW WHEN (OLD."revision" IS DISTINCT FROM NEW."revision" OR OLD."summary" IS DISTINCT FROM NEW."summary" OR OLD."final" IS DISTINCT FROM NEW."final") EXECUTE FUNCTION "connect_capture_integration_block"();
