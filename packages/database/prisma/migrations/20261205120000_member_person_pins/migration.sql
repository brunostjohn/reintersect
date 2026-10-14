-- CreateTable
CREATE TABLE "MemberPersonPin" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "pinnedMemberId" TEXT NOT NULL,
    "position" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberPersonPin_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MemberPersonPin_memberId_position_idx" ON "MemberPersonPin"("memberId", "position");

-- CreateIndex
CREATE INDEX "MemberPersonPin_pinnedMemberId_idx" ON "MemberPersonPin"("pinnedMemberId");

-- CreateIndex
CREATE UNIQUE INDEX "MemberPersonPin_memberId_pinnedMemberId_key" ON "MemberPersonPin"("memberId", "pinnedMemberId");

-- AddForeignKey
ALTER TABLE "MemberPersonPin" ADD CONSTRAINT "MemberPersonPin_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberPersonPin" ADD CONSTRAINT "MemberPersonPin_pinnedMemberId_fkey" FOREIGN KEY ("pinnedMemberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;
