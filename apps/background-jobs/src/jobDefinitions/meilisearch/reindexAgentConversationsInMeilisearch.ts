import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const REINDEX_AGENT_CONVERSATIONS_JOB_ID = "reindex-agent-conversations-in-meilisearch";

export const ReindexAgentConversationsInMeilisearchDefinition = defineJob({
  id: REINDEX_AGENT_CONVERSATIONS_JOB_ID,
  payload: Schema.Struct({}),
  concurrency: 1,
});
