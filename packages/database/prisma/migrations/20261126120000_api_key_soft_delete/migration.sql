-- AlterTable
ALTER TABLE "apikey" ADD COLUMN     "deletedAt" TIMESTAMP(3),
ADD COLUMN     "deletedByMemberId" TEXT;
