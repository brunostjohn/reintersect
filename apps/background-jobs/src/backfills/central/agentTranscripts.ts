import { Schema } from "effect";
import { discoverAgentTranscripts } from "./agentTranscriptsDiscovery";
import { processAgentTranscript } from "./agentTranscriptsProcessing";
import { defineBackfill } from "./definition";

export const AgentTranscriptsBackfill = defineBackfill({
  id: "agent-transcripts",
  title: "Agent transcripts",
  description:
    "Convert stored agent replies into transcript segments, items and details, then slim each message to its metadata.",
  completion:
    "The reply's transcript rows are persisted and its message is stored at schema version 2.",
  version: 1,
  maxConcurrency: 2,
  parameters: Schema.Struct({}),
  discover: discoverAgentTranscripts,
  process: processAgentTranscript,
});
