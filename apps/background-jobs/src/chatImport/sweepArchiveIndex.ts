import type { SweepTick } from "#chatImport/sweepTick";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Duration, Effect, Option, Schema } from "effect";
import { ChatImportScheduling } from "#chatImport/scheduling";
import {
  CHAT_IMPORT_TRACK_STALL_GRACE,
  SWEEP_BATCH_SIZE,
  staleBefore,
} from "#chatImport/sweepTick";

export const CHAT_IMPORT_ARCHIVE_INDEX_GIVE_UP_AFTER = Duration.days(1);

const StalledArchiveIndexes = Schema.Array(
  Schema.Struct({
    importId: Schema.String,
    afterCreatedAt: Schema.NullOr(Schema.String),
    afterId: Schema.NullOr(Schema.String),
  }),
);

export const restartStalledArchiveIndexes = Effect.fn(
  "chatImport.sweep.restartStalledArchiveIndexes",
)(function* (tick: SweepTick) {
  const db = yield* PrismaService;
  const scheduling = yield* ChatImportScheduling;

  const cutoff = staleBefore(tick, CHAT_IMPORT_TRACK_STALL_GRACE).toISOString();
  const giveUpBefore = staleBefore(tick, CHAT_IMPORT_ARCHIVE_INDEX_GIVE_UP_AFTER).toISOString();
  const stalled = yield* db
    .$queryRaw(Prisma.sql`
      SELECT
        i."id" AS "importId",
        to_char(p."archiveIndexAfterCreatedAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "afterCreatedAt",
        p."archiveIndexAfterId" AS "afterId"
      FROM "ChatImport" AS i
      LEFT JOIN "ChatImportPrivate" AS p ON p."importId" = i."id"
      CROSS JOIN LATERAL (
        SELECT COALESCE(
          p."archiveIndexProgressAt",
          CASE
            WHEN i."historyMode" = 'chat' THEN (
              SELECT max(g."promotionCompletedAt")
              FROM "ChatImportGroup" AS g
              WHERE g."importId" = i."id"
            )
            ELSE i."followUpsScheduledAt"
          END
        ) AS "at"
      ) AS "indexing"
      WHERE i."status" IN ('active', 'completed')
        AND i."followUpsScheduledAt" IS NOT NULL
        AND p."archiveIndexCompletedAt" IS NULL
        AND (
          i."historyMode" <> 'chat'
          OR NOT EXISTS (
            SELECT 1
            FROM "ChatImportGroup" AS g
            WHERE g."importId" = i."id"
              AND g."confirmed"
              AND g."teamId" IS NOT NULL
              AND g."promotionCompletedAt" IS NULL
              AND EXISTS (
                SELECT 1
                FROM "ChatArchiveMessage" AS m
                WHERE m."teamId" = g."teamId" AND m."importId" = i."id"
              )
          )
        )
        AND "indexing"."at" < ${cutoff}::timestamp(3)
        AND "indexing"."at" >= ${giveUpBefore}::timestamp(3)
      ORDER BY "indexing"."at", i."id"
      LIMIT ${SWEEP_BATCH_SIZE}
    `)
    .pipe(
      Effect.flatMap((rows) =>
        Schema.decodeUnknown(StalledArchiveIndexes)(rows).pipe(Effect.orDie),
      ),
    );

  yield* Effect.forEach(
    stalled,
    ({ importId, afterCreatedAt, afterId }) =>
      scheduling.indexArchive({
        importId,
        restartKey: tick.restartKey,
        ...Option.match(
          Option.all([Option.fromNullable(afterCreatedAt), Option.fromNullable(afterId)]),
          {
            onNone: () => ({}),
            onSome: ([createdAt, id]) => ({ afterCreatedAt: createdAt, afterId: id }),
          },
        ),
      }),
    { discard: true },
  );

  return stalled.length;
});
