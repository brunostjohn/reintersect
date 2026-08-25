-- CreateEnum
CREATE TYPE "WorkspaceIntegrationStatus" AS ENUM ('Active', 'Suspended', 'Revoked');

-- CreateTable
CREATE TABLE "WorkspaceIntegration" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "provider" "IntegrationProvider" NOT NULL,
    "installedByMemberId" TEXT,
    "status" "WorkspaceIntegrationStatus" NOT NULL DEFAULT 'Active',
    "composioConnectedAccountId" TEXT,
    "accountLabel" TEXT,
    "accountExternalId" TEXT,
    "tokenExpiresAt" TIMESTAMP(3),
    "refreshFailedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "metadata" JSONB,

    CONSTRAINT "WorkspaceIntegration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkspaceGithubIntegrationAuth" (
    "id" TEXT NOT NULL,
    "integrationId" TEXT NOT NULL,
    "installationId" TEXT NOT NULL,
    "accessToken" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "suspendedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "metadata" JSONB,

    CONSTRAINT "WorkspaceGithubIntegrationAuth_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkspaceLinearIntegrationAuth" (
    "id" TEXT NOT NULL,
    "integrationId" TEXT NOT NULL,
    "accessToken" TEXT NOT NULL,
    "refreshToken" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "scope" TEXT,
    "tokenType" TEXT DEFAULT 'Bearer',
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "metadata" JSONB,

    CONSTRAINT "WorkspaceLinearIntegrationAuth_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WorkspaceIntegration_id_key" ON "WorkspaceIntegration"("id");

-- CreateIndex
CREATE INDEX "WorkspaceIntegration_provider_refreshFailedAt_tokenExpiresA_idx" ON "WorkspaceIntegration"("provider", "refreshFailedAt", "tokenExpiresAt");

-- CreateIndex
CREATE INDEX "WorkspaceIntegration_provider_accountExternalId_idx" ON "WorkspaceIntegration"("provider", "accountExternalId");

-- CreateIndex
CREATE UNIQUE INDEX "WorkspaceIntegration_organizationId_provider_key" ON "WorkspaceIntegration"("organizationId", "provider");

-- CreateIndex
CREATE UNIQUE INDEX "WorkspaceGithubIntegrationAuth_id_key" ON "WorkspaceGithubIntegrationAuth"("id");

-- CreateIndex
CREATE UNIQUE INDEX "WorkspaceGithubIntegrationAuth_integrationId_key" ON "WorkspaceGithubIntegrationAuth"("integrationId");

-- CreateIndex
CREATE INDEX "WorkspaceGithubIntegrationAuth_installationId_idx" ON "WorkspaceGithubIntegrationAuth"("installationId");

-- CreateIndex
CREATE INDEX "WorkspaceGithubIntegrationAuth_expiresAt_idx" ON "WorkspaceGithubIntegrationAuth"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "WorkspaceLinearIntegrationAuth_id_key" ON "WorkspaceLinearIntegrationAuth"("id");

-- CreateIndex
CREATE UNIQUE INDEX "WorkspaceLinearIntegrationAuth_integrationId_key" ON "WorkspaceLinearIntegrationAuth"("integrationId");

-- CreateIndex
CREATE INDEX "WorkspaceLinearIntegrationAuth_expiresAt_idx" ON "WorkspaceLinearIntegrationAuth"("expiresAt");

-- AddForeignKey
ALTER TABLE "WorkspaceIntegration" ADD CONSTRAINT "WorkspaceIntegration_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkspaceIntegration" ADD CONSTRAINT "WorkspaceIntegration_installedByMemberId_fkey" FOREIGN KEY ("installedByMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkspaceGithubIntegrationAuth" ADD CONSTRAINT "WorkspaceGithubIntegrationAuth_integrationId_fkey" FOREIGN KEY ("integrationId") REFERENCES "WorkspaceIntegration"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkspaceLinearIntegrationAuth" ADD CONSTRAINT "WorkspaceLinearIntegrationAuth_integrationId_fkey" FOREIGN KEY ("integrationId") REFERENCES "WorkspaceIntegration"("id") ON DELETE CASCADE ON UPDATE CASCADE;

