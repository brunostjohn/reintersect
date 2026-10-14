-- AlterTable
ALTER TABLE "MessagePlacementLog" ADD COLUMN     "rule" TEXT,
ADD COLUMN     "rawChosen" TEXT,
ADD COLUMN     "rawConfidence" DOUBLE PRECISION,
ADD COLUMN     "moveDecision" TEXT,
ADD COLUMN     "calls" JSONB;

-- CreateTable
CREATE TABLE "PlacementInputSnapshot" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "requestKey" TEXT NOT NULL,
    "pass" TEXT NOT NULL,
    "contractVersion" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "messageIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "postIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "input" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlacementInputSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MessageActLog" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "rulesVersion" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "acts" TEXT[],
    "addressedTo" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "confidence" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MessageActLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReferenceContextRun" (
    "id" TEXT NOT NULL,
    "referenceContextId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "status" "ReferenceContextStatus" NOT NULL,
    "reason" "ReferenceContextReason",
    "model" TEXT,
    "promptVersion" TEXT NOT NULL,
    "recordRevision" TEXT NOT NULL,
    "input" JSONB NOT NULL,
    "output" JSONB,
    "inputMessageIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "latencyMs" INTEGER,
    "costUsd" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReferenceContextRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PlacementInputSnapshot_requestKey_key" ON "PlacementInputSnapshot"("requestKey");

-- CreateIndex
CREATE INDEX "PlacementInputSnapshot_teamId_createdAt_idx" ON "PlacementInputSnapshot"("teamId", "createdAt");

-- CreateIndex
CREATE INDEX "PlacementInputSnapshot_messageIds_idx" ON "PlacementInputSnapshot" USING GIN ("messageIds");

-- CreateIndex
CREATE INDEX "PlacementInputSnapshot_postIds_idx" ON "PlacementInputSnapshot" USING GIN ("postIds");

-- CreateIndex
CREATE UNIQUE INDEX "MessageActLog_messageId_rulesVersion_path_key" ON "MessageActLog"("messageId", "rulesVersion", "path");

-- CreateIndex
CREATE INDEX "MessageActLog_teamId_updatedAt_idx" ON "MessageActLog"("teamId", "updatedAt");

-- CreateIndex
CREATE INDEX "ReferenceContextRun_referenceContextId_createdAt_idx" ON "ReferenceContextRun"("referenceContextId", "createdAt");

-- CreateIndex
CREATE INDEX "ReferenceContextRun_organizationId_createdAt_idx" ON "ReferenceContextRun"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "ReferenceContextRun_inputMessageIds_idx" ON "ReferenceContextRun" USING GIN ("inputMessageIds");

-- AddForeignKey
ALTER TABLE "PlacementInputSnapshot" ADD CONSTRAINT "PlacementInputSnapshot_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageActLog" ADD CONSTRAINT "MessageActLog_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageActLog" ADD CONSTRAINT "MessageActLog_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "TeamMessageBoardPostComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReferenceContextRun" ADD CONSTRAINT "ReferenceContextRun_referenceContextId_fkey" FOREIGN KEY ("referenceContextId") REFERENCES "ReferenceContext"("id") ON DELETE CASCADE ON UPDATE CASCADE;
