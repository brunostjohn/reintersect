import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const REINDEX_AGENT_MESSAGES_JOB_ID = "reindex-agent-messages-in-meilisearch";

export const ReindexAgentMessagesInMeilisearchDefinition = defineJob({
  id: REINDEX_AGENT_MESSAGES_JOB_ID,
  payload: Schema.Struct({}),
  concurrency: 1,
});
