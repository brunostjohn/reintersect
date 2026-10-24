import { Schema } from "effect";
import { discoverEngagementCircles } from "./conversationEngagementDiscovery";
import { writeConversationEngagement } from "./conversationEngagementProcessing";
import { defineBackfill } from "./definition";

export const ConversationEngagementBackfill = defineBackfill({
  id: "conversation-engagement",
  title: "Conversation engagement",
  description:
    "Work out whether each conversation in a chat circle has earned Discussing and store it as engaged, true or false: a question, proposal, request, disagreement, commitment or agreement from a person, two people and four messages, having been Waiting, Agreed, Decided, Doing or Done, or a status a person set. Acts are best effort: they come from the act log, and older messages may have no act log rows.",
  completion:
    "Every conversation in the circle created by the cutoff stores whether it is engaged, worked out from its whole history.",
  version: 1,
  maxConcurrency: 4,
  parameters: Schema.Struct({}),
  discover: discoverEngagementCircles,
  process: writeConversationEngagement,
});
