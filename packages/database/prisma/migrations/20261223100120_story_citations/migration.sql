-- CreateTable
CREATE TABLE "StoryCitation" (
    "organizationId" TEXT NOT NULL,
    "storyId" TEXT NOT NULL,
    "blockId" TEXT NOT NULL,
    "refKind" TEXT NOT NULL,
    "refId" TEXT NOT NULL,

    CONSTRAINT "StoryCitation_pkey" PRIMARY KEY ("storyId","blockId","refKind","refId")
);

-- CreateIndex
CREATE INDEX "StoryCitation_organizationId_refKind_refId_idx" ON "StoryCitation"("organizationId", "refKind", "refId");

-- AddForeignKey
ALTER TABLE "StoryCitation" ADD CONSTRAINT "StoryCitation_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "StoryDoc"("storyId") ON DELETE CASCADE ON UPDATE CASCADE;
