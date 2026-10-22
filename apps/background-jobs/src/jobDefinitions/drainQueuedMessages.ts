import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const DrainQueuedMessagesDefinition = defineJob({
  id: "drain-queued-messages",
  payload: Schema.Struct({ conversationId: Schema.String }),
});
