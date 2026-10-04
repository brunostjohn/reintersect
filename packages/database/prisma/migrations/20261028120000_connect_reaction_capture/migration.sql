-- db-object connect_capture_post_reaction sha256:b632d15f72a3289bbb332d11546b8b9630384262bbc827d43c16aeac8a65e1ab
CREATE OR REPLACE FUNCTION "connect_capture_post_reaction"() RETURNS trigger LANGUAGE plpgsql AS $fn$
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
    v_item_id := OLD."postId";
  ELSE
    v_id := NEW."id";
    v_item_id := NEW."postId";
  END IF;

  SELECT "teamId", "id" INTO v_team_id, v_post_id
  FROM "TeamMessageBoardPost" WHERE "id" = v_item_id;

  IF FOUND THEN
    PERFORM connect_enqueue(v_team_id, 'reaction', v_id, v_post_id, lower(TG_OP)::"ConnectOp");
  END IF;

  RETURN NULL;
END;
$fn$;

-- db-object connect_capture_reply_reaction sha256:e5c10a385d0e30465dfd56a57b776a88d34792b30edc82fbe715ed212879997e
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

  SELECT post."teamId", post."id" INTO v_team_id, v_post_id
  FROM "TeamMessageBoardPostComment" reply
  JOIN "TeamMessageBoardPost" post ON post."id" = reply."postId"
  WHERE reply."id" = v_item_id;

  IF FOUND THEN
    PERFORM connect_enqueue(v_team_id, 'reaction', v_id, v_post_id, lower(TG_OP)::"ConnectOp");
  END IF;

  RETURN NULL;
END;
$fn$;

-- db-object connect_capture_post_reaction_insert sha256:34372343f037884911099523c42ec90203141bf2249d3f17a714625ee84d4773
DROP TRIGGER IF EXISTS "connect_capture_post_reaction_insert" ON "TeamMessageBoardPostReaction";
CREATE TRIGGER "connect_capture_post_reaction_insert" AFTER INSERT ON "TeamMessageBoardPostReaction" FOR EACH ROW EXECUTE FUNCTION "connect_capture_post_reaction"();

-- db-object connect_capture_post_reaction_delete sha256:183823833c140ea0debb13509884169452aca978cd561cc72fc3eb4b79eccfe5
DROP TRIGGER IF EXISTS "connect_capture_post_reaction_delete" ON "TeamMessageBoardPostReaction";
CREATE TRIGGER "connect_capture_post_reaction_delete" AFTER DELETE ON "TeamMessageBoardPostReaction" FOR EACH ROW EXECUTE FUNCTION "connect_capture_post_reaction"();

-- db-object connect_capture_reply_reaction_insert sha256:6bdd82247eacf43b365b5ded51c24cc6a15d49437c99cac72049adbdfd90a366
DROP TRIGGER IF EXISTS "connect_capture_reply_reaction_insert" ON "TeamMessageBoardPostCommentReaction";
CREATE TRIGGER "connect_capture_reply_reaction_insert" AFTER INSERT ON "TeamMessageBoardPostCommentReaction" FOR EACH ROW EXECUTE FUNCTION "connect_capture_reply_reaction"();

-- db-object connect_capture_reply_reaction_delete sha256:9af9e0971406ecb252c9271d5330f24d779f7bd141310d1b6dea6e54ded92b62
DROP TRIGGER IF EXISTS "connect_capture_reply_reaction_delete" ON "TeamMessageBoardPostCommentReaction";
CREATE TRIGGER "connect_capture_reply_reaction_delete" AFTER DELETE ON "TeamMessageBoardPostCommentReaction" FOR EACH ROW EXECUTE FUNCTION "connect_capture_reply_reaction"();
