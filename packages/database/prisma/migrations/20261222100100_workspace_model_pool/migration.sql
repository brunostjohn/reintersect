SET LOCAL lock_timeout = '5s';
-- AlterTable
ALTER TABLE "ThirdPartyModelAuth" ADD COLUMN     "connectedByMemberId" TEXT,
ADD COLUMN     "organizationId" TEXT,
ALTER COLUMN "userId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "WorkspaceModelShare" (
    "organizationId" TEXT NOT NULL,
    "authId" TEXT NOT NULL,
    "sharedByMemberId" TEXT NOT NULL,
    "reservePercent" INTEGER NOT NULL DEFAULT 50,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkspaceModelShare_pkey" PRIMARY KEY ("organizationId","authId")
);

-- CreateIndex
CREATE INDEX "WorkspaceModelShare_authId_idx" ON "WorkspaceModelShare"("authId");

-- CreateIndex
CREATE INDEX "WorkspaceModelShare_sharedByMemberId_idx" ON "WorkspaceModelShare"("sharedByMemberId");

-- CreateIndex
CREATE INDEX "ThirdPartyModelAuth_organizationId_provider_idx" ON "ThirdPartyModelAuth"("organizationId", "provider");

-- CreateIndex
CREATE INDEX "ThirdPartyModelAuth_connectedByMemberId_idx" ON "ThirdPartyModelAuth"("connectedByMemberId");

-- CreateIndex
CREATE UNIQUE INDEX "ThirdPartyModelAuth_organizationId_provider_providerAccount_key" ON "ThirdPartyModelAuth"("organizationId", "provider", "providerAccountId");

-- AddForeignKey
ALTER TABLE "ThirdPartyModelAuth" ADD CONSTRAINT "ThirdPartyModelAuth_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ThirdPartyModelAuth" ADD CONSTRAINT "ThirdPartyModelAuth_connectedByMemberId_fkey" FOREIGN KEY ("connectedByMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkspaceModelShare" ADD CONSTRAINT "WorkspaceModelShare_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkspaceModelShare" ADD CONSTRAINT "WorkspaceModelShare_authId_fkey" FOREIGN KEY ("authId") REFERENCES "ThirdPartyModelAuth"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkspaceModelShare" ADD CONSTRAINT "WorkspaceModelShare_sharedByMemberId_fkey" FOREIGN KEY ("sharedByMemberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- db-object ThirdPartyModelAuth_owner_check sha256:15c71144910c81dd78db4ee1011135bbf30ab80c7b67a556d5a68df0a14a1a73
ALTER TABLE "ThirdPartyModelAuth" DROP CONSTRAINT IF EXISTS "ThirdPartyModelAuth_owner_check";
ALTER TABLE "ThirdPartyModelAuth" ADD CONSTRAINT "ThirdPartyModelAuth_owner_check" CHECK (num_nonnulls("userId", "organizationId") = 1);

-- db-object WorkspaceModelShare_reservePercent_check sha256:5bb3db1a62cc5ef5340c73004bdb02e19a3485e341e02d7ffc854acc242267cd
ALTER TABLE "WorkspaceModelShare" DROP CONSTRAINT IF EXISTS "WorkspaceModelShare_reservePercent_check";
ALTER TABLE "WorkspaceModelShare" ADD CONSTRAINT "WorkspaceModelShare_reservePercent_check" CHECK ("reservePercent" IN (25, 50, 75));
