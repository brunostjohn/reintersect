import { Schema } from "effect";
import { CHAT_MESSAGE_REFERENCES_JOB } from "#circleChat/references/job";
import { defineJob } from "#lib/jobs/defineJob";

export const BindChatMessageReferencesDefinition = defineJob({
  id: CHAT_MESSAGE_REFERENCES_JOB,
  payload: Schema.Struct({ messageId: Schema.String }),
  concurrency: 4,
});
