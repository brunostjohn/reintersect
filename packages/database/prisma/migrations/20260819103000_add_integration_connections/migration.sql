
-- CreateEnum
CREATE TYPE "IntegrationProvider" AS ENUM ('Github', 'Linear');

-- CreateTable
CREATE TABLE "IntegrationConnection" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "provider" "IntegrationProvider" NOT NULL,
    "composioConnectedAccountId" TEXT,
    "accountLabel" TEXT,
    "accountExternalId" TEXT,
    "tokenExpiresAt" TIMESTAMP(3),
    "refreshFailedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "metadata" JSONB,

    CONSTRAINT "IntegrationConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GithubIntegrationAuth" (
    "id" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "accessToken" TEXT NOT NULL,
    "refreshToken" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "refreshTokenExpiresAt" TIMESTAMP(3),
    "accountId" TEXT,
    "login" TEXT,
    "tokenType" TEXT DEFAULT 'bearer',
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "metadata" JSONB,

    CONSTRAINT "GithubIntegrationAuth_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LinearIntegrationAuth" (
    "id" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "accessToken" TEXT NOT NULL,
    "refreshToken" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "accountId" TEXT,
    "email" TEXT,
    "scope" TEXT,
    "tokenType" TEXT DEFAULT 'Bearer',
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "metadata" JSONB,

    CONSTRAINT "LinearIntegrationAuth_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "IntegrationConnection_id_key" ON "IntegrationConnection"("id");

-- CreateIndex
CREATE INDEX "IntegrationConnection_provider_refreshFailedAt_tokenExpires_idx" ON "IntegrationConnection"("provider", "refreshFailedAt", "tokenExpiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "IntegrationConnection_memberId_provider_key" ON "IntegrationConnection"("memberId", "provider");

-- CreateIndex
CREATE UNIQUE INDEX "GithubIntegrationAuth_id_key" ON "GithubIntegrationAuth"("id");

-- CreateIndex
CREATE UNIQUE INDEX "GithubIntegrationAuth_connectionId_key" ON "GithubIntegrationAuth"("connectionId");

-- CreateIndex
CREATE INDEX "GithubIntegrationAuth_accountId_idx" ON "GithubIntegrationAuth"("accountId");

-- CreateIndex
CREATE INDEX "GithubIntegrationAuth_expiresAt_idx" ON "GithubIntegrationAuth"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "LinearIntegrationAuth_id_key" ON "LinearIntegrationAuth"("id");

-- CreateIndex
CREATE UNIQUE INDEX "LinearIntegrationAuth_connectionId_key" ON "LinearIntegrationAuth"("connectionId");

-- CreateIndex
CREATE INDEX "LinearIntegrationAuth_accountId_idx" ON "LinearIntegrationAuth"("accountId");

-- CreateIndex
CREATE INDEX "LinearIntegrationAuth_expiresAt_idx" ON "LinearIntegrationAuth"("expiresAt");

-- AddForeignKey
ALTER TABLE "IntegrationConnection" ADD CONSTRAINT "IntegrationConnection_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GithubIntegrationAuth" ADD CONSTRAINT "GithubIntegrationAuth_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "IntegrationConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LinearIntegrationAuth" ADD CONSTRAINT "LinearIntegrationAuth_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "IntegrationConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

