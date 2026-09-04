-- Preflight
DO $$
DECLARE
  conflicting text;
BEGIN
  SELECT string_agg(duplicate."organizationId" || '/' || duplicate."userId" || ' -> ' || duplicate.ids, '; ')
    INTO conflicting
    FROM (
      SELECT "organizationId", "userId", string_agg("id", ',' ORDER BY "id") AS ids
        FROM "member"
       GROUP BY "organizationId", "userId"
      HAVING count(*) > 1
    ) AS duplicate;

  IF conflicting IS NOT NULL THEN
    RAISE EXCEPTION 'member has duplicate (organizationId, userId) rows: %', conflicting;
  END IF;
END
$$;

ALTER TABLE "member"
ADD COLUMN "setupSkippedItems" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE UNIQUE INDEX "member_organizationId_userId_key" ON "member"("organizationId", "userId");

ALTER TABLE "fileUploads"
ADD COLUMN "agentConversationId" TEXT;

CREATE INDEX "fileUploads_agentConversationId_idx" ON "fileUploads"("agentConversationId");

ALTER TABLE "fileUploads"
ADD CONSTRAINT "fileUploads_agentConversationId_fkey"
FOREIGN KEY ("agentConversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "TeamMessageBoardPost"
ADD COLUMN "seeded" BOOLEAN NOT NULL DEFAULT false;
