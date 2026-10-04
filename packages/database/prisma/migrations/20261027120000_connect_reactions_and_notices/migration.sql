-- AlterEnum
ALTER TYPE "ConnectObjectKind" ADD VALUE 'reaction';

-- AlterTable
ALTER TABLE "TeamConnectionPeer" ADD COLUMN     "slackNoticeTs" TEXT;

-- CreateTable
CREATE TABLE "ActorPrivate" (
    "actorId" TEXT NOT NULL,
    "externalEmail" TEXT,

    CONSTRAINT "ActorPrivate_pkey" PRIMARY KEY ("actorId")
);

-- AddForeignKey
ALTER TABLE "ActorPrivate" ADD CONSTRAINT "ActorPrivate_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "Actor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

