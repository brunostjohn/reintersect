import type {
  MemoryEntityWrite,
  MemoryExtractionSource,
  MemoryNearDuplicateResult,
  MemoryRecordOperation,
  MemoryRelationWrite,
  MemorySalience,
  MemoryScope,
  MemoryValidationIssue,
} from "@reintersect/agent-memory";
import type {
  MemoryExtractionAnalyticsContext,
  RunMemoryExtractionOptions,
} from "#memory/runExtraction";
import type { MemoryModelRoute, MemorySubscriptionServices } from "#memory/types";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { GenericError } from "@reintersect/effect/errors";
import {
  AiObservabilityDisabled,
  RedisClientService,
  TypeSafe,
} from "@reintersect/effect/services";
import {
  AnalyticsTestLayer,
  PosthogTest,
  UserModelCredentialsTestLayer,
} from "@reintersect/effect/test";
import { Array, ConfigProvider, Effect, Exit, Layer, Option, Ref } from "effect";
import { vi } from "vitest";
import { runMemoryExtraction } from "#memory/runExtraction";
import { SearchSyncScheduler } from "#services/searchSync";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";
import { TypeSafeUnconfiguredTestLayer } from "#testFixtures/typeSafe";

const CONVERSATION_ID = "run-extraction-conversation";
const ORGANIZATION_ID = "run-extraction-organization";
const MEMBER_ID = "run-extraction-member";
const USER_ID = "run-extraction-user";
const DROPPED_BY_DECODE = 1;
const DROPPED_BY_STORE = 2;
const EXISTING_MEMORY_ID = "run-extraction-existing";
const RECORDED_AT = new Date("2026-09-14T09:00:00.000Z");

const MEMBER_SCOPE: MemoryScope = {
  kind: "member",
  organizationId: ORGANIZATION_ID,
  memberId: MEMBER_ID,
};

interface AdditionOptions {
  readonly entities?: ReadonlyArray<MemoryEntityWrite>;
  readonly relations?: ReadonlyArray<MemoryRelationWrite>;
  readonly salience?: MemorySalience;
  readonly text: string;
}

const addition = ({
  entities = [],
  relations = [],
  salience = "detail",
  text,
}: AdditionOptions): MemoryRecordOperation => ({
  operation: "add",
  memory: {
    scope: MEMBER_SCOPE,
    kind: "personal",
    text,
    salience,
    aboutMemberId: MEMBER_ID,
    validUntil: null,
    dueAt: null,
    tag: null,
    entities,
    relations,
    provenance: [],
    extractionVersion: null,
    recordedAt: RECORDED_AT,
  },
});

const entity = (name: string): MemoryEntityWrite => ({
  name,
  normalizedName: name.toLowerCase(),
  type: "person",
  memberId: null,
  aliases: [],
});

const owns = (subject: string, object: string): MemoryRelationWrite => ({
  subjectName: subject,
  subjectNormalized: subject.toLowerCase(),
  relation: "owns",
  objectName: object,
  objectNormalized: object.toLowerCase(),
});

const CORE_CAP_ISSUE: MemoryValidationIssue = {
  code: "core_salience_cap",
  severity: "normalisable",
  path: ["memories", 3, "salience"],
  message: "A run keeps at most ten core memories",
};

const near = { results: [] as ReadonlyArray<MemoryNearDuplicateResult> };

const attempts = vi.hoisted(() => ({
  billedTo: "reintersect",
  fallbackReason: undefined as string | undefined,
  issues: [] as unknown[],
  operations: [] as unknown[],
  provider: "OpenRouter",
  routes: [] as unknown[],
  triggers: [] as unknown[],
}));

vi.mock("#memory/extractionGeneration", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return {
    attemptMemoryExtraction: ({
      route,
      trigger,
    }: {
      readonly route: unknown;
      readonly trigger: unknown;
    }) =>
      EffectRuntime.sync(() => {
        attempts.routes.push(route);
        attempts.triggers.push(trigger);

        return {
          billedTo: attempts.billedTo,
          calls: [],
          decoded: {
            dropped: { blockedByForget: 0, duplicate: 0, invalid: 0, secret: 1 },
            issues: attempts.issues,
            operations: attempts.operations,
          },
          fallbackReason: attempts.fallbackReason,
          model: "test-memory-model",
          promptVersion: "test-prompt",
          provider: attempts.provider,
          repairAttempted: false,
          usage: {},
        };
      }),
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
      text: "I moved to Lisbon this month.",
      servingRequestOf: null,
    },
  ],
  identities: {
    organizationId: ORGANIZATION_ID,
    members: [{ handle: "m1", memberId: MEMBER_ID }],
    circleIds: [],
    repositoryIds: [],
    memoryIds: [],
    messageIds: [
      {
        handle: "s1",
        kind: "agentConversation",
        authorMemberId: MEMBER_ID,
        conversationId: CONVERSATION_ID,
        messageId: null,
        eventId: null,
      },
    ],
  },
};

const testLayer = Layer.mergeAll(
  AiObservabilityDisabled,
  AnalyticsTestLayer,
  UserModelCredentialsTestLayer,
  Layer.succeed(KeyValueStore.KeyValueStore, {} as never),
  Layer.succeed(OpenRouterClient.OpenRouterClient, {} as never),
  Layer.succeed(RedisClientService, {} as never),
  Layer.succeed(PrismaService, { agentMemory: { findMany: () => Effect.succeed([]) } } as never),
  Layer.succeed(AgentMemory, {
    contradictions: { record: (rows: ReadonlyArray<unknown>) => Effect.succeed(rows.length) },
    nearDuplicates: () => Effect.succeed(near.results),
    record: ({ operations }: { readonly operations: ReadonlyArray<MemoryRecordOperation> }) =>
      Effect.succeed({
        added: Array.filterMap(operations, (operation, index) =>
          operation.operation === "add"
            ? Option.some({ id: `run-extraction-recorded-${index}` })
            : Option.none(),
        ),
        blockedByForget: 0,
        droppedSecret: DROPPED_BY_STORE,
        skippedDuplicate: 0,
        superseded: Array.filterMap(operations, (operation) =>
          operation.operation === "supersede"
            ? Option.some({ previousId: operation.supersedesId, newId: "run-extraction-new" })
            : Option.none(),
        ),
        supersedeRaced: 0,
        touchedScopes: [],
      }),
  } as never),
  MemorySchedulingNoop,
  TypeSafeUnconfiguredTestLayer,
  Layer.succeed(SearchSyncScheduler, {
    scheduleAgentConversationMessagesSync: () => Effect.void,
    scheduleAssetSync: () => Effect.void,
    scheduleCallTranscriptSync: () => Effect.void,
    scheduleLinkSync: () => Effect.void,
    schedulePostSync: () => Effect.void,
    schedulePostDecisionSync: () => Effect.void,
    scheduleMemorySync: () => Effect.void,
    scheduleMemoriesSync: () => Effect.void,
  }),
);

const ANALYTICS: MemoryExtractionAnalyticsContext = {
  codingConversation: false,
  conversationId: CONVERSATION_ID,
  insertId: "run-extraction-insert",
  sourceKind: "agentConversation",
  toolEvidenceChars: 0,
  toolEvidenceParts: 0,
  trigger: "turn",
  windowTruncated: false,
};

const subscriptionRoute = Effect.map(
  Effect.context<MemorySubscriptionServices>(),
  (services): MemoryModelRoute => ({
    kind: "subscription",
    userId: USER_ID,
    modelProvider: "AnthropicClaudeCode",
    model: { provider: "AnthropicClaudeCode", id: "claude-haiku-4-5", displayName: "Haiku" },
    reasoningEffort: "low",
    services,
  }),
);

const runExtraction = (overrides?: Partial<RunMemoryExtractionOptions<never, never>>) =>
  runMemoryExtraction({
    advanceCursor: Effect.void,
    analytics: ANALYTICS,
    now: new Date("2026-09-14T09:00:00.000Z"),
    organizationId: ORGANIZATION_ID,
    owner: Option.some({ memberId: MEMBER_ID, orgId: ORGANIZATION_ID, userId: USER_ID }),
    source: SOURCE,
    ...overrides,
  });

const capturedExtraction = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const events = yield* posthog.getCapturedEvents;

  return Array.findLast(events, ({ event }) => event === "agent_memory_extracted").pipe(
    Option.getOrUndefined,
  );
});

const capturedGate = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const events = yield* posthog.getCapturedEvents;

  return Array.filter(events, ({ event }) => event === "memory_extraction_gated");
});

const jevAnswering = (probability: number) =>
  Layer.succeed(
    TypeSafe,
    TypeSafe.make({
      isConfigured: true,
      systemOne: () =>
        Effect.succeed({
          model: "jev-test",
          answers: {
            work: { type: "noul", noul: probability },
            personal: { type: "noul", noul: probability },
          },
          usage: { input_tokens: 120, output_tokens: 2 },
        }) as never,
    }),
  );

const withGateEnabled = Effect.withConfigProvider(
  ConfigProvider.fromMap(new Map([["AI_MEMORY_GATE_ENABLED", "true"]])),
);

const withDefaultGateConfig = Effect.withConfigProvider(ConfigProvider.fromMap(new Map()));

const resetAttempts = Effect.sync(() => {
  attempts.billedTo = "reintersect";
  attempts.fallbackReason = undefined;
  attempts.issues.length = 0;
  attempts.operations.length = 0;
  attempts.provider = "OpenRouter";
  attempts.routes.length = 0;
  attempts.triggers.length = 0;
  near.results = [];
});

describe("runMemoryExtraction", () => {
  it.effect("counts the secrets the store dropped alongside the decoded drops", () =>
    Effect.gen(function* () {
      yield* resetAttempts;

      const counters = yield* runExtraction();
      const extracted = yield* capturedExtraction;

      expect(counters.droppedSecret).toBe(DROPPED_BY_DECODE + DROPPED_BY_STORE);
      expect(extracted?.properties).toMatchObject({
        dropped_secret: DROPPED_BY_DECODE + DROPPED_BY_STORE,
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps only the scope kinds a caller allows", () =>
    Effect.gen(function* () {
      yield* resetAttempts;

      const member = addition({ text: "Bruno St John is in Lisbon next week" });

      attempts.operations.push(member, {
        ...member,
        memory: {
          ...member.memory,
          scope: { kind: "circle", organizationId: ORGANIZATION_ID, teamId: "team-smalltalk" },
          text: "The team plans a Lisbon offsite",
        },
      });

      const counters = yield* runExtraction({ scopeKinds: ["circle"] });
      const extracted = yield* capturedExtraction;

      expect(counters.added).toBe(1);
      expect(extracted?.properties).toMatchObject({ circle_scope_count: 1, member_scope_count: 0 });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps only the scopes a shared chat may write", () =>
    Effect.gen(function* () {
      yield* resetAttempts;

      const member = addition({ text: "Bruno St John is in Lisbon next week" });
      const inCircle = (teamId: string, text: string): MemoryRecordOperation => ({
        ...member,
        memory: {
          ...member.memory,
          scope: { kind: "circle", organizationId: ORGANIZATION_ID, teamId },
          text,
        },
      });

      attempts.operations.push(
        member,
        {
          ...member,
          memory: {
            ...member.memory,
            scope: { kind: "workspace", organizationId: ORGANIZATION_ID },
            text: "We ship Fridays",
          },
        },
        inCircle("team-shared", "The shared team plans a Lisbon offsite"),
        inCircle("team-other", "The other team plans a Porto offsite"),
      );

      const counters = yield* runExtraction({ scopeKeys: ["circle:team-shared"] });
      const extracted = yield* capturedExtraction;

      expect(counters.added).toBe(1);
      expect(extracted?.properties).toMatchObject({
        circle_scope_count: 1,
        member_scope_count: 0,
        workspace_scope_count: 0,
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps a caller that names no route on OpenRouter", () =>
    Effect.gen(function* () {
      yield* resetAttempts;
      yield* runExtraction();

      const extracted = yield* capturedExtraction;

      expect(attempts.routes).toEqual([{ kind: "openrouter" }]);
      expect(extracted?.properties).toMatchObject({
        billed_to: "reintersect",
        model_id: "test-memory-model",
        model_provider: "OpenRouter",
      });
      expect(extracted?.properties?.subscription_fallback_reason).toBeUndefined();
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("hands the extraction trigger to the model call so spend splits by chat source", () =>
    Effect.gen(function* () {
      yield* resetAttempts;
      yield* runExtraction({
        analytics: { ...ANALYTICS, sourceKind: "reply", trigger: "smalltalk" },
      });

      expect(attempts.triggers).toEqual(["smalltalk"]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("records the member subscription the attempt ran on", () =>
    Effect.gen(function* () {
      yield* resetAttempts;

      attempts.billedTo = "member_subscription";
      attempts.provider = "AnthropicClaudeCode";

      const route = yield* subscriptionRoute;

      yield* runExtraction({ route });

      const extracted = yield* capturedExtraction;

      expect(attempts.routes).toEqual([route]);
      expect(extracted?.properties).toMatchObject({
        billed_to: "member_subscription",
        model_provider: "AnthropicClaudeCode",
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("reports the route's fallback reason ahead of the attempt's", () =>
    Effect.gen(function* () {
      yield* resetAttempts;

      attempts.fallbackReason = "rate_limited";

      yield* runExtraction({ routeFallbackReason: "credentials_missing" });

      const extracted = yield* capturedExtraction;

      expect(extracted?.properties).toMatchObject({
        billed_to: "reintersect",
        subscription_fallback_reason: "credentials_missing",
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("reports the attempt's fallback reason when the route resolved", () =>
    Effect.gen(function* () {
      yield* resetAttempts;

      attempts.fallbackReason = "usage_limit";

      yield* runExtraction({ route: yield* subscriptionRoute });

      const extracted = yield* capturedExtraction;

      expect(extracted?.properties).toMatchObject({
        subscription_fallback_reason: "usage_limit",
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("folds a near-duplicate skip into the duplicate count and reports both passes", () =>
    Effect.gen(function* () {
      yield* resetAttempts;

      attempts.operations.push(
        addition({ text: "Bruno St John prefers short answers" }),
        addition({ text: "Bruno St John ships the notifications rewrite on 30 November 2026" }),
      );
      near.results = [
        { factIndex: 0, outcome: { kind: "skip", existingId: EXISTING_MEMORY_ID } },
        { factIndex: 1, outcome: { kind: "supersede", existingId: EXISTING_MEMORY_ID } },
      ];

      const counters = yield* runExtraction();
      const extracted = yield* capturedExtraction;

      expect(counters.added).toBe(0);
      expect(counters.skippedDuplicate).toBe(1);
      expect(counters.superseded).toBe(1);
      expect(extracted?.properties).toMatchObject({
        added: 0,
        dedup_near_skipped: 1,
        dedup_near_superseded: 1,
        skipped_duplicate: 1,
        superseded: 1,
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("reports no near-duplicate work when the run wrote nothing", () =>
    Effect.gen(function* () {
      yield* resetAttempts;
      yield* runExtraction();

      const extracted = yield* capturedExtraction;

      expect(extracted?.properties).toMatchObject({
        dedup_near_skipped: 0,
        dedup_near_superseded: 0,
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("advances the cursor before a search sync that cannot be queued", () =>
    Effect.gen(function* () {
      yield* resetAttempts;

      attempts.operations.push(addition({ text: "Bruno St John prefers short answers" }));

      const advanced = yield* Ref.make(false);
      const exit = yield* runExtraction({ advanceCursor: Ref.set(advanced, true) }).pipe(
        Effect.provide(
          Layer.succeed(SearchSyncScheduler, {
            scheduleAssetSync: () => Effect.void,
            scheduleCallTranscriptSync: () => Effect.void,
            schedulePostSync: () => Effect.void,
            schedulePostDecisionSync: () => Effect.void,
            scheduleMemoriesSync: () =>
              Effect.fail(new GenericError({ message: "the queue is unreachable" })),
          } as never),
        ),
        Effect.exit,
      );

      expect(Exit.isFailure(exit)).toBe(true);
      expect(yield* Ref.get(advanced)).toBe(true);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("schedules one search sync for every memory the run wrote", () =>
    Effect.gen(function* () {
      yield* resetAttempts;

      attempts.operations.push(
        addition({ text: "Bruno St John prefers short answers" }),
        addition({ text: "Bruno St John ships the notifications rewrite on 30 November 2026" }),
      );

      const batches = yield* Ref.make<ReadonlyArray<ReadonlyArray<string>>>([]);
      const singles = yield* Ref.make<ReadonlyArray<string>>([]);

      yield* runExtraction().pipe(
        Effect.provide(
          Layer.succeed(SearchSyncScheduler, {
            scheduleAssetSync: () => Effect.void,
            scheduleCallTranscriptSync: () => Effect.void,
            schedulePostSync: () => Effect.void,
            schedulePostDecisionSync: () => Effect.void,
            scheduleMemorySync: (memoryId: string) => Ref.update(singles, Array.append(memoryId)),
            scheduleMemoriesSync: (memoryIds: ReadonlyArray<string>) =>
              Ref.update(batches, Array.append(memoryIds)),
          } as never),
        ),
      );

      expect(yield* Ref.get(batches)).toStrictEqual([
        ["run-extraction-recorded-0", "run-extraction-recorded-1"],
      ]);
      expect(yield* Ref.get(singles)).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("reports the salience mix, the graph it wrote, and the core cap", () =>
    Effect.gen(function* () {
      yield* resetAttempts;

      attempts.operations.push(
        addition({
          entities: [entity("Devin Park"), entity("Billing")],
          relations: [owns("Devin Park", "Billing")],
          salience: "core",
          text: "Devin Park owns the billing service",
        }),
        addition({ salience: "core", text: "Bruno St John is allergic to hazelnuts" }),
        addition({
          entities: [entity("Meilisearch")],
          salience: "useful",
          text: "Reintersect rebuilds the search index nightly",
        }),
        addition({ text: "Bruno St John ordered pad thai on 11 September 2026" }),
      );
      attempts.issues.push(CORE_CAP_ISSUE);

      yield* runExtraction();

      const extracted = yield* capturedExtraction;

      expect(extracted?.properties).toMatchObject({
        core_salience_cap: 1,
        entity_count: 3,
        relation_count: 1,
        salience_core: 2,
        salience_detail: 1,
        salience_useful: 1,
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("skips the model and advances the cursor when Jev finds nothing to remember", () =>
    Effect.gen(function* () {
      yield* resetAttempts;

      const advanced = yield* Ref.make(false);
      const counters = yield* runExtraction({ advanceCursor: Ref.set(advanced, true) }).pipe(
        Effect.provide(jevAnswering(0.01)),
      );
      const gated = yield* capturedGate;

      expect(yield* Ref.get(advanced)).toBe(true);
      expect(attempts.routes).toEqual([]);
      expect(counters).toEqual({
        added: 0,
        blockedByForget: 0,
        clarifications: [],
        droppedInvalid: 0,
        droppedSecret: 0,
        memoryIds: [],
        skippedDuplicate: 0,
        superseded: 0,
      });
      expect(yield* capturedExtraction).toBeUndefined();
      expect(gated).toHaveLength(1);
      expect(gated[0]?.distinctId).toBe(USER_ID);
      expect(gated[0]?.properties).toMatchObject({
        $insert_id: "run-extraction-insert-gate",
        extract: false,
        input_tokens: 120,
        message_count: 1,
        mode: "personal",
        output_tokens: 2,
        probability: 0.01,
        reason: "jev_negative",
        source_kind: "agent_chat",
        trigger: "turn",
      });
    }).pipe(withGateEnabled, Effect.provide(testLayer)),
  );

  it.effect("extracts and reports both events when Jev finds something to remember", () =>
    Effect.gen(function* () {
      yield* resetAttempts;

      attempts.operations.push(
        addition({ text: "Bruno St John moved to Lisbon in September 2026" }),
      );

      const counters = yield* runExtraction().pipe(Effect.provide(jevAnswering(0.9)));
      const gated = yield* capturedGate;

      expect(attempts.routes).toHaveLength(1);
      expect(counters.added).toBe(1);
      expect(yield* capturedExtraction).toBeDefined();
      expect(gated[0]?.properties).toMatchObject({
        extract: true,
        probability: 0.9,
        reason: "jev_positive",
      });
    }).pipe(withGateEnabled, Effect.provide(testLayer)),
  );

  it.effect("extracts when TypeSafe is not configured", () =>
    Effect.gen(function* () {
      yield* resetAttempts;
      yield* runExtraction();

      const gated = yield* capturedGate;

      expect(attempts.routes).toHaveLength(1);
      expect(gated[0]?.properties).toMatchObject({ extract: true, reason: "jev_unavailable" });
      expect(gated[0]?.properties?.probability).toBeUndefined();
    }).pipe(withGateEnabled, Effect.provide(testLayer)),
  );

  it.effect("extracts without asking Jev when the gate is left at its default", () =>
    Effect.gen(function* () {
      yield* resetAttempts;
      yield* runExtraction().pipe(Effect.provide(jevAnswering(0.01)));

      const gated = yield* capturedGate;

      expect(attempts.routes).toHaveLength(1);
      expect(gated).toEqual([]);
    }).pipe(withDefaultGateConfig, Effect.provide(testLayer)),
  );

  it.effect("keeps a skip decision when analytics delivery fails", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* resetAttempts;
      yield* posthog.failCaptures;

      const advanced = yield* Ref.make(false);
      const counters = yield* runExtraction({ advanceCursor: Ref.set(advanced, true) }).pipe(
        Effect.provide(jevAnswering(0.01)),
      );

      expect(yield* Ref.get(advanced)).toBe(true);
      expect(attempts.routes).toEqual([]);
      expect(counters.added).toBe(0);
    }).pipe(withGateEnabled, Effect.provide(testLayer)),
  );
});
