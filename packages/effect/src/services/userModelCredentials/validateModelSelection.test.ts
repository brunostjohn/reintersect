import type { ModelDetails } from "#schema/index";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider } from "@reintersect/database";
import { ConfigProvider, Effect, Layer, Option } from "effect";
import { RedisError, RedisGenericCause } from "#errors/index";
import { RedisClientService } from "#services/redis";
import { UserModelCredentialsProvider } from "#services/userModelCredentials/context";
import { validateModelSelection } from "#services/userModelCredentials/validateModelSelection";
import { CredentialOwner, type ModelAccount } from "#types/modelAuth";

const MEMBER = CredentialOwner.User({ userId: "usr_1" });

const ACCOUNT_ID = "mca_01JQZX9K2M4N6P8R";

const STUB_ACCOUNT = {
  id: ACCOUNT_ID,
  provider: ModelProvider.OpenAICodex,
  createdAt: new Date(0),
  refreshFailedAt: Option.none(),
  limitedUntil: Option.none(),
  session: Option.none(),
  weekly: Option.none(),
  usingExtraUsage: false,
  usageObservedAt: Option.none(),
  kind: Option.none(),
  scoped: [],
} satisfies ModelAccount;

const listStubAccount = () => Effect.succeed([STUB_ACCOUNT]);

const modelListKey = (provider: ModelProvider) =>
  `reintersect::{models}::${provider}::${ACCOUNT_ID}`;

const CODEX_CACHE_KEY = modelListKey(ModelProvider.OpenAICodex);

const REDIS_DOWN = new RedisError({
  cause: new RedisGenericCause({ message: "Redis unavailable" }),
});

const redisStub = (store: Map<string, string>) =>
  Layer.succeed(RedisClientService, {
    get: (key: string) => Effect.succeed(store.get(key) ?? null),
    set: (key: string, value: object) =>
      Effect.sync(() => {
        store.set(key, JSON.stringify(value));
        return true;
      }),
  } as never);

const UnavailableRedisStub = Layer.succeed(RedisClientService, {
  get: () => Effect.fail(REDIS_DOWN),
  set: () => Effect.fail(REDIS_DOWN),
} as never);

const CODEX_MODEL: ModelDetails = {
  provider: "OpenAICodex",
  id: "gpt-5.6-sol",
  displayName: "GPT-5.6-Sol",
  reasoningEfforts: ["low", "medium", "high", "xhigh", "max"],
};

const CLAUDE_MODEL: ModelDetails = {
  provider: "AnthropicClaudeCode",
  id: "claude-opus-5",
  displayName: "Claude Opus 5",
  reasoningEfforts: ["low", "medium", "high", "xhigh", "max"],
};

const CLAUDE_HAIKU: ModelDetails = {
  provider: "AnthropicClaudeCode",
  id: "claude-haiku-4-5",
  displayName: "Claude Haiku 4.5",
  contextWindow: 200_000,
  createdAt: "2025-10-01T00:00:00Z",
  reasoningEfforts: ["low", "medium", "high"],
};

const CLAUDE_WITH_WINDOW: ModelDetails = {
  ...CLAUDE_MODEL,
  contextWindow: 500_000,
};

const CODEX_WITH_DEFAULT: ModelDetails = {
  ...CODEX_MODEL,
  id: "gpt-5.6-sol-default",
  defaultReasoningEffort: "high",
};

const CODEX_WITHOUT_LOW: ModelDetails = {
  ...CODEX_MODEL,
  id: "gpt-5.6-sol-medium-up",
  reasoningEfforts: ["medium", "high", "xhigh"],
};

const CODEX_WITHOUT_EFFORTS: ModelDetails = {
  provider: "OpenAICodex",
  id: "gpt-5.6-sol-plain",
  displayName: "GPT-5.6-Sol Plain",
};

const DefaultingProviderStub = Layer.succeed(UserModelCredentialsProvider, {
  getCredentials: () => Effect.succeed(Option.some({ accessToken: "access-1", id: ACCOUNT_ID })),
  listAccounts: listStubAccount,
  listModels: () =>
    Effect.succeed([CODEX_MODEL, CODEX_WITH_DEFAULT, CODEX_WITHOUT_LOW, CODEX_WITHOUT_EFFORTS]),
} as unknown as typeof UserModelCredentialsProvider.Service).pipe(
  Layer.merge(redisStub(new Map())),
);

const effortFor = (modelId: string) =>
  validateModelSelection({ modelProvider: ModelProvider.OpenAICodex, owner: MEMBER, modelId });

const SiblingedProviderStub = Layer.succeed(UserModelCredentialsProvider, {
  getCredentials: () => Effect.succeed(Option.some({ accessToken: "access-1", id: ACCOUNT_ID })),
  listAccounts: listStubAccount,
  listModels: () => Effect.succeed([CLAUDE_WITH_WINDOW, CLAUDE_HAIKU]),
} as unknown as typeof UserModelCredentialsProvider.Service).pipe(
  Layer.merge(redisStub(new Map())),
);

const ProviderStub = Layer.succeed(UserModelCredentialsProvider, {
  getCredentials: () => Effect.succeed(Option.some({ accessToken: "access-1", id: ACCOUNT_ID })),
  listAccounts: listStubAccount,
  listModels: (provider: ModelProvider) =>
    Effect.succeed(provider === ModelProvider.OpenAICodex ? [CODEX_MODEL] : [CLAUDE_MODEL]),
} as unknown as typeof UserModelCredentialsProvider.Service).pipe(
  Layer.merge(redisStub(new Map())),
);

const CredentiallessStub = Layer.succeed(UserModelCredentialsProvider, {
  getCredentials: () => Effect.succeed(Option.none()),
  listAccounts: () => Effect.succeed([]),
  listModels: () => Effect.succeed([]),
} as unknown as typeof UserModelCredentialsProvider.Service).pipe(
  Layer.merge(redisStub(new Map())),
);

const countingProviderStub = (calls: string[], models: readonly ModelDetails[]) =>
  Layer.succeed(UserModelCredentialsProvider, {
    getCredentials: () => Effect.succeed(Option.some({ accessToken: "access-1", id: ACCOUNT_ID })),
    listAccounts: listStubAccount,
    listModels: (provider: ModelProvider) =>
      Effect.sync(() => {
        calls.push(provider);
        return models;
      }),
  } as unknown as typeof UserModelCredentialsProvider.Service);

const validateCodex = validateModelSelection({
  modelProvider: ModelProvider.OpenAICodex,
  owner: MEMBER,
  modelId: CODEX_MODEL.id,
  reasoningEffort: "high",
});

const withFixtureConfig = (entries: Record<string, string>) =>
  Effect.withConfigProvider(ConfigProvider.fromMap(new Map(Object.entries(entries))));

describe("validateModelSelection", () => {
  it.effect("hands Codex the max effort it advertises", () =>
    Effect.gen(function* () {
      const { reasoningEffortToUse } = yield* validateModelSelection({
        modelProvider: ModelProvider.OpenAICodex,
        owner: MEMBER,
        modelId: CODEX_MODEL.id,
        reasoningEffort: "max",
      });

      expect(reasoningEffortToUse).toBe("max");
    }).pipe(Effect.provide(ProviderStub)),
  );

  it.effect("preserves the max effort advertised by Claude Code", () =>
    Effect.gen(function* () {
      const { reasoningEffortToUse } = yield* validateModelSelection({
        modelProvider: ModelProvider.AnthropicClaudeCode,
        owner: MEMBER,
        modelId: CLAUDE_MODEL.id,
        reasoningEffort: "max",
      });

      expect(reasoningEffortToUse).toBe("max");
    }).pipe(Effect.provide(ProviderStub)),
  );

  it.effect("passes lower efforts through untouched", () =>
    Effect.gen(function* () {
      const { reasoningEffortToUse } = yield* validateModelSelection({
        modelProvider: ModelProvider.OpenAICodex,
        owner: MEMBER,
        modelId: CODEX_MODEL.id,
        reasoningEffort: "high",
      });

      expect(reasoningEffortToUse).toBe("high");
    }).pipe(Effect.provide(ProviderStub)),
  );

  it.effect("runs a turn that carries no effort at the level the model expects", () =>
    Effect.gen(function* () {
      const listed = yield* effortFor(CODEX_MODEL.id);
      const declared = yield* effortFor(CODEX_WITH_DEFAULT.id);
      const withoutLow = yield* effortFor(CODEX_WITHOUT_LOW.id);
      const withoutEfforts = yield* effortFor(CODEX_WITHOUT_EFFORTS.id);

      expect(listed.reasoningEffortToUse).toBe("low");
      expect(declared.reasoningEffortToUse).toBe("high");
      expect(withoutLow.reasoningEffortToUse).toBe("medium");
      expect(withoutEfforts.reasoningEffortToUse).toBeUndefined();
    }).pipe(Effect.provide(DefaultingProviderStub)),
  );

  it.effect("defaults a Claude turn that carries no effort", () =>
    Effect.gen(function* () {
      const { reasoningEffortToUse } = yield* validateModelSelection({
        modelProvider: ModelProvider.AnthropicClaudeCode,
        owner: MEMBER,
        modelId: CLAUDE_MODEL.id,
      });

      expect(reasoningEffortToUse).toBe("low");
    }).pipe(Effect.provide(ProviderStub)),
  );

  it.effect("rejects an effort the model does not advertise", () =>
    Effect.gen(function* () {
      const error = yield* validateModelSelection({
        modelProvider: ModelProvider.OpenAICodex,
        owner: MEMBER,
        modelId: CODEX_MODEL.id,
        reasoningEffort: "ultra" as never,
      }).pipe(Effect.flip);

      if (error._tag !== "ReasoningEffortUnsupportedError") {
        return expect.unreachable(`expected a rejection, got ${error._tag}`);
      }

      expect(error.modelId).toBe(CODEX_MODEL.id);
      expect(error.supported).toStrictEqual(CODEX_MODEL.reasoningEfforts);
    }).pipe(Effect.provide(ProviderStub)),
  );

  it.effect("returns the selected model's context window and its cheap sibling", () =>
    Effect.gen(function* () {
      const { contextWindow, cheapModel } = yield* validateModelSelection({
        modelProvider: ModelProvider.AnthropicClaudeCode,
        owner: MEMBER,
        modelId: CLAUDE_MODEL.id,
        reasoningEffort: "high",
      });

      expect(contextWindow).toBe(500_000);
      expect(cheapModel.id).toBe(CLAUDE_HAIKU.id);
    }).pipe(Effect.provide(SiblingedProviderStub)),
  );

  it.effect("falls back to the selected model when no cheaper sibling exists", () =>
    Effect.gen(function* () {
      const { contextWindow, cheapModel } = yield* validateModelSelection({
        modelProvider: ModelProvider.OpenAICodex,
        owner: MEMBER,
        modelId: CODEX_MODEL.id,
        reasoningEffort: "high",
      });

      expect(contextWindow).toBeUndefined();
      expect(cheapModel.id).toBe(CODEX_MODEL.id);
    }).pipe(Effect.provide(ProviderStub)),
  );

  it.effect("passes fixture models without credentials when the flag is on locally", () =>
    Effect.gen(function* () {
      const { reasoningEffortToUse } = yield* validateModelSelection({
        modelProvider: ModelProvider.AnthropicClaudeCode,
        owner: MEMBER,
        modelId: "fixture:echo",
        reasoningEffort: "medium",
      });

      expect(reasoningEffortToUse).toBe("medium");
    }).pipe(
      withFixtureConfig({ AGENT_FIXTURE_MODELS: "1", APP_STAGE: "local-dev" }),
      Effect.provide(CredentiallessStub),
    ),
  );

  it.effect("rejects unknown fixture ids even with the flag on", () =>
    Effect.gen(function* () {
      const error = yield* validateModelSelection({
        modelProvider: ModelProvider.AnthropicClaudeCode,
        owner: MEMBER,
        modelId: "fixture:not-a-model",
      }).pipe(Effect.flip);

      expect(error._tag).toBe("ModelNotAvailableError");
    }).pipe(
      withFixtureConfig({ AGENT_FIXTURE_MODELS: "1", APP_STAGE: "local-dev" }),
      Effect.provide(CredentiallessStub),
    ),
  );

  it.effect("fails closed when the flag is off", () =>
    Effect.gen(function* () {
      const error = yield* validateModelSelection({
        modelProvider: ModelProvider.AnthropicClaudeCode,
        owner: MEMBER,
        modelId: "fixture:echo",
      }).pipe(Effect.flip);

      expect(error._tag).toBe("ModelCredentialsMissingError");
    }).pipe(withFixtureConfig({ APP_STAGE: "local-dev" }), Effect.provide(CredentiallessStub)),
  );

  it.effect("fails closed outside local development even with the flag on", () =>
    Effect.gen(function* () {
      const error = yield* validateModelSelection({
        modelProvider: ModelProvider.AnthropicClaudeCode,
        owner: MEMBER,
        modelId: "fixture:echo",
      }).pipe(Effect.flip);

      expect(error._tag).toBe("ModelCredentialsMissingError");
    }).pipe(
      withFixtureConfig({ AGENT_FIXTURE_MODELS: "1", APP_STAGE: "production" }),
      Effect.provide(CredentiallessStub),
    ),
  );

  it.effect("validates against the cached list without asking the provider again", () => {
    const calls: string[] = [];
    const store = new Map([[CODEX_CACHE_KEY, JSON.stringify([CODEX_MODEL])]]);

    return Effect.gen(function* () {
      const { cheapModel } = yield* validateCodex;

      expect(cheapModel.id).toBe(CODEX_MODEL.id);
      expect(calls).toStrictEqual([]);
    }).pipe(Effect.provide(Layer.merge(countingProviderStub(calls, []), redisStub(store))));
  });

  it.effect("fetches once on a miss and stores the list for the next turn", () => {
    const calls: string[] = [];
    const store = new Map<string, string>();

    return Effect.gen(function* () {
      yield* validateCodex;
      yield* validateCodex;

      expect(calls).toStrictEqual([ModelProvider.OpenAICodex]);
      expect(JSON.parse(store.get(CODEX_CACHE_KEY) ?? "null")).toStrictEqual([CODEX_MODEL]);
    }).pipe(
      Effect.provide(Layer.merge(countingProviderStub(calls, [CODEX_MODEL]), redisStub(store))),
    );
  });

  it.effect("refetches and overwrites a corrupt cache entry", () => {
    const calls: string[] = [];
    const store = new Map([[CODEX_CACHE_KEY, JSON.stringify([{ id: 12 }])]]);

    return Effect.gen(function* () {
      const { cheapModel } = yield* validateCodex;

      expect(cheapModel.id).toBe(CODEX_MODEL.id);
      expect(calls).toStrictEqual([ModelProvider.OpenAICodex]);
      expect(JSON.parse(store.get(CODEX_CACHE_KEY) ?? "null")).toStrictEqual([CODEX_MODEL]);
    }).pipe(
      Effect.provide(Layer.merge(countingProviderStub(calls, [CODEX_MODEL]), redisStub(store))),
    );
  });

  it.effect("keeps validating when Redis is unavailable", () => {
    const calls: string[] = [];

    return Effect.gen(function* () {
      const { cheapModel } = yield* validateCodex;

      yield* validateCodex;

      expect(cheapModel.id).toBe(CODEX_MODEL.id);
      expect(calls).toStrictEqual([ModelProvider.OpenAICodex, ModelProvider.OpenAICodex]);
    }).pipe(
      Effect.provide(Layer.merge(countingProviderStub(calls, [CODEX_MODEL]), UnavailableRedisStub)),
    );
  });
});
