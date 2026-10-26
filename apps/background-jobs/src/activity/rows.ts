import type {
  ActivityPlacement,
  ActivityRow,
  ActivitySubjectContext,
} from "@reintersect/effect/schema";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import {
  ActivityDeleteUndoSchema,
  ActivityOpenRequestsSchema,
  ActivityReasonEntriesSchema,
  ActivityReasonSchema,
  ActivitySubjectKindSchema,
  ActivityTierSchema,
  ActivityVerbSchema,
  HomeBriefAgentKindSchema,
} from "@reintersect/effect/schema";
import { Array, Effect, Option, Order, pipe, Schema } from "effect";

const Millis = Schema.transform(Schema.DateFromSelf, Schema.Number, {
  strict: true,
  decode: (date) => date.getTime(),
  encode: (millis) => new Date(millis),
});

const StoredActivityRowSchema = Schema.Struct({
  id: Schema.String,
  memberId: Schema.String,
  subjectKey: Schema.String,
  subjectKind: ActivitySubjectKindSchema,
  subjectId: Schema.String,
  circleId: Schema.NullOr(Schema.String),
  postId: Schema.NullOr(Schema.String),
  title: Schema.NullOr(Schema.String),
  titleByMachine: Schema.Boolean,
  agentKind: Schema.NullOr(HomeBriefAgentKindSchema),
  tier: ActivityTierSchema,
  reason: ActivityReasonSchema,
  reasonActorId: Schema.NullOr(Schema.String),
  reasonAt: Millis,
  primaryVerb: Schema.NullOr(ActivityVerbSchema),
  target: Schema.NullOr(Schema.String),
  urgency: Schema.Number,
  reasons: ActivityReasonEntriesSchema,
  deleteKeys: Schema.Array(Schema.String),
  lastEventAt: Millis,
  snoozedUntil: Schema.NullOr(Millis),
  snoozeUntilReply: Schema.Boolean,
  snoozedReason: Schema.NullOr(ActivityReasonSchema),
  unread: Schema.Boolean,
  hasOpenRequest: Schema.Boolean,
  lastStreamKey: Schema.NullOr(Schema.String),
  readThroughKey: Schema.NullOr(Schema.String),
  readAt: Schema.NullOr(Millis),
  manualUnread: Schema.Boolean,
  lastRepliedKey: Schema.NullOr(Schema.String),
  openRequests: ActivityOpenRequestsSchema,
  deletedAt: Schema.NullOr(Millis),
  deletedThroughKey: Schema.NullOr(Schema.String),
  deleteUndo: Schema.NullOr(ActivityDeleteUndoSchema),
  unavailableAt: Schema.NullOr(Millis),
  summaryRevision: Schema.Number,
  summaryGenerationCount: Schema.Number,
  lastSummaryAt: Schema.NullOr(Millis),
});

type StoredActivityRow = typeof StoredActivityRowSchema.Type;

export interface StoredActivity {
  readonly row: ActivityRow;
  readonly subjectKey: string;
  readonly context: ActivitySubjectContext;
  readonly placement: ActivityPlacement;
  readonly deleteKeys: ReadonlyArray<string>;
  readonly snoozedReason: StoredActivityRow["snoozedReason"];
}

export interface ActivitySubjectRef {
  readonly memberId: string;
  readonly subjectKey: string;
}

const lockKey = ({ memberId, subjectKey }: ActivitySubjectRef) => `${memberId}:${subjectKey}`;

export const lockActivitySubjects = Effect.fn("activity.rows.lock")(function* (
  refs: ReadonlyArray<ActivitySubjectRef>,
) {
  const db = yield* PrismaService;

  const keys = pipe(Array.map(refs, lockKey), Array.dedupe, Array.sort(Order.string));
  if (Array.isEmptyReadonlyArray(keys)) return;

  yield* db.$queryRaw(Prisma.sql`
    SELECT count(*)::int AS "locked"
    FROM (
      SELECT pg_advisory_xact_lock(hashtextextended(k, 0))
      FROM unnest(${keys}::text[]) AS k
      ORDER BY k
    ) AS "locks"
  `);
});

export const dedupeSubjectRefs = (refs: ReadonlyArray<ActivitySubjectRef>) =>
  pipe(
    refs,
    Array.dedupeWith(
      (left: ActivitySubjectRef, right: ActivitySubjectRef) =>
        left.memberId === right.memberId && left.subjectKey === right.subjectKey,
    ),
  );

const COLUMNS = Prisma.sql`"id", "memberId", "subjectKey", "subjectKind", "subjectId", "circleId",
  "postId", "title", "titleByMachine", "agentKind", "tier", "reason", "reasonActorId", "reasonAt",
  "primaryVerb", "target", "urgency", "reasons", "deleteKeys", "lastEventAt",
  "snoozedUntil", "snoozeUntilReply", "snoozedReason", "unread", "hasOpenRequest",
  "lastStreamKey", "readThroughKey", "readAt", "manualUnread", "lastRepliedKey", "openRequests",
  "deletedAt", "deletedThroughKey", "deleteUndo", "unavailableAt", "summaryRevision",
  "summaryGenerationCount", "lastSummaryAt"`;

const storedActivityOf = (stored: StoredActivityRow): StoredActivity => ({
  row: {
    id: stored.id,
    memberId: stored.memberId,
    subject: { kind: stored.subjectKind, id: stored.subjectId },
    reasons: stored.reasons,
    openRequests: stored.openRequests,
    hasOpenRequest: stored.hasOpenRequest,
    lastStreamKey: stored.lastStreamKey,
    lastEventAt: stored.lastEventAt,
    readThroughKey: stored.readThroughKey,
    readAt: stored.readAt,
    unread: stored.unread,
    manualUnread: stored.manualUnread,
    lastRepliedKey: stored.lastRepliedKey,
    snoozedUntil: stored.snoozedUntil,
    snoozeUntilReply: stored.snoozeUntilReply,
    deletedAt: stored.deletedAt,
    deletedThroughKey: stored.deletedThroughKey,
    deleteUndo: stored.deleteUndo,
    unavailableAt: stored.unavailableAt,
    summaryRevision: stored.summaryRevision,
    summaryGenerationCount: stored.summaryGenerationCount,
    lastSummaryAt: stored.lastSummaryAt,
  },
  subjectKey: stored.subjectKey,
  context: {
    circleId: stored.circleId,
    cardId: stored.postId,
    title: stored.title,
    titleByMachine: stored.titleByMachine,
    agentKind: stored.agentKind,
  },
  placement: {
    tier: stored.tier,
    reason: stored.reason,
    reasonActorId: stored.reasonActorId,
    reasonAt: stored.reasonAt,
    primaryVerb: stored.primaryVerb,
    target: stored.target,
    urgency: stored.urgency,
  },
  deleteKeys: stored.deleteKeys,
  snoozedReason: stored.snoozedReason,
});

export const selectActivityRowsForUpdate = Effect.fn("activity.rows.selectForUpdate")(function* (
  refs: ReadonlyArray<ActivitySubjectRef>,
) {
  const db = yield* PrismaService;

  if (Array.isEmptyReadonlyArray(refs)) return [];

  const rows = yield* db.$queryRaw(Prisma.sql`
    SELECT ${COLUMNS}
    FROM "ActivityItem"
    WHERE ("memberId", "subjectKey") IN (
      SELECT * FROM unnest(
        ${Array.map(refs, ({ memberId }) => memberId)}::text[],
        ${Array.map(refs, ({ subjectKey }) => subjectKey)}::text[]
      )
    )
    ORDER BY "id"
    FOR UPDATE
  `);

  return Array.map(
    yield* Schema.decodeUnknown(Schema.Array(StoredActivityRowSchema))(rows).pipe(Effect.orDie),
    storedActivityOf,
  );
});

interface SelectBySourceKeysOptions {
  readonly memberIds: ReadonlyArray<string>;
  readonly sourceKeys: ReadonlyArray<string>;
}

export const selectActivityRowsBySourceKeys = Effect.fn("activity.rows.selectBySourceKeys")(
  function* ({ memberIds, sourceKeys }: SelectBySourceKeysOptions) {
    const db = yield* PrismaService;

    if (Array.isEmptyReadonlyArray(memberIds) || Array.isEmptyReadonlyArray(sourceKeys)) {
      return [];
    }

    const rows = yield* db.$queryRaw(Prisma.sql`
      SELECT ${COLUMNS}
      FROM "ActivityItem"
      WHERE "memberId" = ANY(${[...memberIds]}::text[])
        AND "sourceKeys" && ${[...sourceKeys]}::text[]
      ORDER BY "id"
      FOR UPDATE
    `);

    return Array.map(
      yield* Schema.decodeUnknown(Schema.Array(StoredActivityRowSchema))(rows).pipe(Effect.orDie),
      storedActivityOf,
    );
  },
);

interface SelectRowsWhereOptions {
  readonly memberIds?: ReadonlyArray<string>;
  readonly subjectKeys?: ReadonlyArray<string>;
  readonly circleId?: string;
  readonly deleteKeys?: ReadonlyArray<string>;
}

export const selectActivityRowsWhere = Effect.fn("activity.rows.selectWhere")(function* ({
  memberIds,
  subjectKeys,
  circleId,
  deleteKeys,
}: SelectRowsWhereOptions) {
  const db = yield* PrismaService;

  const conditions = Array.filterMap(
    [
      Option.map(
        Option.fromNullable(memberIds),
        (ids) => Prisma.sql`"memberId" = ANY(${[...ids]}::text[])`,
      ),
      Option.map(
        Option.fromNullable(subjectKeys),
        (keys) => Prisma.sql`"subjectKey" = ANY(${[...keys]}::text[])`,
      ),
      Option.map(Option.fromNullable(circleId), (id) => Prisma.sql`"circleId" = ${id}`),
      Option.map(
        Option.fromNullable(deleteKeys),
        (keys) => Prisma.sql`"deleteKeys" && ${[...keys]}::text[]`,
      ),
    ],
    (condition) => condition,
  );

  if (Array.isEmptyReadonlyArray(conditions)) return [];

  const rows = yield* db.$queryRaw(Prisma.sql`
    SELECT ${COLUMNS}
    FROM "ActivityItem"
    WHERE ${Prisma.join(conditions, " AND ")}
    ORDER BY "id"
    FOR UPDATE
  `);

  return Array.map(
    yield* Schema.decodeUnknown(Schema.Array(StoredActivityRowSchema))(rows).pipe(Effect.orDie),
    storedActivityOf,
  );
});
