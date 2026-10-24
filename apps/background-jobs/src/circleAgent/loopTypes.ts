import type { ModelProvider } from "@reintersect/database";
import type {
  ModelAccountOwnerKind,
  ModelDetails,
  ReasoningEffort,
} from "@reintersect/effect/schema";
import type {
  AiPromptRef,
  CircleAgentPoolFallbackReason,
  CredentialOwner,
} from "@reintersect/effect/services";
import type { ToolSet } from "ai";
import type { Context, Effect, Option } from "effect";
import type { MemorySubscriptionServices } from "#memory/types";
import type { CircleAgentRequestImage } from "./contextTypes";
import type { CircleAgentChoice } from "./outcomeTools";
import { ModelProviderSchema } from "@reintersect/effect/schema";
import { Schema } from "effect";

export const CircleAgentModelUnavailableReason = Schema.Literal(
  "none",
  "stale",
  "pool_unavailable",
);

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

export const CircleAgentPoolAccountFailureReason = Schema.Literal(
  "usage_limit",
  "credentials_rejected",
  "billing",
);

export type CircleAgentPoolAccountFailureReason = typeof CircleAgentPoolAccountFailureReason.Type;

export class CircleAgentPoolAccountFailedError extends Schema.TaggedError<CircleAgentPoolAccountFailedError>()(
  "CircleAgentPoolAccountFailedError",
  {
    reason: CircleAgentPoolAccountFailureReason,
    provider: ModelProviderSchema,
    accountId: Schema.String,
    steps: Schema.Number,
  },
) {}

export type CircleAgentModelSource = "member" | "workspace" | "default";

export type CircleAgentPoolGapReason = Exclude<CircleAgentPoolFallbackReason, "pool_failed">;

export interface CircleAgentModelRoute {
  readonly kind: "subscription";
  readonly model: ModelDetails;
  readonly modelProvider: ModelProvider;
  readonly reasoningEffort: ReasoningEffort | undefined;
  readonly services: Context.Context<MemorySubscriptionServices>;
  readonly owner: CredentialOwner;
  readonly accountId: Option.Option<string>;
  readonly modelOwner: ModelAccountOwnerKind;
  readonly source: CircleAgentModelSource;
}

export interface CircleAgentModelResolution {
  readonly primary: CircleAgentModelRoute;
  readonly fallback: Option.Option<CircleAgentModelRoute>;
  readonly poolFallbackReason: Option.Option<CircleAgentPoolGapReason>;
}

export interface CircleAgentModelSetting {
  readonly provider: ModelProvider;
  readonly modelId: string;
  readonly reasoningEffort: ReasoningEffort | null;
}

export interface CircleAgentModelSettings {
  readonly providers: ReadonlyArray<ModelProvider>;
  readonly memberModel: Option.Option<CircleAgentModelSetting>;
  readonly workspaceModels: ReadonlyArray<CircleAgentModelSetting>;
}

export interface CircleAgentModelRequester {
  readonly memberId: string;
  readonly userId: string;
}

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

export interface CircleAgentLoopProgress {
  readonly steps: number;
  readonly toolCalls: number;
  readonly stepToolCalls: number;
  readonly stopCalled: boolean;
  readonly nudged: boolean;
}
