import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import {
  ActivityItemStateSchema,
  ActivityReasonEntriesSchema,
  ActivityReasonSchema,
  ActivitySubjectKindSchema,
  ActivityTierSchema,
  ActivityVerbSchema,
  HomeBriefAgentKindSchema,
} from "@reintersect/effect/schema";
import { Array, Effect, Order, pipe, Schema } from "effect";

const Millis = Schema.transform(Schema.DateFromSelf, Schema.Number, {
  strict: true,
  decode: (date) => date.getTime(),
  encode: (millis) => new Date(millis),
});

export const ActivityItemRowSchema = Schema.Struct({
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
  reasons: ActivityReasonEntriesSchema,
  sourceKeys: Schema.Array(Schema.String),
  deleteKeys: Schema.Array(Schema.String),
  primaryVerb: Schema.NullOr(ActivityVerbSchema),
  target: Schema.NullOr(Schema.String),
  urgency: Schema.Number,
  state: ActivityItemStateSchema,
  snoozedUntil: Schema.NullOr(Millis),
  snoozeUntilReply: Schema.Boolean,
  snoozedReason: Schema.NullOr(ActivityReasonSchema),
  seenAt: Schema.NullOr(Millis),
  doneAt: Schema.NullOr(Millis),
  lastEventAt: Millis,
  newCount: Schema.Number,
});

export type ActivityItemRow = typeof ActivityItemRowSchema.Type;

const ROW_COLUMNS = Prisma.sql`"id", "memberId", "subjectKey", "subjectKind", "subjectId", "circleId",
  "postId", "title", "titleByMachine", "agentKind", "tier", "reason", "reasonActorId", "reasonAt",
  "reasons",
  "sourceKeys", "deleteKeys", "primaryVerb", "target", "urgency", "state", "snoozedUntil",
  "snoozeUntilReply", "snoozedReason", "seenAt", "doneAt", "lastEventAt", "newCount"`;

const decodeRows = (rows: unknown) =>
  Schema.decodeUnknown(Schema.Array(ActivityItemRowSchema))(rows).pipe(Effect.orDie);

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

export const selectActivityItemsForUpdate = Effect.fn("activity.rows.selectForUpdate")(function* (
  refs: ReadonlyArray<ActivitySubjectRef>,
) {
  const db = yield* PrismaService;

  if (Array.isEmptyReadonlyArray(refs)) return [];

  const rows = yield* db.$queryRaw(Prisma.sql`
    SELECT ${ROW_COLUMNS}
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

  return yield* decodeRows(rows);
});

interface SelectBySourceKeysOptions {
  readonly memberIds: ReadonlyArray<string>;
  readonly sourceKeys: ReadonlyArray<string>;
}

export const selectActivityItemsBySourceKeys = Effect.fn("activity.rows.selectBySourceKeys")(
  function* ({ memberIds, sourceKeys }: SelectBySourceKeysOptions) {
    const db = yield* PrismaService;

    if (Array.isEmptyReadonlyArray(memberIds) || Array.isEmptyReadonlyArray(sourceKeys)) {
      return [];
    }

    const rows = yield* db.$queryRaw(Prisma.sql`
      SELECT ${ROW_COLUMNS}
      FROM "ActivityItem"
      WHERE "memberId" = ANY(${[...memberIds]}::text[])
        AND "sourceKeys" && ${[...sourceKeys]}::text[]
      ORDER BY "id"
      FOR UPDATE
    `);

    return yield* decodeRows(rows);
  },
);

export const writeActivityItemRows = Effect.fn("activity.rows.write")(function* (
  rows: ReadonlyArray<ActivityItemRow>,
) {
  const db = yield* PrismaService;

  if (Array.isEmptyReadonlyArray(rows)) return;

  const payload = JSON.stringify(rows);

  yield* db.$executeRaw(Prisma.sql`
    INSERT INTO "ActivityItem" (${ROW_COLUMNS}, "createdAt", "updatedAt")
    SELECT
      r."id", r."memberId", r."subjectKey", r."subjectKind"::"ActivitySubjectKind", r."subjectId",
      r."circleId", r."postId", r."title", r."titleByMachine", r."agentKind"::"ConversationType",
      r."tier"::"ActivityTier",
      r."reason"::"ActivityReason", r."reasonActorId",
      to_timestamp(r."reasonAt" / 1000.0) AT TIME ZONE 'UTC', r."reasons",
      ARRAY(SELECT jsonb_array_elements_text(r."sourceKeys")),
      ARRAY(SELECT jsonb_array_elements_text(r."deleteKeys")),
      r."primaryVerb"::"ActivityVerb", r."target", r."urgency", r."state"::"ActivityState",
      to_timestamp(r."snoozedUntil" / 1000.0) AT TIME ZONE 'UTC', r."snoozeUntilReply",
      r."snoozedReason"::"ActivityReason",
      to_timestamp(r."seenAt" / 1000.0) AT TIME ZONE 'UTC',
      to_timestamp(r."doneAt" / 1000.0) AT TIME ZONE 'UTC',
      to_timestamp(r."lastEventAt" / 1000.0) AT TIME ZONE 'UTC', r."newCount",
      (now() AT TIME ZONE 'UTC'), (now() AT TIME ZONE 'UTC')
    FROM jsonb_to_recordset(${payload}::jsonb) AS r(
      "id" text, "memberId" text, "subjectKey" text, "subjectKind" text, "subjectId" text,
      "circleId" text, "postId" text, "title" text, "titleByMachine" boolean, "agentKind" text,
      "tier" text,
      "reason" text, "reasonActorId" text, "reasonAt" double precision, "reasons" jsonb,
      "sourceKeys" jsonb, "deleteKeys" jsonb, "primaryVerb" text, "target" text,
      "urgency" integer, "state" text, "snoozedUntil" double precision,
      "snoozeUntilReply" boolean, "snoozedReason" text, "seenAt" double precision,
      "doneAt" double precision, "lastEventAt" double precision, "newCount" integer
    )
    ON CONFLICT ("memberId", "subjectKey") DO UPDATE SET
      "circleId" = EXCLUDED."circleId",
      "postId" = EXCLUDED."postId",
      "title" = EXCLUDED."title",
      "titleByMachine" = EXCLUDED."titleByMachine",
      "agentKind" = EXCLUDED."agentKind",
      "tier" = EXCLUDED."tier",
      "reason" = EXCLUDED."reason",
      "reasonActorId" = EXCLUDED."reasonActorId",
      "reasonAt" = EXCLUDED."reasonAt",
      "reasons" = EXCLUDED."reasons",
      "sourceKeys" = EXCLUDED."sourceKeys",
      "deleteKeys" = EXCLUDED."deleteKeys",
      "primaryVerb" = EXCLUDED."primaryVerb",
      "target" = EXCLUDED."target",
      "urgency" = EXCLUDED."urgency",
      "state" = EXCLUDED."state",
      "snoozedUntil" = EXCLUDED."snoozedUntil",
      "snoozeUntilReply" = EXCLUDED."snoozeUntilReply",
      "snoozedReason" = EXCLUDED."snoozedReason",
      "seenAt" = EXCLUDED."seenAt",
      "doneAt" = EXCLUDED."doneAt",
      "lastEventAt" = EXCLUDED."lastEventAt",
      "newCount" = EXCLUDED."newCount",
      "updatedAt" = EXCLUDED."updatedAt"
  `);
});
