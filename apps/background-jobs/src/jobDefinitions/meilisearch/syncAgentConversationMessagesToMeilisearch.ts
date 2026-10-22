import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SYNC_AGENT_CONVERSATION_MESSAGES_JOB_ID =
  "sync-agent-conversation-messages-to-meilisearch";

export const SyncAgentConversationMessagesToMeilisearchDefinition = defineJob({
  id: SYNC_AGENT_CONVERSATION_MESSAGES_JOB_ID,
  payload: Schema.Struct({ conversationId: Schema.String }),
  concurrency: 1,
});
