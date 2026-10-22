import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const FlushConversationLoopChangesDefinition = defineJob({
  id: "flush-conversation-loop-changes",
  payload: Schema.Struct({ teamId: Schema.String }),
});
