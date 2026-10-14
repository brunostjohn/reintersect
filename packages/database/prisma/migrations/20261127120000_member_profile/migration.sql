-- CreateTable
CREATE TABLE "MemberProfile" (
    "memberId" TEXT NOT NULL,
    "bio" TEXT,
    "bannerImage" TEXT,
    "bannerAccent" TEXT,
    "links" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "phone" TEXT,
    "email" TEXT,
    "shareEmail" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberProfile_pkey" PRIMARY KEY ("memberId")
);

-- CreateIndex
CREATE INDEX "MemberProfile_bannerImage_idx" ON "MemberProfile"("bannerImage");

-- AddForeignKey
ALTER TABLE "MemberProfile" ADD CONSTRAINT "MemberProfile_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;
