import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { openInitiatedConversation } from "#memory/initiations/open";

export const OpenAgentInitiatedConversation = createJob({
  id: "open-agent-initiated-conversation",
  payload: Schema.Struct({ initiationId: Schema.String }),
  concurrency: 2,
  run: Effect.fn("jobs.openAgentInitiatedConversation")(function* ({ initiationId }) {
    yield* openInitiatedConversation(initiationId);
  }),
});
