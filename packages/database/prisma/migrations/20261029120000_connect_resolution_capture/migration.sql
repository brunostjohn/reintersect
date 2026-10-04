-- db-object connect_capture_post_resolution sha256:669bfed20eca63887fda244faa2c806c2fa33ac2ee6fd55ee3abbdd8310621bf
CREATE OR REPLACE FUNCTION "connect_capture_post_resolution"() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF connect_capture_skipped() THEN
    RETURN NULL;
  END IF;

  IF EXISTS (
    SELECT 1 FROM "TeamConnectionPeer"
    WHERE "teamId" = NEW."teamId" AND "role" = 'host'
  ) THEN
    PERFORM connect_enqueue_coalesced(NEW."teamId", 'decision', NEW."id", NEW."id", 'slack');
  END IF;

  RETURN NULL;
END;
$fn$;

-- db-object connect_capture_post_resolution_update sha256:68e1439340bd2b7ddb697d74e96bb954f929f39e311abb0b7cdc85a86e5fcfc4
DROP TRIGGER IF EXISTS "connect_capture_post_resolution_update" ON "TeamMessageBoardPost";
CREATE TRIGGER "connect_capture_post_resolution_update" AFTER UPDATE OF "currentDecisionId" ON "TeamMessageBoardPost" FOR EACH ROW WHEN (OLD."currentDecisionId" IS DISTINCT FROM NEW."currentDecisionId") EXECUTE FUNCTION "connect_capture_post_resolution"();
