import { Schema } from "effect";
import { defineBackfill } from "./definition";
import { discoverSubagentConversations } from "./subagentConversationsDiscovery";
import { processSubagentConversation } from "./subagentConversationsProcessing";

export const SubagentConversationsBackfill = defineBackfill({
  id: "subagent-conversations",
  title: "Subagent conversations",
  description:
    "Move each settled subagent's stored part chunks into a child agent conversation written as transcript segments, items and details.",
  completion:
    "The subagent task points at a child conversation whose sealed reply holds its whole transcript.",
  version: 1,
  maxConcurrency: 2,
  parameters: Schema.Struct({}),
  discover: discoverSubagentConversations,
  process: processSubagentConversation,
});
