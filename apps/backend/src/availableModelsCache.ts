import { KeyValueStore } from "@effect/platform";
import { ModelProvider } from "@reintersect/database";
import { ModelDetails } from "@reintersect/effect/schema";
import {
  GenericError,
  makeRedisKeyValueStoreKey,
  RedisClientService,
  UserModelCredentials,
} from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Duration, Effect, Schema } from "effect";

const AVAILABLE_MODELS_TTL = Duration.hours(1);

const AvailableModels = Schema.Array(ModelDetails);

const makeAvailableModelsKey = (userId: string) => `models::${userId}`;

export const readAvailableModels = Effect.fn("availableModelsCache.read")(function* (
  userId: string,
) {
  const kv = yield* KeyValueStore.KeyValueStore;

  return yield* kv.forSchema(AvailableModels).get(makeAvailableModelsKey(userId));
});

export const writeAvailableModels = Effect.fn("availableModelsCache.write")(function* (
  userId: string,
  models: readonly ModelDetails[],
) {
  const kv = yield* KeyValueStore.KeyValueStore;
  const redis = yield* RedisClientService;

  const key = makeAvailableModelsKey(userId);

  yield* kv.forSchema(AvailableModels).set(key, models);
  yield* redis.expire(makeRedisKeyValueStoreKey(key), AVAILABLE_MODELS_TTL);
});

export const invalidateAvailableModels = Effect.fn("availableModelsCache.invalidate")(
  function* (userId: string) {
    const kv = yield* KeyValueStore.KeyValueStore;

    yield* kv.remove(makeAvailableModelsKey(userId));
  },
  logAndIgnoreFailure({ label: "availableModelsCache.invalidate" }),
);

const NO_MODELS: readonly ModelDetails[] = [];

const providerModels = Effect.fn("model.providerModels")(
  (userId: string, provider: ModelProvider) =>
    UserModelCredentials.listUserModels({
      provider,
      owner: UserModelCredentials.CredentialOwner.User({ userId }),
    }).pipe(
      Effect.map(({ models }) => models),
      Effect.catchTag("ModelCredentialsMissingError", () => Effect.succeed(NO_MODELS)),
      Effect.tapError((error) =>
        Effect.logWarning("Failed to list provider models", { provider, error }),
      ),
      Effect.mapError(() => new GenericError({ message: "Failed to load provider models" })),
    ),
);

export const listAndCacheModels = Effect.fn("model.listAndCacheModels")(function* (userId: string) {
  const models: ModelDetails[] = yield* Effect.all([
    providerModels(userId, ModelProvider.AnthropicClaudeCode),
    providerModels(userId, ModelProvider.OpenAICodex),
  ]).pipe(Effect.andThen(Array.flatten));

  yield* writeAvailableModels(userId, models).pipe(
    Effect.tapError((error) => Effect.logError("Failed to set cached models", error)),
    Effect.mapError(() => new GenericError({ message: "Failed to set cached models" })),
  );

  return models;
});

export const refreshAvailableModels = Effect.fn("availableModelsCache.refresh")(
  function* (userId: string) {
    yield* invalidateAvailableModels(userId);
    yield* listAndCacheModels(userId);
  },
  logAndIgnoreFailure({ label: "availableModelsCache.refresh" }),
);
