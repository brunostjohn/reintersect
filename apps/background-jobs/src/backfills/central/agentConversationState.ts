import { Schema } from "effect";
import { discoverWorkspacesMissingConversationState } from "./agentConversationStateDiscovery";
import { processWorkspaceConversationState } from "./agentConversationStateProcessing";
import { defineBackfill } from "./definition";

export const AgentConversationStateBackfill = defineBackfill({
  id: "agent-conversation-state",
  title: "Agent chat turn state",
  description:
    "Copy each agent chat's turn state and counters into its own state row, so the legacy columns on the chat can be dropped.",
  completion: "Every agent chat created by the cutoff has a state row.",
  version: 1,
  maxConcurrency: 4,
  parameters: Schema.Struct({}),
  discover: discoverWorkspacesMissingConversationState,
  process: processWorkspaceConversationState,
});
