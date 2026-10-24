import { Headers, KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { type ModelAccountKind, ModelProvider, PrismaService } from "@reintersect/database";
import {
  UserModelCredentialsAdapterError,
  UserModelCredentialsAdapterFailedToExecuteRequestCause,
  UserModelCredentialsProviderDBConnectionCause,
  UserModelCredentialsProviderError,
} from "@reintersect/effect/errors";
import {
  Composio,
  Drizzle,
  GenericError,
  RedisClientService,
  UserModelCredentials,
} from "@reintersect/effect/services";
import {
  AnalyticsTestLayer,
  makeUserModelCredentialsTestLayer,
  PosthogTest,
} from "@reintersect/effect/test";
import {
  Array,
  ConfigProvider,
  type Context,
  Effect,
  Exit,
  Layer,
  Option,
  Order,
  Ref,
  TestClock,
} from "effect";
import { vi } from "vitest";
import { CurrentPaid, Paid } from "#middleware/paid/definition";
import { refreshAccountUsage } from "#refreshAccountUsage";
import { ModelRPCLive } from "#routes/model";
import { ModelRPC } from "#rpc";
import { BetterAuth, ProductUsage } from "#services/index";

vi.mock("#middleware/index", async () => {
  const { Layer: TestLayer } = await import("effect");

  return { PaidRpcMiddlewareLive: TestLayer.empty };
});

vi.mock("#services/index", async () => {
  const { Context: MockContext } = await import("effect");

  return {
    BetterAuth: MockContext.GenericTag("@reintersect/backend/services/betterAuth/BetterAuth"),
    ProductUsage: MockContext.GenericTag("@reintersect/backend/services/ProductUsage"),
  };
});

type CredentialsService = Context.Tag.Service<
  typeof UserModelCredentials.UserModelCredentialsProvider
>;

interface AccountOptions {
  readonly id: string;
  readonly provider: ModelProvider;
  readonly refreshFailedAt?: Option.Option<Date>;
  readonly usageObservedAt?: Option.Option<Date>;
  readonly kind?: Option.Option<ModelAccountKind>;
}

interface RecordedUsage {
  readonly owner: UserModelCredentials.CredentialOwner;
  readonly accountId: string;
  readonly clearsLimit: boolean;
  readonly throttled: boolean;
}

const NOW = new Date("2026-09-30T12:00:00.000Z");

const MEMBER = UserModelCredentials.CredentialOwner.User({ userId: "user" });

const USAGE = {
  session: Option.some({ usedPercent: 42, resetsAt: Option.none<Date>() }),
  weekly: Option.none(),
  scoped: [],
  usingExtraUsage: false,
  planType: Option.none<string>(),
};

const secondsAgo = (seconds: number) => Option.some(new Date(NOW.getTime() - seconds * 1000));

const account = ({
  id,
  provider,
  refreshFailedAt = Option.none(),
  usageObservedAt = Option.none(),
  kind = Option.none(),
}: AccountOptions) => ({
  id,
  provider,
  createdAt: new Date(0),
  refreshFailedAt,
  limitedUntil: Option.none<Date>(),
  session: Option.none(),
  weekly: Option.none(),
  usingExtraUsage: false,
  usageObservedAt,
  kind,
  scoped: [],
});

const adapterFailure = new UserModelCredentialsAdapterError({
  cause: new UserModelCredentialsAdapterFailedToExecuteRequestCause({
    originalError: Option.none(),
  }),
});

const providerFailure = new UserModelCredentialsProviderError({
  cause: new UserModelCredentialsProviderDBConnectionCause({ originalError: Option.none() }),
});

const listing =
  (accounts: Partial<Record<ModelProvider, ReturnType<typeof account>[]>>) =>
  ({ credentialsType }: { credentialsType: ModelProvider }) =>
    Effect.succeed(accounts[credentialsType] ?? []);

const credentialsLayer = (overrides: Partial<CredentialsService>) =>
  Layer.effect(
    UserModelCredentials.UserModelCredentialsProvider,
    Effect.map(UserModelCredentials.UserModelCredentialsProvider, (credentials) => ({
      ...credentials,
      ...overrides,
    })),
  ).pipe(Layer.provide(makeUserModelCredentialsTestLayer()));

const recordInto =
  (recorded: Ref.Ref<readonly RecordedUsage[]>) =>
  ({ owner, accountId, clearsLimit, throttled }: RecordedUsage) =>
    Ref.update(recorded, Array.append({ owner, accountId, clearsLimit, throttled }));

const byAccountId = (recorded: readonly RecordedUsage[]) =>
  Array.sortWith(recorded, ({ accountId }) => accountId, Order.string);

describe("refreshAccountUsage", () => {
  it.effect(
    "refreshes accounts with missing or minute-old usage and skips fresh or revoked ones",
    () =>
      Effect.gen(function* () {
        const fetched = yield* Ref.make<readonly string[]>([]);
        const recorded = yield* Ref.make<readonly RecordedUsage[]>([]);

        yield* TestClock.setTime(NOW.getTime());

        const result = yield* refreshAccountUsage("user").pipe(
          Effect.provide(
            credentialsLayer({
              listAccounts: listing({
                AnthropicClaudeCode: [
                  account({ id: "claude-unobserved", provider: ModelProvider.AnthropicClaudeCode }),
                  account({
                    id: "claude-fresh",
                    provider: ModelProvider.AnthropicClaudeCode,
                    usageObservedAt: secondsAgo(10),
                  }),
                  account({
                    id: "claude-revoked",
                    provider: ModelProvider.AnthropicClaudeCode,
                    refreshFailedAt: secondsAgo(600),
                  }),
                ],
                OpenAICodex: [
                  account({
                    id: "codex-stale",
                    provider: ModelProvider.OpenAICodex,
                    usageObservedAt: secondsAgo(120),
                  }),
                  account({ id: "codex-unreported", provider: ModelProvider.OpenAICodex }),
                ],
              }),
              fetchAccountUsage: ({ accountId }) =>
                Ref.update(fetched, Array.append(accountId)).pipe(
                  Effect.as(accountId === "codex-unreported" ? Option.none() : Option.some(USAGE)),
                ),
              recordUsage: recordInto(recorded),
            }),
          ),
        );

        expect(result).toEqual({ refreshed: 2 });
        expect(Array.sort(yield* Ref.get(fetched), Order.string)).toEqual([
          "claude-unobserved",
          "codex-stale",
          "codex-unreported",
        ]);
        expect(byAccountId(yield* Ref.get(recorded))).toEqual([
          { owner: MEMBER, accountId: "claude-unobserved", clearsLimit: false, throttled: true },
          { owner: MEMBER, accountId: "codex-stale", clearsLimit: false, throttled: true },
        ]);
      }),
  );

  it.effect("skips an account whose usage fails to fetch or record and refreshes the rest", () =>
    Effect.gen(function* () {
      const recorded = yield* Ref.make<readonly RecordedUsage[]>([]);

      const result = yield* refreshAccountUsage("user").pipe(
        Effect.provide(
          credentialsLayer({
            listAccounts: listing({
              AnthropicClaudeCode: [
                account({ id: "claude-unreachable", provider: ModelProvider.AnthropicClaudeCode }),
                account({ id: "claude-healthy", provider: ModelProvider.AnthropicClaudeCode }),
              ],
              OpenAICodex: [
                account({ id: "codex-unwritable", provider: ModelProvider.OpenAICodex }),
                account({ id: "codex-healthy", provider: ModelProvider.OpenAICodex }),
              ],
            }),
            fetchAccountUsage: ({ accountId }) =>
              accountId === "claude-unreachable"
                ? Effect.fail(adapterFailure)
                : Effect.succeed(Option.some(USAGE)),
            recordUsage: (options) =>
              options.accountId === "codex-unwritable"
                ? Effect.fail(providerFailure)
                : recordInto(recorded)(options),
          }),
        ),
      );

      expect(result).toEqual({ refreshed: 2 });
      expect(
        Array.map(byAccountId(yield* Ref.get(recorded)), ({ accountId }) => accountId),
      ).toEqual(["claude-healthy", "codex-healthy"]);
    }),
  );

  it.effect("fills in the identity of accounts without a kind, even when usage is fresh", () =>
    Effect.gen(function* () {
      const fetched = yield* Ref.make<readonly string[]>([]);
      const identified = yield* Ref.make<readonly string[]>([]);

      yield* TestClock.setTime(NOW.getTime());

      const result = yield* refreshAccountUsage("user").pipe(
        Effect.provide(
          credentialsLayer({
            listAccounts: listing({
              AnthropicClaudeCode: [
                account({
                  id: "claude-fresh-unknown",
                  provider: ModelProvider.AnthropicClaudeCode,
                  usageObservedAt: secondsAgo(10),
                }),
                account({
                  id: "claude-fresh-known",
                  provider: ModelProvider.AnthropicClaudeCode,
                  usageObservedAt: secondsAgo(10),
                  kind: Option.some("Personal"),
                }),
              ],
              OpenAICodex: [
                account({
                  id: "codex-revoked-unknown",
                  provider: ModelProvider.OpenAICodex,
                  refreshFailedAt: secondsAgo(600),
                }),
                account({
                  id: "codex-stale-known",
                  provider: ModelProvider.OpenAICodex,
                  usageObservedAt: secondsAgo(120),
                  kind: Option.some("Organization"),
                }),
              ],
            }),
            fetchAccountUsage: ({ accountId }) =>
              Ref.update(fetched, Array.append(accountId)).pipe(Effect.as(Option.some(USAGE))),
            refreshAccountIdentity: ({ accountId }) =>
              Ref.update(identified, Array.append(accountId)).pipe(Effect.as(true)),
          }),
        ),
      );

      expect(result).toEqual({ refreshed: 1 });
      expect(yield* Ref.get(fetched)).toEqual(["codex-stale-known"]);
      expect(yield* Ref.get(identified)).toEqual(["claude-fresh-unknown"]);
    }),
  );

  it.effect("keeps the refreshed usage when an account's identity fails to refresh", () =>
    Effect.gen(function* () {
      const recorded = yield* Ref.make<readonly RecordedUsage[]>([]);

      const result = yield* refreshAccountUsage("user").pipe(
        Effect.provide(
          credentialsLayer({
            listAccounts: listing({
              AnthropicClaudeCode: [
                account({ id: "claude-unknown", provider: ModelProvider.AnthropicClaudeCode }),
              ],
            }),
            fetchAccountUsage: () => Effect.succeed(Option.some(USAGE)),
            recordUsage: recordInto(recorded),
            refreshAccountIdentity: () => Effect.fail(adapterFailure),
          }),
        ),
      );

      expect(result).toEqual({ refreshed: 1 });
      expect(Array.map(yield* Ref.get(recorded), ({ accountId }) => accountId)).toEqual([
        "claude-unknown",
      ]);
    }),
  );

  it.effect("fails with a generic error when the accounts cannot be listed", () =>
    Effect.gen(function* () {
      const result = yield* refreshAccountUsage("user").pipe(
        Effect.provide(credentialsLayer({ listAccounts: () => Effect.fail(providerFailure) })),
        Effect.exit,
      );

      expect(result).toEqual(
        Exit.fail(new GenericError({ message: "Failed to list model accounts" })),
      );
    }),
  );
});

const identity = new Paid({
  paid: true,
  org: { id: "org", name: "Test" },
  member: {
    id: "member",
    role: "owner",
    userId: "user",
    organizationId: "org",
    createdAt: new Date(0),
  },
  session: { userId: "user", activeOrganizationId: "org" },
  user: { id: "user", email: "test@example.com" },
});

const dependencies = Layer.mergeAll(
  AnalyticsTestLayer,
  KeyValueStore.layerMemory,
  Layer.succeed(RedisClientService, {
    get: () => Effect.succeed(null),
    set: () => Effect.succeed(true),
    expire: () => Effect.succeed(true),
  } as never),
  Layer.succeed(BackgroundJobs, (() => Effect.void) as never),
  Layer.succeed(BetterAuth, {} as never),
  Layer.succeed(ProductUsage, { recordFromHeaders: () => Effect.void } as never),
  Layer.succeed(Composio, {} as never),
  Layer.succeed(Drizzle, {} as never),
  Layer.succeed(PrismaService, {} as never),
);

const withHandlers = (overrides: Partial<CredentialsService>) =>
  Effect.provide(
    ModelRPCLive.pipe(Layer.provideMerge(Layer.merge(dependencies, credentialsLayer(overrides)))),
  );

const connectedProperties = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const captured = yield* posthog.getCapturedEvents;

  return Array.filter(captured, ({ event }) => event === "model_provider_connected").map(
    ({ properties }) => properties,
  );
});

const TWO_CLAUDE_ACCOUNTS = listing({
  AnthropicClaudeCode: [
    account({ id: "claude-first", provider: ModelProvider.AnthropicClaudeCode }),
    account({ id: "claude-second", provider: ModelProvider.AnthropicClaudeCode }),
  ],
});

describe("ModelRPC account usage and connect analytics", () => {
  it.effect("refreshes the caller's account usage", () =>
    Effect.gen(function* () {
      const recorded = yield* Ref.make<readonly RecordedUsage[]>([]);

      const result = yield* Effect.gen(function* () {
        const handler = yield* ModelRPC.accessHandler("RefreshAccountUsage");

        return yield* handler({}, Headers.empty);
      }).pipe(
        withHandlers({
          fetchAccountUsage: () => Effect.succeed(Option.some(USAGE)),
          recordUsage: recordInto(recorded),
        }),
      );

      expect(result).toEqual({ refreshed: 2 });
      expect(Array.map(yield* Ref.get(recorded), ({ owner }) => owner)).toEqual([MEMBER, MEMBER]);
    }).pipe(
      Effect.provideService(CurrentPaid, identity),
      Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
    ),
  );

  it.effect("marks a newly added second account as additional", () =>
    Effect.gen(function* () {
      const handler = yield* ModelRPC.accessHandler("CompleteOauth");

      yield* handler(
        { provider: "AnthropicClaudeCode", grant: "code#state", owner: "personal" },
        Headers.empty,
      );

      expect(yield* connectedProperties).toMatchObject([
        { flow_kind: "Paste", is_additional_account: true, account_count: 2 },
      ]);
    }).pipe(
      withHandlers({
        listAccounts: TWO_CLAUDE_ACCOUNTS,
        completeOauth: () =>
          Effect.succeed({ email: Option.some("person@example.com"), outcome: "Added" as const }),
      }),
      Effect.provideService(CurrentPaid, identity),
      Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
    ),
  );

  it.effect("does not count a reconnected account as additional", () =>
    Effect.gen(function* () {
      const handler = yield* ModelRPC.accessHandler("PollDeviceAuth");

      yield* handler({ provider: "AnthropicClaudeCode", owner: "personal" }, Headers.empty);

      expect(yield* connectedProperties).toMatchObject([
        { flow_kind: "Device", is_additional_account: false, account_count: 2 },
      ]);
    }).pipe(
      withHandlers({
        listAccounts: TWO_CLAUDE_ACCOUNTS,
        pollDeviceAuth: () =>
          Effect.succeed({
            _tag: "Authorized" as const,
            email: Option.none(),
            outcome: "Updated" as const,
          }),
      }),
      Effect.provideService(CurrentPaid, identity),
      Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
    ),
  );

  it.effect("still connects when the accounts cannot be counted", () =>
    Effect.gen(function* () {
      const handler = yield* ModelRPC.accessHandler("PollDeviceAuth");

      const progress = yield* handler(
        { provider: "OpenAICodex", owner: "personal" },
        Headers.empty,
      );

      expect(progress._tag).toBe("Authorized");
      expect(yield* connectedProperties).toMatchObject([
        { flow_kind: "Device", is_additional_account: false, account_count: 1 },
      ]);
    }).pipe(
      withHandlers({
        listAccounts: () => Effect.fail(providerFailure),
        pollDeviceAuth: () =>
          Effect.succeed({
            _tag: "Authorized" as const,
            email: Option.none(),
            outcome: "Added" as const,
          }),
      }),
      Effect.provideService(CurrentPaid, identity),
      Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
    ),
  );
});
