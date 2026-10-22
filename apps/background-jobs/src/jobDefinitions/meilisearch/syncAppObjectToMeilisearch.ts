import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SyncAppObjectToMeilisearchDefinition = defineJob({
  id: "sync-app-object-to-meilisearch",
  payload: Schema.Struct({ objectId: Schema.String }),
  concurrency: 4,
});
