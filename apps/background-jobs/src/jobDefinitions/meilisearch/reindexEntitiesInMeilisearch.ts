import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ReindexEntitiesInMeilisearchDefinition = defineJob({
  id: "reindex-entities-in-meilisearch",
  payload: Schema.Struct({}),
  concurrency: 1,
});
