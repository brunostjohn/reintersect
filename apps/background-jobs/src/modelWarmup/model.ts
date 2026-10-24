import type { ModelDetails } from "@reintersect/effect/schema";
import type { WarmupAccountRef, WarmupModel } from "./types";
import { ModelProvider } from "@reintersect/database";
import { UserModelCredentials } from "@reintersect/effect/services";
import { Array, Effect, Match, Option } from "effect";
import { preferredReasoningEffort } from "#memory/subscriptionModel";
import { WarmupModelListFailed } from "./types";

const SMALL_CODEX_MODEL_MARKERS = ["mini", "nano"];

const isDefaultCodexCandidate = (model: ModelDetails) =>
  !(
    UserModelCredentials.isFixtureModelId(model.id) ||
    Array.some(SMALL_CODEX_MODEL_MARKERS, (marker) => model.id.includes(marker))
  );

const defaultCodexModel = (models: ReadonlyArray<ModelDetails>) =>
  Array.findFirst(models, isDefaultCodexCandidate);

const pickWarmupModel = (provider: ModelProvider, models: ReadonlyArray<ModelDetails>) =>
  Match.value(provider).pipe(
    Match.when(ModelProvider.AnthropicClaudeCode, () =>
      Option.map(
        UserModelCredentials.resolveCheapModel(provider, models),
        (model): WarmupModel => ({ model, reasoningEffort: undefined }),
      ),
    ),
    Match.when(ModelProvider.OpenAICodex, () =>
      Option.map(
        defaultCodexModel(models),
        (model): WarmupModel => ({ model, reasoningEffort: preferredReasoningEffort(model) }),
      ),
    ),
    Match.exhaustive,
  );

const unlistedModels = (accountId: string, errorTag: string) =>
  Effect.logWarning("Could not list models for a model window warm-up", {
    accountId,
    errorTag,
  }).pipe(Effect.zipRight(Effect.fail(new WarmupModelListFailed())));

export const resolveWarmupModel = Effect.fn("modelWarmup.resolveModel")(function* ({
  id,
  userId,
  provider,
}: WarmupAccountRef) {
  const models = yield* UserModelCredentials.listAccountModels({
    provider,
    accountId: id,
    owner: UserModelCredentials.CredentialOwner.User({ userId }),
  }).pipe(
    Effect.catchTags({
      UserModelCredentialsProviderError: (error) => unlistedModels(id, error._tag),
      UserModelCredentialsAdapterError: (error) => unlistedModels(id, error._tag),
      LocalModelCredentialsStaleError: (error) => unlistedModels(id, error._tag),
      LocalModelCredentialsUnreadableError: (error) => unlistedModels(id, error._tag),
    }),
  );

  return pickWarmupModel(provider, models);
});
