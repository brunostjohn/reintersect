import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ReindexMembersInMeilisearchDefinition = defineJob({
  id: "reindex-members-in-meilisearch",
  payload: Schema.Struct({}),
  concurrency: 1,
});
