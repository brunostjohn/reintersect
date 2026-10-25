-- CreateTable
CREATE TABLE "prospect_circle" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "email" TEXT,
    "domain" TEXT,
    "backfill" "ConnectBackfill" NOT NULL DEFAULT 'days30',
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "prospect_circle_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "prospect_circle_teamId_key" ON "prospect_circle"("teamId");

-- CreateIndex
CREATE UNIQUE INDEX "prospect_circle_email_key" ON "prospect_circle"("email");

-- CreateIndex
CREATE INDEX "prospect_circle_domain_idx" ON "prospect_circle"("domain");

-- AddForeignKey
ALTER TABLE "prospect_circle" ADD CONSTRAINT "prospect_circle_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

