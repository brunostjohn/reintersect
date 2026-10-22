import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SyncMemoryToMeilisearchDefinition = defineJob({
  id: "sync-memory-to-meilisearch",
  payload: Schema.Struct({ memoryId: Schema.String }),
  concurrency: 1,
});
