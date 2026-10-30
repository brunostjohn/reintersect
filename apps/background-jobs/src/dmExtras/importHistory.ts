import type { PromiseCursor } from "./structure.ts";
import type {
  DmImportHistoryResult,
  DmImportHistorySkipReason,
  DmPair,
  DmPairStateSnapshot,
} from "./types.ts";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Clock, Duration, Effect, Either, Option } from "effect";
import { structuringSettings } from "#circleChat/config";
import { extractDmHistoryPromises } from "#dmExtras/promises/dm";
import { HISTORY_PROMISE_LOOKBACK } from "#dmExtras/promises/history";
import { loadPairHistory, loadPairPeople, loadPairWindow, pairWhere, peopleOf } from "./load.ts";
import { loadPairState, openPair, pairFromMembers } from "./pair.ts";
import { pairTimeZones, structurePair } from "./run.ts";

export interface HoldDmHistoryCursorOptions {
  readonly organizationId: string;
  readonly memberAId: string;
  readonly memberBId: string;
  readonly throughAt: Date;
  readonly throughId: string;
}

export const holdDmHistoryCursor = Effect.fn("dmExtras.importHistory.holdCursor")(function* ({
  organizationId,
  memberAId,
  memberBId,
  throughAt,
  throughId,
}: HoldDmHistoryCursorOptions) {
  const db = yield* PrismaService;

  const pair = pairFromMembers(memberAId, memberBId, organizationId);
  const through = Prisma.sql`${throughAt}::timestamp(3)`;
  const behind = Prisma.sql`
    state."promisesThroughAt" IS NULL
    OR (state."promisesThroughAt", COALESCE(state."promisesThroughId", '') COLLATE "C")
      < (EXCLUDED."promisesThroughAt", EXCLUDED."promisesThroughId" COLLATE "C")
  `;

  yield* db.$executeRaw(Prisma.sql`
    WITH stored AS (
      SELECT
        COALESCE(max("promisesThroughAt"), '-infinity'::timestamp(3)) AS "at",
        COALESCE(max("promisesThroughId"), '') AS "id"
      FROM "DmPairState"
      WHERE "memberAId" = ${pair.memberAId} AND "memberBId" = ${pair.memberBId}
    ),
    pending AS (
      SELECT message."createdAt" AS "at"
      FROM "MemberChatMessage" AS message
      CROSS JOIN stored
      WHERE message."kind" = 'message'
        AND message."uploadStaged" = false
        AND (
          (message."fromMemberId" = ${pair.memberAId} AND message."toMemberId" = ${pair.memberBId})
          OR (message."fromMemberId" = ${pair.memberBId} AND message."toMemberId" = ${pair.memberAId})
        )
        AND NOT EXISTS (
          SELECT 1 FROM "ChatImportDirectMessage" AS staged
          WHERE staged."materializedMessageId" = message."id"
        )
        AND (message."createdAt", message."id" COLLATE "C") > (stored."at", stored."id" COLLATE "C")
      ORDER BY message."createdAt" ASC, message."id" COLLATE "C" ASC
      LIMIT 1
    ),
    held AS (
      SELECT
        CASE WHEN pending."at" IS NULL OR ${through} < pending."at"
          THEN ${through} ELSE pending."at" END AS "at",
        CASE WHEN pending."at" IS NULL OR ${through} < pending."at"
          THEN ${throughId}::text ELSE '' END AS "id",
        LEAST(${through}, pending."at" - interval '1 millisecond') AS "heard"
      FROM (SELECT 1) AS one
      LEFT JOIN pending ON true
    )
    INSERT INTO "DmPairState" AS state (
      "id", "organizationId", "memberAId", "memberBId", "promisesThroughAt", "promisesThroughId",
      "settledAskAt", "settledHeardThroughAt", "createdAt", "updatedAt"
    )
    SELECT
      ${createId()}, ${pair.organizationId}, ${pair.memberAId}, ${pair.memberBId},
      held."at", held."id", held."heard", held."heard",
      (now() AT TIME ZONE 'UTC'), (now() AT TIME ZONE 'UTC')
    FROM held
    ON CONFLICT ("memberAId", "memberBId") DO UPDATE SET
      "promisesThroughAt" = CASE WHEN ${behind}
        THEN EXCLUDED."promisesThroughAt" ELSE state."promisesThroughAt" END,
      "promisesThroughId" = CASE WHEN ${behind}
        THEN EXCLUDED."promisesThroughId" ELSE state."promisesThroughId" END,
      "settledAskAt" = GREATEST(state."settledAskAt", EXCLUDED."settledAskAt"),
      "settledHeardThroughAt" = GREATEST(
        state."settledHeardThroughAt",
        EXCLUDED."settledHeardThroughAt"
      ),
      "updatedAt" = (now() AT TIME ZONE 'UTC')
  `);
});

const importedHistoryOf = Effect.fn("dmExtras.importHistory.imported")(function* (pair: DmPair) {
  const db = yield* PrismaService;

  const where = {
    kind: "message",
    ...pairWhere(pair),
    chatImportDirectMessage: { isNot: null },
  } satisfies Prisma.MemberChatMessageWhereInput;
  const [newest, count] = yield* Effect.all([
    db.memberChatMessage.findFirst({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { id: true, createdAt: true },
    }),
    db.memberChatMessage.count({ where }),
  ]);

  return Option.map(Option.fromNullable(newest), ({ id, createdAt }) => ({
    through: { at: createdAt, id } satisfies PromiseCursor,
    count,
  }));
});

const structuredBefore = Effect.fn("dmExtras.importHistory.structuredBefore")(function* (
  pair: DmPair,
  requestKey: string,
) {
  const db = yield* PrismaService;

  const run = yield* db.dmPairStateRun.findFirst({
    where: { memberAId: pair.memberAId, memberBId: pair.memberBId, requestKey },
    select: { id: true },
  });

  return run !== null;
});

const livePending = Effect.fn("dmExtras.importHistory.livePending")(function* (
  pair: DmPair,
  state: DmPairStateSnapshot,
) {
  const db = yield* PrismaService;

  const after = Option.match(
    Option.zipWith(state.promisesThroughAt, state.promisesThroughId, (at, id) => ({ at, id })),
    {
      onNone: () => ({}),
      onSome: ({ at, id }) => ({
        AND: [{ OR: [{ createdAt: { gt: at } }, { createdAt: at, id: { gt: id } }] }],
      }),
    },
  );
  const pending = yield* db.memberChatMessage.findFirst({
    where: { kind: "message", ...pairWhere(pair), chatImportDirectMessage: { is: null }, ...after },
    select: { id: true },
  });

  return pending !== null;
});

const liveAhead = (state: DmPairStateSnapshot, through: PromiseCursor) =>
  Option.exists(
    Option.zipWith(state.promisesThroughAt, state.promisesThroughId, (at, id) => ({ at, id })),
    ({ at, id }) =>
      at.getTime() > through.at.getTime() ||
      (at.getTime() === through.at.getTime() && id > through.id),
  );

const skipped = (reason: DmImportHistorySkipReason): DmImportHistoryResult => ({
  _tag: "Skipped",
  reason,
});

export interface RunImportedDmHistoryOptions {
  readonly organizationId: string;
  readonly memberAId: string;
  readonly memberBId: string;
}

export const runImportedDmHistory = Effect.fn("dmExtras.importHistory.run")(function* ({
  organizationId,
  memberAId,
  memberBId,
}: RunImportedDmHistoryOptions) {
  const settings = yield* structuringSettings;
  const nowMs = yield* Clock.currentTimeMillis;

  const requested = pairFromMembers(memberAId, memberBId, organizationId);
  const imported = yield* importedHistoryOf(requested);

  if (Option.isNone(imported)) return skipped("no_messages");

  const { through, count } = imported.value;
  const before = yield* loadPairState(requested);
  const requestKey = `dm-import-history:${requested.pairKey}:${through.id}:${count}`;

  yield* holdDmHistoryCursor({
    organizationId,
    memberAId,
    memberBId,
    throughAt: through.at,
    throughId: through.id,
  });

  if (settings.visibility === "shadow") return skipped("shadow");
  if (yield* structuredBefore(requested, requestKey)) return skipped("already_structured");

  const opened = yield* openPair(requested.pairKey);

  if (Either.isLeft(opened)) return skipped(opened.left);

  const pair = opened.right;
  const persons = yield* loadPairPeople(pair);

  if (persons.length !== 2) return skipped("missing_members");

  const state = yield* loadPairState(pair);
  const since = new Date(nowMs - Duration.toMillis(HISTORY_PROMISE_LOOKBACK));
  const history = yield* loadPairHistory({ pair, since, through });
  const promises = yield* extractDmHistoryPromises({
    pair,
    rows: [...history.context, ...history.recent],
    since,
    people: peopleOf(persons),
    timeZones: pairTimeZones(persons),
    state,
    requestKey,
    nowMs,
  });
  const rows = yield* loadPairWindow(pair, Option.some(through));
  const liveOwnsStatus = liveAhead(before, through) || (yield* livePending(pair, state));

  if (liveOwnsStatus || !Array.isNonEmptyReadonlyArray(rows)) {
    return { _tag: "Structured", promises, status: false } satisfies DmImportHistoryResult;
  }

  yield* structurePair({ pair, rows, persons, state, requestKey, nowMs, timing: "history" });

  return { _tag: "Structured", promises, status: true } satisfies DmImportHistoryResult;
});
