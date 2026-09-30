-- CreateEnum
CREATE TYPE "ModelAccountKind" AS ENUM ('Personal', 'Organization');

-- DropIndex
DROP INDEX "ThirdPartyModelAuth_userId_provider_key";

-- AlterTable
ALTER TABLE "ThirdPartyModelAuth" ADD COLUMN     "accountKind" "ModelAccountKind",
ADD COLUMN     "limitedUntil" TIMESTAMP(3),
ADD COLUMN     "organizationName" TEXT,
ADD COLUMN     "planName" TEXT,
ADD COLUMN     "planType" TEXT,
ADD COLUMN     "providerAccountId" TEXT,
ADD COLUMN     "sessionResetsAt" TIMESTAMP(3),
ADD COLUMN     "sessionUsedPercent" DOUBLE PRECISION,
ADD COLUMN     "usageObservedAt" TIMESTAMP(3),
ADD COLUMN     "usingExtraUsage" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "weeklyResetsAt" TIMESTAMP(3),
ADD COLUMN     "weeklyUsedPercent" DOUBLE PRECISION;

-- Backfill
UPDATE "ThirdPartyModelAuth" AS auth
SET "providerAccountId" = COALESCE(codex."accountId", claude."accountId", auth."accountEmail", auth."id")
FROM "ThirdPartyModelAuth" AS base
LEFT JOIN "OpenAICodexAuth" AS codex ON codex."authId" = base."id"
LEFT JOIN "AnthropicClaudeCodeAuth" AS claude ON claude."authId" = base."id"
WHERE base."id" = auth."id";

-- AlterTable
ALTER TABLE "ThirdPartyModelAuth" ALTER COLUMN "providerAccountId" SET NOT NULL;

-- CreateIndex
CREATE INDEX "ThirdPartyModelAuth_userId_provider_idx" ON "ThirdPartyModelAuth"("userId", "provider");

-- CreateIndex
CREATE UNIQUE INDEX "ThirdPartyModelAuth_userId_provider_providerAccountId_key" ON "ThirdPartyModelAuth"("userId", "provider", "providerAccountId");

-- CreateTable
CREATE TABLE "ModelAccountScopedLimit" (
    "authId" TEXT NOT NULL,
    "family" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "usedPercent" DOUBLE PRECISION,
    "resetsAt" TIMESTAMP(3),
    "limitedUntil" TIMESTAMP(3),
    "observedAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ModelAccountScopedLimit_pkey" PRIMARY KEY ("authId","family")
);

-- AddForeignKey
ALTER TABLE "ModelAccountScopedLimit" ADD CONSTRAINT "ModelAccountScopedLimit_authId_fkey" FOREIGN KEY ("authId") REFERENCES "ThirdPartyModelAuth"("id") ON DELETE CASCADE ON UPDATE CASCADE;
