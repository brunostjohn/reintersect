-- AlterTable
ALTER TABLE "McpWorkspaceSelection" ADD COLUMN     "clientName" TEXT,
ADD COLUMN     "clientVersion" TEXT,
ADD COLUMN     "lastUsedAt" TIMESTAMP(3);
