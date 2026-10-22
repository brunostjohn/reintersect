import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ReindexAssetsInMeilisearchDefinition = defineJob({
  id: "reindex-assets-in-meilisearch",
  payload: Schema.Struct({}),
  concurrency: 1,
});
