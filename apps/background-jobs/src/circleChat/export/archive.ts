import type { ExportFeed } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Clock, Duration, Effect, Match, Number } from "effect";
import { EXPORT_ARCHIVE_AFTER, EXPORT_ARCHIVE_ROWS, EXPORT_PAGE_PAUSE } from "./limits.ts";
import { boundedExecute } from "./scope.ts";

export interface MarkExportedOptions {
  readonly feed: ExportFeed;
  readonly ids: ReadonlyArray<string>;
  readonly key: string;
}

export const markExported = Effect.fn("circleChat.export.markExported")(function* ({
  feed,
  ids,
  key,
}: MarkExportedOptions) {
  const db = yield* PrismaService;

  const where = { id: { in: [...ids] } };
  const archiveKey = { archiveKey: key };
  const exportedAt = new Date(yield* Clock.currentTimeMillis);

  yield* Match.value(feed).pipe(
    Match.when("placement-inputs", () => db.placementInputSnapshot.deleteMany({ where })),
    Match.when("card-tasks", () => db.cardTaskLog.updateMany({ where, data: archiveKey })),
    Match.when("circle-tasks", () => db.circleTaskLog.updateMany({ where, data: archiveKey })),
    Match.when("dm-tasks", () => db.dmTaskLog.updateMany({ where, data: archiveKey })),
    Match.when("why-lines", () => db.referenceContextRun.updateMany({ where, data: archiveKey })),
    Match.when("deletions", () =>
      db.structuringTombstone.updateMany({
        where: { ...where, exportedAt: null },
        data: { exportedAt },
      }),
    ),
    Match.orElse(() => Effect.succeed({ count: 0 })),
  );
});

const ARCHIVED_TABLES = [
  {
    table: "CardTaskLog",
    heavy: `"input" = NULL, "firstOutput" = NULL,
      "output" = CASE WHEN archived."task"::text = 'proactive' THEN archived."output" END`,
  },
  {
    table: "CircleTaskLog",
    heavy: `"input" = NULL, "firstOutput" = NULL, "output" = NULL`,
  },
  {
    table: "DmTaskLog",
    heavy: `"input" = NULL, "firstOutput" = NULL, "output" = NULL`,
  },
  {
    table: "ReferenceContextRun",
    heavy: `"input" = NULL, "output" = NULL`,
  },
] as const;

type ArchivedTable = (typeof ARCHIVED_TABLES)[number];

interface ArchiveBatchOptions {
  readonly spec: ArchivedTable;
  readonly before: Date;
  readonly at: Date;
}

const archiveBatch = ({ spec, before, at }: ArchiveBatchOptions) =>
  boundedExecute(Prisma.sql`
    UPDATE ${Prisma.raw(`"${spec.table}"`)} AS archived
    SET ${Prisma.raw(spec.heavy)}, "archivedAt" = ${at}::timestamp(3)
    WHERE archived."id" IN (
      SELECT pending."id"
      FROM ${Prisma.raw(`"${spec.table}"`)} AS pending
      WHERE pending."archivedAt" IS NULL
        AND pending."archiveKey" IS NOT NULL
        AND pending."createdAt" < ${before}::timestamp(3)
      ORDER BY pending."createdAt"
      LIMIT ${EXPORT_ARCHIVE_ROWS}
    )
  `);

const archiveTable = (options: ArchiveBatchOptions) =>
  Effect.iterate(
    { archived: 0, done: false },
    {
      while: ({ done }) => !done,
      body: ({ archived }) =>
        archiveBatch(options).pipe(
          Effect.tap((count) => Effect.when(Effect.sleep(EXPORT_PAGE_PAUSE), () => count > 0)),
          Effect.map((count) => ({
            archived: archived + count,
            done: count < EXPORT_ARCHIVE_ROWS,
          })),
        ),
    },
  );

export const sweepArchive = Effect.fn("circleChat.export.sweepArchive")(function* (nowMs: number) {
  const before = new Date(nowMs - Duration.toMillis(EXPORT_ARCHIVE_AFTER));
  const at = new Date(nowMs);
  const swept = yield* Effect.forEach(ARCHIVED_TABLES, (spec) =>
    archiveTable({ spec, before, at }),
  );
  const archived = Number.sumAll(Array.map(swept, (table) => table.archived));

  yield* Effect.annotateCurrentSpan({ archived });

  return archived;
});
