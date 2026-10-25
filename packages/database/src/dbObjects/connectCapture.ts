import type { DbObjectGroup, DbTrigger } from "./types.ts";

const POST_TABLE = "TeamMessageBoardPost";
const REPLY_TABLE = "TeamMessageBoardPostComment";
const CALL_TABLE = "Call";
const CALL_PARTICIPANT_TABLE = "CallParticipant";
const INTEGRATION_BLOCK_TABLE = "IntegrationBlock";

const CALL_CARD_COLUMNS = [
  "status",
  "title",
  "scheduledFor",
  "durationMinutes",
  "timeZone",
  "startedAt",
  "endedAt",
  "shareToken",
];

const CALL_SUMMARY_COLUMNS = ["summary", "recapDeletedAt"];

const CALL_MIRROR_COLUMNS = [
  "presentCount",
  "processingStatus",
  "degraded",
  ...CALL_SUMMARY_COLUMNS,
];

const CALL_CAPTURED_COLUMNS = [...CALL_CARD_COLUMNS, ...CALL_MIRROR_COLUMNS];

const CALL_PARTICIPANT_COLUMNS = ["present", "firstJoinedAt", "rsvp", "invitedAt"];

const INTEGRATION_BLOCK_COLUMNS = ["revision", "summary", "final"];

const anyDistinct = (columns: ReadonlyArray<string>) =>
  columns.map((column) => `OLD."${column}" IS DISTINCT FROM NEW."${column}"`).join(" OR ");

const SKIPPED_BODY = String.raw`
SELECT coalesce(current_setting('reintersect.connect_apply', true), '') = 'on'
  OR coalesce(current_setting('reintersect.connect_capture', true), '') = 'off'
`;

const ENQUEUE_BODY = String.raw`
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
`;

const CAPTURE_POST_BODY = String.raw`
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
`;

const CAPTURE_REPLY_BODY = String.raw`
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
`;

const CAPTURE_REPLY_PUBLISHED_BODY = String.raw`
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
`;

const ENQUEUE_COALESCED_BODY = String.raw`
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
`;

const CAPTURE_CALL_BODY = String.raw`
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

  IF ${anyDistinct(CALL_CARD_COLUMNS)} THEN
    PERFORM connect_enqueue_coalesced(NEW."teamId", 'call', NEW."id", NEW."postId", NULL);
  ELSIF ${anyDistinct(CALL_MIRROR_COLUMNS)} THEN
    PERFORM connect_enqueue_coalesced(NEW."teamId", 'call', NEW."id", NEW."postId", 'reintersect');
  END IF;

  IF ${anyDistinct(CALL_SUMMARY_COLUMNS)} THEN
    PERFORM connect_enqueue_coalesced(NEW."teamId", 'callSummary', NEW."id", NEW."postId", 'slack');
    PERFORM connect_enqueue_coalesced(NEW."teamId", 'callSummary', NEW."id", NEW."postId", 'discord');
  END IF;

  RETURN NULL;
END;
`;

const CAPTURE_CALL_PARTICIPANT_BODY = String.raw`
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
`;

const CAPTURE_INTEGRATION_BLOCK_BODY = String.raw`
BEGIN
  IF connect_capture_skipped() OR NEW."teamId" IS NULL THEN
    RETURN NULL;
  END IF;

  IF NEW."commentId" IS NOT NULL
    AND EXISTS (SELECT 1 FROM "CircleStreamEntry" WHERE "messageId" = NEW."commentId") THEN
    PERFORM connect_enqueue_coalesced(NEW."teamId", 'message', NEW."commentId", NEW."commentId", NULL);
  ELSIF NEW."postId" IS NULL THEN
    RETURN NULL;
  ELSIF NEW."commentId" IS NULL THEN
    PERFORM connect_enqueue_coalesced(NEW."teamId", 'post', NEW."postId", NEW."postId", NULL);
  ELSE
    PERFORM connect_enqueue_coalesced(NEW."teamId", 'reply', NEW."commentId", NEW."postId", NULL);
  END IF;

  RETURN NULL;
END;
`;

const POST_CHANGED =
  'OLD."title" IS DISTINCT FROM NEW."title" OR OLD."content" IS DISTINCT FROM NEW."content"';

const REPLY_CHANGED = 'OLD."content" IS DISTINCT FROM NEW."content"';

const ROW_TRIGGER = { timing: "AFTER", forEach: "ROW" } satisfies Pick<
  DbTrigger,
  "timing" | "forEach"
>;

export const CONNECT_CAPTURE: DbObjectGroup = {
  id: "connect_capture",
  functions: [
    {
      name: "connect_capture_skipped",
      args: "",
      returns: "boolean",
      language: "sql",
      volatility: "STABLE",
      body: SKIPPED_BODY,
    },
    {
      name: "connect_enqueue",
      args: 'p_team_id text, p_kind "ConnectObjectKind", p_row_id text, p_root_id text, p_op "ConnectOp"',
      returns: "void",
      language: "plpgsql",
      body: ENQUEUE_BODY,
    },
    {
      name: "connect_capture_post",
      args: "",
      returns: "trigger",
      language: "plpgsql",
      body: CAPTURE_POST_BODY,
    },
    {
      name: "connect_capture_reply",
      args: "",
      returns: "trigger",
      language: "plpgsql",
      body: CAPTURE_REPLY_BODY,
    },
    {
      name: "connect_capture_reply_published",
      args: "",
      returns: "trigger",
      language: "plpgsql",
      body: CAPTURE_REPLY_PUBLISHED_BODY,
    },
    {
      name: "connect_enqueue_coalesced",
      args: 'p_team_id text, p_kind "ConnectObjectKind", p_row_id text, p_root_id text, p_target_kind "ConnectPeerKind"',
      returns: "void",
      language: "plpgsql",
      body: ENQUEUE_COALESCED_BODY,
    },
    {
      name: "connect_capture_call",
      args: "",
      returns: "trigger",
      language: "plpgsql",
      body: CAPTURE_CALL_BODY,
    },
    {
      name: "connect_capture_call_participant",
      args: "",
      returns: "trigger",
      language: "plpgsql",
      body: CAPTURE_CALL_PARTICIPANT_BODY,
    },
    {
      name: "connect_capture_integration_block",
      args: "",
      returns: "trigger",
      language: "plpgsql",
      body: CAPTURE_INTEGRATION_BLOCK_BODY,
    },
  ],
  triggers: [
    {
      ...ROW_TRIGGER,
      name: "connect_capture_post_insert",
      table: POST_TABLE,
      events: ["INSERT"],
      functionName: "connect_capture_post",
    },
    {
      ...ROW_TRIGGER,
      name: "connect_capture_post_update",
      table: POST_TABLE,
      events: ["UPDATE"],
      updateOf: ["title", "content"],
      when: POST_CHANGED,
      functionName: "connect_capture_post",
    },
    {
      ...ROW_TRIGGER,
      name: "connect_capture_post_delete",
      table: POST_TABLE,
      events: ["DELETE"],
      functionName: "connect_capture_post",
    },
    {
      ...ROW_TRIGGER,
      name: "connect_capture_reply_insert",
      table: REPLY_TABLE,
      events: ["INSERT"],
      functionName: "connect_capture_reply",
    },
    {
      ...ROW_TRIGGER,
      name: "connect_capture_reply_update",
      table: REPLY_TABLE,
      events: ["UPDATE"],
      updateOf: ["content"],
      when: REPLY_CHANGED,
      functionName: "connect_capture_reply",
    },
    {
      ...ROW_TRIGGER,
      name: "connect_capture_reply_delete",
      table: REPLY_TABLE,
      events: ["DELETE"],
      functionName: "connect_capture_reply",
    },
    {
      ...ROW_TRIGGER,
      name: "connect_capture_reply_publish",
      table: REPLY_TABLE,
      events: ["UPDATE"],
      updateOf: ["uploadStaged"],
      functionName: "connect_capture_reply_published",
    },
    {
      ...ROW_TRIGGER,
      name: "connect_capture_call_insert",
      table: CALL_TABLE,
      events: ["INSERT"],
      functionName: "connect_capture_call",
    },
    {
      ...ROW_TRIGGER,
      name: "connect_capture_call_update",
      table: CALL_TABLE,
      events: ["UPDATE"],
      updateOf: CALL_CAPTURED_COLUMNS,
      when: anyDistinct(CALL_CAPTURED_COLUMNS),
      functionName: "connect_capture_call",
    },
    {
      ...ROW_TRIGGER,
      name: "connect_capture_call_delete",
      table: CALL_TABLE,
      events: ["DELETE"],
      functionName: "connect_capture_call",
    },
    {
      ...ROW_TRIGGER,
      name: "connect_capture_call_participant_insert",
      table: CALL_PARTICIPANT_TABLE,
      events: ["INSERT"],
      functionName: "connect_capture_call_participant",
    },
    {
      ...ROW_TRIGGER,
      name: "connect_capture_call_participant_update",
      table: CALL_PARTICIPANT_TABLE,
      events: ["UPDATE"],
      updateOf: CALL_PARTICIPANT_COLUMNS,
      when: anyDistinct(CALL_PARTICIPANT_COLUMNS),
      functionName: "connect_capture_call_participant",
    },
    {
      ...ROW_TRIGGER,
      name: "connect_capture_integration_block_update",
      table: INTEGRATION_BLOCK_TABLE,
      events: ["UPDATE"],
      updateOf: INTEGRATION_BLOCK_COLUMNS,
      when: anyDistinct(INTEGRATION_BLOCK_COLUMNS),
      functionName: "connect_capture_integration_block",
    },
  ],
  checks: [],
  partialIndexes: [
    {
      name: "TeamConnectionPeer_live_chat_channel_key",
      table: "TeamConnectionPeer",
      columns: ["chatInstallationId", "chatChannelId"],
      unique: true,
      where: `"chatChannelId" IS NOT NULL AND "status" IN ('invited', 'active', 'paused')`,
    },
    {
      name: "ConnectDelivery_pending_coalesce_idx",
      table: "ConnectDelivery",
      columns: ["targetPeerId", "sourceRowId", "objectKind"],
      unique: false,
      where: `"state" = 'pending'`,
    },
  ],
};
