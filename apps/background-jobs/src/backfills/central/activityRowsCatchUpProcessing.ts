import type {
  ActivityReasonEntry,
  ActivityRequestRecord,
  ActivityRow,
} from "@reintersect/effect/schema";
import type { StoredActivity } from "#activity/rows";
import type { ProcessBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import {
  applyActivityControl,
  asMirrorJoinRequest,
  isLegacyRequestEntry,
  latestActivityTime,
  legacyOpenRequest,
  withOpenRequests,
} from "@reintersect/effect/schema";
import { Array, Clock, Effect, HashMap, HashSet, Option, pipe, Schema } from "effect";
import { knownActivityActorIds } from "#activity/actors";
import {
  selectActivityRequestRecords,
  writeActivityRequestRecords,
} from "#activity/requestRecords";
import { lockActivitySubjects, selectActivityRowsForUpdate } from "#activity/rows";
import { writeActivityRows } from "#activity/writeRows";
import { STALE_ACTIVITY_ROW } from "./activityRowsCatchUpDiscovery";
import { ENSURE_ROWS_PER_STEP, ensureWorkspaceRowsStep } from "./ensureRowsStep";

const NullableMillis = Schema.transform(
  Schema.NullOr(Schema.DateFromSelf),
  Schema.NullOr(Schema.Number),
  {
    strict: true,
    decode: (date) => (date === null ? null : date.getTime()),
    encode: (millis) => (millis === null ? null : new Date(millis)),
  },
);

const LegacyColumnsSchema = Schema.Struct({
  id: Schema.String,
  memberId: Schema.String,
  subjectKey: Schema.String,
  state: Schema.Literal("new", "seen", "snoozed", "done"),
  seenAt: NullableMillis,
  doneAt: NullableMillis,
});

type LegacyColumns = typeof LegacyColumnsSchema.Type;

const staleRows = Effect.fn("backfills.activityRowsCatchUp.staleRows")(function* (
  ids: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const rows = yield* db.$queryRaw(Prisma.sql`
    SELECT item."id", item."memberId", item."subjectKey", item."state", item."seenAt", item."doneAt"
    FROM "ActivityItem" AS item
    WHERE item."id" = ANY(${[...ids]}::text[]) AND ${STALE_ACTIVITY_ROW}
    ORDER BY item."id"
  `);

  return yield* Schema.decodeUnknown(Schema.Array(LegacyColumnsSchema))(rows).pipe(Effect.orDie);
});

const withoutRequestsThrough = (reasons: ReadonlyArray<ActivityReasonEntry>, doneAt: number) =>
  Array.filter(reasons, (entry) => !(entry.tier === "needsYou" && entry.at <= doneAt));

interface LegacyRequestsOptions {
  readonly row: ActivityRow;
  readonly doneAt: number | null;
  readonly callMirror: boolean;
}

const legacyRequestsOf = ({ row, doneAt, callMirror }: LegacyRequestsOptions) =>
  pipe(
    row.reasons,
    Array.filter(
      (entry) =>
        entry.request === undefined &&
        isLegacyRequestEntry(entry) &&
        (doneAt === null || entry.at > doneAt),
    ),
    Array.map((entry) => legacyOpenRequest(row.subject, entry)),
    Array.map((request) => (callMirror ? asMirrorJoinRequest(row.subject.id, request) : request)),
    Array.dedupeWith((left, right) => left.identity === right.identity),
  );

interface CatchUpRowOptions {
  readonly row: ActivityRow;
  readonly legacy: LegacyColumns;
  readonly records: ReadonlyArray<ActivityRequestRecord>;
  readonly callMirror: boolean;
}

const catchUpRow = ({ row, legacy, records, callMirror }: CatchUpRowOptions) => {
  const readAt = latestActivityTime(row.readAt, legacy.seenAt, legacy.doneAt);

  if (legacy.state === "done" && legacy.doneAt !== null) {
    const transition = applyActivityControl({
      control: { _tag: "delete" },
      row: {
        ...row,
        reasons: withoutRequestsThrough(row.reasons, legacy.doneAt),
        unread: false,
        manualUnread: false,
        readAt,
      },
      records,
      now: legacy.doneAt,
    });

    return { row: Option.getOrElse(transition.row, () => row), records: transition.records };
  }

  const held = HashSet.fromIterable(
    Array.appendAll(
      Array.map(records, ({ requestIdentity }) => requestIdentity),
      Array.map(row.openRequests, ({ identity }) => identity),
    ),
  );
  const reopened = Array.filter(
    legacyRequestsOf({ row, doneAt: legacy.doneAt, callMirror }),
    ({ identity }) => !HashSet.has(held, identity),
  );

  return {
    row: withOpenRequests(
      {
        ...row,
        unread: legacy.state === "new" || (legacy.state === "snoozed" && legacy.seenAt === null),
        readAt,
        deletedAt: null,
      },
      Array.appendAll(row.openRequests, reopened),
    ),
    records: Array.empty<ActivityRequestRecord>(),
  };
};

const identitiesOf = (row: ActivityRow, callMirror: boolean) =>
  Array.map(
    Array.appendAll(row.openRequests, legacyRequestsOf({ row, doneAt: null, callMirror })),
    ({ identity }) => ({ memberId: row.memberId, requestIdentity: identity }),
  );

const callMirrorIds = Effect.fn("backfills.activityRowsCatchUp.callMirrors")(function* (
  stored: ReadonlyArray<StoredActivity>,
) {
  const db = yield* PrismaService;

  const callIds = Array.filterMap(stored, ({ row }) =>
    row.subject.kind === "call" ? Option.some(row.subject.id) : Option.none(),
  );

  if (Array.isEmptyReadonlyArray(callIds)) return HashSet.empty<string>();

  const mirrors = yield* db.connectCallMirror.findMany({
    where: { id: { in: callIds } },
    select: { id: true },
  });

  return HashSet.fromIterable(Array.map(mirrors, ({ id }) => id));
});

const catchUpActivityRows = Effect.fn("backfills.activityRowsCatchUp.rows")(function* (
  ids: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;

  return yield* db.$transaction(
    Effect.gen(function* () {
      const candidates = yield* staleRows(ids);
      yield* lockActivitySubjects(candidates);
      const stored = yield* selectActivityRowsForUpdate(candidates);
      const legacyById = HashMap.fromIterable(
        Array.map(yield* staleRows(ids), (legacy) => [legacy.id, legacy] as const),
      );
      const mirrorIds = yield* callMirrorIds(stored);
      const isCallMirror = (row: ActivityRow) =>
        row.subject.kind === "call" && HashSet.has(mirrorIds, row.subject.id);
      const records = yield* selectActivityRequestRecords(
        Array.flatMap(stored, ({ row }) => identitiesOf(row, isCallMirror(row))),
      );

      const repaired = Array.filterMap(stored, (activity) =>
        Option.map(HashMap.get(legacyById, activity.row.id), (legacy) => ({
          activity,
          ...catchUpRow({
            row: activity.row,
            legacy,
            callMirror: isCallMirror(activity.row),
            records: Array.filter(records, ({ memberId }) => memberId === activity.row.memberId),
          }),
        })),
      );
      const writes = Array.map(
        repaired,
        ({ activity, row }): StoredActivity => ({ ...activity, row }),
      );

      yield* writeActivityRows({
        writes,
        knownActorIds: yield* knownActivityActorIds(writes),
        now,
      });
      yield* writeActivityRequestRecords(Array.flatMap(repaired, (repair) => repair.records));

      return writes.length;
    }),
  );
});

export const processActivityRowsCatchUp = Effect.fn("backfills.activityRowsCatchUp.process")(
  function* (request: ProcessBackfillOptions) {
    const db = yield* PrismaService;

    return yield* ensureWorkspaceRowsStep({
      request,
      page: ({ organizationId, cutoff, afterId }) =>
        db
          .$queryRaw(Prisma.sql`
            SELECT item."id"
            FROM "ActivityItem" AS item
            JOIN "member" AS member ON member."id" = item."memberId"
            WHERE member."organizationId" = ${organizationId}
              AND item."updatedAt" <= ${cutoff}::timestamp(3)
              AND ${STALE_ACTIVITY_ROW}
              ${afterId === undefined ? Prisma.empty : Prisma.sql`AND item."id" > ${afterId.gt}`}
            ORDER BY item."id"
            LIMIT ${ENSURE_ROWS_PER_STEP}
          `)
          .pipe(
            Effect.flatMap((rows) =>
              Schema.decodeUnknown(Schema.Array(Schema.Struct({ id: Schema.String })))(rows).pipe(
                Effect.orDie,
              ),
            ),
          ),
      ensure: catchUpActivityRows,
    });
  },
);
