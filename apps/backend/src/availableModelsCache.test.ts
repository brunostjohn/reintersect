import type { ModelDetails } from "@reintersect/effect/schema";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { RedisError, RedisGenericCause } from "@reintersect/effect/errors";
import { RedisClientService, UserModelCredentials } from "@reintersect/effect/services";
import { makeUserModelCredentialsTestLayer } from "@reintersect/effect/test";
import { Effect, Exit, Layer, Option } from "effect";
import { readAvailableModels, refreshAvailableModels } from "./availableModelsCache";

const CODEX_MODEL: ModelDetails = {
  provider: "OpenAICodex",
  id: "gpt-6-sol",
  displayName: "GPT-6-Sol",
};

const providers = Layer.effect(
  UserModelCredentials.UserModelCredentialsProvider,
  Effect.gen(function* () {
    const credentials = yield* UserModelCredentials.UserModelCredentialsProvider;

    return {
      ...credentials,
      listModels: (provider: ModelDetails["provider"]) =>
        Effect.succeed(provider === "OpenAICodex" ? [CODEX_MODEL] : []),
    };
  }),
).pipe(Layer.provide(makeUserModelCredentialsTestLayer()));

const redis = Layer.succeed(RedisClientService, {
  expire: () => Effect.succeed(true),
} as never);

const memory = Layer.merge(KeyValueStore.layerMemory, redis);

const seedStaleModels = Effect.gen(function* () {
  const kv = yield* KeyValueStore.KeyValueStore;

  yield* kv.set("models::user", JSON.stringify([{ ...CODEX_MODEL, id: "old-model" }]));
});

describe("available model refresh", () => {
  it.effect("replaces stale models with live provider models before returning", () =>
    Effect.gen(function* () {
      yield* seedStaleModels;
      yield* refreshAvailableModels("user");

      expect(yield* readAvailableModels("user")).toEqual(Option.some([CODEX_MODEL]));
    }).pipe(Effect.provide(Layer.merge(memory, providers))),
  );

  it.effect("removes the disconnected provider's cached models", () =>
    Effect.gen(function* () {
      yield* seedStaleModels;
      yield* refreshAvailableModels("user");

      expect(yield* readAvailableModels("user")).toEqual(Option.some([]));
    }).pipe(
      Effect.provide(
        Layer.merge(memory, makeUserModelCredentialsTestLayer({ hasCredentials: false })),
      ),
    ),
  );

  it.effect("does not fail a committed connection when cache warming fails", () =>
    refreshAvailableModels("user").pipe(
      Effect.exit,
      Effect.tap((exit) => Effect.sync(() => expect(exit).toEqual(Exit.succeed(undefined)))),
      Effect.provide(
        Layer.mergeAll(
          KeyValueStore.layerMemory,
          providers,
          Layer.succeed(RedisClientService, {
            expire: () =>
              Effect.fail(
                new RedisError({ cause: new RedisGenericCause({ message: "Unavailable" }) }),
              ),
          } as never),
        ),
      ),
    ),
  );
});
