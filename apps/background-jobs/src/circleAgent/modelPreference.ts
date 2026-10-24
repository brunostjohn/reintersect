import type { ModelProvider } from "@reintersect/database";
import type { ModelDetails, ReasoningEffort } from "@reintersect/effect/schema";
import { UserModelCredentials } from "@reintersect/effect/services";
import { Array, Option, pipe } from "effect";
import { listedAs } from "#memory/subscriptionModel";

export const CIRCLE_AGENT_MODEL_PREFERENCE = {
  AnthropicClaudeCode: ["claude-opus-5-5"],
  OpenAICodex: ["gpt-6.1-sol"],
} as const satisfies Record<ModelProvider, Array.NonEmptyReadonlyArray<string>>;

export const CIRCLE_AGENT_REASONING_EFFORT = "medium" satisfies ReasoningEffort;

export const circleAgentReasoningEffort = (model: ModelDetails, stored: ReasoningEffort | null) =>
  Array.findFirst(
    [stored, CIRCLE_AGENT_REASONING_EFFORT],
    (effort): effort is ReasoningEffort =>
      effort !== null && Array.contains(model.reasoningEfforts ?? [], effort),
  ).pipe(Option.getOrElse(() => model.defaultReasoningEffort));

export interface PickCircleAgentModelOptions {
  readonly provider: ModelProvider;
  readonly models: ReadonlyArray<ModelDetails>;
  readonly configured: Option.Option<string>;
}

export const pickCircleAgentModel = ({
  provider,
  models,
  configured,
}: PickCircleAgentModelOptions) => {
  const cheap = UserModelCredentials.resolveCheapModel(provider, models);

  return pipe(
    Option.flatMap(configured, (modelId) =>
      Array.findFirst(models, (model) => model.id === modelId),
    ),
    Option.orElse(() =>
      Array.findFirst(CIRCLE_AGENT_MODEL_PREFERENCE[provider], (modelId) =>
        Array.findFirst(models, listedAs(modelId)),
      ),
    ),
    Option.orElse(() =>
      Array.findFirst(models, (model) => !Option.exists(cheap, ({ id }) => id === model.id)),
    ),
  );
};
