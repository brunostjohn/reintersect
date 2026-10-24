import type { ModelDetails } from "@reintersect/effect/schema";
import { ModelProvider } from "@reintersect/database";
import { UserModelCredentials } from "@reintersect/effect/services";
import { Array, Effect, Option, pipe } from "effect";

export const MEMORY_SUBSCRIPTION_PROVIDER_ORDER = [
  ModelProvider.AnthropicClaudeCode,
  ModelProvider.OpenAICodex,
] as const satisfies ReadonlyArray<ModelProvider>;

const MEMORY_SUBSCRIPTION_MODEL_PREFERENCE = {
  AnthropicClaudeCode: ["claude-sonnet-5"],
  OpenAICodex: ["gpt-5.6-luna"],
} as const satisfies Record<ModelProvider, ReadonlyArray<string>>;

const DATED_SNAPSHOT_PREFIX = "-20";

export const listedAs = (modelId: string) => (model: ModelDetails) =>
  model.id === modelId || model.id.startsWith(`${modelId}${DATED_SNAPSHOT_PREFIX}`);

const selectableModel = (models: ReadonlyArray<ModelDetails>, modelId: string) =>
  UserModelCredentials.isFixtureModelId(modelId)
    ? Option.none<ModelDetails>()
    : Array.findFirst(models, listedAs(modelId));

export const preferredReasoningEffort = (model: ModelDetails) =>
  model.reasoningEfforts?.includes("low") ? "low" : model.defaultReasoningEffort;

export interface ResolveMemorySubscriptionModelOptions {
  readonly provider: ModelProvider;
  readonly models: ReadonlyArray<ModelDetails>;
  readonly turnModelId: string | undefined;
}

export const resolveMemorySubscriptionModel = Effect.fn("memory.subscriptionModel.resolve")(
  function* ({ provider, models, turnModelId }: ResolveMemorySubscriptionModelOptions) {
    const cheapest = UserModelCredentials.resolveCheapModel(provider, models).pipe(
      Option.map((model) => model.id),
    );
    const candidates = [
      ...MEMORY_SUBSCRIPTION_MODEL_PREFERENCE[provider],
      ...Option.toArray(cheapest),
      ...Option.toArray(Option.fromNullable(turnModelId)),
    ];

    return pipe(
      candidates,
      Array.filterMap((modelId) => selectableModel(models, modelId)),
      Array.head,
      Option.map((model) => ({ model, reasoningEffort: preferredReasoningEffort(model) })),
    );
  },
);
