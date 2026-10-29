import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ReindexStoriesInMeilisearchDefinition = defineJob({
  id: "reindex-stories-in-meilisearch",
  payload: Schema.Struct({}),
  concurrency: 1,
});
