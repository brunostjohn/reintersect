import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SYNC_POST_JOB_ID = "sync-post-to-meilisearch";

export const SyncPostToMeilisearchDefinition = defineJob({
  id: SYNC_POST_JOB_ID,
  payload: Schema.Struct({ postId: Schema.String }),
  concurrency: 1,
});
