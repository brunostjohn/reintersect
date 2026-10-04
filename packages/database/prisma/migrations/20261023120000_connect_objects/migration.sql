-- db-object connect_capture_skipped sha256:f61ed3463b666433cbf4e14ca3ed09525d2ed8a7ae88adf9f5928a4e2804980a
CREATE OR REPLACE FUNCTION "connect_capture_skipped"() RETURNS boolean LANGUAGE sql STABLE AS $fn$
SELECT coalesce(current_setting('reintersect.connect_apply', true), '') = 'on'
  OR coalesce(current_setting('reintersect.connect_capture', true), '') = 'off'
$fn$;

-- db-object connect_enqueue sha256:854ee17ab5313c025a6b671e024511f11cec226e76968fe0c5e3ee6d23dc270b
CREATE OR REPLACE FUNCTION "connect_enqueue"(p_team_id text, p_kind "ConnectObjectKind", p_row_id text, p_root_id text, p_op "ConnectOp") RETURNS void LANGUAGE plpgsql AS $fn$
BEGIN
  INSERT INTO "ConnectDelivery" ("connectionId", "sourcePeerId", "targetPeerId", "objectKind", "op", "sourceRowId", "sourceRootId")
  SELECT source."connectionId", source."id", target."id", p_kind, p_op, p_row_id, p_root_id
  FROM "TeamConnectionPeer" source
  JOIN "TeamConnectionPeer" target
    ON target."connectionId" = source."connectionId"
    AND target."id" <> source."id"
    AND target."status" IN ('active', 'paused')
  WHERE source."teamId" = p_team_id AND source."status" IN ('active', 'paused');
END;
$fn$;

-- db-object connect_capture_post sha256:12bd025b47456e5f62a39e47366e47f4b41bbd49dad54fbad290be2bc52b182e
CREATE OR REPLACE FUNCTION "connect_capture_post"() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF connect_capture_skipped() THEN
    RETURN NULL;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF NOT EXISTS (SELECT 1 FROM "Actor" WHERE "id" = OLD."authorId")
      OR NOT EXISTS (SELECT 1 FROM "Team" WHERE "id" = OLD."teamId") THEN
      RETURN NULL;
    END IF;

    PERFORM connect_enqueue(OLD."teamId", 'post', OLD."id", OLD."id", 'delete');
  ELSE
    PERFORM connect_enqueue(NEW."teamId", 'post', NEW."id", NEW."id", lower(TG_OP)::"ConnectOp");
  END IF;

  RETURN NULL;
END;
$fn$;

-- db-object connect_capture_reply sha256:7a02752bda9c54323a9d3c6210c3a558e724e727f92390c4eb47687dae9baea4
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
    IF NOT EXISTS (SELECT 1 FROM "Actor" WHERE "id" = OLD."authorId")
      OR (OLD."repliesToId" IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM "TeamMessageBoardPostComment" WHERE "id" = OLD."repliesToId")) THEN
      RETURN NULL;
    END IF;

    v_id := OLD."id";
    v_post_id := OLD."postId";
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

-- db-object Actor_shape_check sha256:08beefc1c22be95932bf10a93683ca047f8d42bbc4319a10b386f29056e9d01a
ALTER TABLE "Actor" DROP CONSTRAINT IF EXISTS "Actor_shape_check";
ALTER TABLE "Actor" ADD CONSTRAINT "Actor_shape_check" CHECK (("kind" = 'member' AND "memberId" = "id" AND "appStreamId" IS NULL AND "personaKey" IS NULL)
    OR ("kind" = 'app' AND "memberId" IS NULL AND "appStreamId" IS NOT NULL AND "personaKey" IS NOT NULL)
    OR ("kind" = 'imported' AND "memberId" IS NULL AND "appStreamId" IS NULL AND "personaKey" IS NULL AND "displayName" IS NOT NULL)
    OR ("kind" = 'agent' AND "memberId" IS NULL AND "appStreamId" IS NULL AND "personaKey" IS NULL)
    OR ("kind" = 'external' AND "memberId" IS NULL AND "appStreamId" IS NULL AND "personaKey" IS NULL AND "sourcePeerId" IS NOT NULL AND "externalUserId" IS NOT NULL AND "displayName" IS NOT NULL));

-- db-object AgentMemory_current_scope_content_key sha256:cedbafea1470f69471c4b13ac7ed23d1936a2669aeea75b2944fd2a2e3d6b244
DROP INDEX IF EXISTS "AgentMemory_current_scope_content_key";
CREATE UNIQUE INDEX "AgentMemory_current_scope_content_key" ON "AgentMemory" ("organizationId", "scopeKey", "contentHash") WHERE "supersededAt" IS NULL AND "forgottenAt" IS NULL;

-- db-object TeamConnectionPeer_live_slack_channel_key sha256:3457707f30dd32c0ef2c57a08cbb7491aae550cc4d223c59723fb236e3bed92b
DROP INDEX IF EXISTS "TeamConnectionPeer_live_slack_channel_key";
CREATE UNIQUE INDEX "TeamConnectionPeer_live_slack_channel_key" ON "TeamConnectionPeer" ("slackInstallationId", "slackChannelId") WHERE "slackChannelId" IS NOT NULL AND "status" IN ('invited', 'active', 'paused');

-- db-object connect_capture_post_insert sha256:a348c15b805d827417d6eb339c6d6728858fb449512faab825b391b6efae8a3d
DROP TRIGGER IF EXISTS "connect_capture_post_insert" ON "TeamMessageBoardPost";
CREATE TRIGGER "connect_capture_post_insert" AFTER INSERT ON "TeamMessageBoardPost" FOR EACH ROW EXECUTE FUNCTION "connect_capture_post"();

-- db-object connect_capture_post_update sha256:ed4682b1ed82a73627c9abbf9f4730ff37384d2f2f5d4aea3a7309845d804d1d
DROP TRIGGER IF EXISTS "connect_capture_post_update" ON "TeamMessageBoardPost";
CREATE TRIGGER "connect_capture_post_update" AFTER UPDATE OF "title", "content" ON "TeamMessageBoardPost" FOR EACH ROW WHEN (OLD."title" IS DISTINCT FROM NEW."title" OR OLD."content" IS DISTINCT FROM NEW."content") EXECUTE FUNCTION "connect_capture_post"();

-- db-object connect_capture_post_delete sha256:ff5e28f87a6a5a7c3b92b2c66b9094e561c3caec9bf9f4476be42c24c26026d7
DROP TRIGGER IF EXISTS "connect_capture_post_delete" ON "TeamMessageBoardPost";
CREATE TRIGGER "connect_capture_post_delete" AFTER DELETE ON "TeamMessageBoardPost" FOR EACH ROW EXECUTE FUNCTION "connect_capture_post"();

-- db-object connect_capture_reply_insert sha256:87539abe7be87d3f965025f9b55c1a582b88c97a493bca4aee1285054a3c008e
DROP TRIGGER IF EXISTS "connect_capture_reply_insert" ON "TeamMessageBoardPostComment";
CREATE TRIGGER "connect_capture_reply_insert" AFTER INSERT ON "TeamMessageBoardPostComment" FOR EACH ROW EXECUTE FUNCTION "connect_capture_reply"();

-- db-object connect_capture_reply_update sha256:d977a5c75d0a61397d479ce1bf62d11e7a1d2793eb200644198924ac75cdb0a5
DROP TRIGGER IF EXISTS "connect_capture_reply_update" ON "TeamMessageBoardPostComment";
CREATE TRIGGER "connect_capture_reply_update" AFTER UPDATE OF "content" ON "TeamMessageBoardPostComment" FOR EACH ROW WHEN (OLD."content" IS DISTINCT FROM NEW."content") EXECUTE FUNCTION "connect_capture_reply"();

-- db-object connect_capture_reply_delete sha256:25e919470a594089216d434fb433cd9b8e19b032b93de7efbded2d9437e5f483
DROP TRIGGER IF EXISTS "connect_capture_reply_delete" ON "TeamMessageBoardPostComment";
CREATE TRIGGER "connect_capture_reply_delete" AFTER DELETE ON "TeamMessageBoardPostComment" FOR EACH ROW EXECUTE FUNCTION "connect_capture_reply"();
