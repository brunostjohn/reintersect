-- AlterEnum
ALTER TYPE "PublicLinkKind" ADD VALUE 'passport';

-- AlterTable
ALTER TABLE "PublicLink" ADD COLUMN     "includePeople" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "passportMemberId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "PublicLink_passportMemberId_key" ON "PublicLink"("passportMemberId");

-- AddForeignKey
ALTER TABLE "PublicLink" ADD CONSTRAINT "PublicLink_passportMemberId_fkey" FOREIGN KEY ("passportMemberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

