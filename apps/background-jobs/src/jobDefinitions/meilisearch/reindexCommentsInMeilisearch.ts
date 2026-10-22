import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ReindexCommentsInMeilisearchDefinition = defineJob({
  id: "reindex-comments-in-meilisearch",
  payload: Schema.Struct({}),
  concurrency: 1,
});
