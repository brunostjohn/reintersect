import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";
import { LONG_RUNNING_JOB_STALL_OPTIONS } from "#lib/jobs/stallOptions";

export const ExtractConversationMemoriesDefinition = defineJob({
  id: "extract-conversation-memories",
  ...LONG_RUNNING_JOB_STALL_OPTIONS,
  payload: Schema.Struct({
    conversationId: Schema.String,
    attachmentsWaited: Schema.optional(Schema.Boolean),
  }),
  concurrency: 4,
});
