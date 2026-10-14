import { Effect, Schema } from "effect";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { MemoryFollowupsBestEffort } from "#memory/followups";
import { defineBackfill } from "./definition";
import { discoverUnfiledChatMemory } from "./unfiledChatMemoryDiscovery";
import { processUnfiledChatMemory } from "./unfiledChatMemoryProcessing";

export const UnfiledChatMemoryParametersSchema = Schema.Struct({
  overrideFeatureGates: Schema.optionalWith(Schema.Boolean, { default: () => false }).annotations({
    default: false,
    description:
      "Enable memory feature gates for this run without changing workspace flags. Privacy and forgetting rules still apply.",
  }),
});

export type UnfiledChatMemoryParameters = typeof UnfiledChatMemoryParametersSchema.Type;

export const UnfiledChatMemoryBackfill = defineBackfill({
  id: "circle-chat-unfiled-memory",
  title: "Unfiled chat memory",
  description:
    "Extract circle memory from the unfiled chat history of every chat circle, oldest first, one window at a time.",
  completion:
    "Every unfiled message in the circle, up to the run cutoff or to where live small talk memory had already reached, has been through memory extraction.",
  version: 1,
  maxConcurrency: 1,
  parameters: UnfiledChatMemoryParametersSchema,
  discover: (options) =>
    discoverUnfiledChatMemory(options).pipe(
      Effect.locally(MemoryFeatureGateOverride, options.parameters.overrideFeatureGates),
    ),
  process: (options) =>
    processUnfiledChatMemory(options).pipe(
      Effect.locally(MemoryFollowupsBestEffort, true),
      Effect.locally(MemoryFeatureGateOverride, options.parameters.overrideFeatureGates),
    ),
});
