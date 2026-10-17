-- AlterTable
ALTER TABLE "AppInstall" ADD COLUMN     "devSessionConnectedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "AppInvocation" ADD COLUMN     "label" TEXT;
