-- CreateTable
CREATE TABLE "TeamMessageBoardPostDecisionResource" (
    "id" TEXT NOT NULL,
    "decisionId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "provider" "ConnectorResourceProvider" NOT NULL,
    "externalRef" TEXT NOT NULL,
    "connectorResourceId" TEXT,
    "label" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "citationCount" INTEGER NOT NULL DEFAULT 0,
    "coverage" TEXT,
    "unavailableReason" TEXT,
    "rank" INTEGER NOT NULL,

    CONSTRAINT "TeamMessageBoardPostDecisionResource_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostDecisionResource_organizationId_externa_idx" ON "TeamMessageBoardPostDecisionResource"("organizationId", "externalRef");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostDecisionResource_connectorResourceId_idx" ON "TeamMessageBoardPostDecisionResource"("connectorResourceId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamMessageBoardPostDecisionResource_decisionId_externalRef_key" ON "TeamMessageBoardPostDecisionResource"("decisionId", "externalRef");

-- CreateIndex
CREATE UNIQUE INDEX "TeamMessageBoardPostDecisionResource_decisionId_rank_key" ON "TeamMessageBoardPostDecisionResource"("decisionId", "rank");

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostDecisionResource" ADD CONSTRAINT "TeamMessageBoardPostDecisionResource_decisionId_fkey" FOREIGN KEY ("decisionId") REFERENCES "TeamMessageBoardPostDecision"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostDecisionResource" ADD CONSTRAINT "TeamMessageBoardPostDecisionResource_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostDecisionResource" ADD CONSTRAINT "TeamMessageBoardPostDecisionResource_connectorResourceId_fkey" FOREIGN KEY ("connectorResourceId") REFERENCES "ConnectorResource"("id") ON DELETE SET NULL ON UPDATE CASCADE;
