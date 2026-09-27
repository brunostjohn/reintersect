CREATE TABLE "BackfillRun" (
    "id" TEXT NOT NULL,
    "definitionId" TEXT NOT NULL,
    "definitionVersion" INTEGER NOT NULL,
    "mode" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "scopeKind" TEXT NOT NULL,
    "workspaceIds" TEXT[] NOT NULL,
    "parameters" JSONB NOT NULL,
    "cutoff" TIMESTAMP(3) NOT NULL,
    "cursor" JSONB,
    "discoveryComplete" BOOLEAN NOT NULL DEFAULT false,
    "concurrency" INTEGER NOT NULL,
    "itemsPerMinute" INTEGER NOT NULL,
    "nextAdmissionAt" TIMESTAMP(3),
    "requestedBy" TEXT NOT NULL,
    "note" TEXT,
    "requestId" TEXT NOT NULL,
    "requestFingerprint" TEXT NOT NULL,
    "retryOfId" TEXT,
    "activeKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "heartbeatAt" TIMESTAMP(3),
    "errorCode" TEXT,
    "errorMessage" TEXT,

    CONSTRAINT "BackfillRun_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "BackfillRunItem" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "workspaceIds" TEXT[] NOT NULL,
    "target" JSONB NOT NULL,
    "checkpoint" JSONB,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "attempt" INTEGER NOT NULL DEFAULT 0,
    "metrics" JSONB,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "BackfillRunItem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "BackfillRunEvent" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "data" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BackfillRunEvent_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "Team" ADD COLUMN "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE UNIQUE INDEX "BackfillRun_requestId_key" ON "BackfillRun"("requestId");
CREATE UNIQUE INDEX "BackfillRun_activeKey_key" ON "BackfillRun"("activeKey");
CREATE INDEX "BackfillRun_definitionId_createdAt_idx" ON "BackfillRun"("definitionId", "createdAt");
CREATE INDEX "BackfillRun_status_updatedAt_idx" ON "BackfillRun"("status", "updatedAt");
CREATE UNIQUE INDEX "BackfillRunItem_runId_key_key" ON "BackfillRunItem"("runId", "key");
CREATE INDEX "BackfillRunItem_runId_status_id_idx" ON "BackfillRunItem"("runId", "status", "id");
CREATE INDEX "BackfillRunEvent_runId_createdAt_id_idx" ON "BackfillRunEvent"("runId", "createdAt", "id");

ALTER TABLE "BackfillRun" ADD CONSTRAINT "BackfillRun_retryOfId_fkey" FOREIGN KEY ("retryOfId") REFERENCES "BackfillRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "BackfillRunItem" ADD CONSTRAINT "BackfillRunItem_runId_fkey" FOREIGN KEY ("runId") REFERENCES "BackfillRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BackfillRunEvent" ADD CONSTRAINT "BackfillRunEvent_runId_fkey" FOREIGN KEY ("runId") REFERENCES "BackfillRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
