import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ReindexLinksInMeilisearchDefinition = defineJob({
  id: "reindex-links-in-meilisearch",
  payload: Schema.Struct({}),
  concurrency: 1,
});
