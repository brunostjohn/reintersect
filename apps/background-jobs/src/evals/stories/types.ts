import type { FileSystem, HttpClient, Path } from "@effect/platform";
import type { AiObservability } from "@reintersect/effect/services";
import type { Array, Effect, Layer, Option } from "effect";
import type { OpenRouterLive } from "#ai";
import type { StoriesCorpus } from "#evals/stories/corpus/types";
import type { MemorySubscriptionServices } from "#memory/types";
import type { StoryTask } from "#stories/model/routes";

export const STORY_SUITES = ["themes", "write", "longitudinal", "leaks", "interactive"] as const;

export type StorySuite = (typeof STORY_SUITES)[number];

export type StoryModelSuiteName = StorySuite | "snapshot";

export type StoryEvalModelRequirements =
  | FileSystem.FileSystem
  | Path.Path
  | HttpClient.HttpClient
  | Layer.Layer.Success<typeof OpenRouterLive>
  | AiObservability
  | MemorySubscriptionServices;

export interface StoryModelSuite {
  readonly suite: StoryModelSuiteName;
  readonly usage: string;
  readonly command: (
    paths: ReadonlyArray<string>,
  ) => Option.Option<Effect.Effect<unknown, unknown, StoryEvalModelRequirements>>;
}

export type StoryReasoning = "low" | "medium" | "high";

export type StoryEstimateRoute = "subscription" | "openrouter";

export type StoryPlannedCallKind = "run" | "calibration";

export interface PlannedStoryCalls {
  readonly label: string;
  readonly model: string;
  readonly reasoning: StoryReasoning | "none";
  readonly route: StoryEstimateRoute;
  readonly kind: StoryPlannedCallKind;
  readonly calls: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
}

export interface PricedStoryCalls extends PlannedStoryCalls {
  readonly usd: Option.Option<number>;
}

export interface StoryEstimateModels {
  readonly route: StoryEstimateRoute;
  readonly candidates: Array.NonEmptyReadonlyArray<string>;
  readonly task: (task: StoryTask) => string;
  readonly judge: string;
}

export interface SuitePlanContext {
  readonly corpora: Array.NonEmptyReadonlyArray<StoriesCorpus>;
  readonly runs: number;
  readonly models: StoryEstimateModels;
}

export type SuitePlanner = (
  context: SuitePlanContext,
) => Effect.Effect<ReadonlyArray<PlannedStoryCalls>>;

export interface ModelPrice {
  readonly prompt: number;
  readonly completion: number;
}
