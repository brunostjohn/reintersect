-- CreateEnum
CREATE TYPE "ConnectorResourceProvider" AS ENUM ('Github', 'Linear', 'Granola', 'Web', 'Reintersect');

-- AlterTable
ALTER TABLE "ConnectorResource" ALTER COLUMN "provider" TYPE "ConnectorResourceProvider" USING "provider"::text::"ConnectorResourceProvider";

-- AlterTable
ALTER TABLE "PostResource" ALTER COLUMN "provider" TYPE "ConnectorResourceProvider" USING "provider"::text::"ConnectorResourceProvider";
