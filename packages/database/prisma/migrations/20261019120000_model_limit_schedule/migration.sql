-- CreateEnum
CREATE TYPE "ModelWarmupOutcome" AS ENUM ('Started', 'AlreadyRunning', 'NoSessionWindow', 'NeedsReconnect', 'Limited', 'Unverified', 'Failed', 'Missed');

-- AlterTable
ALTER TABLE "ThirdPartyModelAuth" ADD COLUMN     "warmupAt" TIMESTAMP(3),
ADD COLUMN     "warmupDayLocal" TEXT,
ADD COLUMN     "warmupOutcome" "ModelWarmupOutcome",
ADD COLUMN     "warmupResetsAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "ModelLimitSchedule" (
    "userId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "resetMinute" INTEGER NOT NULL DEFAULT 660,
    "weekdays" INTEGER[] DEFAULT ARRAY[1, 2, 3, 4, 5]::INTEGER[],
    "providers" "ModelProvider"[],
    "timeZone" TEXT NOT NULL,
    "nextRunAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ModelLimitSchedule_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE INDEX "ModelLimitSchedule_nextRunAt_idx" ON "ModelLimitSchedule"("nextRunAt");

-- AddForeignKey
ALTER TABLE "ModelLimitSchedule" ADD CONSTRAINT "ModelLimitSchedule_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
