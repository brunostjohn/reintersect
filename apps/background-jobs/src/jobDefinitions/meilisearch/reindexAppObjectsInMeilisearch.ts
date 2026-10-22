import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ReindexAppObjectsInMeilisearchDefinition = defineJob({
  id: "reindex-app-objects-in-meilisearch",
  payload: Schema.Struct({}),
  concurrency: 1,
});
