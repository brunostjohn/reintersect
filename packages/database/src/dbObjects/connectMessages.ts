import type { DbObjectGroup, DbTrigger } from "./types.ts";

const STREAM_TABLE = "CircleStreamEntry";
const MESSAGE_TABLE = "TeamMessageBoardPostComment";

const ENQUEUE_CHAT_MESSAGE_BODY = `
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
`;

const CAPTURE_STREAM_MESSAGE_BODY = `
BEGIN
  IF connect_capture_skipped() THEN
    RETURN NULL;
  END IF;

  PERFORM connect_enqueue_chat_message(NEW."teamId", NEW."messageId", 'insert');

  RETURN NULL;
END;
`;

const CAPTURE_MESSAGE_BODY = `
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
`;

const MESSAGE_CHANGED = `OLD."content" IS DISTINCT FROM NEW."content"
  OR (NEW."postId" IS NOT NULL AND OLD."postId" IS DISTINCT FROM NEW."postId" AND NEW."filing" = 'corrected')`;

const ROW_TRIGGER = { timing: "AFTER", forEach: "ROW" } satisfies Pick<
  DbTrigger,
  "timing" | "forEach"
>;

export const CONNECT_MESSAGES: DbObjectGroup = {
  id: "connect_messages",
  functions: [
    {
      name: "connect_enqueue_chat_message",
      args: 'p_team_id text, p_row_id text, p_op "ConnectOp"',
      returns: "void",
      language: "plpgsql",
      body: ENQUEUE_CHAT_MESSAGE_BODY,
    },
    {
      name: "connect_capture_stream_message",
      args: "",
      returns: "trigger",
      language: "plpgsql",
      body: CAPTURE_STREAM_MESSAGE_BODY,
    },
    {
      name: "connect_capture_message",
      args: "",
      returns: "trigger",
      language: "plpgsql",
      body: CAPTURE_MESSAGE_BODY,
    },
  ],
  triggers: [
    {
      ...ROW_TRIGGER,
      name: "connect_capture_stream_message_insert",
      table: STREAM_TABLE,
      events: ["INSERT"],
      when: `NEW."kind" = 'message' AND NEW."messageId" IS NOT NULL`,
      functionName: "connect_capture_stream_message",
    },
    {
      ...ROW_TRIGGER,
      name: "connect_capture_message_update",
      table: MESSAGE_TABLE,
      events: ["UPDATE"],
      updateOf: ["content", "postId"],
      when: MESSAGE_CHANGED,
      functionName: "connect_capture_message",
    },
    {
      ...ROW_TRIGGER,
      name: "connect_capture_message_delete",
      table: MESSAGE_TABLE,
      events: ["DELETE"],
      when: `OLD."postId" IS NULL AND OLD."teamId" IS NOT NULL`,
      functionName: "connect_capture_message",
    },
  ],
  checks: [],
  partialIndexes: [],
};
