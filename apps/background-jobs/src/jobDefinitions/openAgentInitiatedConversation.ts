import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const OpenAgentInitiatedConversationDefinition = defineJob({
  id: "open-agent-initiated-conversation",
  payload: Schema.Struct({ initiationId: Schema.String }),
  concurrency: 2,
});
