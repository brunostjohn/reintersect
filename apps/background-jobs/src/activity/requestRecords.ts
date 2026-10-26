import type { ActivityRequestRecord } from "@reintersect/effect/schema";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { ActivityRequestRecordKindSchema } from "@reintersect/effect/schema";
import { Array, Effect, Schema } from "effect";

const StoredRecordSchema = Schema.Struct({
  memberId: Schema.String,
  requestIdentity: Schema.String,
  kind: ActivityRequestRecordKindSchema,
  at: Schema.transform(Schema.DateFromSelf, Schema.Number, {
    strict: true,
    decode: (date) => date.getTime(),
    encode: (millis) => new Date(millis),
  }),
});

export interface RequestRecordRef {
  readonly memberId: string;
  readonly requestIdentity: string;
}

export const selectActivityRequestRecords = Effect.fn("activity.records.select")(function* (
  refs: ReadonlyArray<RequestRecordRef>,
) {
  const db = yield* PrismaService;

  if (Array.isEmptyReadonlyArray(refs)) return [];

  const rows = yield* db.$queryRaw(Prisma.sql`
    SELECT "memberId", "requestIdentity", "kind", "at"
    FROM "ActivityRequestRecord"
    WHERE ("memberId", "requestIdentity") IN (
      SELECT * FROM unnest(
        ${Array.map(refs, ({ memberId }) => memberId)}::text[],
        ${Array.map(refs, ({ requestIdentity }) => requestIdentity)}::text[]
      )
    )
  `);

  return yield* Schema.decodeUnknown(Schema.Array(StoredRecordSchema))(rows).pipe(Effect.orDie);
});

export const writeActivityRequestRecords = Effect.fn("activity.records.write")(function* (
  records: ReadonlyArray<ActivityRequestRecord>,
) {
  const db = yield* PrismaService;

  if (Array.isEmptyReadonlyArray(records)) return;

  const latest = Array.dedupeWith(
    Array.reverse(records),
    (left, right) =>
      left.memberId === right.memberId && left.requestIdentity === right.requestIdentity,
  );

  yield* db.$executeRaw(Prisma.sql`
    INSERT INTO "ActivityRequestRecord" ("memberId", "requestIdentity", "kind", "at", "createdAt", "updatedAt")
    SELECT
      r."memberId", r."requestIdentity", r."kind"::"ActivityRequestRecordKind",
      to_timestamp(r."at" / 1000.0) AT TIME ZONE 'UTC',
      (now() AT TIME ZONE 'UTC'), (now() AT TIME ZONE 'UTC')
    FROM jsonb_to_recordset(${JSON.stringify(latest)}::jsonb) AS r(
      "memberId" text, "requestIdentity" text, "kind" text, "at" double precision
    )
    ON CONFLICT ("memberId", "requestIdentity") DO UPDATE SET
      "kind" = EXCLUDED."kind",
      "at" = EXCLUDED."at",
      "updatedAt" = EXCLUDED."updatedAt"
    WHERE NOT ("ActivityRequestRecord"."kind" = 'settled' AND EXCLUDED."kind" = 'dismissed')
  `);
});
