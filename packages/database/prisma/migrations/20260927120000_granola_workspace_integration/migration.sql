-- AlterEnum
ALTER TYPE "IntegrationProvider" ADD VALUE 'Granola';

-- CreateTable
CREATE TABLE "WorkspaceGranolaIntegrationAuth" (
    "id" TEXT NOT NULL,
    "integrationId" TEXT NOT NULL,
    "accessToken" TEXT NOT NULL,
    "webhookId" TEXT,
    "webhookSecret" TEXT,
    "lastDeliveryAt" TIMESTAMP(3),
    "pollCursorAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkspaceGranolaIntegrationAuth_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WorkspaceGranolaIntegrationAuth_id_key" ON "WorkspaceGranolaIntegrationAuth"("id");

-- CreateIndex
CREATE UNIQUE INDEX "WorkspaceGranolaIntegrationAuth_integrationId_key" ON "WorkspaceGranolaIntegrationAuth"("integrationId");

-- AddForeignKey
ALTER TABLE "WorkspaceGranolaIntegrationAuth" ADD CONSTRAINT "WorkspaceGranolaIntegrationAuth_integrationId_fkey" FOREIGN KEY ("integrationId") REFERENCES "WorkspaceIntegration"("id") ON DELETE CASCADE ON UPDATE CASCADE;

