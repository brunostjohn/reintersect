CREATE TABLE "AgentEnvironmentVariable" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "memberId" TEXT,
    "organizationId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AgentEnvironmentVariable_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AgentEnvironmentVariable_owner_check" CHECK (("memberId" IS NOT NULL) <> ("organizationId" IS NOT NULL))
);

CREATE TABLE "AgentEnvironmentVariableSecret" (
    "variableId" TEXT NOT NULL,
    "encryptedValue" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AgentEnvironmentVariableSecret_pkey" PRIMARY KEY ("variableId")
);

CREATE TABLE "MemberAgentConversationCodingCommandEnvironment" (
    "id" TEXT NOT NULL,
    "commandId" TEXT NOT NULL,
    "encryptedEnvironment" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MemberAgentConversationCodingCommandEnvironment_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "MemberAgentConversationCodingCommand"
ADD COLUMN "initiatedByMemberId" TEXT,
ADD COLUMN "personalEnvironmentIncluded" BOOLEAN NOT NULL DEFAULT false;

CREATE UNIQUE INDEX "AgentEnvironmentVariable_memberId_key_key" ON "AgentEnvironmentVariable"("memberId", "key");
CREATE UNIQUE INDEX "AgentEnvironmentVariable_organizationId_key_key" ON "AgentEnvironmentVariable"("organizationId", "key");
CREATE INDEX "AgentEnvironmentVariable_memberId_createdAt_idx" ON "AgentEnvironmentVariable"("memberId", "createdAt");
CREATE INDEX "AgentEnvironmentVariable_organizationId_createdAt_idx" ON "AgentEnvironmentVariable"("organizationId", "createdAt");
CREATE UNIQUE INDEX "MemberAgentConversationCodingCommandEnvironment_commandId_key" ON "MemberAgentConversationCodingCommandEnvironment"("commandId");
CREATE INDEX "MemberAgentConversationCodingCommand_initiatedByMemberId_idx" ON "MemberAgentConversationCodingCommand"("initiatedByMemberId");

ALTER TABLE "AgentEnvironmentVariable" ADD CONSTRAINT "AgentEnvironmentVariable_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AgentEnvironmentVariable" ADD CONSTRAINT "AgentEnvironmentVariable_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AgentEnvironmentVariableSecret" ADD CONSTRAINT "AgentEnvironmentVariableSecret_variableId_fkey" FOREIGN KEY ("variableId") REFERENCES "AgentEnvironmentVariable"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MemberAgentConversationCodingCommandEnvironment" ADD CONSTRAINT "MemberAgentConversationCodingCommandEnvironment_commandId_fkey" FOREIGN KEY ("commandId") REFERENCES "MemberAgentConversationCodingCommand"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MemberAgentConversationCodingCommand" ADD CONSTRAINT "MemberAgentConversationCodingCommand_initiatedByMemberId_fkey" FOREIGN KEY ("initiatedByMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;
