-- AlterTable
ALTER TABLE "SlackImport" ADD COLUMN     "includeMemory" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "memoriesImported" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "memoryStatus" "SlackImportTrackStatus" NOT NULL DEFAULT 'idle',
ADD COLUMN     "memoryUnitsDone" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "memoryUnitsPlanned" INTEGER NOT NULL DEFAULT 0;
