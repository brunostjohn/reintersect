-- AlterTable
ALTER TABLE "TeamConnectionPeer" ADD COLUMN     "convertedFromPeerId" TEXT,
ADD COLUMN     "transitionEndsAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "TeamConnectionPeer_transitionEndsAt_idx" ON "TeamConnectionPeer"("transitionEndsAt");

-- AddForeignKey
ALTER TABLE "TeamConnectionPeer" ADD CONSTRAINT "TeamConnectionPeer_convertedFromPeerId_fkey" FOREIGN KEY ("convertedFromPeerId") REFERENCES "TeamConnectionPeer"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- AlterTable
ALTER TABLE "ConnectInvite" ADD COLUMN     "conversionSourcePeerId" TEXT;

