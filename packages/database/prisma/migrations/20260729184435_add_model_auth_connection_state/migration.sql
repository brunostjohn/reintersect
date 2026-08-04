-- AlterTable
ALTER TABLE "ThirdPartyModelAuth" ADD COLUMN     "accountEmail" TEXT,
ADD COLUMN     "refreshFailedAt" TIMESTAMP(3),
ADD COLUMN     "tokenExpiresAt" TIMESTAMP(3);
