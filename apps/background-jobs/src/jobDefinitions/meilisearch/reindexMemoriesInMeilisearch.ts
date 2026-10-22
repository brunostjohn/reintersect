import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ReindexMemoriesInMeilisearchDefinition = defineJob({
  id: "reindex-memories-in-meilisearch",
  payload: Schema.Struct({}),
  concurrency: 1,
});
