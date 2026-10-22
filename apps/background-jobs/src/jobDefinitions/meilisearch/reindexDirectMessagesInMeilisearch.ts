import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ReindexDirectMessagesInMeilisearchDefinition = defineJob({
  id: "reindex-direct-messages-in-meilisearch",
  payload: Schema.Struct({}),
  concurrency: 1,
});
