import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SyncCircleToMeilisearchDefinition = defineJob({
  id: "sync-circle-to-meilisearch",
  payload: Schema.Struct({ teamId: Schema.String }),
  concurrency: 1,
});
