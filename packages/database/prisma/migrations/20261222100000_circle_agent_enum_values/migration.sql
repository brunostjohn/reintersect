-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "CircleAgentActionKind" ADD VALUE 'note';
ALTER TYPE "CircleAgentActionKind" ADD VALUE 'routine';
ALTER TYPE "CircleAgentActionKind" ADD VALUE 'watch';
ALTER TYPE "CircleAgentActionKind" ADD VALUE 'dmRead';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "CircleAgentTrigger" ADD VALUE 'proactive';
ALTER TYPE "CircleAgentTrigger" ADD VALUE 'overlap';
ALTER TYPE "CircleAgentTrigger" ADD VALUE 'routine';
ALTER TYPE "CircleAgentTrigger" ADD VALUE 'watch';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "CircleTaskKind" ADD VALUE 'ambient';
ALTER TYPE "CircleTaskKind" ADD VALUE 'overlap';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ProactiveCase" ADD VALUE 'who_knows';
ALTER TYPE "ProactiveCase" ADD VALUE 'triage';
ALTER TYPE "ProactiveCase" ADD VALUE 'call_recall';
ALTER TYPE "ProactiveCase" ADD VALUE 'follow_up';
ALTER TYPE "ProactiveCase" ADD VALUE 'overlap';

-- AlterEnum
ALTER TYPE "ReferenceContextReason" ADD VALUE 'voice_taken';
