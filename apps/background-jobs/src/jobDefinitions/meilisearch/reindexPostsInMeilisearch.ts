import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ReindexPostsInMeilisearchDefinition = defineJob({
  id: "reindex-posts-in-meilisearch",
  payload: Schema.Struct({}),
  concurrency: 1,
});
