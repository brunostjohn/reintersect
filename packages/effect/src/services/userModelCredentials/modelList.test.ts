import type { ModelDetails } from "#schema/index";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider } from "@reintersect/database";
import { Effect, Either, Layer, Option, Ref } from "effect";
import {
  RedisError,
  RedisGenericCause,
  UserModelCredentialsProviderDBConnectionCause,
  UserModelCredentialsProviderError,
} from "#errors/index";
import { RedisClientService } from "#services/redis";
import { UserModelCredentialsProvider } from "#services/userModelCredentials/context";
import { cachedAccountModels, listUserModels } from "#services/userModelCredentials/modelList";
import { CredentialOwner, type ModelAccount } from "#types/modelAuth";

const PROVIDER = ModelProvider.AnthropicClaudeCode;

const modelListKey = (accountId: string) => `reintersect::{models}::${PROVIDER}::${accountId}`;

const model = (id: string, displayName = id): ModelDetails => ({
  provider: PROVIDER,
  id,
  displayName,
});

const account = (id: string, overrides?: Partial<ModelAccount>): ModelAccount => ({
  id,
  provider: PROVIDER,
  createdAt: new Date(0),
  refreshFailedAt: Option.none(),
  limitedUntil: Option.none(),
  session: Option.none(),
  weekly: Option.none(),
  usingExtraUsage: false,
  usageObservedAt: Option.none(),
  kind: Option.none(),
  scoped: [],
  ...overrides,
});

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

interface ProviderStubOptions {
  readonly accounts: readonly ModelAccount[];
  readonly models: Readonly<Record<string, readonly ModelDetails[]>>;
  readonly failing?: readonly string[];
  readonly withoutCredentials?: readonly string[];
  readonly listed: Ref.Ref<ReadonlyArray<string>>;
}

const credentialsUnavailable = new UserModelCredentialsProviderError({
  cause: new UserModelCredentialsProviderDBConnectionCause({ originalError: Option.none() }),
});

const storedCredentials = (accountId: string, withoutCredentials: readonly string[]) =>
  withoutCredentials.includes(accountId) ? Option.none() : Option.some({ id: accountId });

const providerStub = ({
  accounts,
  models,
  failing = [],
  withoutCredentials = [],
  listed,
}: ProviderStubOptions) =>
  Layer.succeed(UserModelCredentialsProvider, {
    listAccounts: () => Effect.succeed(accounts),
    getCredentials: ({ accountId }: { readonly accountId: string }) =>
      failing.includes(accountId)
        ? Effect.fail(credentialsUnavailable)
        : Effect.succeed(storedCredentials(accountId, withoutCredentials)),
    listModels: (_provider: ModelProvider, credentials: { readonly id: string }) =>
      Ref.update(listed, (seen) => [...seen, credentials.id]).pipe(
        Effect.as(models[credentials.id] ?? []),
      ),
  } as unknown as typeof UserModelCredentialsProvider.Service);

const listFor = (options: Omit<ProviderStubOptions, "listed">, store = new Map<string, string>()) =>
  Effect.gen(function* () {
    const listed = yield* Ref.make<ReadonlyArray<string>>([]);

    const result = yield* listUserModels({
      provider: PROVIDER,
      owner: CredentialOwner.User({ userId: "usr_1" }),
    }).pipe(
      Effect.provide(Layer.merge(providerStub({ ...options, listed }), redisStub(store))),
      Effect.either,
    );

    return { result, listed: yield* Ref.get(listed) };
  });

describe("listUserModels", () => {
  it.effect("offers every model any usable account can run, first account winning", () =>
    Effect.gen(function* () {
      const { result } = yield* listFor({
        accounts: [account("mca_first"), account("mca_second")],
        models: {
          mca_first: [model("claude-opus-5"), model("claude-sonnet-5", "Sonnet from first")],
          mca_second: [model("claude-sonnet-5", "Sonnet from second"), model("claude-haiku-5")],
        },
      });

      expect(result._tag).toBe("Right");
      expect(result._tag === "Right" && result.right.models).toStrictEqual([
        model("claude-opus-5"),
        model("claude-sonnet-5", "Sonnet from first"),
        model("claude-haiku-5"),
      ]);
    }),
  );

  it.effect("skips an account whose credentials fail and lists the rest", () =>
    Effect.gen(function* () {
      const { result, listed } = yield* listFor({
        accounts: [account("mca_broken"), account("mca_working")],
        models: { mca_working: [model("claude-opus-5")] },
        failing: ["mca_broken"],
      });

      expect(result._tag === "Right" && result.right.models).toStrictEqual([
        model("claude-opus-5"),
      ]);
      expect(listed).toStrictEqual(["mca_working"]);
    }),
  );

  it.effect("never asks an account that needs reconnecting", () =>
    Effect.gen(function* () {
      const { result, listed } = yield* listFor({
        accounts: [
          account("mca_revoked", { refreshFailedAt: Option.some(new Date(0)) }),
          account("mca_working"),
        ],
        models: {
          mca_revoked: [model("claude-opus-4")],
          mca_working: [model("claude-opus-5")],
        },
      });

      expect(result._tag === "Right" && result.right.models).toStrictEqual([
        model("claude-opus-5"),
      ]);
      expect(listed).toStrictEqual(["mca_working"]);
    }),
  );

  it.effect("reports missing credentials when no account is usable", () =>
    Effect.gen(function* () {
      const none = yield* listFor({ accounts: [], models: {} });
      const revoked = yield* listFor({
        accounts: [account("mca_revoked", { refreshFailedAt: Option.some(new Date(0)) })],
        models: {},
      });

      expect(none.result._tag === "Left" && none.result.left._tag).toBe(
        "ModelCredentialsMissingError",
      );
      expect(revoked.result._tag === "Left" && revoked.result.left._tag).toBe(
        "ModelCredentialsMissingError",
      );
    }),
  );

  it.effect("treats an account with no stored credentials as offering no models", () =>
    Effect.gen(function* () {
      const mixed = yield* listFor({
        accounts: [account("mca_empty"), account("mca_live")],
        models: { mca_live: [model("claude-sonnet-5")] },
        withoutCredentials: ["mca_empty"],
      });
      const onlyEmpty = yield* listFor({
        accounts: [account("mca_empty")],
        models: {},
        withoutCredentials: ["mca_empty"],
      });

      expect(mixed.result).toStrictEqual(Either.right({ models: [model("claude-sonnet-5")] }));
      expect(mixed.listed).toStrictEqual(["mca_live"]);
      expect(onlyEmpty.result).toStrictEqual(Either.right({ models: [] }));
    }),
  );

  it.effect("fails generically when every usable account fails", () =>
    Effect.gen(function* () {
      const { result } = yield* listFor({
        accounts: [account("mca_broken")],
        models: {},
        failing: ["mca_broken"],
      });

      expect(result._tag === "Left" && result.left._tag).toBe("GenericError");
    }),
  );

  it.effect("serves each account from its own cache and fills the ones that miss", () =>
    Effect.gen(function* () {
      const store = new Map([
        [modelListKey("mca_cached"), JSON.stringify([model("claude-opus-5")])],
      ]);

      const { result, listed } = yield* listFor(
        {
          accounts: [account("mca_cached"), account("mca_fresh")],
          models: { mca_fresh: [model("claude-haiku-5")] },
        },
        store,
      );

      expect(result._tag === "Right" && result.right.models).toStrictEqual([
        model("claude-opus-5"),
        model("claude-haiku-5"),
      ]);
      expect(listed).toStrictEqual(["mca_fresh"]);
      expect(JSON.parse(store.get(modelListKey("mca_fresh")) ?? "null")).toStrictEqual([
        model("claude-haiku-5"),
      ]);
    }),
  );
});

describe("cachedAccountModels", () => {
  it.effect("reads the list cached for one account", () =>
    Effect.gen(function* () {
      const cached = yield* cachedAccountModels({ provider: PROVIDER, accountId: "mca_cached" });
      const missing = yield* cachedAccountModels({ provider: PROVIDER, accountId: "mca_other" });

      expect(cached).toStrictEqual(Option.some([model("claude-opus-5")]));
      expect(missing).toStrictEqual(Option.none());
    }).pipe(
      Effect.provide(
        redisStub(
          new Map([[modelListKey("mca_cached"), JSON.stringify([model("claude-opus-5")])]]),
        ),
      ),
    ),
  );

  it.effect("treats an unreachable cache as a miss", () =>
    Effect.gen(function* () {
      const cached = yield* cachedAccountModels({ provider: PROVIDER, accountId: "mca_cached" });

      expect(cached).toStrictEqual(Option.none());
    }).pipe(Effect.provide(UnavailableRedisStub)),
  );
});
