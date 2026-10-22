import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SYNC_COMMENT_JOB_ID = "sync-comment-to-meilisearch";

export const SyncCommentToMeilisearchDefinition = defineJob({
  id: SYNC_COMMENT_JOB_ID,
  payload: Schema.Struct({ commentId: Schema.String }),
  concurrency: 1,
});
