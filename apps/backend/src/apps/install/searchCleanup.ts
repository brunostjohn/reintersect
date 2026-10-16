import { BackgroundJobs, SEARCH_SYNC_JOB_OPTIONS } from "@reintersect/background-jobs";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Effect } from "effect";

const SEARCH_CLEANUP_BATCH_SIZE = 100;

export const scheduleInstallSearchCleanup = Effect.fn("apps.install.scheduleSearchCleanup")(
  function* (installIds: ReadonlyArray<string>) {
    const schedule = yield* BackgroundJobs;

    yield* Effect.forEach(
      Array.chunksOf(installIds, SEARCH_CLEANUP_BATCH_SIZE),
      (batch) =>
        schedule("remove-app-install-objects-from-meilisearch", {
          payload: { installIds: batch },
          attempts: SEARCH_SYNC_JOB_OPTIONS.attempts,
          backoff: SEARCH_SYNC_JOB_OPTIONS.backoff,
        }),
      { discard: true },
    );
  },
  logAndIgnoreFailure({ label: "Could not schedule the app search cleanup" }),
);
