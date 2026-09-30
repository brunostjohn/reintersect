import type { ScheduleSlackImportMemoryOptions } from "#memory/scheduling";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory, MemoryRepositoryAccessAllowAll } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import {
  AiObservabilityDisabled,
  RedisKeyValueStoreLayer,
  WebPages,
} from "@reintersect/effect/services";
import { MeilisearchTestLayer, PosthogTest, RedisTestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer, Option, Redacted, Ref } from "effect";
import { vi } from "vitest";
import { SeedSlackImportMemory } from "#jobs/seedSlackImportMemory";
import { MemoryScheduling } from "#memory/scheduling";
import { SearchSyncScheduler } from "#services/searchSync";
import { SlackImportSchedulingRecorder, SlackImportSchedulingTest } from "#slackImport/scheduling";
import { memorySchedulingNoop } from "#testFixtures/memoryScheduling";
import { SLACK_MEMORY_IMPORT_ID, seedSlackMemoryArchive } from "#testFixtures/slackArchiveMemory";

const modelMocks = vi.hoisted(() => ({ calls: 0, models: [] as Array<string | undefined> }));

vi.mock("#memory/model", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#memory/model")>();
  const { Effect: EffectRuntime } = await import("effect");

  const TEXTS = [
    "The Lisbon offsite happens in the second week of November 2026.",
    "Bruno freezes database migrations the night before the staging cluster move.",
    "The staging database moves to the new cluster on a Friday.",
  ];

  const openRouterCall = {
    call: "initial" as const,
    route: "openrouter" as const,
    provider: "OpenRouter" as const,
    model: "test-memory-model",
    promptVersion: "test-prompt",
    reasoningEffort: "low" as const,
    usage: {
      inputTokens: 0,
      outputTokens: 0,
      reasoningTokens: 0,
      cacheReadInputTokens: 0,
      cacheCreationInputTokens: 0,
      cacheReportingExclusive: false,
    },
    costUsd: null,
    durationMs: 0,
    fallbackReason: undefined,
  };

  return {
    ...actual,
    extractMemories: ({ route }: { route: { readonly model?: string } }) =>
      EffectRuntime.sync(() => {
        const text = TEXTS[modelMocks.calls % TEXTS.length] ?? "";

        modelMocks.calls += 1;
        modelMocks.models.push(route.model);

        return {
          ...openRouterCall,
          wire: {
            memories: [
              {
                text,
                kind: "knowledge",
                scope: { kind: "circle", circleHandle: "c1" },
                aboutMember: null,
                validUntil: null,
                operation: "add",
                supersedes: null,
                sources: [{ messageHandle: "s1", quote: null }],
                salience: "detail",
                entities: [],
                relations: [],
              },
            ],
            clarifications: [],
          },
        };
      }),
    repairMemoryExtraction: () =>
      EffectRuntime.sync(() => ({ ...openRouterCall, wire: { memories: [], clarifications: [] } })),
  };
});

const continuations: Array<ScheduleSlackImportMemoryOptions> = [];

const StubsLayer = Layer.mergeAll(
  Layer.succeed(SearchSyncScheduler, {
    scheduleAgentConversationMessagesSync: () => Effect.void,
    scheduleAssetSync: () => Effect.void,
    scheduleCallTranscriptSync: () => Effect.void,
    scheduleLinkSync: () => Effect.void,
    schedulePostSync: () => Effect.void,
    schedulePostDecisionSync: () => Effect.void,
    scheduleMemorySync: () => Effect.void,
  }),
  Layer.succeed(MemoryScheduling, {
    ...memorySchedulingNoop,
    scheduleSlackImportMemory: (options) =>
      Effect.sync(() => {
        continuations.push(options);
      }),
  }),
  MemoryRepositoryAccessAllowAll,
  AiObservabilityDisabled,
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
    Layer.provide(FetchHttpClient.layer),
  ),
);

const testLayer = AgentMemory.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(WebPages.Default),
  Layer.provideMerge(
    Layer.mergeAll(
      createAllDbsLayer({ seed: true }),
      MeilisearchTestLayer,
      RedisTestLayer,
      RedisKeyValueStoreLayer.pipe(Layer.provide(RedisTestLayer)),
      SlackImportSchedulingTest,
      StubsLayer,
    ),
  ),
);

const seed = (startedAtMs?: number) =>
  SeedSlackImportMemory.run({ importId: SLACK_MEMORY_IMPORT_ID, startedAtMs }, Option.none());

const loadImport = Effect.flatMap(PrismaService, (db) =>
  db.slackImport.findUniqueOrThrow({ where: { id: SLACK_MEMORY_IMPORT_ID } }),
);

describe("SeedSlackImportMemory", () => {
  it.effect("extracts every planned unit, records the count and finalizes once", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const recorder = yield* SlackImportSchedulingRecorder;

      continuations.length = 0;
      modelMocks.calls = 0;
      modelMocks.models = [];
      yield* seedSlackMemoryArchive;
      yield* seed();

      const imported = yield* loadImport;
      const events = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "slack_import_memory_completed",
      );

      expect(imported).toMatchObject({
        memoryStatus: "completed",
        memoryUnitsPlanned: 3,
        memoryUnitsDone: 3,
      });
      expect(imported.memoriesImported).toBeGreaterThan(0);
      expect(modelMocks.models.length).toBeGreaterThan(0);
      expect(new Set(modelMocks.models)).toEqual(new Set(["openai/gpt-5.6-luna"]));
      expect(continuations).toEqual([]);
      expect(yield* Ref.get(recorder)).toEqual([
        {
          job: "finalize",
          importId: SLACK_MEMORY_IMPORT_ID,
          reason: "completed",
          restartKey: "memory",
        },
      ]);
      expect(events).toHaveLength(1);
      expect(events[0]?.properties).toMatchObject({
        import_id: SLACK_MEMORY_IMPORT_ID,
        units: 3,
        posts: 1,
        windows: 2,
        memories_added: imported.memoriesImported,
        capped: false,
      });

      yield* seed();

      expect(yield* loadImport).toMatchObject({ memoriesImported: imported.memoriesImported });
      expect(yield* Ref.get(recorder)).toHaveLength(1);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("skips channel days that already produced memories when a batch runs again", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      modelMocks.calls = 0;
      yield* seedSlackMemoryArchive;
      yield* seed();

      const first = yield* loadImport;
      const { calls } = modelMocks;

      yield* db.slackImport.update({
        where: { id: SLACK_MEMORY_IMPORT_ID },
        data: { memoryStatus: "running", memoryUnitsDone: 0 },
      });
      yield* seed();

      expect(modelMocks.calls).toBe(calls);
      expect(yield* loadImport).toMatchObject({
        memoryStatus: "completed",
        memoriesImported: first.memoriesImported,
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("resumes after the units a previous run finished", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      continuations.length = 0;
      modelMocks.calls = 0;
      yield* seedSlackMemoryArchive;
      yield* db.slackImport.update({
        where: { id: SLACK_MEMORY_IMPORT_ID },
        data: { memoryStatus: "running", memoryUnitsPlanned: 3, memoryUnitsDone: 2 },
      });
      yield* seed(1);

      expect(yield* loadImport).toMatchObject({ memoryStatus: "completed", memoryUnitsDone: 3 });
      expect(modelMocks.calls).toBe(1);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves a cancelled import alone", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      modelMocks.calls = 0;
      yield* seedSlackMemoryArchive;
      yield* db.slackImport.update({
        where: { id: SLACK_MEMORY_IMPORT_ID },
        data: { status: "cancelled" },
      });
      yield* seed();

      expect(yield* loadImport).toMatchObject({ memoryStatus: "queued", memoryUnitsDone: 0 });
      expect(modelMocks.calls).toBe(0);
    }).pipe(Effect.provide(testLayer)),
  );
});
