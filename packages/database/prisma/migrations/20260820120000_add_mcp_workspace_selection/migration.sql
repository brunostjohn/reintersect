-- CreateTable
CREATE TABLE "McpWorkspaceSelection" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "McpWorkspaceSelection_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "McpWorkspaceSelection_userId_clientId_key" ON "McpWorkspaceSelection"("userId", "clientId");

-- CreateIndex
CREATE INDEX "McpWorkspaceSelection_organizationId_idx" ON "McpWorkspaceSelection"("organizationId");

-- AddForeignKey
ALTER TABLE "McpWorkspaceSelection" ADD CONSTRAINT "McpWorkspaceSelection_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "McpWorkspaceSelection" ADD CONSTRAINT "McpWorkspaceSelection_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "OAuthApplication"("clientId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "McpWorkspaceSelection" ADD CONSTRAINT "McpWorkspaceSelection_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
