-- db-object connect_enqueue_chat_message sha256:b82eb77166d48f3235e118cfc797b7cf49e0a894930a6f2930f269d4b552debe
CREATE OR REPLACE FUNCTION "connect_enqueue_chat_message"(p_team_id text, p_row_id text, p_op "ConnectOp") RETURNS void LANGUAGE plpgsql AS $fn$
BEGIN
  INSERT INTO "ConnectDelivery" ("connectionId", "sourcePeerId", "targetPeerId", "objectKind", "op", "sourceRowId", "sourceRootId")
  SELECT source."connectionId", source."id", target."id", 'message', p_op, p_row_id, p_row_id
  FROM "TeamConnectionPeer" source
  JOIN "TeamConnectionPeer" target
    ON target."connectionId" = source."connectionId"
    AND target."id" <> source."id"
    AND target."status" IN ('active', 'paused')
  WHERE source."teamId" = p_team_id AND source."status" IN ('active', 'paused');
END;
$fn$;

-- db-object connect_capture_message sha256:c6c2fe451047a7f72b8728c9d96bb8fa2c2f50389fe3e7ff3b2d8bb31c95ef74
CREATE OR REPLACE FUNCTION "connect_capture_message"() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF connect_capture_skipped() THEN
    RETURN NULL;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF NOT EXISTS (SELECT 1 FROM "Actor" WHERE "id" = OLD."authorId")
      OR NOT EXISTS (SELECT 1 FROM "Team" WHERE "id" = OLD."teamId") THEN
      RETURN NULL;
    END IF;

    PERFORM connect_enqueue_chat_message(OLD."teamId", OLD."id", 'delete');

    RETURN NULL;
  END IF;

  IF EXISTS (SELECT 1 FROM "CircleStreamEntry" WHERE "messageId" = NEW."id") THEN
    PERFORM connect_enqueue_coalesced(NEW."teamId", 'message', NEW."id", NEW."id", 'slack');
    PERFORM connect_enqueue_coalesced(NEW."teamId", 'message', NEW."id", NEW."id", 'discord');

    IF OLD."content" IS DISTINCT FROM NEW."content" THEN
      PERFORM connect_enqueue_coalesced(NEW."teamId", 'message', NEW."id", NEW."id", 'reintersect');
    END IF;
  END IF;

  RETURN NULL;
END;
$fn$;

-- db-object connect_enqueue_structure sha256:6fe75d493887c2f6526ec13fe2a0f5d8e4b8103d1eeac0b3c8aaf470db096265
CREATE OR REPLACE FUNCTION "connect_enqueue_structure"(p_team_id text, p_kind "ConnectObjectKind", p_row_id text, p_person boolean) RETURNS void LANGUAGE plpgsql AS $fn$
BEGIN
  INSERT INTO "ConnectDelivery" ("connectionId", "sourcePeerId", "targetPeerId", "objectKind", "op", "sourceRowId", "sourceRootId")
  SELECT source."connectionId", source."id", target."id", p_kind, 'update'::"ConnectOp", p_row_id, p_row_id
  FROM "TeamConnectionPeer" source
  JOIN "Team" team ON team."id" = source."teamId" AND team."kind" = 'chat'
  JOIN "TeamConnectionPeer" target
    ON target."connectionId" = source."connectionId"
    AND target."id" <> source."id"
    AND target."kind" = 'reintersect'
    AND target."status" IN ('active', 'paused')
    AND (source."role" = 'host' OR (p_person AND target."role" = 'host'))
  WHERE source."teamId" = p_team_id
    AND source."kind" = 'reintersect'
    AND source."status" IN ('active', 'paused')
    AND NOT EXISTS (
      SELECT 1 FROM "ConnectDelivery" queued
      WHERE queued."targetPeerId" = target."id"
        AND queued."sourceRowId" = p_row_id
        AND queued."objectKind" = p_kind
        AND queued."sourcePeerId" = source."id"
        AND queued."state" = 'pending'
        AND queued."attemptStartedAt" IS NULL
    );
END;
$fn$;

-- db-object connect_capture_filing sha256:bfcbda088c018f6b652816d2594faf5e29cd5adb85749f427233859f61b66596
CREATE OR REPLACE FUNCTION "connect_capture_filing"() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF connect_capture_skipped() THEN
    RETURN NULL;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM "CircleStreamEntry" WHERE "messageId" = NEW."id") THEN
    RETURN NULL;
  END IF;

  PERFORM connect_enqueue_structure(NEW."teamId", 'filing', NEW."id", NEW."filing" = 'corrected');

  RETURN NULL;
END;
$fn$;

-- db-object connect_capture_card sha256:18cbbae28e5b77579e8f8417300750292468aac9e8c480ef04efeee381eddba0
CREATE OR REPLACE FUNCTION "connect_capture_card"() RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE
  v_person boolean := false;
BEGIN
  IF connect_capture_skipped() THEN
    RETURN NULL;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    v_person := (NEW."titleSource" = 'person' AND OLD."titleText" IS DISTINCT FROM NEW."titleText")
      OR (NEW."phaseSource" = 'person'
        AND (OLD."phaseChangedAt" IS DISTINCT FROM NEW."phaseChangedAt"
          OR OLD."circleStatusId" IS DISTINCT FROM NEW."circleStatusId"));
  END IF;

  PERFORM connect_enqueue_structure(NEW."teamId", 'card', NEW."id", v_person);

  RETURN NULL;
END;
$fn$;

-- db-object connect_capture_card_merge sha256:3b62525f04b7b937626b62c1da447b96a761e719013f1bfb1aa991c02d956084
CREATE OR REPLACE FUNCTION "connect_capture_card_merge"() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF connect_capture_skipped() THEN
    RETURN NULL;
  END IF;

  IF EXISTS (SELECT 1 FROM "ConversationCard" WHERE "id" = NEW."id") THEN
    PERFORM connect_enqueue_structure(NEW."teamId", 'card', NEW."id", true);
  END IF;

  RETURN NULL;
END;
$fn$;

-- db-object connect_capture_status_change sha256:84e9d808e5a235c6a9bccc8d07e807de316714ba9a5fecc0d4256da3f6bb2456
CREATE OR REPLACE FUNCTION "connect_capture_status_change"() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF connect_capture_skipped() THEN
    RETURN NULL;
  END IF;

  PERFORM connect_enqueue_structure(NEW."teamId", 'card', NEW."postId", false);

  RETURN NULL;
END;
$fn$;

-- db-object connect_capture_circle_status sha256:f041bbd2db0b756e4281eb06d63d52224ceac13dc224252b251af0c2609c17e9
CREATE OR REPLACE FUNCTION "connect_capture_circle_status"() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF connect_capture_skipped() THEN
    RETURN NULL;
  END IF;

  PERFORM connect_enqueue_structure(NEW."teamId", 'circleStatus', NEW."id", true);

  RETURN NULL;
END;
$fn$;

-- db-object connect_capture_filing_update sha256:1beca537788fa0e4baf3b27759eec574037df34a4ea91d88f6b883df73f10926
DROP TRIGGER IF EXISTS "connect_capture_filing_update" ON "TeamMessageBoardPostComment";
CREATE TRIGGER "connect_capture_filing_update" AFTER UPDATE OF "postId", "filing" ON "TeamMessageBoardPostComment" FOR EACH ROW WHEN (NEW."teamId" IS NOT NULL
  AND (OLD."postId" IS DISTINCT FROM NEW."postId" OR OLD."filing" IS DISTINCT FROM NEW."filing")) EXECUTE FUNCTION "connect_capture_filing"();

-- db-object connect_capture_card_write sha256:f5b0498c3766d17eb6029322803c53c585b1f173e00bb40063567acff4317eb8
DROP TRIGGER IF EXISTS "connect_capture_card_write" ON "ConversationCard";
CREATE TRIGGER "connect_capture_card_write" AFTER INSERT OR UPDATE ON "ConversationCard" FOR EACH ROW EXECUTE FUNCTION "connect_capture_card"();

-- db-object connect_capture_card_merge_update sha256:870f3210c5c612b6821031c9b7a863ea30e94cf9a38a8e9713cdbba46cf32bb0
DROP TRIGGER IF EXISTS "connect_capture_card_merge_update" ON "TeamMessageBoardPost";
CREATE TRIGGER "connect_capture_card_merge_update" AFTER UPDATE OF "mergedIntoPostId" ON "TeamMessageBoardPost" FOR EACH ROW WHEN (OLD."mergedIntoPostId" IS DISTINCT FROM NEW."mergedIntoPostId") EXECUTE FUNCTION "connect_capture_card_merge"();

-- db-object connect_capture_status_change_insert sha256:5a0d4880579fa47e33f0e2d12713333bc184b7a496e0513f8f23bd1c7aaa803b
DROP TRIGGER IF EXISTS "connect_capture_status_change_insert" ON "ConversationStatusChange";
CREATE TRIGGER "connect_capture_status_change_insert" AFTER INSERT ON "ConversationStatusChange" FOR EACH ROW EXECUTE FUNCTION "connect_capture_status_change"();

-- db-object connect_capture_circle_status_write sha256:e898130c4dd10da1b8707ec68a41bfcd5cd9fa2a0750ba03dd9fbcf3174c764d
DROP TRIGGER IF EXISTS "connect_capture_circle_status_write" ON "CircleStatus";
CREATE TRIGGER "connect_capture_circle_status_write" AFTER INSERT OR UPDATE ON "CircleStatus" FOR EACH ROW EXECUTE FUNCTION "connect_capture_circle_status"();
