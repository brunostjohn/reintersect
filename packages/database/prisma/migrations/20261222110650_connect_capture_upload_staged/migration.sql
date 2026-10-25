-- db-object connect_capture_reply sha256:5dec72a90e87716a74f0c950456b5ebc6887226c0f840d3e642f5ab97c0518c5
CREATE OR REPLACE FUNCTION "connect_capture_reply"() RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE
  v_id text;
  v_post_id text;
  v_team_id text;
BEGIN
  IF connect_capture_skipped() THEN
    RETURN NULL;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF OLD."uploadStaged"
      OR NOT EXISTS (SELECT 1 FROM "Actor" WHERE "id" = OLD."authorId")
      OR (OLD."repliesToId" IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM "TeamMessageBoardPostComment" WHERE "id" = OLD."repliesToId")) THEN
      RETURN NULL;
    END IF;

    v_id := OLD."id";
    v_post_id := OLD."postId";
  ELSIF NEW."uploadStaged" OR (TG_OP = 'UPDATE' AND OLD."uploadStaged") THEN
    RETURN NULL;
  ELSE
    v_id := NEW."id";
    v_post_id := NEW."postId";
  END IF;

  SELECT "teamId" INTO v_team_id FROM "TeamMessageBoardPost" WHERE "id" = v_post_id;

  IF FOUND THEN
    PERFORM connect_enqueue(v_team_id, 'reply', v_id, v_post_id, lower(TG_OP)::"ConnectOp");
  END IF;

  RETURN NULL;
END;
$fn$;

-- db-object connect_capture_reply_published sha256:d2bbe2dcb93cb083ac7b1a950101823adac64bd01c97ef8808444be2c0d58e74
CREATE OR REPLACE FUNCTION "connect_capture_reply_published"() RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE
  v_team_id text;
BEGIN
  IF connect_capture_skipped() OR NOT OLD."uploadStaged" OR NEW."uploadStaged" THEN
    RETURN NULL;
  END IF;

  SELECT "teamId" INTO v_team_id FROM "TeamMessageBoardPost" WHERE "id" = NEW."postId";

  IF FOUND THEN
    PERFORM connect_enqueue(v_team_id, 'reply', NEW."id", NEW."postId", 'insert');
  END IF;

  RETURN NULL;
END;
$fn$;

-- db-object connect_capture_message sha256:02ba2388c4dc7d03157d78203d4aa3e861b0bb7070109cbbdd7784bba9e58062
CREATE OR REPLACE FUNCTION "connect_capture_message"() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF connect_capture_skipped() THEN
    RETURN NULL;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF OLD."uploadStaged"
      OR NOT EXISTS (SELECT 1 FROM "Actor" WHERE "id" = OLD."authorId")
      OR NOT EXISTS (SELECT 1 FROM "Team" WHERE "id" = OLD."teamId") THEN
      RETURN NULL;
    END IF;

    PERFORM connect_enqueue_chat_message(OLD."teamId", OLD."id", 'delete');

    RETURN NULL;
  END IF;

  IF OLD."uploadStaged" OR NEW."uploadStaged" THEN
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

-- db-object connect_capture_reply_publish sha256:2d5a551738fbf3f52e589d97bc19cad16f89208f3beb1b887c70cd45fb15707e
DROP TRIGGER IF EXISTS "connect_capture_reply_publish" ON "TeamMessageBoardPostComment";
CREATE TRIGGER "connect_capture_reply_publish" AFTER UPDATE OF "uploadStaged" ON "TeamMessageBoardPostComment" FOR EACH ROW EXECUTE FUNCTION "connect_capture_reply_published"();
