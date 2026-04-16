-- CreateEnum
CREATE TYPE "TeamVisibility" AS ENUM ('public', 'private', 'connect');

-- AlterTable
ALTER TABLE "Team" ADD COLUMN     "visibility" "TeamVisibility" NOT NULL DEFAULT 'private';
