import type { MeilisearchError } from "@reintersect/effect/errors";
import type { MeilisearchIndexEffects } from "@reintersect/effect/services";
import type { MeiliIndexDocument, MeiliIndexName } from "@reintersect/effect/types";
import type { ReindexDocumentsPage, UnbuildableDocument } from "./reindexPage";
import { MeilisearchService } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { captureException } from "@sentry/node";
import { Array, Clock, type Context, Duration, Effect, HashSet, Option, pipe } from "effect";

const REINDEX_TASK_WAIT_TIMEOUT = Duration.minutes(10);

type LoadLiveDocumentIds<Error, Requirements> = (
  documentIds: ReadonlyArray<string>,
) => Effect.Effect<ReadonlyArray<string>, Error, Requirements>;

type LoadDocumentsPage<TDocument extends MeiliIndexDocument, Error, Requirements> = (
  cursor: Option.Option<string>,
) => Effect.Effect<ReindexDocumentsPage<TDocument>, Error, Requirements>;

interface PageWriteFallback<TDocument extends MeiliIndexDocument> {
  readonly degrade: (document: TDocument) => TDocument;
  readonly when: (error: MeilisearchError) => boolean;
}

interface RebuildMeilisearchIndexOptions<
  TDocument extends MeiliIndexDocument,
  PageError,
  PageRequirements,
  LiveIdsError,
  LiveIdsRequirements,
> {
  readonly indexName: MeiliIndexName;
  readonly loadLiveDocumentIds: LoadLiveDocumentIds<LiveIdsError, LiveIdsRequirements>;
  readonly loadPage: LoadDocumentsPage<TDocument, PageError, PageRequirements>;
  readonly pageWriteFallback?: PageWriteFallback<TDocument>;
  readonly selectIndex: (
    meilisearch: Context.Tag.Service<typeof MeilisearchService>,
  ) => MeilisearchIndexEffects<TDocument>;
}

interface IndexingState {
  readonly cursor: Option.Option<string>;
  readonly done: boolean;
  readonly indexedCount: number;
  readonly skippedCount: number;
}

const INITIAL_INDEXING_STATE: IndexingState = {
  cursor: Option.none(),
  done: false,
  indexedCount: 0,
  skippedCount: 0,
};

export interface ReindexSummary {
  readonly durationMs: number;
  readonly index: MeiliIndexName;
  readonly indexedCount: number;
  readonly orphansRemovedCount: number;
  readonly skippedCount: number;
}

const reportUnbuildableDocument = Effect.fn("meilisearch.reportUnbuildableDocument")(function* ({
  errorTag,
  id,
  indexName,
}: UnbuildableDocument & { readonly indexName: MeiliIndexName }) {
  yield* Effect.logError("Skipping unbuildable Meilisearch document", {
    documentId: id,
    errorTag,
    index: indexName,
  });
  yield* Effect.try(() =>
    captureException(new Error("Failed to build Meilisearch document"), {
      tags: { documentId: id, errorTag, meilisearchIndex: indexName },
    }),
  ).pipe(
    logAndIgnoreFailure({
      label: "Failed to report unbuildable Meilisearch document",
      context: { documentId: id, index: indexName },
    }),
  );
});

const removeOrphanedDocuments = Effect.fn("meilisearch.removeOrphanedDocuments")(function* <
  TDocument extends MeiliIndexDocument,
  LiveIdsError,
  LiveIdsRequirements,
>({
  index,
  loadLiveDocumentIds,
}: {
  readonly index: MeilisearchIndexEffects<TDocument>;
  readonly loadLiveDocumentIds: LoadLiveDocumentIds<LiveIdsError, LiveIdsRequirements>;
}) {
  const meilisearch = yield* MeilisearchService;
  const firstPage = yield* index.listDocumentIdsPage(0);
  const lastOffset = Math.max(
    0,
    Math.floor((firstPage.total - 1) / firstPage.limit) * firstPage.limit,
  );

  return yield* Effect.iterate(
    { done: firstPage.total === 0, offset: lastOffset, orphansRemovedCount: 0 },
    {
      while: ({ done }) => !done,
      body: (state) =>
        Effect.gen(function* () {
          const page = yield* Effect.if(state.offset === 0, {
            onFalse: () => index.listDocumentIdsPage(state.offset),
            onTrue: () => Effect.succeed(firstPage),
          });
          const liveIds = HashSet.fromIterable(yield* loadLiveDocumentIds(page.ids));
          const orphanIds = pipe(
            page.ids,
            Array.filter((id) => !HashSet.has(liveIds, id)),
          );

          yield* index.deleteDocuments(orphanIds).pipe(
            Effect.flatMap(({ taskUid }) =>
              meilisearch.waitForTask(taskUid, REINDEX_TASK_WAIT_TIMEOUT),
            ),
            Effect.when(() => orphanIds.length > 0),
          );

          return {
            done: state.offset === 0,
            offset: Math.max(0, state.offset - page.limit),
            orphansRemovedCount: state.orphansRemovedCount + orphanIds.length,
          };
        }),
    },
  ).pipe(Effect.map(({ orphansRemovedCount }) => orphansRemovedCount));
});

export const rebuildMeilisearchIndex = Effect.fn("meilisearch.rebuildIndex")(function* <
  TDocument extends MeiliIndexDocument,
  PageError,
  PageRequirements,
  LiveIdsError,
  LiveIdsRequirements,
>({
  indexName,
  loadLiveDocumentIds,
  loadPage,
  pageWriteFallback,
  selectIndex,
}: RebuildMeilisearchIndexOptions<
  TDocument,
  PageError,
  PageRequirements,
  LiveIdsError,
  LiveIdsRequirements
>) {
  const meilisearch = yield* MeilisearchService;
  const index = selectIndex(meilisearch);

  const writeDocuments = (documents: ReadonlyArray<TDocument>) =>
    index
      .addDocuments(Array.fromIterable(documents))
      .pipe(
        Effect.flatMap(({ taskUid }) =>
          meilisearch.waitForTask(taskUid, REINDEX_TASK_WAIT_TIMEOUT),
        ),
      );
  const writePage = (documents: ReadonlyArray<TDocument>) => {
    if (pageWriteFallback === undefined) return writeDocuments(documents);

    return writeDocuments(documents).pipe(
      Effect.catchIf(pageWriteFallback.when, () =>
        Effect.logWarning("Retrying a Meilisearch reindex page with degraded documents", {
          count: documents.length,
          index: indexName,
        }).pipe(Effect.zipRight(writeDocuments(Array.map(documents, pageWriteFallback.degrade)))),
      ),
    );
  };

  const startedAt = yield* Clock.currentTimeMillis;

  const indexed = yield* Effect.iterate(INITIAL_INDEXING_STATE, {
    while: ({ done }) => !done,
    body: (state) =>
      Effect.gen(function* () {
        const page = yield* loadPage(state.cursor);

        yield* Effect.forEach(
          page.skipped,
          (skipped) => reportUnbuildableDocument({ ...skipped, indexName }),
          { discard: true },
        );
        yield* writePage(page.documents).pipe(Effect.when(() => page.documents.length > 0));
        yield* Effect.logInfo("Indexed Meilisearch page", {
          index: indexName,
          indexedCount: page.documents.length,
          skippedCount: page.skipped.length,
        });

        return {
          cursor: page.nextCursor,
          done: Option.isNone(page.nextCursor),
          indexedCount: state.indexedCount + page.documents.length,
          skippedCount: state.skippedCount + page.skipped.length,
        };
      }),
  });
  const orphansRemovedCount = yield* removeOrphanedDocuments({ index, loadLiveDocumentIds });
  const completedAt = yield* Clock.currentTimeMillis;
  const summary = {
    durationMs: completedAt - startedAt,
    index: indexName,
    indexedCount: indexed.indexedCount,
    orphansRemovedCount,
    skippedCount: indexed.skippedCount,
  } satisfies ReindexSummary;

  yield* Effect.logInfo("Completed Meilisearch full reindex", summary);
  return summary;
});
