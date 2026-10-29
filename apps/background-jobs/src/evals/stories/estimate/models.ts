import type { StoryRouteChoice, StoryRouteProvider } from "#evals/stories/routes/types";
import type { StoryEstimateModels, StoryEstimateRoute, StorySuite } from "#evals/stories/types";
import { honoursRequiredToolChoice } from "@reintersect/effect/ai";
import { Array, Option } from "effect";
import {
  STORY_JUDGE_MODEL,
  STORY_OPENROUTER_BAKE_OFF_MODELS,
  STORY_SUBSCRIPTION_BAKE_OFF,
} from "#evals/stories/models";
import { DEFAULT_STORY_ROUTES } from "#stories/model/routes";

export const FORCED_TOOL_SUITES: ReadonlyArray<StorySuite> = ["write", "longitudinal"];

const SUBSCRIPTION_DEFAULT_LABEL = "the subscription default";

const SUBSCRIPTION_JUDGE_LABEL = "the subscription judge";

export const estimateRouteOf = (choice: StoryRouteChoice): StoryEstimateRoute =>
  choice._tag === "OpenRouter" ? "openrouter" : "subscription";

const subscriptionCandidates = (suite: StorySuite, provider: Option.Option<StoryRouteProvider>) => {
  const writerSuite = Array.contains(FORCED_TOOL_SUITES, suite);
  const eligible = Array.filter(STORY_SUBSCRIPTION_BAKE_OFF, (candidate) =>
    writerSuite
      ? honoursRequiredToolChoice({ modelProvider: candidate.provider, modelId: candidate.model })
      : Option.getOrElse(
          Option.map(provider, (only) => only === candidate.provider),
          () => true,
        ),
  );

  return Array.match(
    Array.map(eligible, ({ model }) => model),
    {
      onEmpty: () => Array.map(STORY_SUBSCRIPTION_BAKE_OFF, ({ model }) => model),
      onNonEmpty: (models) => models,
    },
  );
};

export interface StaticEstimateModelsOptions {
  readonly suite: StorySuite;
  readonly provider: Option.Option<StoryRouteProvider>;
}

export const staticEstimateModels = ({
  suite,
  provider,
}: StaticEstimateModelsOptions): StoryEstimateModels =>
  Option.contains(provider, "OpenRouter")
    ? {
        route: "openrouter",
        candidates: STORY_OPENROUTER_BAKE_OFF_MODELS,
        task: (task) => DEFAULT_STORY_ROUTES[task].primary.model,
        judge: STORY_JUDGE_MODEL,
      }
    : {
        route: "subscription",
        candidates: subscriptionCandidates(suite, provider),
        task: () => SUBSCRIPTION_DEFAULT_LABEL,
        judge: SUBSCRIPTION_JUDGE_LABEL,
      };
