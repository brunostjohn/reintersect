import type { TombstoneLogEntry } from "#mutations/circleChat/types";
import { createId } from "@paralleldrive/cuid2";
import { Array, Effect, Match, Schema } from "effect";
import { ServerDbTransaction } from "#server/circleChat/dbTransaction";

const INSERT_TOMBSTONES_SQL = `
  INSERT INTO "StructuringTombstone" (
    "id", "organizationId", "teamId", "kind", "entityId", "deletedAt"
  )
  SELECT
    entry."id", circle."orgId", circle."id", $2::"StructuringTombstoneKind", entry."entityId",
    (now() AT TIME ZONE 'UTC')
  FROM jsonb_to_recordset($1::jsonb) AS entry("id" text, "entityId" text)
  JOIN "Team" AS circle ON circle."id" = $3
  ON CONFLICT ("kind", "entityId") DO NOTHING
`;

const CIRCLE_MESSAGE_IDS_SQL = `
  SELECT entry."messageId" AS "id"
  FROM "CircleStreamEntry" AS entry
  WHERE entry."teamId" = $1 AND entry."messageId" IS NOT NULL
`;

const CIRCLE_CONVERSATION_IDS_SQL = `
  SELECT post."id" FROM "TeamMessageBoardPost" AS post WHERE post."teamId" = $1
`;

const TOMBSTONED_IDS = "ARRAY(SELECT jsonb_array_elements_text($1::jsonb))";

const PURGE_MESSAGE_SNAPSHOTS_SQL = `
  DELETE FROM "PlacementInputSnapshot" WHERE "messageIds" && ${TOMBSTONED_IDS}
`;

const PURGE_CONVERSATION_SNAPSHOTS_SQL = `
  DELETE FROM "PlacementInputSnapshot" WHERE "postIds" && ${TOMBSTONED_IDS}
`;

const PURGE_WHY_LINE_RUNS_SQL = `
  DELETE FROM "ReferenceContextRun" WHERE "inputMessageIds" && ${TOMBSTONED_IDS}
`;

const purgeStatementsOf = (kind: TombstoneLogEntry["kind"]) =>
  Match.value(kind).pipe(
    Match.when("conversation", () => [PURGE_CONVERSATION_SNAPSHOTS_SQL]),
    Match.orElse(() => [PURGE_MESSAGE_SNAPSHOTS_SQL, PURGE_WHY_LINE_RUNS_SQL]),
  );

const IdRowsSchema = Schema.Array(Schema.Struct({ id: Schema.String }));

export const writeTombstones = Effect.fn("circleChat.writeTombstones")(function* ({
  teamId,
  kind,
  entityIds,
}: TombstoneLogEntry) {
  const db = yield* ServerDbTransaction;

  const ids = Array.dedupe(entityIds);
  const rows = Array.map(ids, (entityId) => ({ id: createId(), entityId }));

  if (!Array.isNonEmptyReadonlyArray(rows)) return;

  yield* db.query(INSERT_TOMBSTONES_SQL, [JSON.stringify(rows), kind, teamId]);
  yield* Effect.forEach(purgeStatementsOf(kind), (sql) => db.query(sql, [JSON.stringify(ids)]), {
    discard: true,
  });
});

const circleEntityIds = Effect.fn("circleChat.circleEntityIds")(function* (
  sql: string,
  teamId: string,
) {
  const db = yield* ServerDbTransaction;

  const rows = yield* db.query(sql, [teamId]);
  const decoded = yield* Schema.decodeUnknown(IdRowsSchema)(rows).pipe(Effect.orDie);

  return Array.map(decoded, ({ id }) => id);
});

export const writeCircleTombstones = Effect.fn("circleChat.writeCircleTombstones")(function* (
  teamId: string,
) {
  const messageIds = yield* circleEntityIds(CIRCLE_MESSAGE_IDS_SQL, teamId);
  const conversationIds = yield* circleEntityIds(CIRCLE_CONVERSATION_IDS_SQL, teamId);

  yield* writeTombstones({ teamId, kind: "message", entityIds: messageIds });
  yield* writeTombstones({ teamId, kind: "conversation", entityIds: conversationIds });
});
