-- AlterEnum
ALTER TYPE "CircleAgentTrigger" ADD VALUE 'runReport';

-- AlterEnum
ALTER TYPE "CircleAgentActionKind" ADD VALUE 'steer';

-- AlterEnum
ALTER TYPE "CircleTaskKind" ADD VALUE 'run_steer';

-- AlterEnum
ALTER TYPE "ProactiveCase" ADD VALUE 'run_steer';
