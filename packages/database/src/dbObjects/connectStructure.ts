import type { DbObjectGroup, DbTrigger } from "./types.ts";

const MESSAGE_TABLE = "TeamMessageBoardPostComment";
const CARD_TABLE = "ConversationCard";
const POST_TABLE = "TeamMessageBoardPost";
const STATUS_CHANGE_TABLE = "ConversationStatusChange";
const CIRCLE_STATUS_TABLE = "CircleStatus";

const ENQUEUE_STRUCTURE_BODY = `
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
`;

const CAPTURE_FILING_BODY = `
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
`;

const CAPTURE_CARD_BODY = `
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
`;

const CAPTURE_CARD_MERGE_BODY = `
BEGIN
  IF connect_capture_skipped() THEN
    RETURN NULL;
  END IF;

  IF EXISTS (SELECT 1 FROM "ConversationCard" WHERE "id" = NEW."id") THEN
    PERFORM connect_enqueue_structure(NEW."teamId", 'card', NEW."id", true);
  END IF;

  RETURN NULL;
END;
`;

const CAPTURE_STATUS_CHANGE_BODY = `
BEGIN
  IF connect_capture_skipped() THEN
    RETURN NULL;
  END IF;

  PERFORM connect_enqueue_structure(NEW."teamId", 'card', NEW."postId", false);

  RETURN NULL;
END;
`;

const CAPTURE_CIRCLE_STATUS_BODY = `
BEGIN
  IF connect_capture_skipped() THEN
    RETURN NULL;
  END IF;

  PERFORM connect_enqueue_structure(NEW."teamId", 'circleStatus', NEW."id", true);

  RETURN NULL;
END;
`;

const FILING_CHANGED = `NEW."teamId" IS NOT NULL
  AND (OLD."postId" IS DISTINCT FROM NEW."postId" OR OLD."filing" IS DISTINCT FROM NEW."filing")`;

const MERGE_CHANGED = `OLD."mergedIntoPostId" IS DISTINCT FROM NEW."mergedIntoPostId"`;

const ROW_TRIGGER = { timing: "AFTER", forEach: "ROW" } satisfies Pick<
  DbTrigger,
  "timing" | "forEach"
>;

const triggerFunction = (name: string, body: string) => ({
  name,
  args: "",
  returns: "trigger",
  language: "plpgsql" as const,
  body,
});

export const CONNECT_STRUCTURE: DbObjectGroup = {
  id: "connect_structure",
  functions: [
    {
      name: "connect_enqueue_structure",
      args: 'p_team_id text, p_kind "ConnectObjectKind", p_row_id text, p_person boolean',
      returns: "void",
      language: "plpgsql",
      body: ENQUEUE_STRUCTURE_BODY,
    },
    triggerFunction("connect_capture_filing", CAPTURE_FILING_BODY),
    triggerFunction("connect_capture_card", CAPTURE_CARD_BODY),
    triggerFunction("connect_capture_card_merge", CAPTURE_CARD_MERGE_BODY),
    triggerFunction("connect_capture_status_change", CAPTURE_STATUS_CHANGE_BODY),
    triggerFunction("connect_capture_circle_status", CAPTURE_CIRCLE_STATUS_BODY),
  ],
  triggers: [
    {
      ...ROW_TRIGGER,
      name: "connect_capture_filing_update",
      table: MESSAGE_TABLE,
      events: ["UPDATE"],
      updateOf: ["postId", "filing"],
      when: FILING_CHANGED,
      functionName: "connect_capture_filing",
    },
    {
      ...ROW_TRIGGER,
      name: "connect_capture_card_write",
      table: CARD_TABLE,
      events: ["INSERT", "UPDATE"],
      functionName: "connect_capture_card",
    },
    {
      ...ROW_TRIGGER,
      name: "connect_capture_card_merge_update",
      table: POST_TABLE,
      events: ["UPDATE"],
      updateOf: ["mergedIntoPostId"],
      when: MERGE_CHANGED,
      functionName: "connect_capture_card_merge",
    },
    {
      ...ROW_TRIGGER,
      name: "connect_capture_status_change_insert",
      table: STATUS_CHANGE_TABLE,
      events: ["INSERT"],
      functionName: "connect_capture_status_change",
    },
    {
      ...ROW_TRIGGER,
      name: "connect_capture_circle_status_write",
      table: CIRCLE_STATUS_TABLE,
      events: ["INSERT", "UPDATE"],
      functionName: "connect_capture_circle_status",
    },
  ],
  checks: [],
  partialIndexes: [],
};
