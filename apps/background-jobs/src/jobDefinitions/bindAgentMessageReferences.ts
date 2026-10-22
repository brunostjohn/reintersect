import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";
import { BIND_AGENT_MESSAGE_REFERENCES_JOB_ID } from "#services/agentReferenceScheduling";

export const BIND_AGENT_MESSAGE_REFERENCES_CONCURRENCY = 4;

export const BindAgentMessageReferencesDefinition = defineJob({
  id: BIND_AGENT_MESSAGE_REFERENCES_JOB_ID,
  payload: Schema.Struct({ conversationId: Schema.String, assistantMessageId: Schema.String }),
  concurrency: BIND_AGENT_MESSAGE_REFERENCES_CONCURRENCY,
});
