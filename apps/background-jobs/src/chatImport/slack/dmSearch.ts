import { Effect } from "effect";
import { SEARCH_SYNC_JOB_OPTIONS, searchSyncDeduplication } from "#exports/searchSync";
import { BackgroundJobs } from "#exports/services/backgroundJobs";

export const scheduleDirectMessageSearchSync = Effect.fn("chatImport.scheduleDmSearchSync")(
  function* (messageIds: ReadonlyArray<string>) {
    const schedule = yield* BackgroundJobs;

    yield* Effect.annotateCurrentSpan({ "slack_import.dm.search_syncs": messageIds.length });
    yield* Effect.forEach(
      messageIds,
      (messageId) =>
        schedule("sync-direct-message-to-meilisearch", {
          payload: { messageId },
          ...SEARCH_SYNC_JOB_OPTIONS,
          deduplication: searchSyncDeduplication(`direct-message:${messageId}`),
        }),
      { discard: true },
    ).pipe(
      Effect.catchTags({
        AddJobError: (cause) =>
          Effect.logError("Failed to schedule imported direct message search sync", { cause }),
        GetQueueError: (cause) =>
          Effect.logError("Failed to schedule imported direct message search sync", { cause }),
      }),
    );
  },
);
