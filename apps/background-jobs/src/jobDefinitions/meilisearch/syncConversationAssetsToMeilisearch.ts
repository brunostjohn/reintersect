import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SyncConversationAssetsToMeilisearchDefinition = defineJob({
  id: "sync-conversation-assets-to-meilisearch",
  payload: Schema.Struct({ conversationId: Schema.String }),
  concurrency: 1,
});
