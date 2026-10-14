-- AlterTable
ALTER TABLE "CardTaskLog" ALTER COLUMN "input" DROP NOT NULL,
ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "archiveKey" TEXT;

-- AlterTable
ALTER TABLE "CircleTaskLog" ALTER COLUMN "input" DROP NOT NULL,
ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "archiveKey" TEXT;

-- AlterTable
ALTER TABLE "DmTaskLog" ALTER COLUMN "input" DROP NOT NULL,
ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "archiveKey" TEXT;

-- AlterTable
ALTER TABLE "ReferenceContextRun" ALTER COLUMN "input" DROP NOT NULL,
ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "archiveKey" TEXT;

-- CreateTable
CREATE TABLE "StructuringExportCursor" (
    "organizationId" TEXT NOT NULL,
    "feed" TEXT NOT NULL,
    "cursorAt" TIMESTAMP(3) NOT NULL,
    "cursorKey" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StructuringExportCursor_pkey" PRIMARY KEY ("organizationId","feed")
);

-- CreateIndex
CREATE INDEX "CardTaskLog_archivedAt_createdAt_idx" ON "CardTaskLog"("archivedAt", "createdAt");

-- CreateIndex
CREATE INDEX "CircleTaskLog_archivedAt_createdAt_idx" ON "CircleTaskLog"("archivedAt", "createdAt");

-- CreateIndex
CREATE INDEX "DmTaskLog_archivedAt_createdAt_idx" ON "DmTaskLog"("archivedAt", "createdAt");

-- CreateIndex
CREATE INDEX "ReferenceContextRun_archivedAt_createdAt_idx" ON "ReferenceContextRun"("archivedAt", "createdAt");
