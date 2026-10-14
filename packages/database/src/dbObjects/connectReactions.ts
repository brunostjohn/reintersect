import type { DbObjectGroup, DbTrigger } from "./types.ts";

const POST_REACTION_TABLE = "TeamMessageBoardPostReaction";
const REPLY_REACTION_TABLE = "TeamMessageBoardPostCommentReaction";

const REACTOR_GONE = `(OLD."createdByTeamMemberId" IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM "TeamMember" WHERE "id" = OLD."createdByTeamMemberId"))
    OR (OLD."actorId" IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM "Actor" WHERE "id" = OLD."actorId"))`;

interface CaptureReactionBodyOptions {
  readonly itemColumn: "postId" | "commentId";
  readonly locateItem: string;
}

const captureReactionBody = ({ itemColumn, locateItem }: CaptureReactionBodyOptions) => `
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
    IF ${REACTOR_GONE} THEN
      RETURN NULL;
    END IF;

    v_id := OLD."id";
    v_item_id := OLD."${itemColumn}";
  ELSE
    v_id := NEW."id";
    v_item_id := NEW."${itemColumn}";
  END IF;

  ${locateItem}

  IF FOUND THEN
    PERFORM connect_enqueue(v_team_id, 'reaction', v_id, v_post_id, lower(TG_OP)::"ConnectOp");
  END IF;

  RETURN NULL;
END;
`;

const CAPTURE_POST_REACTION_BODY = captureReactionBody({
  itemColumn: "postId",
  locateItem: `SELECT "teamId", "id" INTO v_team_id, v_post_id
  FROM "TeamMessageBoardPost" WHERE "id" = v_item_id;`,
});

const CAPTURE_REPLY_REACTION_BODY = captureReactionBody({
  itemColumn: "commentId",
  locateItem: `SELECT coalesce(post."teamId", reply."teamId"), coalesce(post."id", reply."id")
  INTO v_team_id, v_post_id
  FROM "TeamMessageBoardPostComment" reply
  LEFT JOIN "TeamMessageBoardPost" post ON post."id" = reply."postId"
  WHERE reply."id" = v_item_id AND (reply."postId" IS NOT NULL OR reply."teamId" IS NOT NULL);`,
});

const ROW_TRIGGER = { timing: "AFTER", forEach: "ROW" } satisfies Pick<
  DbTrigger,
  "timing" | "forEach"
>;

export const CONNECT_REACTIONS: DbObjectGroup = {
  id: "connect_reactions",
  functions: [
    {
      name: "connect_capture_post_reaction",
      args: "",
      returns: "trigger",
      language: "plpgsql",
      body: CAPTURE_POST_REACTION_BODY,
    },
    {
      name: "connect_capture_reply_reaction",
      args: "",
      returns: "trigger",
      language: "plpgsql",
      body: CAPTURE_REPLY_REACTION_BODY,
    },
  ],
  triggers: [
    {
      ...ROW_TRIGGER,
      name: "connect_capture_post_reaction_insert",
      table: POST_REACTION_TABLE,
      events: ["INSERT"],
      functionName: "connect_capture_post_reaction",
    },
    {
      ...ROW_TRIGGER,
      name: "connect_capture_post_reaction_delete",
      table: POST_REACTION_TABLE,
      events: ["DELETE"],
      functionName: "connect_capture_post_reaction",
    },
    {
      ...ROW_TRIGGER,
      name: "connect_capture_reply_reaction_insert",
      table: REPLY_REACTION_TABLE,
      events: ["INSERT"],
      functionName: "connect_capture_reply_reaction",
    },
    {
      ...ROW_TRIGGER,
      name: "connect_capture_reply_reaction_delete",
      table: REPLY_REACTION_TABLE,
      events: ["DELETE"],
      functionName: "connect_capture_reply_reaction",
    },
  ],
  checks: [],
  partialIndexes: [],
};
