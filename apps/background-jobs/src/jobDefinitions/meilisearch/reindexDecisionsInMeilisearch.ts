import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ReindexDecisionsInMeilisearchDefinition = defineJob({
  id: "reindex-decisions-in-meilisearch",
  payload: Schema.Struct({}),
  concurrency: 1,
});
