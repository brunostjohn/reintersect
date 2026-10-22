import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ReExtractEditedMessageDefinition = defineJob({
  id: "re-extract-edited-message",
  payload: Schema.Struct({ conversationId: Schema.String, userMessageId: Schema.String }),
  concurrency: 2,
});
