-- AlterEnum
ALTER TYPE "ChatImportChannelKind" ADD VALUE 'privateThread';

-- AlterTable
ALTER TABLE "ChatImportGroup" ADD COLUMN     "widenedChannelIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
