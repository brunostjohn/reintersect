-- Previews carry their own personal-environment flag so privacy survives the owning command.
ALTER TABLE "MemberAgentConversationCodingPreview" ADD COLUMN     "personalEnvironmentIncluded" BOOLEAN NOT NULL DEFAULT false;

UPDATE "MemberAgentConversationCodingPreview" p
SET "personalEnvironmentIncluded" = c."personalEnvironmentIncluded"
FROM "MemberAgentConversationCodingCommand" c
WHERE c."id" = p."commandId";
