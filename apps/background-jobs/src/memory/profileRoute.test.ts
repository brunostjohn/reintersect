import type { MemoryScopeMember } from "@reintersect/agent-memory";
import type { ModelDetails } from "@reintersect/effect/schema";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider, PrismaService } from "@reintersect/database";
import { LocalModelCredentialsStaleError } from "@reintersect/effect/errors";
import { RedisClientService, UserModelCredentialsProvider } from "@reintersect/effect/services";
import { Array, ConfigProvider, Effect, Layer, Option } from "effect";
import { resolveMemberProfileRoute } from "#memory/profileRoute";

const ORGANIZATION_ID = "profile-route-organization";
const MEMBER_ID = "profile-route-member";
const USER_ID = "profile-route-user";

const CLAUDE_MODEL: ModelDetails = {
  provider: "AnthropicClaudeCode",
  id: "claude-haiku-4-5",
  displayName: "Claude Haiku 4.5",
  createdAt: "2025-10-01T00:00:00Z",
  reasoningEfforts: ["low", "medium", "high"],
};

const CODEX_MODEL: ModelDetails = {
  provider: "OpenAICodex",
  id: "gpt-5.6-luna",
  displayName: "GPT-5.6-Luna",
  reasoningEfforts: ["medium", "high"],
};

const SCOPE: MemoryScopeMember = {
  kind: "member",
  organizationId: ORGANIZATION_ID,
  memberId: MEMBER_ID,
};

interface ProfileMemberRow {
  readonly deactivated: boolean;
  readonly userId: string;
}

const MEMBER: ProfileMemberRow = { deactivated: false, userId: USER_ID };

const memberLookups: string[] = [];
const conversationLookups: string[] = [];

interface PrismaStubOptions {
  readonly member: ProfileMemberRow | null;
  readonly modelProvider: ModelProvider | null;
}

const prismaStub = ({ member, modelProvider }: PrismaStubOptions) =>
  Layer.succeed(PrismaService, {
    member: {
      findUnique: ({ where }: { where: { readonly id: string } }) =>
        Effect.sync(() => {
          memberLookups.push(where.id);

          return member;
        }),
    },
    memberAgentConversation: {
      findFirst: ({ where }: { where: { readonly memberId: string } }) =>
        Effect.sync(() => {
          conversationLookups.push(where.memberId);

          return modelProvider === null ? null : { modelProvider };
        }),
    },
  } as never);

const RedisStub = Layer.succeed(RedisClientService, {
  get: () => Effect.succeed(null),
  set: () => Effect.succeed(true),
} as never);

const BOTH_SUBSCRIPTIONS: ReadonlyArray<ModelProvider> = [
  ModelProvider.AnthropicClaudeCode,
  ModelProvider.OpenAICodex,
];

interface CredentialsStubOptions {
  readonly connected: ReadonlyArray<ModelProvider>;
  readonly models: ReadonlyArray<ModelDetails>;
  readonly stale: ReadonlyArray<ModelProvider>;
}

const storedCredentials = (provider: ModelProvider, connected: ReadonlyArray<ModelProvider>) =>
  Array.contains(connected, provider)
    ? Option.some({ id: `${provider}-credentials` })
    : Option.none<{ readonly id: string }>();

const storedAccounts = (provider: ModelProvider, connected: ReadonlyArray<ModelProvider>) =>
  Array.contains(connected, provider)
    ? [
        {
          id: `${provider}-credentials`,
          provider,
          createdAt: new Date(0),
          refreshFailedAt: Option.none(),
          limitedUntil: Option.none(),
          session: Option.none(),
          weekly: Option.none(),
          usingExtraUsage: false,
          usageObservedAt: Option.none(),
        },
      ]
    : [];

const credentialsStub = ({ connected, models, stale }: CredentialsStubOptions) =>
  Layer.succeed(UserModelCredentialsProvider, {
    getCredentials: ({ credentialsType }: { readonly credentialsType: ModelProvider }) =>
      Array.contains(stale, credentialsType)
        ? Effect.fail(new LocalModelCredentialsStaleError({ provider: credentialsType }))
        : Effect.succeed(storedCredentials(credentialsType, connected)),
    listAccounts: ({ credentialsType }: { readonly credentialsType: ModelProvider }) =>
      Effect.succeed(storedAccounts(credentialsType, connected)),
    recordUsage: () => Effect.void,
    markLimited: () => Effect.void,
    markRevoked: () => Effect.void,
    fetchAccountUsage: () => Effect.succeed(Option.none()),
    refreshAccountIdentity: () => Effect.succeed(false),
    listModels: (provider: ModelProvider) =>
      Effect.succeed(Array.filter(models, (model) => model.provider === provider)),
    beginOauth: () => Effect.die("beginOauth is not stubbed in tests"),
    completeOauth: () => Effect.die("completeOauth is not stubbed in tests"),
    pollDeviceAuth: () => Effect.die("pollDeviceAuth is not stubbed in tests"),
  } as never);

interface ProfileRouteLayerOptions {
  readonly connected?: ReadonlyArray<ModelProvider>;
  readonly member?: ProfileMemberRow | null;
  readonly models?: ReadonlyArray<ModelDetails>;
  readonly modelProvider?: ModelProvider | null;
  readonly stale?: ReadonlyArray<ModelProvider>;
}

const profileRouteLayer = (options?: ProfileRouteLayerOptions) =>
  Layer.mergeAll(
    prismaStub({
      member: options?.member === undefined ? MEMBER : options.member,
      modelProvider:
        options?.modelProvider === undefined ? "AnthropicClaudeCode" : options.modelProvider,
    }),
    RedisStub,
    KeyValueStore.layerMemory,
    credentialsStub({
      connected: options?.connected ?? BOTH_SUBSCRIPTIONS,
      models: options?.models ?? [CLAUDE_MODEL, CODEX_MODEL],
      stale: options?.stale ?? [],
    }),
  );

const withRouteConfig = (entries: Record<string, string>) =>
  Effect.withConfigProvider(ConfigProvider.fromMap(new Map(Object.entries(entries))));

const resetLookups = Effect.sync(() => {
  memberLookups.length = 0;
  conversationLookups.length = 0;
});

const generationRoute = (scope: MemoryScopeMember) =>
  resolveMemberProfileRoute({ scope }).pipe(Effect.map(Option.getOrThrow));

describe("resolveMemberProfileRoute", () => {
  it.effect("bills the member for a profile on their own subscription", () =>
    Effect.gen(function* () {
      yield* resetLookups;

      const resolved = yield* generationRoute(SCOPE);

      expect(memberLookups).toEqual([MEMBER_ID]);
      expect(conversationLookups).toEqual([MEMBER_ID]);
      expect(resolved.fallbackReason).toBeUndefined();
      expect(resolved.route).toMatchObject({
        kind: "subscription",
        modelProvider: ModelProvider.AnthropicClaudeCode,
        reasoningEffort: "low",
        userId: USER_ID,
      });
    }).pipe(withRouteConfig({}), Effect.provide(profileRouteLayer())),
  );

  it.effect("prefers Anthropic when the newest conversation ran on Codex", () =>
    Effect.gen(function* () {
      const resolved = yield* generationRoute(SCOPE);

      expect(resolved.fallbackReason).toBeUndefined();
      expect(resolved.route).toMatchObject({
        kind: "subscription",
        model: CLAUDE_MODEL,
        modelProvider: ModelProvider.AnthropicClaudeCode,
        userId: USER_ID,
      });
    }).pipe(
      withRouteConfig({}),
      Effect.provide(profileRouteLayer({ modelProvider: ModelProvider.OpenAICodex })),
    ),
  );

  it.effect("runs on Codex when that is the only subscription the member holds", () =>
    Effect.gen(function* () {
      const resolved = yield* generationRoute(SCOPE);

      expect(resolved.fallbackReason).toBeUndefined();
      expect(resolved.route).toMatchObject({
        kind: "subscription",
        model: CODEX_MODEL,
        modelProvider: ModelProvider.OpenAICodex,
        userId: USER_ID,
      });
    }).pipe(
      withRouteConfig({}),
      Effect.provide(profileRouteLayer({ connected: [ModelProvider.OpenAICodex] })),
    ),
  );

  it.effect("moves to Codex when the Anthropic credentials no longer read", () =>
    Effect.gen(function* () {
      const resolved = yield* generationRoute(SCOPE);

      expect(resolved.fallbackReason).toBeUndefined();
      expect(resolved.route).toMatchObject({
        kind: "subscription",
        model: CODEX_MODEL,
        modelProvider: ModelProvider.OpenAICodex,
        userId: USER_ID,
      });
    }).pipe(
      withRouteConfig({}),
      Effect.provide(profileRouteLayer({ stale: [ModelProvider.AnthropicClaudeCode] })),
    ),
  );

  it.effect("stays on OpenRouter when the member never ran a conversation on a provider", () =>
    Effect.gen(function* () {
      const resolved = yield* generationRoute(SCOPE);

      expect(resolved).toEqual({ route: { kind: "openrouter" }, fallbackReason: "no_trigger" });
    }).pipe(withRouteConfig({}), Effect.provide(profileRouteLayer({ modelProvider: null }))),
  );

  it.effect("stays on OpenRouter when the member is gone", () =>
    Effect.gen(function* () {
      yield* resetLookups;

      const resolved = yield* generationRoute(SCOPE);

      expect(conversationLookups).toEqual([]);
      expect(resolved).toEqual({
        route: { kind: "openrouter" },
        fallbackReason: "member_deactivated",
      });
    }).pipe(withRouteConfig({}), Effect.provide(profileRouteLayer({ member: null }))),
  );

  it.effect("stays on OpenRouter when the member is deactivated", () =>
    Effect.gen(function* () {
      const resolved = yield* generationRoute(SCOPE);

      expect(resolved).toEqual({
        route: { kind: "openrouter" },
        fallbackReason: "member_deactivated",
      });
    }).pipe(
      withRouteConfig({}),
      Effect.provide(profileRouteLayer({ member: { ...MEMBER, deactivated: true } })),
    ),
  );

  it.effect("stays on OpenRouter when the member holds neither subscription", () =>
    Effect.gen(function* () {
      const resolved = yield* generationRoute(SCOPE);

      expect(resolved).toEqual({
        route: { kind: "openrouter" },
        fallbackReason: "credentials_missing",
      });
    }).pipe(withRouteConfig({}), Effect.provide(profileRouteLayer({ connected: [] }))),
  );

  it.effect("stays on OpenRouter when the live model list has nothing to run", () =>
    Effect.gen(function* () {
      const resolved = yield* generationRoute(SCOPE);

      expect(resolved).toEqual({
        route: { kind: "openrouter" },
        fallbackReason: "model_unavailable",
      });
    }).pipe(withRouteConfig({}), Effect.provide(profileRouteLayer({ models: [] }))),
  );

  it.effect("stays on OpenRouter when every listed model is a fixture", () =>
    Effect.gen(function* () {
      const resolved = yield* generationRoute(SCOPE);

      expect(resolved).toEqual({
        route: { kind: "openrouter" },
        fallbackReason: "model_unavailable",
      });
    }).pipe(
      withRouteConfig({ AGENT_FIXTURE_MODELS: "1", APP_STAGE: "local-dev" }),
      Effect.provide(
        profileRouteLayer({
          models: [{ ...CLAUDE_MODEL, id: "fixture:echo", displayName: "Fixture: Echo" }],
        }),
      ),
    ),
  );

  it.effect("stays on OpenRouter while subscription routing is switched off", () =>
    Effect.gen(function* () {
      yield* resetLookups;

      const resolved = yield* generationRoute(SCOPE);

      expect(memberLookups).toEqual([]);
      expect(resolved).toEqual({
        route: { kind: "openrouter" },
        fallbackReason: "routing_disabled",
      });
    }).pipe(
      withRouteConfig({ AI_MEMORY_SUBSCRIPTION_ROUTING_ENABLED: "false" }),
      Effect.provide(profileRouteLayer()),
    ),
  );
});
