import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SyncPostDecisionToMeilisearchDefinition = defineJob({
  id: "sync-post-decision-to-meilisearch",
  payload: Schema.Struct({ postId: Schema.String }),
  concurrency: 1,
});
