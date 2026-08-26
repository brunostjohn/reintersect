ALTER TABLE "TeamMessageBoardPostDecisionRun"
ADD COLUMN "resultDecisionId" TEXT,
ADD COLUMN "resolutionNote" JSONB;

UPDATE "TeamMessageBoardPostDecisionRun" AS run
SET "resultDecisionId" = decision."id"
FROM "TeamMessageBoardPostDecision" AS decision
WHERE decision."sourceRunId" = run."id";

CREATE UNIQUE INDEX "TeamMessageBoardPostDecisionRun_resultDecisionId_key"
ON "TeamMessageBoardPostDecisionRun"("resultDecisionId");
