import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ReindexCirclesInMeilisearchDefinition = defineJob({
  id: "reindex-circles-in-meilisearch",
  payload: Schema.Struct({}),
  concurrency: 1,
});
