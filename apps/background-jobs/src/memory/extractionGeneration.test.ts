import type { MemoryExtractionSource } from "@reintersect/agent-memory";
import type { MemorySubscriptionRoute } from "#memory/subscriptionExtraction";
import type { MemorySubscriptionServices } from "#memory/types";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient, KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider } from "@reintersect/database";
import { AiObservabilityDisabled, RedisClientService } from "@reintersect/effect/services";
import { UserModelCredentialsTestLayer } from "@reintersect/effect/test";
import { Effect, Layer, Redacted } from "effect";
import { vi } from "vitest";
import { attemptMemoryExtraction } from "#memory/extractionGeneration";

interface ModelMockCall {
  readonly call: string;
  readonly routeKind: string;
  readonly model?: string;
}

const modelMocks = vi.hoisted(() => ({
  calls: [] as ReadonlyArray<ModelMockCall>,
  wires: [] as unknown[],
  fallbackReasons: [] as ReadonlyArray<string | undefined>,
}));

vi.mock("#memory/model", async () => {
  const { Effect: EffectRuntime } = await import("effect");
  const respond = (call: string, route: { readonly kind: string; readonly model?: string }) =>
    EffectRuntime.sync(() => {
      const index = modelMocks.calls.length;
      const fallbackReason = modelMocks.fallbackReasons[index];
      const subscription = route.kind === "subscription" && fallbackReason === undefined;

      modelMocks.calls = [...modelMocks.calls, { call, routeKind: route.kind, model: route.model }];

      return {
        call,
        route: subscription ? "subscription" : "openrouter",
        provider: subscription ? "OpenAICodex" : "OpenRouter",
        model: "test-memory-model",
        promptVersion: "test-prompt",
        reasoningEffort: "low" as const,
        usage: { inputTokens: 100 + index, outputTokens: 10, cacheReportingExclusive: false },
        costUsd: null,
        durationMs: 5,
        fallbackReason,
        wire: modelMocks.wires.shift(),
      };
    });

  return {
    extractMemories: ({ route }: { readonly route: { readonly kind: string } }) =>
      respond("initial", route),
    repairMemoryExtraction: ({ route }: { readonly route: { readonly kind: string } }) =>
      respond("repair", route),
  };
});

const SOURCE: MemoryExtractionSource = {
  mode: { personalExtraction: true, sourceKind: "agent_chat" },
  currentDate: "2026-09-14",
  workspace: { name: "Reintersect", profile: null },
  people: [{ handle: "m1", name: "Bruno", isOwner: true }],
  peopleProfiles: [],
  members: [],
  circles: [],
  repositories: [],
  existingMemories: [],
  priorMessages: [],
  newMessages: [
    {
      handle: "s1",
      from: "m1",
      role: "person",
      observedOn: "2026-09-14T09:00:00.000Z",
      context: false,
      evidenceFor: null,
      repositoryHandle: null,
      text: "I moved to Lisbon this month and I am still unpacking boxes.",
      servingRequestOf: null,
    },
  ],
  identities: {
    organizationId: "org-1",
    members: [{ handle: "m1", memberId: "member-1" }],
    circleIds: [],
    repositoryIds: [],
    memoryIds: [],
    messageIds: [
      {
        handle: "s1",
        kind: "agentConversation",
        conversationId: "conversation-1",
        messageId: "message-1",
        eventId: "event-1",
        authorMemberId: "member-1",
      },
    ],
  },
};

const PRIVATE_SOURCE: MemoryExtractionSource = {
  ...SOURCE,
  mode: { personalExtraction: false, sourceKind: "circle_conversation", privateSource: true },
  people: [{ handle: "m1", name: "Bruno", isOwner: false }],
  circles: [{ handle: "c1", name: "Leads", isPrimary: true, profile: null }],
  newMessages: SOURCE.newMessages.map((message) => ({
    ...message,
    text: "We move the billing job to 06:00 UTC from the week of 21 September.",
  })),
  identities: { ...SOURCE.identities, circleIds: [{ handle: "c1", teamId: "team-private" }] },
};

const PRIVATE_WITHOUT_CIRCLE: MemoryExtractionSource = {
  ...PRIVATE_SOURCE,
  circles: [],
  identities: { ...PRIVATE_SOURCE.identities, circleIds: [] },
};

const PRIVATE_WORKSPACE_WIRE = {
  memories: [
    {
      text: "The billing job runs at 06:00 UTC from the week of 21 September 2026.",
      kind: "knowledge" as const,
      scope: { kind: "workspace" },
      aboutMember: null,
      validUntil: null,
      dueOn: null,
      tag: null,
      operation: "add" as const,
      supersedes: null,
      sources: [{ messageHandle: "s1", quote: null }],
      salience: "detail",
      entities: [],
      relations: [],
    },
  ],
  clarifications: [],
};

interface WireScope {
  readonly kind: string;
  readonly memberHandle?: string;
  readonly circleHandle?: string;
}

const memory = (scope: WireScope) => ({
  text: "Bruno moved to Lisbon in September 2026 and is still unpacking boxes.",
  kind: "personal" as const,
  scope,
  aboutMember: scope.memberHandle ?? null,
  validUntil: null,
  operation: "add" as const,
  supersedes: null,
  sources: [{ messageHandle: "s1", quote: null }],
  salience: "detail",
  entities: [],
  relations: [],
});

const VALID_WIRE = {
  memories: [memory({ kind: "member", memberHandle: "m1" })],
  clarifications: [],
};
const INVALID_WIRE = {
  memories: [memory({ kind: "circle", circleHandle: "c9" })],
  clarifications: [],
};

const SUBSCRIPTION_ROUTE = {
  kind: "subscription",
  userId: "usr_1",
  modelProvider: ModelProvider.OpenAICodex,
  model: { provider: ModelProvider.OpenAICodex, id: "gpt-5.6-luna", displayName: "GPT-5.6-Luna" },
  reasoningEffort: "low",
} as const satisfies Omit<MemorySubscriptionRoute, "services">;

const testLayer = Layer.mergeAll(
  AiObservabilityDisabled,
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
    Layer.provide(FetchHttpClient.layer),
  ),
  Layer.succeed(RedisClientService, {} as never),
  KeyValueStore.layerMemory,
  UserModelCredentialsTestLayer,
);

interface RunOptions {
  readonly source?: MemoryExtractionSource;
  readonly wires: ReadonlyArray<unknown>;
  readonly subscription?: boolean;
  readonly openRouterModel?: string;
  readonly fallbackReasons?: ReadonlyArray<string | undefined>;
}

const run = ({
  fallbackReasons = [],
  openRouterModel,
  source = SOURCE,
  subscription = false,
  wires,
}: RunOptions) =>
  Effect.gen(function* () {
    const services = yield* Effect.context<MemorySubscriptionServices>();
    const openRouterRoute =
      openRouterModel === undefined
        ? undefined
        : ({ kind: "openrouter", model: openRouterModel, reasoningEffort: "low" } as const);

    modelMocks.calls = [];
    modelMocks.fallbackReasons = fallbackReasons;
    modelMocks.wires.length = 0;
    modelMocks.wires.push(...wires);

    return yield* attemptMemoryExtraction({
      now: new Date("2026-09-14T12:00:00.000Z"),
      route: subscription ? { ...SUBSCRIPTION_ROUTE, services } : openRouterRoute,
      source,
    });
  }).pipe(Effect.provide(testLayer));

const calledAs = (calls: ReadonlyArray<ModelMockCall>) =>
  calls.map(({ call, routeKind }) => `${call}:${routeKind}`);

describe("attemptMemoryExtraction", () => {
  it.effect("repairs a validation failure exactly once", () =>
    Effect.gen(function* () {
      const result = yield* run({ wires: [INVALID_WIRE, VALID_WIRE] });

      expect(calledAs(modelMocks.calls)).toEqual(["initial:openrouter", "repair:openrouter"]);
      expect(result.repairAttempted).toBe(true);
      expect(result.decoded.operations).toHaveLength(1);
      expect(result.decoded.operations[0]?.memory.scope).toMatchObject({
        kind: "member",
        memberId: "member-1",
      });
    }),
  );

  it.effect("keeps the OpenRouter model override when it repairs", () =>
    Effect.gen(function* () {
      const result = yield* run({
        openRouterModel: "openai/gpt-5.6-luna",
        wires: [INVALID_WIRE, VALID_WIRE],
      });

      expect(result.repairAttempted).toBe(true);
      expect(modelMocks.calls.map(({ model }) => model)).toEqual([
        "openai/gpt-5.6-luna",
        "openai/gpt-5.6-luna",
      ]);
    }),
  );

  it.effect("drops what the repair could not fix", () =>
    Effect.gen(function* () {
      const result = yield* run({ wires: [INVALID_WIRE, INVALID_WIRE] });

      expect(calledAs(modelMocks.calls)).toEqual(["initial:openrouter", "repair:openrouter"]);
      expect(result.repairAttempted).toBe(true);
      expect(result.decoded.operations).toHaveLength(0);
      expect(result.decoded.dropped.invalid).toBe(1);
    }),
  );

  it.effect("keeps a private source's workspace fact in its circle with one model call", () =>
    Effect.gen(function* () {
      const result = yield* run({ source: PRIVATE_SOURCE, wires: [PRIVATE_WORKSPACE_WIRE] });

      expect(calledAs(modelMocks.calls)).toEqual(["initial:openrouter"]);
      expect(result.repairAttempted).toBe(false);
      expect(result.decoded.operations.map((operation) => operation.memory.scope)).toEqual([
        { kind: "circle", organizationId: "org-1", teamId: "team-private" },
      ]);
    }),
  );

  it.effect("drops a private source's workspace fact when no circle is offered, unrepaired", () =>
    Effect.gen(function* () {
      const result = yield* run({
        source: PRIVATE_WITHOUT_CIRCLE,
        wires: [PRIVATE_WORKSPACE_WIRE],
      });

      expect(calledAs(modelMocks.calls)).toEqual(["initial:openrouter"]);
      expect(result.repairAttempted).toBe(false);
      expect(result.decoded.operations).toEqual([]);
      expect(result.decoded.dropped.invalid).toBe(1);
    }),
  );

  it.effect("keeps a clean extraction to one model call", () =>
    Effect.gen(function* () {
      const result = yield* run({ wires: [VALID_WIRE] });

      expect(calledAs(modelMocks.calls)).toEqual(["initial:openrouter"]);
      expect(result.repairAttempted).toBe(false);
      expect(result.calls).toHaveLength(1);
      expect(result.usage).toMatchObject({ inputTokens: 100, outputTokens: 10 });
      expect(result.billedTo).toBe("reintersect");
      expect(result.provider).toBe("OpenRouter");
      expect(result.fallbackReason).toBeUndefined();
    }),
  );

  it.effect("sums the usage of both calls and keeps the last call's fields", () =>
    Effect.gen(function* () {
      const result = yield* run({ wires: [INVALID_WIRE, VALID_WIRE] });

      expect(result.calls).toHaveLength(2);
      expect(result.usage).toMatchObject({ inputTokens: 201, outputTokens: 20 });
      expect(result.model).toBe(result.calls[1]?.model);
      expect(result.provider).toBe(result.calls[1]?.provider);
      expect(result.reasoningEffort).toBe(result.calls[1]?.reasoningEffort);
      expect(result.costUsd).toBe(result.calls[1]?.costUsd);
    }),
  );

  it.effect("sends the repair back to the subscription the initial call ran on", () =>
    Effect.gen(function* () {
      const result = yield* run({ wires: [INVALID_WIRE, VALID_WIRE], subscription: true });

      expect(calledAs(modelMocks.calls)).toEqual(["initial:subscription", "repair:subscription"]);
      expect(result.billedTo).toBe("member_subscription");
      expect(result.fallbackReason).toBeUndefined();
    }),
  );

  it.effect("sends the repair to OpenRouter once the initial call fell back", () =>
    Effect.gen(function* () {
      const result = yield* run({
        wires: [INVALID_WIRE, VALID_WIRE],
        subscription: true,
        fallbackReasons: ["usage_limit"],
      });

      expect(calledAs(modelMocks.calls)).toEqual(["initial:subscription", "repair:openrouter"]);
      expect(result.billedTo).toBe("reintersect");
      expect(result.fallbackReason).toBe("usage_limit");
    }),
  );
});
