import type { ModelDetails } from "@reintersect/effect/schema";
import { Headers, KeyValueStore } from "@effect/platform";
import { Rpc } from "@effect/rpc";
import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import {
  ModelAccountConnectedPersonallyError,
  UserModelCredentialsAdapterError,
  UserModelCredentialsAdapterFailedToExecuteRequestCause,
  WorkspaceModelAccountLimitError,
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
  Ref,
  Schema,
} from "effect";
import { vi } from "vitest";
import { readAvailableModels, refreshAvailableModels } from "#availableModelsCache";
import { UnauthorizedError } from "#errors/index";
import { CurrentPaid, Paid } from "#middleware/paid/definition";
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

const CODEX_MODEL: ModelDetails = {
  provider: "OpenAICodex",
  id: "gpt-6-sol",
  displayName: "GPT-6-Sol",
};

const OLD_MODEL: ModelDetails = {
  provider: "AnthropicClaudeCode",
  id: "claude-opus-4-6",
  displayName: "Claude Opus",
};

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

const providers = Layer.effect(
  UserModelCredentials.UserModelCredentialsProvider,
  Effect.gen(function* () {
    const credentials = yield* UserModelCredentials.UserModelCredentialsProvider;

    return {
      ...credentials,
      listModels: (provider: ModelDetails["provider"]) =>
        Effect.succeed(provider === "OpenAICodex" ? [CODEX_MODEL] : [OLD_MODEL]),
    };
  }),
).pipe(Layer.provide(makeUserModelCredentialsTestLayer()));

const dependencies = Layer.mergeAll(
  AnalyticsTestLayer,
  KeyValueStore.layerMemory,
  Layer.succeed(RedisClientService, {
    get: () => Effect.succeed(null),
    set: () => Effect.succeed(true),
    expire: () => Effect.succeed(true),
  } as never),
  Layer.succeed(BackgroundJobs, {} as never),
  Layer.succeed(BetterAuth, {} as never),
  Layer.succeed(ProductUsage, { recordFromHeaders: () => Effect.void } as never),
  Layer.succeed(Composio, {} as never),
  Layer.succeed(Drizzle, {} as never),
);

const unusedPrisma = Layer.succeed(PrismaService, {} as never);

const handlers = ModelRPCLive.pipe(
  Layer.provideMerge(Layer.mergeAll(dependencies, unusedPrisma, providers)),
);

describe("GetAvailableModels", () => {
  it.effect(
    "surfaces discovery failure without caching a partial list or failing auth warming",
    () =>
      Effect.gen(function* () {
        const kv = yield* KeyValueStore.KeyValueStore;
        const handler = yield* ModelRPC.accessHandler("GetAvailableModels");

        yield* kv.set("models::user", JSON.stringify([OLD_MODEL]));

        const result = yield* handler({ refresh: true }, Headers.empty).pipe(Effect.exit);
        expect(result).toEqual(
          Exit.fail(new GenericError({ message: "Failed to load provider models" })),
        );
        expect(yield* readAvailableModels("user")).toEqual(Option.some([OLD_MODEL]));

        expect(yield* refreshAvailableModels("user").pipe(Effect.exit)).toEqual(
          Exit.succeed(undefined),
        );
        expect(yield* readAvailableModels("user")).toEqual(Option.none());
      }).pipe(
        Effect.provide(
          ModelRPCLive.pipe(
            Layer.provideMerge(
              Layer.mergeAll(
                dependencies,
                unusedPrisma,
                Layer.effect(
                  UserModelCredentials.UserModelCredentialsProvider,
                  Effect.gen(function* () {
                    const credentials = yield* UserModelCredentials.UserModelCredentialsProvider;

                    return {
                      ...credentials,
                      listModels: (provider: ModelDetails["provider"]) =>
                        provider === "OpenAICodex"
                          ? Effect.fail(
                              new UserModelCredentialsAdapterError({
                                cause: new UserModelCredentialsAdapterFailedToExecuteRequestCause({
                                  originalError: Option.none(),
                                }),
                              }),
                            )
                          : Effect.succeed([OLD_MODEL]),
                    };
                  }),
                ).pipe(Layer.provide(makeUserModelCredentialsTestLayer())),
              ),
            ),
          ),
        ),
        Effect.provideService(CurrentPaid, identity),
        Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
      ),
  );

  it.effect("accepts the encoded no-argument payload sent by existing clients", () =>
    Effect.gen(function* () {
      const kv = yield* KeyValueStore.KeyValueStore;
      const handler = yield* ModelRPC.accessHandler("GetAvailableModels");

      const request = ModelRPC.requests.get("GetAvailableModels");
      if (request?._tag !== "GetAvailableModels") {
        return yield* Effect.die("GetAvailableModels is not registered");
      }

      const previousRequest = Rpc.make("GetAvailableModels");
      const encoded = yield* Schema.encode(previousRequest.payloadSchema)(undefined);
      const payload = yield* Schema.decodeUnknown(request.payloadSchema)(encoded);

      yield* kv.set("models::user", JSON.stringify([OLD_MODEL]));

      const result = yield* handler(payload, Headers.empty);
      expect(result.models).toEqual([OLD_MODEL]);
    }).pipe(
      Effect.provide(handlers),
      Effect.provideService(CurrentPaid, identity),
      Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
    ),
  );

  it.effect("bypasses a stale cache after a provider change and updates subsequent reads", () =>
    Effect.gen(function* () {
      const kv = yield* KeyValueStore.KeyValueStore;
      const handler = yield* ModelRPC.accessHandler("GetAvailableModels");

      yield* kv.set("models::user", JSON.stringify([OLD_MODEL]));

      const cached = yield* handler({}, Headers.empty);
      expect(cached.models).toEqual([OLD_MODEL]);

      const refreshed = yield* handler({ refresh: true }, Headers.empty);
      expect(refreshed.models).toEqual([OLD_MODEL, CODEX_MODEL]);
      expect(refreshed.availableVendors.OpenAICodex).toBe(true);
      expect(yield* readAvailableModels("user")).toEqual(Option.some([OLD_MODEL, CODEX_MODEL]));
    }).pipe(
      Effect.provide(handlers),
      Effect.provideService(CurrentPaid, identity),
      Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
    ),
  );
});

type CredentialsService = Context.Tag.Service<
  typeof UserModelCredentials.UserModelCredentialsProvider
>;

interface RecordedConnect {
  readonly owner: UserModelCredentials.CredentialOwner;
  readonly connectedByMemberId: Option.Option<string>;
}

const PASTE_FLOW = {
  _tag: "Paste",
  authoriseUrl: "https://claude.ai/oauth/authorize",
  callback: "ProviderPage",
} as const;

const COMPLETED = { email: Option.some("ops@acme.com"), outcome: "Added" as const };

const WORKSPACE_OWNER = UserModelCredentials.CredentialOwner.Workspace({ organizationId: "org" });

const NOT_AN_ADMIN = new UnauthorizedError({
  message: "Only workspace admins and owners can manage workspace integrations",
});

const memberIdentity = new Paid({
  paid: true,
  org: { id: "org", name: "Test" },
  member: {
    id: "member",
    role: "member",
    userId: "user",
    organizationId: "org",
    createdAt: new Date(0),
  },
  session: { userId: "user", activeOrganizationId: "org" },
  user: { id: "user", email: "test@example.com" },
});

const poolRow = (id: string, provider: ModelDetails["provider"]) => ({
  id,
  provider,
  createdAt: new Date(0),
  refreshFailedAt: null,
  limitedUntil: null,
  sessionUsedPercent: null,
  sessionResetsAt: null,
  weeklyUsedPercent: null,
  weeklyResetsAt: null,
  usingExtraUsage: false,
  usageObservedAt: null,
  accountKind: null,
  scopedLimits: [],
});

const poolPrisma = Layer.succeed(PrismaService, {
  thirdPartyModelAuth: {
    findMany: ({ where }: { readonly where: { readonly organizationId: string } }) =>
      Effect.succeed(
        where.organizationId === "org"
          ? [
              poolRow("claude-team", "AnthropicClaudeCode"),
              poolRow("claude-ops", "AnthropicClaudeCode"),
              poolRow("codex-team", "OpenAICodex"),
            ]
          : [],
      ),
  },
  workspaceModelShare: { findMany: () => Effect.succeed([]) },
} as never);

interface PoolStatusWrite {
  readonly organizationId: string;
  readonly claudeUsable: boolean;
  readonly codexUsable: boolean;
}

const statusPrisma = (written: Ref.Ref<readonly PoolStatusWrite[]>) =>
  Layer.succeed(PrismaService, {
    thirdPartyModelAuth: {
      findMany: () => Effect.succeed([poolRow("claude-team", "AnthropicClaudeCode")]),
    },
    workspaceModelShare: { findMany: () => Effect.succeed([]) },
    workspaceModelPoolStatus: {
      findUnique: () => Effect.succeed(null),
      upsert: ({ create }: { readonly create: PoolStatusWrite }) =>
        Ref.update(written, Array.append(create)).pipe(Effect.as({})),
    },
  } as never);

const unreadablePoolPrisma = Layer.succeed(PrismaService, {
  thirdPartyModelAuth: {
    findMany: () => Effect.fail(new Error("the pool table is unreachable")),
  },
  workspaceModelShare: { findMany: () => Effect.succeed([]) },
} as never);

const CLAUDE_TEAM_STATUS: PoolStatusWrite = {
  organizationId: "org",
  claudeUsable: true,
  codexUsable: false,
};

const handlersWith = (overrides: Partial<CredentialsService>, prisma: Layer.Layer<PrismaService>) =>
  Effect.provide(
    ModelRPCLive.pipe(
      Layer.provideMerge(
        Layer.mergeAll(
          dependencies,
          prisma,
          Layer.effect(
            UserModelCredentials.UserModelCredentialsProvider,
            Effect.map(UserModelCredentials.UserModelCredentialsProvider, (credentials) => ({
              ...credentials,
              ...overrides,
            })),
          ).pipe(Layer.provide(providers)),
        ),
      ),
    ),
  );

const capturedProperties = (event: string) =>
  Effect.flatMap(PosthogTest, (posthog) => posthog.getCapturedEvents).pipe(
    Effect.map((captured) =>
      Array.filterMap(captured, (message) =>
        message.event === event ? Option.some(message.properties) : Option.none(),
      ),
    ),
  );

const recordConnect = (
  recorded: Ref.Ref<readonly RecordedConnect[]>,
  { owner, connectedByMemberId }: RecordedConnect,
) => Ref.update(recorded, Array.append({ owner, connectedByMemberId }));

describe("ModelRPC connect owner", () => {
  it.effect("keeps a connect that names no owner on the member's own account", () =>
    Effect.gen(function* () {
      const recorded = yield* Ref.make<readonly UserModelCredentials.CredentialOwner[]>([]);

      const { begun, started } = yield* Effect.gen(function* () {
        const handler = yield* ModelRPC.accessHandler("BeginOauth");

        const request = ModelRPC.requests.get("BeginOauth");
        if (request?._tag !== "BeginOauth") {
          return yield* Effect.die("BeginOauth is not registered");
        }

        const payload = yield* Schema.decodeUnknown(request.payloadSchema)({
          provider: "AnthropicClaudeCode",
        });

        expect(payload).toMatchObject({ owner: "personal" });

        return {
          begun: yield* handler(payload, Headers.empty),
          started: yield* capturedProperties("model_provider_connect_started"),
        };
      }).pipe(
        handlersWith(
          {
            beginOauth: ({ owner }) =>
              Ref.update(recorded, Array.append(owner)).pipe(Effect.as({ flow: PASTE_FLOW })),
          },
          unusedPrisma,
        ),
      );

      expect(begun).toEqual({ flow: PASTE_FLOW });
      expect(started).toMatchObject([
        { model_provider: "AnthropicClaudeCode", flow_kind: "Paste", owner: "personal" },
      ]);
      expect(yield* Ref.get(recorded)).toEqual([
        UserModelCredentials.CredentialOwner.User({ userId: "user" }),
      ]);
    }).pipe(
      Effect.provideService(CurrentPaid, identity),
      Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
    ),
  );

  it.effect("refuses a workspace connect from a member who isn't an admin or owner", () =>
    Effect.gen(function* () {
      const recorded = yield* Ref.make<readonly RecordedConnect[]>([]);

      const results = yield* Effect.gen(function* () {
        const begin = yield* ModelRPC.accessHandler("BeginOauth");
        const poll = yield* ModelRPC.accessHandler("PollDeviceAuth");
        const complete = yield* ModelRPC.accessHandler("CompleteOauth");

        return yield* Effect.all([
          begin({ provider: "AnthropicClaudeCode", owner: "workspace" }, Headers.empty).pipe(
            Effect.exit,
          ),
          poll({ provider: "OpenAICodex", owner: "workspace" }, Headers.empty).pipe(Effect.exit),
          complete(
            { provider: "AnthropicClaudeCode", grant: "code#state", owner: "workspace" },
            Headers.empty,
          ).pipe(Effect.exit),
        ]);
      }).pipe(
        handlersWith(
          {
            beginOauth: ({ owner }) =>
              recordConnect(recorded, { owner, connectedByMemberId: Option.none() }).pipe(
                Effect.as({ flow: PASTE_FLOW }),
              ),
            pollDeviceAuth: (options) =>
              recordConnect(recorded, options).pipe(Effect.as({ _tag: "Pending" as const })),
            completeOauth: (options) => recordConnect(recorded, options).pipe(Effect.as(COMPLETED)),
          },
          unusedPrisma,
        ),
      );

      expect(results).toEqual([
        Exit.fail(NOT_AN_ADMIN),
        Exit.fail(NOT_AN_ADMIN),
        Exit.fail(NOT_AN_ADMIN),
      ]);
      expect(yield* Ref.get(recorded)).toEqual([]);
    }).pipe(
      Effect.provideService(CurrentPaid, memberIdentity),
      Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
    ),
  );

  it.effect(
    "stores a pasted workspace account as the workspace's, without touching the admin's own models",
    () =>
      Effect.gen(function* () {
        const recorded = yield* Ref.make<readonly RecordedConnect[]>([]);
        const written = yield* Ref.make<readonly PoolStatusWrite[]>([]);

        const outcome = yield* Effect.gen(function* () {
          const kv = yield* KeyValueStore.KeyValueStore;
          const handler = yield* ModelRPC.accessHandler("CompleteOauth");

          yield* kv.set("models::user", JSON.stringify([OLD_MODEL]));

          const completed = yield* handler(
            { provider: "AnthropicClaudeCode", grant: "code#state", owner: "workspace" },
            Headers.empty,
          );

          return {
            completed,
            workspace: yield* capturedProperties("workspace_model_account_connected"),
            personal: yield* capturedProperties("model_provider_connected"),
            cachedModels: yield* readAvailableModels("user"),
          };
        }).pipe(
          handlersWith(
            {
              completeOauth: (options) =>
                recordConnect(recorded, options).pipe(Effect.as(COMPLETED)),
            },
            statusPrisma(written),
          ),
        );

        expect(outcome.completed).toEqual(COMPLETED);
        expect(yield* Ref.get(recorded)).toEqual([
          { owner: WORKSPACE_OWNER, connectedByMemberId: Option.some("member") },
        ]);
        expect(outcome.workspace).toMatchObject([
          { model_provider: "AnthropicClaudeCode", flow_kind: "Paste" },
        ]);
        expect(outcome.personal).toEqual([]);
        expect(outcome.cachedModels).toEqual(Option.some([OLD_MODEL]));
        expect(yield* Ref.get(written)).toEqual([CLAUDE_TEAM_STATUS]);
      }).pipe(
        Effect.provideService(CurrentPaid, identity),
        Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
      ),
  );

  it.effect("stores a device-code workspace account as the workspace's", () =>
    Effect.gen(function* () {
      const recorded = yield* Ref.make<readonly RecordedConnect[]>([]);
      const written = yield* Ref.make<readonly PoolStatusWrite[]>([]);

      const workspace = yield* Effect.gen(function* () {
        const handler = yield* ModelRPC.accessHandler("PollDeviceAuth");

        yield* handler({ provider: "OpenAICodex", owner: "workspace" }, Headers.empty);

        return yield* capturedProperties("workspace_model_account_connected");
      }).pipe(
        handlersWith(
          {
            pollDeviceAuth: (options) =>
              recordConnect(recorded, options).pipe(
                Effect.as({
                  _tag: "Authorized" as const,
                  email: Option.none(),
                  outcome: "Added" as const,
                }),
              ),
          },
          statusPrisma(written),
        ),
      );

      expect(yield* Ref.get(recorded)).toEqual([
        { owner: WORKSPACE_OWNER, connectedByMemberId: Option.some("member") },
      ]);
      expect(workspace).toMatchObject([{ model_provider: "OpenAICodex", flow_kind: "Device" }]);
      expect(yield* Ref.get(written)).toEqual([CLAUDE_TEAM_STATUS]);
    }).pipe(
      Effect.provideService(CurrentPaid, identity),
      Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
    ),
  );

  it.effect("surfaces the workspace refusals from the credential store by tag", () =>
    Effect.gen(function* () {
      const outcome = yield* Effect.gen(function* () {
        const complete = yield* ModelRPC.accessHandler("CompleteOauth");
        const poll = yield* ModelRPC.accessHandler("PollDeviceAuth");

        const completed = yield* complete(
          { provider: "AnthropicClaudeCode", grant: "code#state", owner: "workspace" },
          Headers.empty,
        ).pipe(Effect.exit);
        const polled = yield* poll(
          { provider: "OpenAICodex", owner: "workspace" },
          Headers.empty,
        ).pipe(Effect.exit);

        return {
          completed,
          polled,
          failed: yield* capturedProperties("model_provider_connect_failed"),
          connected: yield* capturedProperties("workspace_model_account_connected"),
        };
      }).pipe(
        handlersWith(
          {
            completeOauth: () =>
              Effect.fail(new ModelAccountConnectedPersonallyError({ memberName: "Mia" })),
            pollDeviceAuth: () => Effect.fail(new WorkspaceModelAccountLimitError({ limit: 10 })),
          },
          unusedPrisma,
        ),
      );

      expect(outcome.completed).toEqual(
        Exit.fail(new ModelAccountConnectedPersonallyError({ memberName: "Mia" })),
      );
      expect(outcome.polled).toEqual(Exit.fail(new WorkspaceModelAccountLimitError({ limit: 10 })));
      expect(outcome.failed).toMatchObject([
        { flow_kind: "Paste", owner: "workspace", reason: "ModelAccountConnectedPersonallyError" },
        { flow_kind: "Device", owner: "workspace", reason: "WorkspaceModelAccountLimitError" },
      ]);
      expect(outcome.connected).toEqual([]);
    }).pipe(
      Effect.provideService(CurrentPaid, identity),
      Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
    ),
  );

  it.effect("refreshes the pool on a workspace reconnect without counting a new account", () =>
    Effect.gen(function* () {
      const written = yield* Ref.make<readonly PoolStatusWrite[]>([]);

      const connected = yield* Effect.gen(function* () {
        const complete = yield* ModelRPC.accessHandler("CompleteOauth");

        yield* complete(
          { provider: "AnthropicClaudeCode", grant: "code#state", owner: "workspace" },
          Headers.empty,
        );

        return yield* capturedProperties("workspace_model_account_connected");
      }).pipe(
        handlersWith(
          { completeOauth: () => Effect.succeed({ ...COMPLETED, outcome: "Updated" as const }) },
          statusPrisma(written),
        ),
      );

      expect(connected).toEqual([]);
      expect(yield* Ref.get(written)).toEqual([CLAUDE_TEAM_STATUS]);
    }).pipe(
      Effect.provideService(CurrentPaid, identity),
      Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
    ),
  );

  it.effect("keeps a workspace connect whose pool status can't be refreshed", () =>
    Effect.gen(function* () {
      const outcome = yield* Effect.gen(function* () {
        const complete = yield* ModelRPC.accessHandler("CompleteOauth");

        return {
          completed: yield* complete(
            { provider: "AnthropicClaudeCode", grant: "code#state", owner: "workspace" },
            Headers.empty,
          ).pipe(Effect.exit),
          connected: yield* capturedProperties("workspace_model_account_connected"),
        };
      }).pipe(
        handlersWith({ completeOauth: () => Effect.succeed(COMPLETED) }, unreadablePoolPrisma),
      );

      expect(outcome.completed).toEqual(Exit.succeed(COMPLETED));
      expect(outcome.connected).toMatchObject([{ model_provider: "AnthropicClaudeCode" }]);
    }).pipe(
      Effect.provideService(CurrentPaid, identity),
      Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
    ),
  );
});

describe("GetWorkspacePoolModels", () => {
  it.effect("lists each model the workspace pool can run once", () =>
    Effect.gen(function* () {
      const handler = yield* ModelRPC.accessHandler("GetWorkspacePoolModels");

      const result = yield* handler(undefined, Headers.empty);

      expect(result).toEqual({
        models: [OLD_MODEL, CODEX_MODEL],
        availableVendors: { OpenAICodex: true, AnthropicClaudeCode: true },
      });
    }).pipe(
      handlersWith({}, poolPrisma),
      Effect.provideService(CurrentPaid, identity),
      Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
    ),
  );

  it.effect("refuses a member who isn't an admin or owner", () =>
    Effect.gen(function* () {
      const handler = yield* ModelRPC.accessHandler("GetWorkspacePoolModels");

      const result = yield* handler(undefined, Headers.empty).pipe(Effect.exit);

      expect(result).toEqual(Exit.fail(NOT_AN_ADMIN));
    }).pipe(
      handlersWith({}, poolPrisma),
      Effect.provideService(CurrentPaid, memberIdentity),
      Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
    ),
  );
});
