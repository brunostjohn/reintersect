-- db-object connect_enqueue_coalesced sha256:0fa9fa56f25542b8865d7efe3141d3b4ca4241f213f20efd4e751ec451abb397
CREATE OR REPLACE FUNCTION "connect_enqueue_coalesced"(p_team_id text, p_kind "ConnectObjectKind", p_row_id text, p_root_id text, p_target_kind "ConnectPeerKind") RETURNS void LANGUAGE plpgsql AS $fn$
BEGIN
  INSERT INTO "ConnectDelivery" ("connectionId", "sourcePeerId", "targetPeerId", "objectKind", "op", "sourceRowId", "sourceRootId")
  SELECT source."connectionId", source."id", target."id", p_kind, 'update'::"ConnectOp", p_row_id, p_root_id
  FROM "TeamConnectionPeer" source
  JOIN "TeamConnectionPeer" target
    ON target."connectionId" = source."connectionId"
    AND target."id" <> source."id"
    AND target."status" IN ('active', 'paused')
    AND (p_target_kind IS NULL OR target."kind" = p_target_kind)
  WHERE source."teamId" = p_team_id
    AND source."status" IN ('active', 'paused')
    AND NOT EXISTS (
      SELECT 1 FROM "ConnectDelivery" queued
      WHERE queued."targetPeerId" = target."id"
        AND queued."sourceRowId" = p_row_id
        AND queued."objectKind" = p_kind
        AND queued."sourcePeerId" = source."id"
        AND queued."state" = 'pending'
        AND queued."attemptStartedAt" IS NULL
        AND queued."op" IN ('insert', 'update', 'backfill')
    );
END;
$fn$;

-- db-object connect_capture_call sha256:a5de06a654572d6809c72d60cfa9c35dba31e93fd5cc61a9b1d9a22607999c17
CREATE OR REPLACE FUNCTION "connect_capture_call"() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF connect_capture_skipped() THEN
    RETURN NULL;
  END IF;

  IF TG_OP = 'INSERT' THEN
    PERFORM connect_enqueue(NEW."teamId", 'call', NEW."id", NEW."postId", 'insert');

    RETURN NULL;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF NOT EXISTS (SELECT 1 FROM "Team" WHERE "id" = OLD."teamId")
      OR NOT EXISTS (SELECT 1 FROM "TeamMessageBoardPost" WHERE "id" = OLD."postId")
      OR NOT EXISTS (SELECT 1 FROM "member" WHERE "id" = OLD."createdById") THEN
      RETURN NULL;
    END IF;

    PERFORM connect_enqueue(OLD."teamId", 'call', OLD."id", OLD."postId", 'delete');

    RETURN NULL;
  END IF;

  IF OLD."status" IS DISTINCT FROM NEW."status" OR OLD."title" IS DISTINCT FROM NEW."title" OR OLD."scheduledFor" IS DISTINCT FROM NEW."scheduledFor" OR OLD."durationMinutes" IS DISTINCT FROM NEW."durationMinutes" OR OLD."timeZone" IS DISTINCT FROM NEW."timeZone" OR OLD."startedAt" IS DISTINCT FROM NEW."startedAt" OR OLD."endedAt" IS DISTINCT FROM NEW."endedAt" OR OLD."shareToken" IS DISTINCT FROM NEW."shareToken" THEN
    PERFORM connect_enqueue_coalesced(NEW."teamId", 'call', NEW."id", NEW."postId", NULL);
  ELSIF OLD."presentCount" IS DISTINCT FROM NEW."presentCount" OR OLD."processingStatus" IS DISTINCT FROM NEW."processingStatus" OR OLD."degraded" IS DISTINCT FROM NEW."degraded" OR OLD."summary" IS DISTINCT FROM NEW."summary" OR OLD."recapDeletedAt" IS DISTINCT FROM NEW."recapDeletedAt" THEN
    PERFORM connect_enqueue_coalesced(NEW."teamId", 'call', NEW."id", NEW."postId", 'reintersect');
  END IF;

  IF OLD."summary" IS DISTINCT FROM NEW."summary" OR OLD."recapDeletedAt" IS DISTINCT FROM NEW."recapDeletedAt" THEN
    PERFORM connect_enqueue_coalesced(NEW."teamId", 'callSummary', NEW."id", NEW."postId", 'slack');
  END IF;

  RETURN NULL;
END;
$fn$;

-- db-object connect_capture_call_participant sha256:48ce178670e2c9b2bb16592af7503e460f9a72fc26b0d21e45247a56c3d55cd7
CREATE OR REPLACE FUNCTION "connect_capture_call_participant"() RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE
  v_team_id text;
  v_post_id text;
BEGIN
  IF connect_capture_skipped() THEN
    RETURN NULL;
  END IF;

  SELECT "teamId", "postId" INTO v_team_id, v_post_id FROM "Call" WHERE "id" = NEW."callId";

  IF FOUND THEN
    PERFORM connect_enqueue_coalesced(v_team_id, 'call', NEW."callId", v_post_id, 'reintersect');
  END IF;

  RETURN NULL;
END;
$fn$;

-- db-object ConnectDelivery_pending_coalesce_idx sha256:87a92b153dfd4ff66c6e1f65b1a2cd42ba1e5e75dc10438f0bc32a4253a00384
DROP INDEX IF EXISTS "ConnectDelivery_pending_coalesce_idx";
CREATE INDEX "ConnectDelivery_pending_coalesce_idx" ON "ConnectDelivery" ("targetPeerId", "sourceRowId", "objectKind") WHERE "state" = 'pending';

-- db-object connect_capture_call_insert sha256:63e648de749d4b383ab770ba07479432655bddee08a105ec8c6d136b8a0c79f9
DROP TRIGGER IF EXISTS "connect_capture_call_insert" ON "Call";
CREATE TRIGGER "connect_capture_call_insert" AFTER INSERT ON "Call" FOR EACH ROW EXECUTE FUNCTION "connect_capture_call"();

-- db-object connect_capture_call_update sha256:293c8f9e5caa25add73347c395593f223be390b8b3c61ac60774d46160a2b087
DROP TRIGGER IF EXISTS "connect_capture_call_update" ON "Call";
CREATE TRIGGER "connect_capture_call_update" AFTER UPDATE OF "status", "title", "scheduledFor", "durationMinutes", "timeZone", "startedAt", "endedAt", "shareToken", "presentCount", "processingStatus", "degraded", "summary", "recapDeletedAt" ON "Call" FOR EACH ROW WHEN (OLD."status" IS DISTINCT FROM NEW."status" OR OLD."title" IS DISTINCT FROM NEW."title" OR OLD."scheduledFor" IS DISTINCT FROM NEW."scheduledFor" OR OLD."durationMinutes" IS DISTINCT FROM NEW."durationMinutes" OR OLD."timeZone" IS DISTINCT FROM NEW."timeZone" OR OLD."startedAt" IS DISTINCT FROM NEW."startedAt" OR OLD."endedAt" IS DISTINCT FROM NEW."endedAt" OR OLD."shareToken" IS DISTINCT FROM NEW."shareToken" OR OLD."presentCount" IS DISTINCT FROM NEW."presentCount" OR OLD."processingStatus" IS DISTINCT FROM NEW."processingStatus" OR OLD."degraded" IS DISTINCT FROM NEW."degraded" OR OLD."summary" IS DISTINCT FROM NEW."summary" OR OLD."recapDeletedAt" IS DISTINCT FROM NEW."recapDeletedAt") EXECUTE FUNCTION "connect_capture_call"();

-- db-object connect_capture_call_delete sha256:bd8934de3fc092ec13c5519fd9437b6c8636678fe807ed36ab4182c25369539f
DROP TRIGGER IF EXISTS "connect_capture_call_delete" ON "Call";
CREATE TRIGGER "connect_capture_call_delete" AFTER DELETE ON "Call" FOR EACH ROW EXECUTE FUNCTION "connect_capture_call"();

-- db-object connect_capture_call_participant_insert sha256:ec96855d5b54adda84ae60fdabba80b6af3520f066298f1d179034a071f75117
DROP TRIGGER IF EXISTS "connect_capture_call_participant_insert" ON "CallParticipant";
CREATE TRIGGER "connect_capture_call_participant_insert" AFTER INSERT ON "CallParticipant" FOR EACH ROW EXECUTE FUNCTION "connect_capture_call_participant"();

-- db-object connect_capture_call_participant_update sha256:79b3e15d96a9c73de68b4681b423c96c3e51e541e6750c9cfce7ba7d611b10ac
DROP TRIGGER IF EXISTS "connect_capture_call_participant_update" ON "CallParticipant";
CREATE TRIGGER "connect_capture_call_participant_update" AFTER UPDATE OF "present", "firstJoinedAt", "rsvp", "invitedAt" ON "CallParticipant" FOR EACH ROW WHEN (OLD."present" IS DISTINCT FROM NEW."present" OR OLD."firstJoinedAt" IS DISTINCT FROM NEW."firstJoinedAt" OR OLD."rsvp" IS DISTINCT FROM NEW."rsvp" OR OLD."invitedAt" IS DISTINCT FROM NEW."invitedAt") EXECUTE FUNCTION "connect_capture_call_participant"();
