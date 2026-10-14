-- CreateEnum
CREATE TYPE "ConversationStatusCause" AS ENUM ('person', 'rules', 'model', 'run_started', 'run_finished', 'pull_request', 'linear', 'decision_published', 'call_agreed', 'quiet_sweep', 'reopened');

-- AlterTable
ALTER TABLE "ConversationCard" ADD COLUMN     "waitingOnRoom" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "ConversationStatusChange" ADD COLUMN     "waitingOnRoom" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "cause" "ConversationStatusCause",
ADD COLUMN     "cardTaskRequestKey" TEXT,
ADD COLUMN     "cardTask" "CardTaskKind",
ADD COLUMN     "confidence" DOUBLE PRECISION,
ADD COLUMN     "promptVersion" TEXT,
ADD COLUMN     "rulesVersion" TEXT;
