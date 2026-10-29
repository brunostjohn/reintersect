import type { ModelProvider } from "@reintersect/database";
import type { ModelDetails } from "@reintersect/effect/schema";
import type { Array, Either, HashMap, Option } from "effect";
import type { StoryModelRoute, StoryTask, StoryTaskRoute } from "#stories/model/routes";
import { Context, Data, Schema } from "effect";

export const STORY_ROUTE_PROVIDERS = ["AnthropicClaudeCode", "OpenAICodex", "OpenRouter"] as const;

export type StoryRouteProvider = (typeof STORY_ROUTE_PROVIDERS)[number];

export type StoryRouteChoice = Data.TaggedEnum<{
  Subscription: { readonly provider: Option.Option<ModelProvider> };
  OpenRouter: { readonly capUsd: number; readonly allowPaid: boolean };
}>;

export const StoryRouteChoice = Data.taggedEnum<StoryRouteChoice>();

export interface StoryStageCandidate {
  readonly model: string;
  readonly tasks: Array.NonEmptyReadonlyArray<StoryTask>;
}

export interface StoryRouteNeeds {
  readonly tasks: ReadonlyArray<StoryTask>;
  readonly judge: boolean;
  readonly candidate: Option.Option<StoryStageCandidate>;
}

export interface StoryEvalRouting {
  readonly tasks: HashMap.HashMap<StoryTask, StoryTaskRoute>;
  readonly judge: Option.Option<StoryModelRoute>;
  readonly notes: ReadonlyArray<string>;
}

export class StoryEvalRoutes extends Context.Tag(
  "@reintersect/background-jobs/evals/stories/StoryEvalRoutes",
)<StoryEvalRoutes, StoryEvalRouting>() {}

export interface StoryLogin {
  readonly provider: ModelProvider;
  readonly models: Either.Either<ReadonlyArray<ModelDetails>, string>;
}

export interface StoryListedLogin {
  readonly provider: ModelProvider;
  readonly models: ReadonlyArray<ModelDetails>;
}

export class StoriesEvalRouteError extends Schema.TaggedError<StoriesEvalRouteError>()(
  "StoriesEvalRouteError",
  { message: Schema.String },
) {}
