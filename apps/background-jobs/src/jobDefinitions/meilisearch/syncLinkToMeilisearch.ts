import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SyncLinkToMeilisearchDefinition = defineJob({
  id: "sync-link-to-meilisearch",
  payload: Schema.Struct({ organizationId: Schema.String, externalRef: Schema.String }),
  concurrency: 2,
});
