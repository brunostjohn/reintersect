import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { extractConversationMemoriesOnce } from "#memory/conversationExtraction";

export const ExtractConversationMemories = createJob({
  id: "extract-conversation-memories",
  payload: Schema.Struct({ conversationId: Schema.String }),
  concurrency: 4,
  run: Effect.fn("jobs.extractConversationMemories")(function* ({ conversationId }) {
    yield* extractConversationMemoriesOnce({ conversationId, routing: "member_subscription" });
  }),
});
