import { Effect } from "effect";
import { OpenAgentInitiatedConversationDefinition } from "#jobDefinitions/openAgentInitiatedConversation";
import { implementJob } from "#lib/jobs/index";
import { openInitiatedConversation } from "#memory/initiations/open";

export const OpenAgentInitiatedConversation = implementJob(
  OpenAgentInitiatedConversationDefinition,
  {
    run: Effect.fn("jobs.openAgentInitiatedConversation")(function* ({ initiationId }) {
      yield* openInitiatedConversation(initiationId);
    }),
  },
);
