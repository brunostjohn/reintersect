-- CreateEnum
CREATE TYPE "EditorDraftScope" AS ENUM ('reply', 'message', 'agentPrompt', 'circleChat', 'circleChatPane');

-- CreateTable
CREATE TABLE "EditorDraft" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "scope" "EditorDraftScope" NOT NULL,
    "targetId" TEXT NOT NULL,
    "teamId" TEXT,
    "content" JSONB NOT NULL,
    "targetReplyId" TEXT,
    "internal" BOOLEAN,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EditorDraft_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EditorDraft_memberId_updatedAt_idx" ON "EditorDraft"("memberId", "updatedAt" DESC);

-- CreateIndex
CREATE INDEX "EditorDraft_teamId_idx" ON "EditorDraft"("teamId");

-- CreateIndex
CREATE UNIQUE INDEX "EditorDraft_memberId_scope_targetId_key" ON "EditorDraft"("memberId", "scope", "targetId");

-- AddForeignKey
ALTER TABLE "EditorDraft" ADD CONSTRAINT "EditorDraft_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EditorDraft" ADD CONSTRAINT "EditorDraft_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
