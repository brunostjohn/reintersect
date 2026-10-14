import type { ModelProvider } from "@reintersect/database";
import type { AiPromptRef } from "@reintersect/effect/services";
import type { ToolSet } from "ai";
import type { Effect, Option } from "effect";
import type { MemorySubscriptionRoute } from "#memory/subscriptionExtraction";
import type { CircleAgentRequestImage } from "./contextTypes";
import type { CircleAgentChoice } from "./outcomeTools";
import { ModelProviderSchema } from "@reintersect/effect/schema";
import { Schema } from "effect";

export const CircleAgentModelUnavailableReason = Schema.Literal("none", "stale");

export type CircleAgentModelUnavailableReason = typeof CircleAgentModelUnavailableReason.Type;

export class CircleAgentModelUnavailableError extends Schema.TaggedError<CircleAgentModelUnavailableError>()(
  "CircleAgentModelUnavailableError",
  { reason: CircleAgentModelUnavailableReason },
) {}

export const CircleAgentModelFailedReason = Schema.Literal("model_failed", "model_timeout");

export type CircleAgentModelFailedReason = typeof CircleAgentModelFailedReason.Type;

export class CircleAgentModelFailedError extends Schema.TaggedError<CircleAgentModelFailedError>()(
  "CircleAgentModelFailedError",
  {
    reason: CircleAgentModelFailedReason,
    provider: ModelProviderSchema,
    steps: Schema.Number,
    toolCalls: Schema.Number,
  },
) {}

export type CircleAgentModelRoute = MemorySubscriptionRoute;

export interface CircleAgentLoopLabel {
  readonly spanName: string;
  readonly feature: string;
  readonly prompt: AiPromptRef;
}

export interface RunCircleAgentLoopOptions {
  readonly route: CircleAgentModelRoute;
  readonly instructions: string;
  readonly message: string;
  readonly images: ReadonlyArray<CircleAgentRequestImage>;
  readonly tools: ToolSet;
  readonly stopToolNames: ReadonlyArray<string>;
  readonly label?: CircleAgentLoopLabel;
}

export interface RunCircleAgentOutcomeLoopOptions extends RunCircleAgentLoopOptions {
  readonly choice: Effect.Effect<Option.Option<CircleAgentChoice>>;
}

export interface CircleAgentLoopResult {
  readonly steps: number;
  readonly toolCalls: number;
  readonly exhausted: boolean;
  readonly modelProvider: ModelProvider;
}
