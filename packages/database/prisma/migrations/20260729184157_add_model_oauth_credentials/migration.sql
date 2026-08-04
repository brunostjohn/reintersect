-- CreateEnum
CREATE TYPE "ModelProvider" AS ENUM ('OpenAICodex', 'AnthropicClaudeCode');

-- CreateTable
CREATE TABLE "ThirdPartyModelAuth" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "provider" "ModelProvider" NOT NULL DEFAULT 'OpenAICodex',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "metadata" JSONB,

    CONSTRAINT "ThirdPartyModelAuth_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OpenAICodexAuth" (
    "id" TEXT NOT NULL,
    "authId" TEXT NOT NULL,
    "accessToken" TEXT NOT NULL,
    "refreshToken" TEXT NOT NULL,
    "idToken" TEXT,
    "expiresAt" TIMESTAMP(3),
    "accountId" TEXT,
    "email" TEXT,
    "scope" TEXT,
    "tokenType" TEXT DEFAULT 'Bearer',
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "metadata" JSONB,

    CONSTRAINT "OpenAICodexAuth_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnthropicClaudeCodeAuth" (
    "id" TEXT NOT NULL,
    "authId" TEXT NOT NULL,
    "accessToken" TEXT NOT NULL,
    "refreshToken" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "accountId" TEXT,
    "email" TEXT,
    "deviceId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "metadata" JSONB,

    CONSTRAINT "AnthropicClaudeCodeAuth_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ThirdPartyModelAuth_id_key" ON "ThirdPartyModelAuth"("id");

-- CreateIndex
CREATE UNIQUE INDEX "ThirdPartyModelAuth_userId_provider_key" ON "ThirdPartyModelAuth"("userId", "provider");

-- CreateIndex
CREATE UNIQUE INDEX "OpenAICodexAuth_id_key" ON "OpenAICodexAuth"("id");

-- CreateIndex
CREATE UNIQUE INDEX "OpenAICodexAuth_authId_key" ON "OpenAICodexAuth"("authId");

-- CreateIndex
CREATE INDEX "OpenAICodexAuth_accountId_idx" ON "OpenAICodexAuth"("accountId");

-- CreateIndex
CREATE INDEX "OpenAICodexAuth_expiresAt_idx" ON "OpenAICodexAuth"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "AnthropicClaudeCodeAuth_id_key" ON "AnthropicClaudeCodeAuth"("id");

-- CreateIndex
CREATE UNIQUE INDEX "AnthropicClaudeCodeAuth_authId_key" ON "AnthropicClaudeCodeAuth"("authId");

-- AddForeignKey
ALTER TABLE "ThirdPartyModelAuth" ADD CONSTRAINT "ThirdPartyModelAuth_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpenAICodexAuth" ADD CONSTRAINT "OpenAICodexAuth_authId_fkey" FOREIGN KEY ("authId") REFERENCES "ThirdPartyModelAuth"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnthropicClaudeCodeAuth" ADD CONSTRAINT "AnthropicClaudeCodeAuth_authId_fkey" FOREIGN KEY ("authId") REFERENCES "ThirdPartyModelAuth"("id") ON DELETE CASCADE ON UPDATE CASCADE;
