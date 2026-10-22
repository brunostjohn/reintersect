import { Effect } from "effect";
import { ExtractConversationMemoriesDefinition } from "#jobDefinitions/extractConversationMemories";
import { implementJob } from "#lib/jobs/index";
import { extractConversationMemoriesOnce } from "#memory/conversationExtraction";

export const ExtractConversationMemories = implementJob(ExtractConversationMemoriesDefinition, {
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
