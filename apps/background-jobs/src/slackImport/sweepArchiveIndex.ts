import type { SweepTick } from "#slackImport/sweepTick";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Duration, Effect, Option, Schema } from "effect";
import { SlackImportScheduling } from "#slackImport/scheduling";
import { SLACK_TRACK_STALL_GRACE, SWEEP_BATCH_SIZE, staleBefore } from "#slackImport/sweepTick";

export const SLACK_ARCHIVE_INDEX_GIVE_UP_AFTER = Duration.days(1);

const StalledArchiveIndexes = Schema.Array(
  Schema.Struct({
    importId: Schema.String,
    afterCreatedAt: Schema.NullOr(Schema.String),
    afterId: Schema.NullOr(Schema.String),
  }),
);

export const restartStalledArchiveIndexes = Effect.fn(
  "slackImport.sweep.restartStalledArchiveIndexes",
)(function* (tick: SweepTick) {
  const db = yield* PrismaService;
  const scheduling = yield* SlackImportScheduling;

  const cutoff = staleBefore(tick, SLACK_TRACK_STALL_GRACE).toISOString();
  const giveUpBefore = staleBefore(tick, SLACK_ARCHIVE_INDEX_GIVE_UP_AFTER).toISOString();
  const stalled = yield* db
    .$queryRaw(Prisma.sql`
      SELECT
        i."id" AS "importId",
        to_char(p."archiveIndexAfterCreatedAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "afterCreatedAt",
        p."archiveIndexAfterId" AS "afterId"
      FROM "SlackImport" AS i
      LEFT JOIN "SlackImportPrivate" AS p ON p."importId" = i."id"
      WHERE i."status" IN ('active', 'completed')
        AND i."followUpsScheduledAt" IS NOT NULL
        AND p."archiveIndexCompletedAt" IS NULL
        AND COALESCE(p."archiveIndexProgressAt", i."followUpsScheduledAt")
          < ${cutoff}::timestamp(3)
        AND COALESCE(p."archiveIndexProgressAt", i."followUpsScheduledAt")
          >= ${giveUpBefore}::timestamp(3)
      ORDER BY COALESCE(p."archiveIndexProgressAt", i."followUpsScheduledAt"), i."id"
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
