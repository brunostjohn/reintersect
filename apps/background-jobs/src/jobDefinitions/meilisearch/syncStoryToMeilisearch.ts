import { Duration, Schema } from "effect";
import { SEARCH_SYNC_JOB_OPTIONS } from "#exports/searchSync";
import { defineJob } from "#lib/jobs/defineJob";

export const SYNC_STORY_TO_MEILISEARCH_JOB = "sync-story-to-meilisearch";

export const STORY_SEARCH_SYNC_DEBOUNCE = Duration.seconds(30);

export const STORY_SEARCH_SYNC_DEDUPLICATION_TTL = Duration.millis(29_900);

export const STORY_SEARCH_SYNC_JOB_OPTIONS = {
  ...SEARCH_SYNC_JOB_OPTIONS,
  delay: Duration.toMillis(STORY_SEARCH_SYNC_DEBOUNCE),
};

export const storySearchSyncDeduplication = (storyId: string) => ({
  id: `story:${storyId}`,
  ttl: Duration.toMillis(STORY_SEARCH_SYNC_DEDUPLICATION_TTL),
  extend: true,
  replace: true,
});

export const SyncStoryToMeilisearchDefinition = defineJob({
  id: SYNC_STORY_TO_MEILISEARCH_JOB,
  payload: Schema.Struct({ storyId: Schema.String }),
  concurrency: 1,
});
