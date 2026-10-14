-- CreateEnum
CREATE TYPE "ChatImportHistoryMode" AS ENUM ('archive', 'chat');

-- CreateEnum
CREATE TYPE "ChatImportKindSource" AS ENUM ('provider', 'metadata', 'shape', 'name', 'model', 'fallback', 'user');

-- CreateEnum
CREATE TYPE "ChatImportMatchSource" AS ENUM ('connected', 'previousImport', 'name', 'similar');

-- AlterTable
ALTER TABLE "ChatArchiveMessage" ADD COLUMN     "materializedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "ChatImport" ADD COLUMN     "chatMessagesMaterialized" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "historyMode" "ChatImportHistoryMode" NOT NULL DEFAULT 'archive',
ADD COLUMN     "structureCompletedAt" TIMESTAMP(3),
ADD COLUMN     "structureConversations" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "structureMessagesDone" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "structureMessagesTotal" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "structureSpentUsd" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "structureStartedAt" TIMESTAMP(3),
ADD COLUMN     "structureStatus" "ChatImportTrackStatus" NOT NULL DEFAULT 'idle',
ADD COLUMN     "structureStep" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "ChatImportChannel" ADD COLUMN     "kindEvidence" JSONB,
ADD COLUMN     "kindSource" "ChatImportKindSource",
ADD COLUMN     "proposedKind" "TeamKind";

-- AlterTable
ALTER TABLE "ChatImportGroup" ADD COLUMN     "kind" "TeamKind",
ADD COLUMN     "matchFacts" JSONB,
ADD COLUMN     "matchSource" "ChatImportMatchSource";

-- AlterTable
ALTER TABLE "ChatImportPrivate" ADD COLUMN     "structureState" JSONB;
