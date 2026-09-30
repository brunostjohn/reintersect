import type { ModelDetails } from "@reintersect/effect/schema";
import type { MemoryRouteConversation, ResolveConversationMemoryRouteOptions } from "#memory/route";
import type {
  MemoryConversationEvent,
  MemoryConversationOwner,
  MemoryModelRoute,
} from "#memory/types";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider, PrismaService } from "@reintersect/database";
import { LocalModelCredentialsStaleError } from "@reintersect/effect/errors";
import { RedisClientService, UserModelCredentialsProvider } from "@reintersect/effect/services";
import { Array, ConfigProvider, Context, Effect, Layer, Option } from "effect";
import {
  memoryGenerationRoute,
  memoryOpenRouterFallback,
  resolveConversationMemoryRoute,
} from "#memory/route";

const ORGANIZATION_ID = "route-organization";
const OTHER_ORGANIZATION_ID = "route-other-organization";
const CONVERSATION_ID = "route-conversation";
const OWNER_MEMBER_ID = "route-owner-member";
const OWNER_USER_ID = "route-owner-user";
const TEAMMATE_MEMBER_ID = "route-teammate-member";
const TEAMMATE_USER_ID = "route-teammate-user";
const TURN_AT = new Date("2026-09-14T09:00:00.000Z");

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
  reasoningEfforts: ["low", "medium", "high"],
};

const OWNER: MemoryConversationOwner = {
  memberId: OWNER_MEMBER_ID,
  orgId: ORGANIZATION_ID,
  userId: OWNER_USER_ID,
};

interface TriggerMemberRow {
  readonly deactivated: boolean;
  readonly organizationId: string;
  readonly userId: string;
}

const TEAMMATE: TriggerMemberRow = {
  deactivated: false,
  organizationId: ORGANIZATION_ID,
  userId: TEAMMATE_USER_ID,
};

const memberLookups: string[] = [];

const conversationRow = (
  overrides?: Partial<MemoryRouteConversation>,
): MemoryRouteConversation => ({
  id: CONVERSATION_ID,
  member: { deactivated: false, userId: OWNER_USER_ID },
  memberId: OWNER_MEMBER_ID,
  modelId: null,
  modelProvider: null,
  organizationId: ORGANIZATION_ID,
  ...overrides,
});

interface AssistantTurnOptions {
  readonly modelProvider: ModelProvider | null;
  readonly sortPath: string;
  readonly triggeredById: string | null;
}

const assistantTurn = ({
  modelProvider,
  sortPath,
  triggeredById,
}: AssistantTurnOptions): MemoryConversationEvent => ({
  id: `${CONVERSATION_ID}-${sortPath}`,
  sortPath,
  userMessage: null,
  assistantMessage: {
    id: `${CONVERSATION_ID}-${sortPath}-message`,
    message: { parts: [] },
    triggeredById,
    modelProvider,
    createdAt: TURN_AT,
  },
  systemEvent: null,
});

const RedisStub = Layer.succeed(RedisClientService, {
  get: () => Effect.succeed(null),
  set: () => Effect.succeed(true),
} as never);

const memberStub = (member: TriggerMemberRow | null) =>
  Layer.succeed(PrismaService, {
    member: {
      findUnique: ({ where }: { where: { readonly id: string } }) =>
        Effect.sync(() => {
          memberLookups.push(where.id);

          return member;
        }),
    },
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

interface RouteLayerOptions {
  readonly connected?: ReadonlyArray<ModelProvider>;
  readonly member?: TriggerMemberRow | null;
  readonly models?: ReadonlyArray<ModelDetails>;
  readonly stale?: ReadonlyArray<ModelProvider>;
}

const routeLayer = (options?: RouteLayerOptions) =>
  Layer.mergeAll(
    memberStub(options?.member ?? null),
    RedisStub,
    KeyValueStore.layerMemory,
    credentialsStub({
      connected: options?.connected ?? BOTH_SUBSCRIPTIONS,
      models: options?.models ?? [CLAUDE_MODEL, CODEX_MODEL],
      stale: options?.stale ?? [],
    }),
  );

const carriesSubscriptionServices = (route: MemoryModelRoute) =>
  route.kind === "subscription" &&
  Option.isSome(Context.getOption(route.services, RedisClientService)) &&
  Option.isSome(Context.getOption(route.services, KeyValueStore.KeyValueStore)) &&
  Option.isSome(Context.getOption(route.services, UserModelCredentialsProvider));

const withRouteConfig = (entries: Record<string, string>) =>
  Effect.withConfigProvider(ConfigProvider.fromMap(new Map(Object.entries(entries))));

const resetLookups = Effect.sync(() => {
  memberLookups.length = 0;
});

const generationRoute = (options: ResolveConversationMemoryRouteOptions) =>
  resolveConversationMemoryRoute(options).pipe(Effect.map(Option.getOrThrow));

describe("resolveConversationMemoryRoute", () => {
  it.effect("bills the member who triggered the newest assistant message", () =>
    Effect.gen(function* () {
      yield* resetLookups;

      const resolved = yield* generationRoute({
        conversation: conversationRow({
          modelId: CODEX_MODEL.id,
          modelProvider: "AnthropicClaudeCode",
        }),
        events: [
          assistantTurn({
            modelProvider: "AnthropicClaudeCode",
            sortPath: "a1",
            triggeredById: OWNER_MEMBER_ID,
          }),
          assistantTurn({
            modelProvider: "OpenAICodex",
            sortPath: "a2",
            triggeredById: TEAMMATE_MEMBER_ID,
          }),
        ],
        owner: OWNER,
      });

      expect(memberLookups).toEqual([TEAMMATE_MEMBER_ID]);
      expect(resolved.fallbackReason).toBeUndefined();
      expect(resolved.route.kind).toBe("subscription");
      expect(resolved.route).toMatchObject({
        modelProvider: ModelProvider.AnthropicClaudeCode,
        userId: TEAMMATE_USER_ID,
      });
      expect(carriesSubscriptionServices(resolved.route)).toBe(true);
    }).pipe(withRouteConfig({}), Effect.provide(routeLayer({ member: TEAMMATE }))),
  );

  it.effect("prefers Anthropic even when the turn itself ran on a Codex model", () =>
    Effect.gen(function* () {
      const resolved = yield* generationRoute({
        conversation: conversationRow({
          modelId: CODEX_MODEL.id,
          modelProvider: "OpenAICodex",
        }),
        events: [
          assistantTurn({ modelProvider: "OpenAICodex", sortPath: "a1", triggeredById: null }),
        ],
        owner: OWNER,
      });

      expect(resolved.fallbackReason).toBeUndefined();
      expect(resolved.route).toMatchObject({
        model: CLAUDE_MODEL,
        modelProvider: ModelProvider.AnthropicClaudeCode,
        reasoningEffort: "low",
        userId: OWNER_USER_ID,
      });
    }).pipe(withRouteConfig({}), Effect.provide(routeLayer())),
  );

  it.effect("runs on Codex when that is the only subscription the member holds", () =>
    Effect.gen(function* () {
      const resolved = yield* generationRoute({
        conversation: conversationRow({
          modelId: CLAUDE_MODEL.id,
          modelProvider: "AnthropicClaudeCode",
        }),
        events: [],
        owner: OWNER,
      });

      expect(resolved.fallbackReason).toBeUndefined();
      expect(resolved.route).toMatchObject({
        model: CODEX_MODEL,
        modelProvider: ModelProvider.OpenAICodex,
        userId: OWNER_USER_ID,
      });
    }).pipe(
      withRouteConfig({}),
      Effect.provide(routeLayer({ connected: [ModelProvider.OpenAICodex] })),
    ),
  );

  it.effect("runs on Anthropic when that is the only subscription the member holds", () =>
    Effect.gen(function* () {
      const resolved = yield* generationRoute({
        conversation: conversationRow({
          modelId: CODEX_MODEL.id,
          modelProvider: "OpenAICodex",
        }),
        events: [],
        owner: OWNER,
      });

      expect(resolved.fallbackReason).toBeUndefined();
      expect(resolved.route).toMatchObject({
        model: CLAUDE_MODEL,
        modelProvider: ModelProvider.AnthropicClaudeCode,
        userId: OWNER_USER_ID,
      });
    }).pipe(
      withRouteConfig({}),
      Effect.provide(routeLayer({ connected: [ModelProvider.AnthropicClaudeCode] })),
    ),
  );

  it.effect("moves to Codex when the Anthropic credentials no longer read", () =>
    Effect.gen(function* () {
      const resolved = yield* generationRoute({
        conversation: conversationRow({
          modelId: CLAUDE_MODEL.id,
          modelProvider: "AnthropicClaudeCode",
        }),
        events: [],
        owner: OWNER,
      });

      expect(resolved.fallbackReason).toBeUndefined();
      expect(resolved.route).toMatchObject({
        model: CODEX_MODEL,
        modelProvider: ModelProvider.OpenAICodex,
        userId: OWNER_USER_ID,
      });
    }).pipe(
      withRouteConfig({}),
      Effect.provide(routeLayer({ stale: [ModelProvider.AnthropicClaudeCode] })),
    ),
  );

  it.effect("bills the owner when the newest turn records no trigger member", () =>
    Effect.gen(function* () {
      yield* resetLookups;

      const resolved = yield* generationRoute({
        conversation: conversationRow({ modelId: CLAUDE_MODEL.id }),
        events: [
          assistantTurn({
            modelProvider: "AnthropicClaudeCode",
            sortPath: "a1",
            triggeredById: null,
          }),
        ],
        owner: OWNER,
      });

      expect(memberLookups).toEqual([]);
      expect(resolved.route.kind).toBe("subscription");
      expect(resolved.route).toMatchObject({
        model: CLAUDE_MODEL,
        modelProvider: "AnthropicClaudeCode",
        reasoningEffort: "low",
        userId: OWNER_USER_ID,
      });
      expect(carriesSubscriptionServices(resolved.route)).toBe(true);
    }).pipe(withRouteConfig({}), Effect.provide(routeLayer())),
  );

  it.effect("stays on OpenRouter when no turn and no conversation names a provider", () =>
    Effect.gen(function* () {
      yield* resetLookups;

      const resolved = yield* generationRoute({
        conversation: conversationRow(),
        events: [assistantTurn({ modelProvider: null, sortPath: "a1", triggeredById: null })],
        owner: OWNER,
      });

      expect(memberLookups).toEqual([]);
      expect(resolved).toEqual({ route: { kind: "openrouter" }, fallbackReason: "no_trigger" });
    }).pipe(withRouteConfig({}), Effect.provide(routeLayer())),
  );

  it.effect("stays on OpenRouter when the trigger member is deactivated", () =>
    Effect.gen(function* () {
      const resolved = yield* generationRoute({
        conversation: conversationRow({ modelProvider: "AnthropicClaudeCode" }),
        events: [
          assistantTurn({
            modelProvider: "AnthropicClaudeCode",
            sortPath: "a1",
            triggeredById: TEAMMATE_MEMBER_ID,
          }),
        ],
        owner: OWNER,
      });

      expect(resolved).toEqual({
        route: { kind: "openrouter" },
        fallbackReason: "member_deactivated",
      });
    }).pipe(
      withRouteConfig({}),
      Effect.provide(routeLayer({ member: { ...TEAMMATE, deactivated: true } })),
    ),
  );

  it.effect("stays on OpenRouter when the trigger member belongs to another workspace", () =>
    Effect.gen(function* () {
      const resolved = yield* generationRoute({
        conversation: conversationRow({ modelProvider: "AnthropicClaudeCode" }),
        events: [
          assistantTurn({
            modelProvider: "AnthropicClaudeCode",
            sortPath: "a1",
            triggeredById: TEAMMATE_MEMBER_ID,
          }),
        ],
        owner: OWNER,
      });

      expect(resolved).toEqual({
        route: { kind: "openrouter" },
        fallbackReason: "member_deactivated",
      });
    }).pipe(
      withRouteConfig({}),
      Effect.provide(
        routeLayer({ member: { ...TEAMMATE, organizationId: OTHER_ORGANIZATION_ID } }),
      ),
    ),
  );

  it.effect("stays on OpenRouter when the member holds neither subscription", () =>
    Effect.gen(function* () {
      const resolved = yield* generationRoute({
        conversation: conversationRow({ modelProvider: "AnthropicClaudeCode" }),
        events: [],
        owner: OWNER,
      });

      expect(resolved).toEqual({
        route: { kind: "openrouter" },
        fallbackReason: "credentials_missing",
      });
    }).pipe(withRouteConfig({}), Effect.provide(routeLayer({ connected: [] }))),
  );

  it.effect("stays on OpenRouter when the live model list has nothing to run", () =>
    Effect.gen(function* () {
      const resolved = yield* generationRoute({
        conversation: conversationRow({ modelProvider: "AnthropicClaudeCode" }),
        events: [],
        owner: OWNER,
      });

      expect(resolved).toEqual({
        route: { kind: "openrouter" },
        fallbackReason: "model_unavailable",
      });
    }).pipe(withRouteConfig({}), Effect.provide(routeLayer({ models: [] }))),
  );

  it.effect("skips the generation when the turn ran on a fixture model", () =>
    Effect.gen(function* () {
      const resolved = yield* resolveConversationMemoryRoute({
        conversation: conversationRow({
          modelId: "fixture:echo",
          modelProvider: "AnthropicClaudeCode",
        }),
        events: [],
        owner: OWNER,
      });

      expect(resolved).toEqual(Option.none());
    }).pipe(
      withRouteConfig({ AGENT_FIXTURE_MODELS: "1", APP_STAGE: "local-dev" }),
      Effect.provide(routeLayer()),
    ),
  );

  it.effect("stays on OpenRouter while subscription routing is switched off", () =>
    Effect.gen(function* () {
      yield* resetLookups;

      const resolved = yield* generationRoute({
        conversation: conversationRow({
          modelId: CLAUDE_MODEL.id,
          modelProvider: "AnthropicClaudeCode",
        }),
        events: [
          assistantTurn({
            modelProvider: "AnthropicClaudeCode",
            sortPath: "a1",
            triggeredById: TEAMMATE_MEMBER_ID,
          }),
        ],
        owner: OWNER,
      });

      expect(memberLookups).toEqual([]);
      expect(resolved).toEqual({
        route: { kind: "openrouter" },
        fallbackReason: "routing_disabled",
      });
    }).pipe(
      withRouteConfig({ AI_MEMORY_SUBSCRIPTION_ROUTING_ENABLED: "false" }),
      Effect.provide(routeLayer({ member: TEAMMATE })),
    ),
  );
});

describe("memoryGenerationRoute", () => {
  it("skips a fixture model resolution instead of paying a provider for it", () => {
    expect(memoryGenerationRoute(memoryOpenRouterFallback("fixture_model"))).toEqual(Option.none());
  });

  it("keeps every other resolution", () => {
    const resolution = memoryOpenRouterFallback("credentials_missing");

    expect(memoryGenerationRoute(resolution)).toEqual(Option.some(resolution));
  });
});
