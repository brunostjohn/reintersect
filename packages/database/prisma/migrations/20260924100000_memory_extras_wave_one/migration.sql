-- AlterTable
ALTER TABLE "AgentMemoryScopeProfile" ADD COLUMN     "knowHow" TEXT NOT NULL DEFAULT '';
ALTER TABLE "AgentMemoryScopeProfile" ADD COLUMN     "knowHowGeneratedAt" TIMESTAMP(3);
ALTER TABLE "AgentMemoryScopeProfile" ADD COLUMN     "knowHowModel" TEXT;
ALTER TABLE "AgentMemoryScopeProfile" ADD COLUMN     "knowHowVersion" TEXT;
