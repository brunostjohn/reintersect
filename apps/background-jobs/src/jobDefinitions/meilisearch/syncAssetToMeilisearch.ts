import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SyncAssetToMeilisearchDefinition = defineJob({
  id: "sync-asset-to-meilisearch",
  payload: Schema.Struct({ fileUploadId: Schema.String }),
  concurrency: 2,
});
