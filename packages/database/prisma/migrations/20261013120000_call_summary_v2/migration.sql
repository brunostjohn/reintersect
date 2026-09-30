
-- AlterTable
ALTER TABLE "organization" ADD COLUMN     "callConsistencyChecks" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "callRecapEmailsToGuests" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "CallDebrief" (
    "id" TEXT NOT NULL,
    "callId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "debrief" JSONB NOT NULL,
    "promptVersion" TEXT NOT NULL,
    "model" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CallDebrief_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CallCounterpart" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "domain" TEXT,
    "name" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "firstCallAt" TIMESTAMP(3) NOT NULL,
    "lastCallAt" TIMESTAMP(3) NOT NULL,
    "callCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CallCounterpart_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CallCounterpartContact" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "counterpartId" TEXT,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "lastCallAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CallCounterpartContact_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CallDebrief_callId_key" ON "CallDebrief"("callId");

-- CreateIndex
CREATE INDEX "CallDebrief_teamId_idx" ON "CallDebrief"("teamId");

-- CreateIndex
CREATE INDEX "CallCounterpart_teamId_domain_idx" ON "CallCounterpart"("teamId", "domain");

-- CreateIndex
CREATE UNIQUE INDEX "CallCounterpart_teamId_normalizedName_key" ON "CallCounterpart"("teamId", "normalizedName");

-- CreateIndex
CREATE INDEX "CallCounterpartContact_counterpartId_idx" ON "CallCounterpartContact"("counterpartId");

-- CreateIndex
CREATE UNIQUE INDEX "CallCounterpartContact_teamId_email_key" ON "CallCounterpartContact"("teamId", "email");

-- AddForeignKey
ALTER TABLE "CallDebrief" ADD CONSTRAINT "CallDebrief_callId_fkey" FOREIGN KEY ("callId") REFERENCES "Call"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallCounterpart" ADD CONSTRAINT "CallCounterpart_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallCounterpartContact" ADD CONSTRAINT "CallCounterpartContact_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallCounterpartContact" ADD CONSTRAINT "CallCounterpartContact_counterpartId_fkey" FOREIGN KEY ("counterpartId") REFERENCES "CallCounterpart"("id") ON DELETE SET NULL ON UPDATE CASCADE;

