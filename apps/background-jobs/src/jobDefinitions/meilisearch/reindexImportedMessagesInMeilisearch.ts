import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ReindexImportedMessagesInMeilisearchDefinition = defineJob({
  id: "reindex-imported-messages-in-meilisearch",
  payload: Schema.Struct({}),
  concurrency: 1,
});
