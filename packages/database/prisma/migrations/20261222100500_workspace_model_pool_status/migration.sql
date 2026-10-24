SET LOCAL lock_timeout = '5s';
-- CreateTable
CREATE TABLE "WorkspaceModelPoolStatus" (
    "organizationId" TEXT NOT NULL,
    "claudeUsable" BOOLEAN NOT NULL DEFAULT false,
    "codexUsable" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkspaceModelPoolStatus_pkey" PRIMARY KEY ("organizationId")
);

-- AddForeignKey
ALTER TABLE "WorkspaceModelPoolStatus" ADD CONSTRAINT "WorkspaceModelPoolStatus_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
