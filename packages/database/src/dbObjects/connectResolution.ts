import type { DbObjectGroup } from "./types.ts";

const CAPTURE_POST_RESOLUTION_BODY = `
BEGIN
  IF connect_capture_skipped() THEN
    RETURN NULL;
  END IF;

  IF EXISTS (
    SELECT 1 FROM "TeamConnectionPeer"
    WHERE "teamId" = NEW."teamId" AND "role" = 'host'
  ) THEN
    PERFORM connect_enqueue_coalesced(NEW."teamId", 'decision', NEW."id", NEW."id", 'slack');
    PERFORM connect_enqueue_coalesced(NEW."teamId", 'decision', NEW."id", NEW."id", 'discord');
  END IF;

  RETURN NULL;
END;
`;

export const CONNECT_RESOLUTION: DbObjectGroup = {
  id: "connect_resolution",
  functions: [
    {
      name: "connect_capture_post_resolution",
      args: "",
      returns: "trigger",
      language: "plpgsql",
      body: CAPTURE_POST_RESOLUTION_BODY,
    },
  ],
  triggers: [
    {
      name: "connect_capture_post_resolution_update",
      table: "TeamMessageBoardPost",
      timing: "AFTER",
      events: ["UPDATE"],
      updateOf: ["currentDecisionId"],
      forEach: "ROW",
      when: 'OLD."currentDecisionId" IS DISTINCT FROM NEW."currentDecisionId"',
      functionName: "connect_capture_post_resolution",
    },
  ],
  checks: [],
  partialIndexes: [],
};
