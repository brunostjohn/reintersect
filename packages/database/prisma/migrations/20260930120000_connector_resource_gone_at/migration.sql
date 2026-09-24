-- AlterTable
ALTER TABLE "ConnectorResource" ADD COLUMN "goneAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "ConnectorResource_goneAt_idx" ON "ConnectorResource"("goneAt");
