import type { CorrectionLogEntry, PlacementLogEntry } from "#mutations/circleChat/types";
import { createId } from "@paralleldrive/cuid2";
import { STRUCTURING_CONTRACT_VERSION } from "@reintersect/chat-structuring/contract";
import { Array, Context, Effect } from "effect";
import { CircleChatServerLog } from "#mutations/circleChat/serverHooks";
import {
  type QueryableTransaction,
  ServerDbTransaction,
  serverDbTransaction,
} from "#server/circleChat/dbTransaction";
import { writeProactiveFeedback, writeReactionRemovals } from "#server/circleChat/labelLog";
import { writeCircleTombstones, writeTombstones } from "#server/circleChat/tombstones";

const PERSON_PASS = "correction";
const APPLY_PASS = "apply";

const INSERT_CORRECTION_SQL = `
  INSERT INTO "ConversationCorrection" (
    "id", "teamId", "kind", "actorId", "messageIds", "fromPostId", "toPostId",
    "fromPhase", "toPhase", "fromStatusId", "toStatusId", "fromTitle", "toTitle",
    "agreedStatement", "fromStatusLabel", "cardRevision", "createdAt"
  )
  VALUES (
    $1, $2, $3::"ConversationCorrectionKind", $4,
    ARRAY(SELECT jsonb_array_elements_text($5::jsonb)), $6, $7,
    $8::"ConversationPhase", $9::"ConversationPhase", $10, $11, $12, $13,
    $14, $15, $16::integer, (now() AT TIME ZONE 'UTC')
  )
`;

const LATEST_MACHINE_PLACEMENT_SQL = `(
    SELECT machine."id"
    FROM "MessagePlacementLog" AS machine
    WHERE machine."messageId" = entry."messageId"
      AND machine."role" = 'primary'
      AND machine."outcome" = 'applied'
      AND machine."correctionId" IS NULL
      AND machine."provider" <> 'person'
    ORDER BY machine."createdAt" DESC, machine."id" DESC
    LIMIT 1
  )`;

const insertPlacementsSql = (overridesPlacementId: string) => `
  INSERT INTO "MessagePlacementLog" (
    "id", "teamId", "messageId", "requestKey", "pass", "role", "pipeline", "provider",
    "contractVersion", "chosen", "outcome", "filing", "source", "actorId", "correctionId",
    "overridesPlacementId", "createdAt"
  )
  SELECT
    entry."id", entry."teamId", entry."messageId", entry."requestKey", entry."pass",
    'primary'::"PlacementRole", entry."pipeline", entry."provider", entry."contractVersion",
    entry."chosen", entry."outcome"::"PlacementOutcome", entry."filing"::"MessageFiling",
    entry."source"::"PlacementSource", entry."actorId", entry."correctionId",
    ${overridesPlacementId}, (now() AT TIME ZONE 'UTC')
  FROM jsonb_to_recordset($1::jsonb) AS entry(
    "id" text, "teamId" text, "messageId" text, "requestKey" text, "pass" text,
    "pipeline" text, "provider" text, "contractVersion" text, "chosen" text, "outcome" text,
    "filing" text, "source" text, "actorId" text, "correctionId" text
  )
`;

const INSERT_PERSON_PLACEMENTS_SQL = insertPlacementsSql(LATEST_MACHINE_PLACEMENT_SQL);

const RECORD_LOGGED_PLACEMENTS_SQL = `${insertPlacementsSql("NULL")}
  ON CONFLICT ("requestKey", "messageId", "role") DO UPDATE SET
    "outcome" = EXCLUDED."outcome",
    "filing" = EXCLUDED."filing",
    "chosen" = EXCLUDED."chosen"
  WHERE "MessagePlacementLog"."outcome" = 'logged'
`;

const placementRows = (entries: ReadonlyArray<PlacementLogEntry>) =>
  JSON.stringify(
    Array.map(entries, (entry) => ({
      id: createId(),
      teamId: entry.teamId,
      messageId: entry.messageId,
      requestKey: entry.requestKey,
      pass: entry.source === "person" ? PERSON_PASS : APPLY_PASS,
      pipeline: entry.source,
      provider: entry.source,
      contractVersion: STRUCTURING_CONTRACT_VERSION,
      chosen: entry.chosen,
      outcome: entry.outcome,
      filing: entry.filing,
      source: entry.source,
      actorId: entry.actorId,
      correctionId: entry.correctionId,
    })),
  );

export const writeCorrection = Effect.fn("circleChat.writeCorrection")(function* (
  entry: CorrectionLogEntry,
) {
  const db = yield* ServerDbTransaction;

  yield* db.query(INSERT_CORRECTION_SQL, [
    entry.id,
    entry.teamId,
    entry.kind,
    entry.actorId,
    JSON.stringify(entry.messageIds),
    entry.fromPostId,
    entry.toPostId,
    entry.fromPhase,
    entry.toPhase,
    entry.fromStatusId,
    entry.toStatusId,
    entry.fromTitle,
    entry.toTitle,
    entry.agreedStatement,
    entry.fromStatusLabel,
    entry.cardRevision,
  ]);
});

export const writePlacementLogs = Effect.fn("circleChat.writePlacementLogs")(function* (
  entries: ReadonlyArray<PlacementLogEntry>,
) {
  const db = yield* ServerDbTransaction;

  const [machine, person] = Array.partition(entries, (entry) => entry.source === "person");

  yield* db
    .query(INSERT_PERSON_PLACEMENTS_SQL, [placementRows(person)])
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(person)));
  yield* db
    .query(RECORD_LOGGED_PLACEMENTS_SQL, [placementRows(machine)])
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(machine)));
});

const makeCircleChatServerLog = (db: Context.Tag.Service<typeof ServerDbTransaction>) =>
  CircleChatServerLog.of({
    placements: (entries) =>
      writePlacementLogs(entries).pipe(Effect.provideService(ServerDbTransaction, db)),
    correction: (entry) =>
      writeCorrection(entry).pipe(Effect.provideService(ServerDbTransaction, db)),
    tombstones: (entry) =>
      writeTombstones(entry).pipe(Effect.provideService(ServerDbTransaction, db)),
    circleTombstones: (teamId) =>
      writeCircleTombstones(teamId).pipe(Effect.provideService(ServerDbTransaction, db)),
    reactionRemovals: (entries) =>
      writeReactionRemovals(entries).pipe(Effect.provideService(ServerDbTransaction, db)),
    proactiveFeedback: (entry) =>
      writeProactiveFeedback(entry).pipe(Effect.provideService(ServerDbTransaction, db)),
  });

export const circleChatServerLog = Effect.map(ServerDbTransaction, makeCircleChatServerLog);

export const withCircleChatServerContext = <Services>(
  context: Context.Context<Services>,
  tx: QueryableTransaction,
) => {
  const db = serverDbTransaction(tx);

  return context.pipe(
    Context.add(ServerDbTransaction, db),
    Context.add(CircleChatServerLog, makeCircleChatServerLog(db)),
  );
};

export const serverTransactionContext = (tx: QueryableTransaction) =>
  withCircleChatServerContext(Context.empty(), tx);
