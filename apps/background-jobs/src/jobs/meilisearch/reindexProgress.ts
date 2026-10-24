import type { PlatformError } from "@effect/platform/Error";
import type { MeiliIndexName } from "@reintersect/effect/types";
import type { ParseError } from "effect/ParseResult";
import { KeyValueStore } from "@effect/platform";
import { Clock, Duration, Effect, flow, Option, Schema } from "effect";
import { CurrentQueuedJob } from "#lib/jobs/index";

export const REINDEX_PROGRESS_MAX_AGE = Duration.hours(6);

export interface IndexingState {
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

const ReindexProgress = Schema.Struct({
  cursor: Schema.NullOr(Schema.String),
  indexedCount: Schema.Number,
  jobId: Schema.String,
  pagesDone: Schema.Boolean,
  savedAt: Schema.Number,
  skippedCount: Schema.Number,
});

const reindexProgressKey = (indexName: MeiliIndexName) => `meilisearch-reindex::${indexName}`;

const warnProgressFailure =
  (label: string, indexName: MeiliIndexName) => (error: PlatformError | ParseError) =>
    Effect.logWarning(label, { errorTag: error._tag, index: indexName, message: error.message });

export const resumeReindexProgress = Effect.fn("meilisearch.resumeReindexProgress")(function* (
  indexName: MeiliIndexName,
) {
  const kv = yield* KeyValueStore.KeyValueStore;
  const queuedJob = yield* Effect.serviceOption(CurrentQueuedJob);
  const now = yield* Clock.currentTimeMillis;

  const warnRead = flow(
    warnProgressFailure("Failed to read Meilisearch reindex progress", indexName),
    Effect.as(Option.none()),
  );
  const resumable = yield* Option.match(queuedJob, {
    onNone: () => Effect.succeedNone,
    onSome: ({ id }) =>
      kv
        .forSchema(ReindexProgress)
        .get(reindexProgressKey(indexName))
        .pipe(
          Effect.catchTags({ BadArgument: warnRead, ParseError: warnRead, SystemError: warnRead }),
          Effect.map((stored) =>
            Option.filter(
              stored,
              ({ jobId, savedAt }) =>
                jobId === id && now - savedAt <= Duration.toMillis(REINDEX_PROGRESS_MAX_AGE),
            ),
          ),
        ),
  });

  return yield* Option.match(resumable, {
    onNone: () => Effect.succeed(INITIAL_INDEXING_STATE),
    onSome: (progress) =>
      Effect.logInfo("Resuming Meilisearch reindex", {
        index: indexName,
        indexedCount: progress.indexedCount,
        pagesDone: progress.pagesDone,
        skippedCount: progress.skippedCount,
      }).pipe(
        Effect.as({
          cursor: Option.fromNullable(progress.cursor),
          done: progress.pagesDone,
          indexedCount: progress.indexedCount,
          skippedCount: progress.skippedCount,
        }),
      ),
  });
});

export const saveReindexProgress = Effect.fn("meilisearch.saveReindexProgress")(function* (
  indexName: MeiliIndexName,
  state: IndexingState,
) {
  const kv = yield* KeyValueStore.KeyValueStore;
  const queuedJob = yield* Effect.serviceOption(CurrentQueuedJob);
  const savedAt = yield* Clock.currentTimeMillis;

  const warnSave = warnProgressFailure("Failed to save Meilisearch reindex progress", indexName);

  yield* Option.match(queuedJob, {
    onNone: () => Effect.void,
    onSome: ({ id }) =>
      kv
        .forSchema(ReindexProgress)
        .set(reindexProgressKey(indexName), {
          cursor: Option.getOrNull(state.cursor),
          indexedCount: state.indexedCount,
          jobId: id,
          pagesDone: state.done,
          savedAt,
          skippedCount: state.skippedCount,
        })
        .pipe(
          Effect.catchTags({ BadArgument: warnSave, ParseError: warnSave, SystemError: warnSave }),
        ),
  });
});

export const clearReindexProgress = Effect.fn("meilisearch.clearReindexProgress")(function* (
  indexName: MeiliIndexName,
) {
  const kv = yield* KeyValueStore.KeyValueStore;

  const warnClear = warnProgressFailure("Failed to clear Meilisearch reindex progress", indexName);

  yield* kv
    .remove(reindexProgressKey(indexName))
    .pipe(Effect.catchTags({ BadArgument: warnClear, SystemError: warnClear }));
});
