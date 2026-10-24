import type { ModelDetails, ReasoningEffort } from "@reintersect/effect/schema";
import type { CircleAgentModelRoute } from "./loopTypes";
import type { ResolveCircleAgentModelOptions } from "./model";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider, PrismaService } from "@reintersect/database";
import { LocalModelCredentialsStaleError } from "@reintersect/effect/errors";
import {
  CredentialOwner,
  RedisClientService,
  UserModelCredentialsProvider,
} from "@reintersect/effect/services";
import { Array, ConfigProvider, Effect, HashSet, Layer, Option } from "effect";
import { nextCircleAgentRoute, resolveCircleAgentModel } from "./model";
import { poolGap, poolRoute } from "./poolRoute";

const USER_ID = "circle-agent-model-user";
const MEMBER_ID = "circle-agent-model-member";
const ORGANIZATION_ID = "circle-agent-model-org";
const SHARER_ID = "circle-agent-model-sharer";
const FAILED_AT = new Date("2026-09-20T09:00:00.000Z");
const LIMITED_UNTIL = new Date("2026-12-01T09:00:00.000Z");

const MEMBER = CredentialOwner.User({ userId: USER_ID });
const WORKSPACE = CredentialOwner.Workspace({ organizationId: ORGANIZATION_ID });

const CLAUDE_MODEL: ModelDetails = {
  provider: "AnthropicClaudeCode",
  id: "claude-sonnet-5",
  displayName: "Claude Sonnet 5",
  reasoningEfforts: ["low", "medium", "high"],
};

const CODEX_MODEL: ModelDetails = {
  provider: "OpenAICodex",
  id: "gpt-5.6-luna",
  displayName: "GPT-5.6-Luna",
  reasoningEfforts: ["low", "medium", "high"],
};

const CLAUDE_OPUS: ModelDetails = {
  provider: "AnthropicClaudeCode",
  id: "claude-opus-5",
  displayName: "Claude Opus 5",
  reasoningEfforts: ["low", "medium", "high", "xhigh"],
};

const CODEX_MAX: ModelDetails = {
  provider: "OpenAICodex",
  id: "gpt-5.6",
  displayName: "GPT-5.6",
  reasoningEfforts: ["medium", "high"],
  defaultReasoningEffort: "medium",
};

const OPUS_55: ModelDetails = {
  provider: "AnthropicClaudeCode",
  id: "claude-opus-5-5",
  displayName: "Claude Opus 5.5",
  reasoningEfforts: ["low", "medium", "high", "xhigh", "max"],
};

const SOL_61: ModelDetails = {
  provider: "OpenAICodex",
  id: "gpt-6.1-sol",
  displayName: "GPT-6.1-Sol",
  reasoningEfforts: ["low", "medium", "high"],
};

const HAIKU: ModelDetails = {
  provider: "AnthropicClaudeCode",
  id: "claude-haiku-5",
  displayName: "Claude Haiku 5",
  reasoningEfforts: ["low", "medium"],
};

const ALL_MODELS = [CLAUDE_MODEL, CODEX_MODEL, CLAUDE_OPUS, CODEX_MAX];

const POOL_MODELS = [OPUS_55, CLAUDE_MODEL, SOL_61, CODEX_MODEL];

interface ModelSetting {
  readonly provider: ModelProvider;
  readonly modelId: string;
  readonly reasoningEffort: ReasoningEffort | null;
}

interface Settings {
  readonly member?: ModelSetting;
  readonly workspace?: ReadonlyArray<ModelSetting>;
  readonly winning?: ModelProvider;
}

interface CredentialRow {
  readonly refreshFailedAt: Date | null;
}

interface AuthRow {
  readonly id: string;
  readonly userId: string | null;
  readonly organizationId: string | null;
  readonly provider: ModelProvider;
  readonly createdAt: Date;
  readonly refreshFailedAt: Date | null;
  readonly limitedUntil: Date | null;
  readonly sessionUsedPercent: number | null;
  readonly sessionResetsAt: Date | null;
  readonly weeklyUsedPercent: number | null;
  readonly weeklyResetsAt: Date | null;
  readonly usingExtraUsage: boolean;
  readonly usageObservedAt: Date | null;
  readonly accountKind: null;
  readonly scopedLimits: ReadonlyArray<never>;
}

interface ShareRow {
  readonly organizationId: string;
  readonly reservePercent: number;
  readonly sharedByMember: { readonly userId: string; readonly deactivated: boolean };
  readonly auth: AuthRow;
}

interface PoolFixture {
  readonly owned?: ReadonlyArray<AuthRow>;
  readonly shares?: ReadonlyArray<ShareRow>;
  readonly models?: ReadonlyArray<ModelDetails>;
  readonly modelsByAccount?: Readonly<Record<string, ReadonlyArray<ModelDetails>>>;
  readonly unlistable?: ReadonlyArray<string>;
  readonly unreadable?: boolean;
}

interface ModelLayerOptions {
  readonly connected: ReadonlyArray<ModelProvider>;
  readonly models?: ReadonlyArray<ModelDetails>;
  readonly stale?: ReadonlyArray<ModelProvider>;
  readonly rows?: ReadonlyArray<CredentialRow>;
  readonly settings?: Settings;
  readonly pool?: PoolFixture;
}

interface CredentialArgs {
  readonly where: {
    readonly userId?: string;
    readonly organizationId?: string;
    readonly provider?: ModelProvider;
    readonly refreshFailedAt?: null;
  };
}

interface ShareArgs {
  readonly where: {
    readonly organizationId: string;
    readonly auth: { readonly provider?: ModelProvider };
  };
}

const workspaceAuth = (id: string, overrides: Partial<AuthRow> = {}): AuthRow => ({
  id,
  userId: null,
  organizationId: ORGANIZATION_ID,
  provider: ModelProvider.AnthropicClaudeCode,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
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
  ...overrides,
});

const sharedAccount = (id: string, overrides: Partial<AuthRow> = {}): ShareRow => ({
  organizationId: ORGANIZATION_ID,
  reservePercent: 50,
  sharedByMember: { userId: SHARER_ID, deactivated: false },
  auth: workspaceAuth(id, { userId: SHARER_ID, organizationId: null, ...overrides }),
});

const sameProvider = (provider: ModelProvider | undefined, row: AuthRow) =>
  provider === undefined || row.provider === provider;

const credentialLookups: unknown[] = [];

const poolReads: unknown[] = [];

const modelLayer = ({
  connected,
  models,
  stale,
  rows,
  settings = {},
  pool = {},
}: ModelLayerOptions) =>
  Layer.mergeAll(
    Layer.succeed(PrismaService, {
      thirdPartyModelAuth: {
        findMany: (args: CredentialArgs): Effect.Effect<ReadonlyArray<unknown>, Error> => {
          const { organizationId, provider } = args.where;

          if (organizationId === undefined) {
            return Effect.sync(() => {
              credentialLookups.push(args);

              return rows ?? [];
            });
          }

          if (pool.unreadable) return Effect.fail(new Error("the pool table is unreachable"));

          return Effect.sync(() => {
            poolReads.push(args);

            return Array.filter(
              pool.owned ?? [],
              (row) =>
                row.organizationId === organizationId &&
                row.refreshFailedAt === null &&
                sameProvider(provider, row),
            );
          });
        },
        count: () => Effect.succeed((pool.owned ?? []).length),
      },
      workspaceModelShare: {
        findMany: ({ where }: ShareArgs) =>
          Effect.succeed(
            Array.filter(
              pool.shares ?? [],
              (share) =>
                share.organizationId === where.organizationId &&
                !share.sharedByMember.deactivated &&
                share.auth.refreshFailedAt === null &&
                sameProvider(where.auth.provider, share.auth),
            ),
          ),
        count: () => Effect.succeed((pool.shares ?? []).length),
      },
      circleAgentMemberModel: { findUnique: () => Effect.succeed(settings.member ?? null) },
      circleAgentWorkspaceModel: { findMany: () => Effect.succeed(settings.workspace ?? []) },
      organization: {
        findUnique: () => Effect.succeed({ circleAgentProvider: settings.winning ?? null }),
      },
    } as never),
    Layer.succeed(RedisClientService, {
      get: () => Effect.succeed(null),
      set: () => Effect.succeed(true),
    } as never),
    KeyValueStore.layerMemory,
    Layer.succeed(UserModelCredentialsProvider, {
      getCredentials: ({
        credentialsType,
        accountId,
      }: {
        readonly credentialsType: ModelProvider;
        readonly accountId: string;
      }) =>
        Array.contains(stale ?? [], credentialsType) ||
        Array.contains(pool.unlistable ?? [], accountId)
          ? Effect.fail(new LocalModelCredentialsStaleError({ provider: credentialsType }))
          : Effect.succeed(Option.some({ id: accountId })),
      listAccounts: ({ credentialsType }: { readonly credentialsType: ModelProvider }) =>
        Effect.succeed(
          Array.contains(connected, credentialsType)
            ? [
                {
                  id: `${credentialsType}-credentials`,
                  provider: credentialsType,
                  createdAt: new Date(0),
                  refreshFailedAt: Option.none(),
                  limitedUntil: Option.none(),
                  session: Option.none(),
                  weekly: Option.none(),
                  usingExtraUsage: false,
                  usageObservedAt: Option.none(),
                },
              ]
            : [],
        ),
      recordUsage: () => Effect.void,
      markLimited: () => Effect.void,
      markRevoked: () => Effect.void,
      fetchAccountUsage: () => Effect.succeed(Option.none()),
      refreshAccountIdentity: () => Effect.succeed(false),
      listModels: (provider: ModelProvider, specifics: { readonly id: string }) =>
        Effect.succeed(
          Array.filter(
            specifics.id.endsWith("-credentials")
              ? (models ?? [CLAUDE_MODEL, CODEX_MODEL])
              : (pool.modelsByAccount?.[specifics.id] ?? pool.models ?? POOL_MODELS),
            (model) => model.provider === provider,
          ),
        ),
      beginOauth: () => Effect.die("beginOauth is not stubbed in tests"),
      completeOauth: () => Effect.die("completeOauth is not stubbed in tests"),
      pollDeviceAuth: () => Effect.die("pollDeviceAuth is not stubbed in tests"),
    } as never),
  );

const withEmptyConfig = Effect.withConfigProvider(ConfigProvider.fromMap(new Map()));

const resetLookups = Effect.sync(() => {
  credentialLookups.length = 0;
  poolReads.length = 0;
});

const REQUESTER = Option.some({ memberId: MEMBER_ID, userId: USER_ID });

const resolveWith = (options: Partial<ResolveCircleAgentModelOptions> = {}) =>
  resolveCircleAgentModel({
    organizationId: ORGANIZATION_ID,
    requester: REQUESTER,
    pool: "first",
    ...options,
  });

const resolve = Effect.map(resolveWith(), ({ primary }) => primary);

const failureOf = (options: Partial<ResolveCircleAgentModelOptions> = {}) =>
  resolveWith(options).pipe(
    Effect.catchTag("PrismaConnectionError", Effect.die),
    Effect.catchTag("UserModelCredentialsProviderError", Effect.die),
    Effect.flip,
  );

const resolveFailure = failureOf();

const BOTH = [ModelProvider.AnthropicClaudeCode, ModelProvider.OpenAICodex];

describe("resolveCircleAgentModel member path", () => {
  it.effect("runs on the member's own subscription when the workspace has no pool", () =>
    Effect.gen(function* () {
      yield* resetLookups;

      const resolution = yield* resolveWith();

      expect(resolution.primary).toMatchObject({
        model: CLAUDE_MODEL,
        modelProvider: ModelProvider.AnthropicClaudeCode,
        reasoningEffort: "medium",
        owner: MEMBER,
        accountId: Option.none(),
        modelOwner: "member",
        source: "default",
      });
      expect(resolution.fallback).toStrictEqual(Option.none());
      expect(resolution.poolFallbackReason).toStrictEqual(Option.some("pool_empty"));
      expect(credentialLookups).toHaveLength(0);
    }).pipe(withEmptyConfig, Effect.provide(modelLayer({ connected: BOTH }))),
  );

  it.effect("runs on Codex when that is the only model the member connected", () =>
    Effect.gen(function* () {
      const route = yield* resolve;

      expect(route).toMatchObject({ model: CODEX_MODEL, modelProvider: ModelProvider.OpenAICodex });
    }).pipe(
      withEmptyConfig,
      Effect.provide(modelLayer({ connected: [ModelProvider.OpenAICodex] })),
    ),
  );

  it.effect("prefers Opus 5.5 at medium over the first listed model", () =>
    Effect.gen(function* () {
      const route = yield* resolve;

      expect(route).toMatchObject({ model: OPUS_55, reasoningEffort: "medium", source: "default" });
    }).pipe(
      withEmptyConfig,
      Effect.provide(modelLayer({ connected: BOTH, models: [CLAUDE_MODEL, OPUS_55, CODEX_MODEL] })),
    ),
  );

  it.effect("never runs on the cheap model even when it is listed first", () =>
    Effect.gen(function* () {
      const route = yield* resolve;

      expect(route).toMatchObject({ model: CLAUDE_MODEL });
    }).pipe(
      withEmptyConfig,
      Effect.provide(
        modelLayer({
          connected: [ModelProvider.AnthropicClaudeCode],
          models: [HAIKU, CLAUDE_MODEL],
        }),
      ),
    ),
  );

  it.effect("fails with none when the member has no model connected and the pool is skipped", () =>
    Effect.gen(function* () {
      yield* resetLookups;

      const error = yield* failureOf({ pool: "skip" });

      expect(error._tag).toBe("CircleAgentModelUnavailableError");
      expect(error.reason).toBe("none");
      expect(credentialLookups).toStrictEqual([
        { where: { userId: USER_ID, provider: undefined }, select: { refreshFailedAt: true } },
      ]);
    }).pipe(withEmptyConfig, Effect.provide(modelLayer({ connected: [] }))),
  );

  it.effect("fails with stale when every connected model needs a new sign-in", () =>
    Effect.gen(function* () {
      const error = yield* resolveFailure;

      expect(error._tag).toBe("CircleAgentModelUnavailableError");
      expect(error.reason).toBe("stale");
    }).pipe(
      withEmptyConfig,
      Effect.provide(
        modelLayer({
          connected: BOTH,
          stale: BOTH,
          rows: [{ refreshFailedAt: FAILED_AT }, { refreshFailedAt: FAILED_AT }],
        }),
      ),
    ),
  );

  it.effect("uses a healthy model when only another one needs a new sign-in", () =>
    Effect.gen(function* () {
      const route = yield* resolve;

      expect(route).toMatchObject({ modelProvider: ModelProvider.OpenAICodex });
    }).pipe(
      withEmptyConfig,
      Effect.provide(modelLayer({ connected: BOTH, stale: [ModelProvider.AnthropicClaudeCode] })),
    ),
  );

  it.effect("never falls back to a platform model when no member model is usable", () =>
    Effect.gen(function* () {
      const error = yield* resolveFailure;

      expect(error._tag).toBe("CircleAgentModelUnavailableError");
      expect(error.reason).toBe("pool_unavailable");
    }).pipe(
      withEmptyConfig,
      Effect.provide(
        modelLayer({
          connected: BOTH,
          models: [],
          rows: [{ refreshFailedAt: null }, { refreshFailedAt: null }],
        }),
      ),
    ),
  );
});

const withSettings = (settings: Settings, connected: ReadonlyArray<ModelProvider> = BOTH) =>
  Effect.provide(modelLayer({ connected, models: ALL_MODELS, settings }));

describe("resolveCircleAgentModel member settings", () => {
  it.effect("prefers the member's own model and effort", () =>
    Effect.gen(function* () {
      const route = yield* resolve;

      expect(route).toMatchObject({
        model: CODEX_MAX,
        modelProvider: ModelProvider.OpenAICodex,
        reasoningEffort: "high",
        source: "member",
      });
    }).pipe(
      withEmptyConfig,
      withSettings({
        member: {
          provider: ModelProvider.OpenAICodex,
          modelId: "gpt-5.6",
          reasoningEffort: "high",
        },
        workspace: [
          {
            provider: ModelProvider.AnthropicClaudeCode,
            modelId: "claude-opus-5",
            reasoningEffort: "medium",
          },
        ],
      }),
    ),
  );

  it.effect("falls through a member model that is no longer listed to the workspace default", () =>
    Effect.gen(function* () {
      const route = yield* resolve;

      expect(route).toMatchObject({
        model: CLAUDE_OPUS,
        reasoningEffort: "high",
        source: "workspace",
      });
    }).pipe(
      withEmptyConfig,
      withSettings({
        member: {
          provider: ModelProvider.AnthropicClaudeCode,
          modelId: "claude-retired-4",
          reasoningEffort: null,
        },
        workspace: [
          {
            provider: ModelProvider.AnthropicClaudeCode,
            modelId: "claude-opus-5",
            reasoningEffort: "high",
          },
        ],
      }),
    ),
  );

  it.effect("tries the winning provider's workspace default before the other one", () =>
    Effect.gen(function* () {
      const route = yield* resolve;

      expect(route).toMatchObject({ model: CODEX_MAX, modelProvider: ModelProvider.OpenAICodex });
    }).pipe(
      withEmptyConfig,
      withSettings({
        winning: ModelProvider.OpenAICodex,
        workspace: [
          {
            provider: ModelProvider.AnthropicClaudeCode,
            modelId: "claude-opus-5",
            reasoningEffort: null,
          },
          { provider: ModelProvider.OpenAICodex, modelId: "gpt-5.6", reasoningEffort: null },
        ],
      }),
    ),
  );

  it.effect("uses the other provider's default when the member has not connected the winner", () =>
    Effect.gen(function* () {
      const route = yield* resolve;

      expect(route).toMatchObject({ model: CLAUDE_OPUS });
    }).pipe(
      withEmptyConfig,
      withSettings(
        {
          winning: ModelProvider.OpenAICodex,
          workspace: [
            {
              provider: ModelProvider.AnthropicClaudeCode,
              modelId: "claude-opus-5",
              reasoningEffort: null,
            },
            { provider: ModelProvider.OpenAICodex, modelId: "gpt-5.6", reasoningEffort: null },
          ],
        },
        [ModelProvider.AnthropicClaudeCode],
      ),
    ),
  );

  it.effect("runs at medium when the stored effort is unsupported", () =>
    Effect.gen(function* () {
      const claude = yield* resolve.pipe(
        withSettings({
          member: {
            provider: ModelProvider.AnthropicClaudeCode,
            modelId: "claude-sonnet-5",
            reasoningEffort: "xhigh",
          },
        }),
      );
      const codex = yield* resolve.pipe(
        withSettings({
          member: {
            provider: ModelProvider.OpenAICodex,
            modelId: "gpt-5.6",
            reasoningEffort: "low",
          },
        }),
      );

      expect(claude).toMatchObject({ model: CLAUDE_MODEL, reasoningEffort: "medium" });
      expect(codex).toMatchObject({ model: CODEX_MAX, reasoningEffort: "medium" });
    }).pipe(withEmptyConfig),
  );

  it.effect("skips fixture model ids", () =>
    Effect.gen(function* () {
      const route = yield* resolve;

      expect(route).toMatchObject({ model: CLAUDE_MODEL });
    }).pipe(
      withEmptyConfig,
      withSettings({
        member: {
          provider: ModelProvider.AnthropicClaudeCode,
          modelId: "fixture:echo",
          reasoningEffort: null,
        },
      }),
    ),
  );

  it.effect("runs on a listed fixture model where fixture models are on", () =>
    Effect.gen(function* () {
      const route = yield* resolve;

      expect(route).toMatchObject({
        kind: "subscription",
        model: { id: "fixture:circle-reply", provider: "AnthropicClaudeCode" },
        modelProvider: ModelProvider.AnthropicClaudeCode,
        reasoningEffort: "medium",
        owner: MEMBER,
        modelOwner: "member",
      });
    }).pipe(
      Effect.withConfigProvider(
        ConfigProvider.fromMap(
          new Map([
            ["AGENT_FIXTURE_MODELS", "true"],
            ["IN_PLAYWRIGHT", "true"],
          ]),
        ),
      ),
      withSettings(
        {
          member: {
            provider: ModelProvider.AnthropicClaudeCode,
            modelId: "fixture:circle-reply",
            reasoningEffort: null,
          },
        },
        [],
      ),
    ),
  );

  it.effect("orders the default by the winning provider", () =>
    Effect.gen(function* () {
      const route = yield* resolve;

      expect(route).toMatchObject({ model: CODEX_MODEL, modelProvider: ModelProvider.OpenAICodex });
    }).pipe(withEmptyConfig, withSettings({ winning: ModelProvider.OpenAICodex })),
  );
});

const withPool = (pool: PoolFixture, options: Partial<ModelLayerOptions> = {}) =>
  Effect.provide(modelLayer({ connected: BOTH, ...options, pool }));

const TEAM = workspaceAuth("team-claude");

const TEAM_CODEX = workspaceAuth("team-codex", { provider: ModelProvider.OpenAICodex });

describe("resolveCircleAgentModel pool", () => {
  it.effect("runs on a workspace account first, at Opus 5.5 and medium", () =>
    Effect.gen(function* () {
      const resolution = yield* resolveWith();

      expect(resolution.primary).toMatchObject({
        model: OPUS_55,
        modelProvider: ModelProvider.AnthropicClaudeCode,
        reasoningEffort: "medium",
        owner: WORKSPACE,
        accountId: Option.some("team-claude"),
        modelOwner: "workspace",
        source: "default",
      });
      expect(resolution.poolFallbackReason).toStrictEqual(Option.none());
      expect(
        Option.map(resolution.fallback, ({ modelOwner, owner }) => ({ modelOwner, owner })),
      ).toStrictEqual(Option.some({ modelOwner: "member", owner: MEMBER }));
    }).pipe(withEmptyConfig, withPool({ owned: [TEAM] })),
  );

  it.effect("uses a shared account only once no workspace account has headroom", () =>
    Effect.gen(function* () {
      const route = yield* resolve;

      expect(route).toMatchObject({
        owner: CredentialOwner.User({ userId: SHARER_ID }),
        accountId: Option.some("mia-claude"),
        modelOwner: "shared",
      });
    }).pipe(
      withEmptyConfig,
      withPool({
        owned: [workspaceAuth("limited", { limitedUntil: LIMITED_UNTIL })],
        shares: [sharedAccount("mia-claude")],
      }),
    ),
  );

  it.effect("tries the workspace's preferred provider's pool first", () =>
    Effect.gen(function* () {
      const route = yield* resolve;

      expect(route).toMatchObject({
        model: SOL_61,
        modelProvider: ModelProvider.OpenAICodex,
        reasoningEffort: "medium",
        accountId: Option.some("team-codex"),
      });
    }).pipe(
      withEmptyConfig,
      withPool({ owned: [TEAM, TEAM_CODEX] }, { settings: { winning: ModelProvider.OpenAICodex } }),
    ),
  );

  it.effect("uses the other provider's pool before the member's own subscription", () =>
    Effect.gen(function* () {
      const route = yield* resolve;

      expect(route).toMatchObject({
        modelProvider: ModelProvider.AnthropicClaudeCode,
        modelOwner: "workspace",
      });
    }).pipe(
      withEmptyConfig,
      withPool({ owned: [TEAM] }, { settings: { winning: ModelProvider.OpenAICodex } }),
    ),
  );

  it.effect("runs the configured workspace model on a pool account at its stored effort", () =>
    Effect.gen(function* () {
      const route = yield* resolve;

      expect(route).toMatchObject({
        model: CLAUDE_MODEL,
        reasoningEffort: "high",
        modelOwner: "workspace",
        source: "workspace",
      });
    }).pipe(
      withEmptyConfig,
      withPool(
        { owned: [TEAM] },
        {
          settings: {
            workspace: [
              {
                provider: ModelProvider.AnthropicClaudeCode,
                modelId: "claude-sonnet-5",
                reasoningEffort: "high",
              },
            ],
          },
        },
      ),
    ),
  );

  it.effect("ignores a member override on a pool route and keeps it for the fallback", () =>
    Effect.gen(function* () {
      const resolution = yield* resolveWith();

      expect(resolution.primary).toMatchObject({ model: OPUS_55, modelOwner: "workspace" });
      expect(
        Option.map(resolution.fallback, ({ model, source }) => ({ model, source })),
      ).toStrictEqual(Option.some({ model: CODEX_MODEL, source: "member" }));
    }).pipe(
      withEmptyConfig,
      withPool(
        { owned: [TEAM] },
        {
          settings: {
            member: {
              provider: ModelProvider.OpenAICodex,
              modelId: "gpt-5.6-luna",
              reasoningEffort: null,
            },
          },
        },
      ),
    ),
  );

  it.effect("matches a dated snapshot of the preferred model and never the cheap one", () =>
    Effect.gen(function* () {
      const dated = yield* resolve.pipe(
        withPool({
          owned: [TEAM],
          models: [HAIKU, { ...OPUS_55, id: "claude-opus-5-5-20261001" }],
        }),
      );
      const cheapFirst = yield* resolve.pipe(
        withPool({ owned: [TEAM], models: [HAIKU, CLAUDE_MODEL] }),
      );

      expect(dated.model.id).toBe("claude-opus-5-5-20261001");
      expect(cheapFirst.model).toStrictEqual(CLAUDE_MODEL);
    }).pipe(withEmptyConfig),
  );

  it.effect("has no fallback when the member has no subscription of their own", () =>
    Effect.gen(function* () {
      const resolution = yield* resolveWith();

      expect(resolution.primary.modelOwner).toBe("workspace");
      expect(resolution.fallback).toStrictEqual(Option.none());
    }).pipe(withEmptyConfig, withPool({ owned: [TEAM] }, { connected: [] })),
  );

  it.effect("names why the pool could not run when the member's subscription takes over", () =>
    Effect.gen(function* () {
      const limited = yield* resolveWith().pipe(
        withPool({ owned: [workspaceAuth("limited", { limitedUntil: LIMITED_UNTIL })] }),
      );
      const lapsed = yield* resolveWith().pipe(
        withPool({ owned: [workspaceAuth("lapsed", { refreshFailedAt: FAILED_AT })] }),
      );

      expect(limited.primary.modelOwner).toBe("member");
      expect(limited.poolFallbackReason).toStrictEqual(Option.some("pool_limited"));
      expect(lapsed.poolFallbackReason).toStrictEqual(Option.some("pool_lapsed"));
    }).pipe(withEmptyConfig),
  );

  it.effect("runs an unprompted turn on the pool with no member fallback", () =>
    Effect.gen(function* () {
      const resolution = yield* resolveWith({ requester: Option.none() });

      expect(resolution.primary).toMatchObject({ modelOwner: "workspace" });
      expect(resolution.fallback).toStrictEqual(Option.none());
    }).pipe(withEmptyConfig, withPool({ owned: [TEAM] })),
  );

  it.effect("tells the asker the workspace needs a subscription when neither can run", () =>
    Effect.gen(function* () {
      yield* resetLookups;

      const empty = yield* failureOf().pipe(withPool({}, { connected: [] }));
      const limited = yield* failureOf().pipe(
        withPool(
          { owned: [workspaceAuth("limited", { limitedUntil: LIMITED_UNTIL })] },
          { connected: [] },
        ),
      );
      const lapsed = yield* failureOf().pipe(
        withPool(
          { owned: [workspaceAuth("lapsed", { refreshFailedAt: FAILED_AT })] },
          { connected: [] },
        ),
      );

      expect([empty.reason, limited.reason, lapsed.reason]).toStrictEqual([
        "pool_unavailable",
        "pool_unavailable",
        "pool_unavailable",
      ]);
      expect(credentialLookups).toHaveLength(3);
    }).pipe(withEmptyConfig),
  );

  it.effect("fails with pool_unavailable when nobody is asking and the pool is empty", () =>
    Effect.gen(function* () {
      yield* resetLookups;

      const error = yield* failureOf({ requester: Option.none() });

      expect(error.reason).toBe("pool_unavailable");
      expect(credentialLookups).toHaveLength(0);
    }).pipe(withEmptyConfig, withPool({})),
  );

  it.effect("skips the pool entirely when asked to", () =>
    Effect.gen(function* () {
      yield* resetLookups;

      const resolution = yield* resolveWith({ pool: "skip" });

      expect(resolution.primary).toMatchObject({ modelOwner: "member", owner: MEMBER });
      expect(resolution.fallback).toStrictEqual(Option.none());
      expect(resolution.poolFallbackReason).toStrictEqual(Option.none());
      expect(poolReads).toHaveLength(0);
    }).pipe(withEmptyConfig, withPool({ owned: [TEAM] })),
  );
});

const MEMBER_FALLBACK = {
  kind: "subscription",
  model: CODEX_MODEL,
  modelProvider: ModelProvider.OpenAICodex,
  reasoningEffort: "medium",
  owner: MEMBER,
  accountId: Option.none(),
  modelOwner: "member",
  source: "default",
} as unknown as CircleAgentModelRoute;

const nextRoute = nextCircleAgentRoute({
  organizationId: ORGANIZATION_ID,
  failedAccountId: "team-claude",
  fallback: Option.some(MEMBER_FALLBACK),
});

describe("nextCircleAgentRoute", () => {
  it.effect("moves to another pool account and never back to the one that failed", () =>
    Effect.gen(function* () {
      const next = yield* nextRoute;

      expect(Option.map(next, ({ accountId }) => accountId)).toStrictEqual(
        Option.some(Option.some("team-claude-2")),
      );
    }).pipe(withEmptyConfig, withPool({ owned: [TEAM, workspaceAuth("team-claude-2")] })),
  );

  it.effect("moves to the member's own subscription once the pool has nothing left", () =>
    Effect.gen(function* () {
      const next = yield* nextRoute;

      expect(next).toStrictEqual(Option.some(MEMBER_FALLBACK));
    }).pipe(withEmptyConfig, withPool({ owned: [TEAM] })),
  );

  it.effect("keeps the fallback when the pool can't be read", () =>
    Effect.gen(function* () {
      const next = yield* nextRoute;

      expect(next).toStrictEqual(Option.some(MEMBER_FALLBACK));
    }).pipe(withEmptyConfig, withPool({ owned: [TEAM], unreadable: true })),
  );
});

describe("poolRoute", () => {
  it.effect("pins the selected account and skips the excluded one", () =>
    Effect.gen(function* () {
      const route = yield* poolRoute({
        organizationId: ORGANIZATION_ID,
        provider: ModelProvider.AnthropicClaudeCode,
        configured: Option.none(),
        exclude: HashSet.make("team-claude"),
      });

      expect(Option.map(route, ({ accountId, owner }) => ({ accountId, owner }))).toStrictEqual(
        Option.some({ accountId: Option.some("team-claude-2"), owner: WORKSPACE }),
      );
    }).pipe(withEmptyConfig, withPool({ owned: [TEAM, workspaceAuth("team-claude-2")] })),
  );

  it.effect("finds nothing for a provider the pool has no account for", () =>
    Effect.gen(function* () {
      const route = yield* poolRoute({
        organizationId: ORGANIZATION_ID,
        provider: ModelProvider.OpenAICodex,
        configured: Option.none(),
        exclude: HashSet.empty(),
      });

      expect(route).toStrictEqual(Option.none());
    }).pipe(withEmptyConfig, withPool({ owned: [TEAM] })),
  );

  it.effect("moves past a pool account whose models fail to load", () =>
    Effect.gen(function* () {
      const route = yield* poolRoute({
        organizationId: ORGANIZATION_ID,
        provider: ModelProvider.AnthropicClaudeCode,
        configured: Option.none(),
        exclude: HashSet.empty(),
      });

      expect(Option.map(route, ({ accountId, model }) => ({ accountId, model }))).toStrictEqual(
        Option.some({ accountId: Option.some("team-claude-2"), model: OPUS_55 }),
      );
    }).pipe(
      withEmptyConfig,
      withPool({ owned: [TEAM, workspaceAuth("team-claude-2")], unlistable: ["team-claude"] }),
    ),
  );

  it.effect("runs the configured model on whichever pool account lists it", () =>
    Effect.gen(function* () {
      const route = yield* poolRoute({
        organizationId: ORGANIZATION_ID,
        provider: ModelProvider.AnthropicClaudeCode,
        configured: Option.some({
          provider: ModelProvider.AnthropicClaudeCode,
          modelId: "claude-sonnet-5",
          reasoningEffort: "high",
        }),
        exclude: HashSet.empty(),
      });

      expect(Option.getOrUndefined(route)).toMatchObject({
        accountId: Option.some("team-claude-2"),
        model: CLAUDE_MODEL,
        reasoningEffort: "high",
        source: "workspace",
      });
    }).pipe(
      withEmptyConfig,
      withPool({
        owned: [TEAM, workspaceAuth("team-claude-2")],
        modelsByAccount: { "team-claude": [OPUS_55], "team-claude-2": [OPUS_55, CLAUDE_MODEL] },
      }),
    ),
  );

  it.effect("falls back to the first listed model when the configured one is gone", () =>
    Effect.gen(function* () {
      const route = yield* poolRoute({
        organizationId: ORGANIZATION_ID,
        provider: ModelProvider.AnthropicClaudeCode,
        configured: Option.some({
          provider: ModelProvider.AnthropicClaudeCode,
          modelId: "claude-retired-4",
          reasoningEffort: "high",
        }),
        exclude: HashSet.empty(),
      });

      expect(Option.getOrUndefined(route)).toMatchObject({
        model: CLAUDE_OPUS,
        reasoningEffort: "medium",
        source: "default",
      });
    }).pipe(withEmptyConfig, withPool({ owned: [TEAM], models: [CLAUDE_OPUS, CLAUDE_MODEL] })),
  );
});

describe("poolGap", () => {
  it.effect("tells an empty pool from a lapsed or limited one", () =>
    Effect.gen(function* () {
      const empty = yield* poolGap(ORGANIZATION_ID).pipe(withPool({}));
      const lapsed = yield* poolGap(ORGANIZATION_ID).pipe(
        withPool({ shares: [sharedAccount("mia-claude", { refreshFailedAt: FAILED_AT })] }),
      );
      const limited = yield* poolGap(ORGANIZATION_ID).pipe(
        withPool({ owned: [workspaceAuth("limited", { limitedUntil: LIMITED_UNTIL })] }),
      );

      expect([empty, lapsed, limited]).toStrictEqual(["pool_empty", "pool_lapsed", "pool_limited"]);
    }),
  );
});
