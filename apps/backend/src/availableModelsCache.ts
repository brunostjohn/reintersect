import { KeyValueStore } from "@effect/platform";
import { ModelDetails } from "@reintersect/effect/schema";
import { makeRedisKeyValueStoreKey, RedisClientService } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Duration, Effect, Schema } from "effect";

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
