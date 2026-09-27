import type { PageRenderBackfillCursor } from "#services/pageRenderBackfillScheduling";
import type { PageRenderBackfillFile } from "./types";
import { PrismaService } from "@reintersect/database";
import { hasRenderedPages, RENDERED_PAGES_MAX } from "@reintersect/effect/imageVariants";
import { filePreviewKind } from "@reintersect/effect/types";
import { Array, Effect, Number, Option, Schema } from "effect";
import { DERIVATION_MAX_BYTES } from "#assets/limits";
import { TRANSFORMABLE_UPLOAD_WHERE } from "#jobs/reconcileImageTransforms";
import { createJob } from "#lib/jobs/index";
import { PageRender } from "#services/pageRender";
import { PageRenderBackfillScheduler } from "#services/pageRenderBackfillScheduling";

const BATCH_SIZE = 100;
const FILE_CONCURRENCY = 2;

const PAGE_RENDER_DRAIN_DEDUPLICATION_ID = "backfill-page-renders:drain";

export const PAGE_RENDER_DRAIN_REQUEST = {
  payload: {},
  deduplication: { id: PAGE_RENDER_DRAIN_DEDUPLICATION_ID },
  removeOnFail: true,
} as const;

export const pageRenderContinuationRequest = (after: PageRenderBackfillCursor) => ({
  payload: { after },
  deduplication: { id: `${PAGE_RENDER_DRAIN_DEDUPLICATION_ID}:${after.id}` },
  removeOnFail: true,
});

export const PAGE_RENDER_BACKFILL_WHERE = {
  ...TRANSFORMABLE_UPLOAD_WHERE,
  transformStatus: "Completed" as const,
  fileSize: { lte: DERIVATION_MAX_BYTES },
  pageCount: { gt: 1 },
  renderedPageCount: { lt: RENDERED_PAGES_MAX },
};

export const PAGE_RENDER_BACKFILL_SELECT = {
  id: true,
  createdAt: true,
  fileName: true,
  mimeType: true,
  pageCount: true,
  renderedPageCount: true,
} as const;

export const pendingPageIndexes = (file: PageRenderBackfillFile) =>
  hasRenderedPages(filePreviewKind(file))
    ? Array.filter(
        Array.range(file.renderedPageCount, RENDERED_PAGES_MAX - 1),
        (page) => page < Math.min(file.pageCount ?? 0, RENDERED_PAGES_MAX),
      )
    : [];

const afterCursor = (after: Option.Option<PageRenderBackfillCursor>) =>
  Option.match(after, {
    onNone: () => ({}),
    onSome: ({ createdAt, id }) => ({
      AND: [{ OR: [{ createdAt: { gt: createdAt } }, { createdAt, id: { gt: id } }] }],
    }),
  });

const renderFilePages = Effect.fn("BackfillPageRendersJob.file")(function* (
  fileUploadId: string,
  pages: ReadonlyArray<number>,
) {
  const pageRender = yield* PageRender;

  return yield* Effect.forEach(
    pages,
    (page) => pageRender.ensurePageRender({ fileUploadId, page }),
    {
      discard: true,
    },
  ).pipe(
    Effect.as("rendered" as const),
    Effect.catchTag("PageRenderUnsupportedError", () =>
      Effect.logWarning("Skipped page renders for a file without renderable pages", {
        fileUploadId,
      }).pipe(Effect.as("unsupported" as const)),
    ),
    Effect.catchAll((error) =>
      Effect.logWarning("Could not backfill the page renders of a file", {
        cause: error,
        fileUploadId,
      }).pipe(Effect.as("failed" as const)),
    ),
  );
});

export const BackfillPageRenders = createJob({
  id: "backfill-page-renders",
  concurrency: 1,
  payload: Schema.Struct({
    after: Schema.optional(Schema.Struct({ createdAt: Schema.Date, id: Schema.String })),
  }),
  run: Effect.fn("BackfillPageRendersJob.run")(function* ({ after }, _mutationId) {
    const db = yield* PrismaService;
    const scheduler = yield* PageRenderBackfillScheduler;

    const files = yield* db.fileUpload.findMany({
      where: { ...PAGE_RENDER_BACKFILL_WHERE, ...afterCursor(Option.fromNullable(after)) },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: PAGE_RENDER_BACKFILL_SELECT,
      take: BATCH_SIZE,
    });
    const pending = Array.filter(
      Array.map(files, (file) => ({ id: file.id, pages: pendingPageIndexes(file) })),
      ({ pages }) => pages.length > 0,
    );

    const outcomes = yield* Effect.forEach(pending, ({ id, pages }) => renderFilePages(id, pages), {
      concurrency: FILE_CONCURRENCY,
    });
    const continues = files.length === BATCH_SIZE;
    const counts = {
      scanned: files.length,
      files: pending.length,
      pages: Number.sumAll(Array.map(pending, ({ pages }) => pages.length)),
      unsupported: Array.filter(outcomes, (outcome) => outcome === "unsupported").length,
      failed: Array.filter(outcomes, (outcome) => outcome === "failed").length,
    };

    yield* Effect.annotateCurrentSpan({ ...counts, continues });
    yield* Effect.logInfo("Backfilled attachment page renders", { ...counts, continues });

    yield* Option.match(Array.last(files), {
      onNone: () => Effect.void,
      onSome: ({ createdAt, id }) => scheduler.scheduleNextBatch({ createdAt, id }),
    }).pipe(Effect.when(() => continues));
  }),
});
