import { Effect, Schema } from "effect";
import { createJob, LONG_RUNNING_JOB_STALL_OPTIONS } from "#lib/jobs/index";
import { extractConversationMemoriesOnce } from "#memory/conversationExtraction";

export const ExtractConversationMemories = createJob({
  id: "extract-conversation-memories",
  ...LONG_RUNNING_JOB_STALL_OPTIONS,
  payload: Schema.Struct({
    conversationId: Schema.String,
    attachmentsWaited: Schema.optional(Schema.Boolean),
  }),
  concurrency: 4,
  run: Effect.fn("jobs.extractConversationMemories")(function* ({
    attachmentsWaited = false,
    conversationId,
  }) {
    yield* extractConversationMemoriesOnce({
      attachmentsWaited,
      conversationId,
      routing: "member_subscription",
    });
  }),
});
