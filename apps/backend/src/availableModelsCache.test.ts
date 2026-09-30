import type { ModelDetails } from "@reintersect/effect/schema";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider } from "@reintersect/database";
import { RedisError, RedisGenericCause } from "@reintersect/effect/errors";
import { RedisClientService, UserModelCredentials } from "@reintersect/effect/services";
import { makeUserModelCredentialsTestLayer } from "@reintersect/effect/test";
import { Array, Effect, Exit, Layer, Option } from "effect";
import {
  listAndCacheModels,
  readAvailableModels,
  refreshAvailableModels,
} from "./availableModelsCache";

const CODEX_MODEL: ModelDetails = {
  provider: "OpenAICodex",
  id: "gpt-6-sol",
  displayName: "GPT-6-Sol",
};

const CODEX_MINI_MODEL: ModelDetails = {
  provider: "OpenAICodex",
  id: "gpt-6-sol-mini",
  displayName: "GPT-6-Sol Mini",
};

const CODEX_PRO_MODEL: ModelDetails = {
  provider: "OpenAICodex",
  id: "gpt-6-sol-pro",
  displayName: "GPT-6-Sol Pro",
};

const CLAUDE_MODEL: ModelDetails = {
  provider: "AnthropicClaudeCode",
  id: "claude-opus-5",
  displayName: "Claude Opus 5",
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

const linkedAccount = (id: string, provider: ModelProvider) => ({
  id,
  provider,
  createdAt: new Date(0),
  refreshFailedAt: Option.none(),
  limitedUntil: Option.none(),
  session: Option.none(),
  weekly: Option.none(),
  usingExtraUsage: false,
  usageObservedAt: Option.none(),
});

interface LinkedAccountsOptions {
  readonly accounts: ReadonlyArray<ReturnType<typeof linkedAccount>>;
  readonly listings: Readonly<Record<string, ReadonlyArray<ModelDetails>>>;
}

const linkedAccounts = ({ accounts, listings }: LinkedAccountsOptions) =>
  Layer.succeed(UserModelCredentials.UserModelCredentialsProvider, {
    listAccounts: ({ credentialsType }: { readonly credentialsType: ModelProvider }) =>
      Effect.succeed(Array.filter(accounts, (account) => account.provider === credentialsType)),
    getCredentials: ({ accountId }: { readonly accountId: string }) =>
      Effect.succeed(Option.some({ id: accountId })),
    listModels: (_provider: ModelProvider, credentials: { readonly id: string }) =>
      Effect.succeed(listings[credentials.id] ?? []),
    recordUsage: () => Effect.void,
    markLimited: () => Effect.void,
    markRevoked: () => Effect.void,
    fetchAccountUsage: () => Effect.succeed(Option.none()),
    refreshAccountIdentity: () => Effect.succeed(false),
  } as never);

const redis = Layer.succeed(RedisClientService, {
  get: () => Effect.succeed(null),
  set: () => Effect.succeed(true),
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

  it.effect("offers each model once across every account linked to a provider", () =>
    Effect.gen(function* () {
      const models = yield* listAndCacheModels("user");

      expect(models).toEqual([CODEX_MODEL, CODEX_MINI_MODEL, CODEX_PRO_MODEL]);
      expect(yield* readAvailableModels("user")).toEqual(Option.some(models));
    }).pipe(
      Effect.provide(
        Layer.merge(
          memory,
          linkedAccounts({
            accounts: [
              linkedAccount("mca_first", ModelProvider.OpenAICodex),
              linkedAccount("mca_second", ModelProvider.OpenAICodex),
            ],
            listings: {
              mca_first: [CODEX_MODEL, CODEX_MINI_MODEL],
              mca_second: [CODEX_MODEL, CODEX_PRO_MODEL],
            },
          }),
        ),
      ),
    ),
  );

  it.effect("offers nothing for a provider without a linked account", () =>
    Effect.gen(function* () {
      expect(yield* listAndCacheModels("user")).toEqual([CLAUDE_MODEL]);
    }).pipe(
      Effect.provide(
        Layer.merge(
          memory,
          linkedAccounts({
            accounts: [linkedAccount("mca_claude", ModelProvider.AnthropicClaudeCode)],
            listings: { mca_claude: [CLAUDE_MODEL] },
          }),
        ),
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
            get: () => Effect.succeed(null),
            set: () => Effect.succeed(true),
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
