import { Effect, Schema } from "effect";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { MemoryFollowupsBestEffort } from "#memory/followups";
import { defineBackfill } from "./definition";
import { discoverAgentMemory } from "./memoryDiscovery";
import { processAgentMemory } from "./memoryProcessing";

export const AgentMemoryParametersSchema = Schema.Struct({
  includePosts: Schema.optionalWith(Schema.Boolean, { default: () => false }).annotations({
    default: false,
    description:
      "Extract memories from eligible circle conversations as well as decisions and agent conversations.",
  }),
  overrideFeatureGates: Schema.optionalWith(Schema.Boolean, { default: () => false }).annotations({
    default: false,
    description:
      "Enable memory feature gates for this run without changing workspace flags. Privacy and forgetting rules still apply.",
  }),
});

export type AgentMemoryParameters = typeof AgentMemoryParametersSchema.Type;

export const AgentMemoryBackfill = defineBackfill({
  id: "agent-memory",
  title: "Agent memory",
  description:
    "Mirror current decisions and extract outstanding agent conversation memories, with optional circle conversations.",
  completion:
    "Selected source windows through the run cutoff have finished persisting their memories. Search indexes and profiles refresh asynchronously.",
  version: 1,
  maxConcurrency: 2,
  parameters: AgentMemoryParametersSchema,
  discover: (options) =>
    discoverAgentMemory(options).pipe(
      Effect.locally(MemoryFeatureGateOverride, options.parameters.overrideFeatureGates),
    ),
  process: (options) =>
    processAgentMemory(options).pipe(
      Effect.locally(MemoryFollowupsBestEffort, true),
      Effect.locally(MemoryFeatureGateOverride, options.parameters.overrideFeatureGates),
    ),
});
