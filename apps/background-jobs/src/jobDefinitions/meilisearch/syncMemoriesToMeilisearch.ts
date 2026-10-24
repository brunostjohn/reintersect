import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SyncMemoriesToMeilisearchDefinition = defineJob({
  id: "sync-memories-to-meilisearch",
  payload: Schema.Struct({ memoryIds: Schema.NonEmptyArray(Schema.String) }),
  concurrency: 1,
});
