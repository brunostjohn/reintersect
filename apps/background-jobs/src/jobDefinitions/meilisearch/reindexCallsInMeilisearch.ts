import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const REINDEX_CALLS_JOB_ID = "reindex-calls-in-meilisearch";

export const ReindexCallsInMeilisearchDefinition = defineJob({
  id: REINDEX_CALLS_JOB_ID,
  payload: Schema.Struct({}),
  concurrency: 1,
});
