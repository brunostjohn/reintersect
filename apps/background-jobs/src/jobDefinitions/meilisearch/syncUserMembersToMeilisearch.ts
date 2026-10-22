import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SyncUserMembersToMeilisearchDefinition = defineJob({
  id: "sync-user-members-to-meilisearch",
  payload: Schema.Struct({ userId: Schema.String }),
  concurrency: 1,
});
