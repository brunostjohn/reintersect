import type { ModelDetails, ReasoningEffort } from "@reintersect/effect/schema";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider, PrismaService } from "@reintersect/database";
import { LocalModelCredentialsStaleError } from "@reintersect/effect/errors";
import { RedisClientService, UserModelCredentialsProvider } from "@reintersect/effect/services";
import { Array, ConfigProvider, Effect, Layer, Option } from "effect";
import { resolveCircleAgentModel } from "./model";

const USER_ID = "circle-agent-model-user";
const MEMBER_ID = "circle-agent-model-member";
const ORGANIZATION_ID = "circle-agent-model-org";
const FAILED_AT = new Date("2026-09-20T09:00:00.000Z");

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

const ALL_MODELS = [CLAUDE_MODEL, CODEX_MODEL, CLAUDE_OPUS, CODEX_MAX];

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

interface ModelLayerOptions {
  readonly connected: ReadonlyArray<ModelProvider>;
  readonly models?: ReadonlyArray<ModelDetails>;
  readonly stale?: ReadonlyArray<ModelProvider>;
  readonly rows?: ReadonlyArray<CredentialRow>;
  readonly settings?: Settings;
}

const credentialLookups: unknown[] = [];

const modelLayer = ({ connected, models, stale, rows, settings = {} }: ModelLayerOptions) =>
  Layer.mergeAll(
    Layer.succeed(PrismaService, {
      thirdPartyModelAuth: {
        findMany: (args: unknown) =>
          Effect.sync(() => {
            credentialLookups.push(args);

            return rows ?? [];
          }),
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
      getCredentials: ({ credentialsType }: { readonly credentialsType: ModelProvider }) =>
        Array.contains(stale ?? [], credentialsType)
          ? Effect.fail(new LocalModelCredentialsStaleError({ provider: credentialsType }))
          : Effect.succeed(
              Array.contains(connected, credentialsType)
                ? Option.some({ id: `${credentialsType}-credentials` })
                : Option.none(),
            ),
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
      listModels: (provider: ModelProvider) =>
        Effect.succeed(
          Array.filter(
            models ?? [CLAUDE_MODEL, CODEX_MODEL],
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
});

const resolve = resolveCircleAgentModel({
  userId: USER_ID,
  memberId: MEMBER_ID,
  organizationId: ORGANIZATION_ID,
});

const resolveFailure = resolve.pipe(
  Effect.catchTag("PrismaConnectionError", Effect.die),
  Effect.flip,
);

describe("resolveCircleAgentModel", () => {
  it.effect("returns the member's own model on their own credentials", () =>
    Effect.gen(function* () {
      yield* resetLookups;

      const route = yield* resolve;

      expect(route.kind).toBe("subscription");
      expect(route).toMatchObject({
        model: CLAUDE_MODEL,
        modelProvider: ModelProvider.AnthropicClaudeCode,
        reasoningEffort: "low",
        userId: USER_ID,
      });
      expect(credentialLookups).toHaveLength(0);
    }).pipe(
      withEmptyConfig,
      Effect.provide(
        modelLayer({
          connected: [ModelProvider.AnthropicClaudeCode, ModelProvider.OpenAICodex],
        }),
      ),
    ),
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

  it.effect("fails with none when the member has no model connected", () =>
    Effect.gen(function* () {
      yield* resetLookups;

      const error = yield* resolveFailure;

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
          connected: [ModelProvider.AnthropicClaudeCode, ModelProvider.OpenAICodex],
          stale: [ModelProvider.AnthropicClaudeCode, ModelProvider.OpenAICodex],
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
      Effect.provide(
        modelLayer({
          connected: [ModelProvider.AnthropicClaudeCode, ModelProvider.OpenAICodex],
          stale: [ModelProvider.AnthropicClaudeCode],
        }),
      ),
    ),
  );

  it.effect("never falls back to a platform model when no member model is usable", () =>
    Effect.gen(function* () {
      const error = yield* resolveFailure;

      expect(error._tag).toBe("CircleAgentModelUnavailableError");
      expect(error.reason).toBe("none");
    }).pipe(
      withEmptyConfig,
      Effect.provide(
        modelLayer({
          connected: [ModelProvider.AnthropicClaudeCode, ModelProvider.OpenAICodex],
          models: [],
          rows: [{ refreshFailedAt: null }, { refreshFailedAt: null }],
        }),
      ),
    ),
  );
});

const BOTH = [ModelProvider.AnthropicClaudeCode, ModelProvider.OpenAICodex];

const withSettings = (settings: Settings, connected: ReadonlyArray<ModelProvider> = BOTH) =>
  Effect.provide(modelLayer({ connected, models: ALL_MODELS, settings }));

describe("resolveCircleAgentModel settings", () => {
  it.effect("prefers the member's own model and effort", () =>
    Effect.gen(function* () {
      const route = yield* resolve;

      expect(route).toMatchObject({
        model: CODEX_MAX,
        modelProvider: ModelProvider.OpenAICodex,
        reasoningEffort: "high",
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

      expect(route).toMatchObject({ model: CLAUDE_OPUS, reasoningEffort: "medium" });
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
            reasoningEffort: "medium",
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

  it.effect("falls back to the preferred effort when the stored one is unsupported", () =>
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

      expect(claude).toMatchObject({ model: CLAUDE_MODEL, reasoningEffort: "low" });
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
        reasoningEffort: "low",
        userId: USER_ID,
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

  it.effect("orders the default fallback by the winning provider", () =>
    Effect.gen(function* () {
      const route = yield* resolve;

      expect(route).toMatchObject({ model: CODEX_MODEL, modelProvider: ModelProvider.OpenAICodex });
    }).pipe(withEmptyConfig, withSettings({ winning: ModelProvider.OpenAICodex })),
  );
});
