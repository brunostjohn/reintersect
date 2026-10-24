SET LOCAL lock_timeout = '5s';
-- AlterTable
ALTER TABLE "IntegrationBlockMirror" ADD COLUMN     "appSystem" BOOLEAN NOT NULL DEFAULT false;
