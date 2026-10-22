import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SyncDirectMessageToMeilisearchDefinition = defineJob({
  id: "sync-direct-message-to-meilisearch",
  payload: Schema.Struct({ messageId: Schema.String }),
  concurrency: 1,
});
