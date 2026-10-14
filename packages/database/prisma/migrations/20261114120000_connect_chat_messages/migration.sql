-- Connect 1:1: chat messages cross to a Slack or Discord channel as their own object kind.
ALTER TYPE "ConnectObjectKind" ADD VALUE 'message';

-- db-object connect_capture_reply_reaction sha256:81178804f54867b3984a16236e48b6a9ae070df2643605bbae05a909cf51e07b
CREATE OR REPLACE FUNCTION "connect_capture_reply_reaction"() RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE
  v_id text;
  v_item_id text;
  v_post_id text;
  v_team_id text;
BEGIN
  IF connect_capture_skipped() THEN
    RETURN NULL;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF (OLD."createdByTeamMemberId" IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM "TeamMember" WHERE "id" = OLD."createdByTeamMemberId"))
    OR (OLD."actorId" IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM "Actor" WHERE "id" = OLD."actorId")) THEN
      RETURN NULL;
    END IF;

    v_id := OLD."id";
    v_item_id := OLD."commentId";
  ELSE
    v_id := NEW."id";
    v_item_id := NEW."commentId";
  END IF;

  SELECT coalesce(post."teamId", reply."teamId"), coalesce(post."id", reply."id")
  INTO v_team_id, v_post_id
  FROM "TeamMessageBoardPostComment" reply
  LEFT JOIN "TeamMessageBoardPost" post ON post."id" = reply."postId"
  WHERE reply."id" = v_item_id AND (reply."postId" IS NOT NULL OR reply."teamId" IS NOT NULL);

  IF FOUND THEN
    PERFORM connect_enqueue(v_team_id, 'reaction', v_id, v_post_id, lower(TG_OP)::"ConnectOp");
  END IF;

  RETURN NULL;
END;
$fn$;

-- db-object connect_enqueue_chat_message sha256:c5e5f9cce2c1e3c87175a24e14f9ac99ee85ce81a3a856975dd24437b3ba7b94
CREATE OR REPLACE FUNCTION "connect_enqueue_chat_message"(p_team_id text, p_row_id text, p_op "ConnectOp") RETURNS void LANGUAGE plpgsql AS $fn$
BEGIN
  INSERT INTO "ConnectDelivery" ("connectionId", "sourcePeerId", "targetPeerId", "objectKind", "op", "sourceRowId", "sourceRootId")
  SELECT source."connectionId", source."id", target."id", 'message', p_op, p_row_id, p_row_id
  FROM "TeamConnectionPeer" source
  JOIN "TeamConnectionPeer" target
    ON target."connectionId" = source."connectionId"
    AND target."id" <> source."id"
    AND target."status" IN ('active', 'paused')
    AND target."kind" IN ('slack', 'discord')
  WHERE source."teamId" = p_team_id AND source."status" IN ('active', 'paused');
END;
$fn$;

-- db-object connect_capture_stream_message sha256:b36a08570189e6e3bbe7e35b52feb3dcca9e3004752751f2ce84e953da8ac8bd
CREATE OR REPLACE FUNCTION "connect_capture_stream_message"() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF connect_capture_skipped() THEN
    RETURN NULL;
  END IF;

  PERFORM connect_enqueue_chat_message(NEW."teamId", NEW."messageId", 'insert');

  RETURN NULL;
END;
$fn$;

-- db-object connect_capture_message sha256:42db3095970c177e24cb08853ecbde1688a99386abf9cd54b0234f498433cd91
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
  END IF;

  RETURN NULL;
END;
$fn$;

-- db-object connect_capture_stream_message_insert sha256:6e6d45934b1b5ab154f7f70b1f90b504cdbc7b3a11f4a866fe82c7e11a41e7f4
DROP TRIGGER IF EXISTS "connect_capture_stream_message_insert" ON "CircleStreamEntry";
CREATE TRIGGER "connect_capture_stream_message_insert" AFTER INSERT ON "CircleStreamEntry" FOR EACH ROW WHEN (NEW."kind" = 'message' AND NEW."messageId" IS NOT NULL) EXECUTE FUNCTION "connect_capture_stream_message"();

-- db-object connect_capture_message_update sha256:adea864bde212a8b740bd8da968a4370394eb0fbb4abde587835e7c804c416f8
DROP TRIGGER IF EXISTS "connect_capture_message_update" ON "TeamMessageBoardPostComment";
CREATE TRIGGER "connect_capture_message_update" AFTER UPDATE OF "content", "postId" ON "TeamMessageBoardPostComment" FOR EACH ROW WHEN (OLD."content" IS DISTINCT FROM NEW."content"
  OR (NEW."postId" IS NOT NULL AND OLD."postId" IS DISTINCT FROM NEW."postId" AND NEW."filing" = 'corrected')) EXECUTE FUNCTION "connect_capture_message"();

-- db-object connect_capture_message_delete sha256:012867bb88ae62e581d7b6923572e0a6787c7cbc3b680d45da0155c4b93948b1
DROP TRIGGER IF EXISTS "connect_capture_message_delete" ON "TeamMessageBoardPostComment";
CREATE TRIGGER "connect_capture_message_delete" AFTER DELETE ON "TeamMessageBoardPostComment" FOR EACH ROW WHEN (OLD."postId" IS NULL AND OLD."teamId" IS NOT NULL) EXECUTE FUNCTION "connect_capture_message"();
