import { PrismaService } from "@reintersect/database";
import { Array, Chunk, Effect, Option, Stream } from "effect";
import { WebPageSummaryScheduler } from "#services/webPageSummaryScheduling";

const SWEEP_PAGE_SIZE = 500;

interface SweepRow {
  readonly webPageId: string;
  readonly version: number;
  readonly partCount: number;
  readonly summarizedVersion: number;
}

const isDue = (row: SweepRow) => row.partCount === 0 || row.summarizedVersion < row.version;

export const scheduleDueWebPageSummaries = Effect.gen(function* () {
  const db = yield* PrismaService;
  const summaries = yield* WebPageSummaryScheduler;

  const due = yield* Stream.paginateChunkEffect(Option.none<string>(), (cursor) =>
    db.webPageContent
      .findMany({
        where: {
          text: { not: "" },
          webPage: { is: { status: "Ready" } },
          ...Option.match(cursor, {
            onNone: () => ({}),
            onSome: (after) => ({ webPageId: { gt: after } }),
          }),
        },
        orderBy: { webPageId: "asc" },
        take: SWEEP_PAGE_SIZE,
        select: { webPageId: true, version: true, partCount: true, summarizedVersion: true },
      })
      .pipe(
        Effect.map(
          (rows) =>
            [
              Chunk.fromIterable(Array.filter(rows, isDue)),
              rows.length < SWEEP_PAGE_SIZE
                ? Option.none()
                : Option.map(Array.last(rows), ({ webPageId }) => Option.some(webPageId)),
            ] as const,
        ),
      ),
  ).pipe(
    Stream.mapEffect(({ version, webPageId }) => summaries.scheduleSummary({ version, webPageId })),
    Stream.runCount,
  );

  yield* Effect.logInfo("Scheduled web page summaries after the links reindex", { count: due });
});
