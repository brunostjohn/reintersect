import { Array, Effect } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import {
  STORY_SEARCH_SYNC_JOB_OPTIONS,
  SYNC_STORY_TO_MEILISEARCH_JOB,
  storySearchSyncDeduplication,
} from "#jobDefinitions/meilisearch/syncStoryToMeilisearch";

export const scheduleStorySearchSync = Effect.fn("stories.search.scheduleSync")(function* (
  storyId: string,
) {
  const schedule = yield* BackgroundJobs;

  yield* schedule(SYNC_STORY_TO_MEILISEARCH_JOB, {
    payload: { storyId },
    ...STORY_SEARCH_SYNC_JOB_OPTIONS,
    deduplication: storySearchSyncDeduplication(storyId),
  });
});

const syncSkipped =
  (storyId: string) =>
  ({ _tag }: { readonly _tag: string }) =>
    Effect.logWarning("Couldn't request a story search sync", { storyId, error: _tag });

export const requestStorySearchSyncQuietly = Effect.fn("stories.search.requestSyncQuietly")(
  (storyIds: ReadonlyArray<string>) =>
    Effect.forEach(
      Array.dedupe(storyIds),
      (storyId) =>
        scheduleStorySearchSync(storyId).pipe(
          Effect.catchTags({
            AddJobError: syncSkipped(storyId),
            GetQueueError: syncSkipped(storyId),
          }),
        ),
      { discard: true },
    ),
);
