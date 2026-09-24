import type {
  MemoryBenchCachedExtraction,
  MemoryBenchExtractionCache,
  MemoryBenchExtractionCacheKey,
} from "#evals/memory/bench/ingest/cache";
import type { MemoryBenchmarkCase } from "#evals/memory/bench/types";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory, MemoryRepositoryAccessAllowAll } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { MeilisearchTest, MeilisearchTestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer, Option, Redacted } from "effect";
import { vi } from "vitest";
import { memoryBenchCacheKeyHash } from "#evals/memory/bench/ingest/cache";
import { ingestMemoryBenchmarkCase } from "#evals/memory/bench/ingest/ingest";
import { prepareMemoryBenchCase } from "#evals/memory/bench/ingest/scratch";

const MEMORY_TEXT = "Caroline adopted a greyhound called Pixel in May 2026.";

const extractionMocks = vi.hoisted(() => ({ calls: 0 }));

vi.mock("#memory/extractionGeneration", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return {
    attemptMemoryExtraction: () =>
      EffectRuntime.sync(() => {
        extractionMocks.calls += 1;

        return {
          model: "test-memory-model",
          promptVersion: "test-prompt",
          provider: "OpenRouter" as const,
          reasoningEffort: "low",
          costUsd: 0.01,
          wire: {
            memories: [
              {
                text: "Caroline adopted a greyhound called Pixel in May 2026.",
                kind: "personal" as const,
                scope: { kind: "member" as const, memberHandle: "m1" },
                aboutMember: "m1",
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
          },
          calls: [
            {
              call: "initial" as const,
              route: "openrouter" as const,
              provider: "OpenRouter" as const,
              model: "test-memory-model",
              reasoningEffort: "low",
              usage: { inputTokens: 100, outputTokens: 20 },
              costUsd: 0.01,
              durationMs: 5,
              fallbackReason: undefined,
            },
          ],
          usage: { inputTokens: 100, outputTokens: 20 },
          billedTo: "reintersect" as const,
          fallbackReason: undefined,
          repairAttempted: false,
        };
      }),
  };
});

const benchCase: MemoryBenchmarkCase = {
  benchmark: "locomo",
  caseId: "conv-ingest",
  baseCaseId: null,
  addedSessionIds: [],
  circles: [],
  people: [
    { handle: "m1", name: "Caroline", role: "person" },
    { handle: "a1", name: "Assistant", role: "agent" },
  ],
  sessions: [
    {
      id: "session-1",
      date: new Date("2026-05-01T09:00:00.000Z"),
      turns: [
        { id: "D1:1", speaker: "m1", text: "I adopted a greyhound called Pixel this month." },
        { id: "D1:2", speaker: "a1", text: "Congratulations on Pixel." },
      ],
    },
  ],
  questions: [],
};

const testCache = (): MemoryBenchExtractionCache => {
  const entries = new Map<string, MemoryBenchCachedExtraction>();

  return {
    get: (key: MemoryBenchExtractionCacheKey) =>
      Effect.sync(() => Option.fromNullable(entries.get(memoryBenchCacheKeyHash(key)))),
    put: (key: MemoryBenchExtractionCacheKey, value: MemoryBenchCachedExtraction) =>
      Effect.sync(() => {
        entries.set(memoryBenchCacheKeyHash(key), value);
      }),
  };
};

const testLayer = AgentMemory.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      createAllDbsLayer({ seed: false }),
      MeilisearchTestLayer,
      MemoryRepositoryAccessAllowAll,
      AiObservabilityDisabled,
      OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
        Layer.provide(FetchHttpClient.layer),
      ),
    ),
  ),
);

describe("ingestMemoryBenchmarkCase", () => {
  it.effect(
    "records the extracted memory, indexes it and replays the cache on a second run",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const meilisearch = yield* MeilisearchTest;

        extractionMocks.calls = 0;
        const cache = testCache();
        const scratch = yield* prepareMemoryBenchCase({ benchCase });
        const first = yield* ingestMemoryBenchmarkCase({ benchCase, cache, scratch });

        expect(first.record).toMatchObject({
          caseId: "conv-ingest",
          sessionsIngested: 1,
          windows: 1,
          extractionCalls: 1,
          cacheHits: 0,
          memoriesWritten: 1,
          route: "openrouter",
          model: "test-memory-model",
        });
        expect(first.record.usage.calls).toBe(1);
        expect(first.addedIds).toHaveLength(1);
        expect(first.supersessions).toStrictEqual([]);
        expect(extractionMocks.calls).toBe(1);

        const memories = yield* db.agentMemory.findMany({
          where: { organizationId: scratch.organizationId },
          select: { id: true, scopeKind: true, memberId: true, text: true, provenance: true },
        });

        expect(memories).toHaveLength(1);
        expect(memories[0]?.text).toBe(MEMORY_TEXT);
        expect(memories[0]?.scopeKind).toBe("member");
        expect(memories[0]?.memberId).toBe(scratch.subject.memberId);
        expect(memories[0]?.provenance[0]).toMatchObject({
          conversationId: scratch.sessionConversationIds.get("session-1"),
          userMessageId: scratch.turnMessageIds.get("session-1:D1:1"),
        });

        const documents = yield* meilisearch.getMemories;

        expect(documents.added.map(({ id }) => id)).toStrictEqual([memories[0]?.id]);
        expect(documents.deletedByFilter).toStrictEqual([
          { filter: `orgId = "${scratch.organizationId}"` },
        ]);

        const entities = yield* meilisearch.getEntities;

        expect(entities.added).toStrictEqual([]);
        expect(entities.deletedByFilter).toStrictEqual([
          { filter: `orgId = "${scratch.organizationId}"` },
        ]);
        expect(yield* meilisearch.getWaitedTaskUids).toHaveLength(3);

        const second = yield* ingestMemoryBenchmarkCase({ benchCase, cache, scratch });

        expect(second.record.cacheHits).toBe(1);
        expect(second.record.extractionCalls).toBe(0);
        expect(second.record.usage.calls).toBe(0);
        expect(extractionMocks.calls).toBe(1);
        expect(second.record.memoriesWritten).toBe(0);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "skips the sessions the caller excludes",
    () =>
      Effect.gen(function* () {
        extractionMocks.calls = 0;
        const scratch = yield* prepareMemoryBenchCase({ benchCase });
        const record = yield* ingestMemoryBenchmarkCase({
          benchCase,
          cache: testCache(),
          scratch,
          skipSessionIds: ["session-1"],
        });

        expect(record.record).toMatchObject({
          sessionsIngested: 0,
          windows: 0,
          extractionCalls: 0,
        });
        expect(extractionMocks.calls).toBe(0);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "ingests only the sessions the caller names and joins the budget for the model call",
    () =>
      Effect.gen(function* () {
        extractionMocks.calls = 0;
        const permits = { taken: 0 };
        const twoSessionCase: MemoryBenchmarkCase = {
          ...benchCase,
          caseId: "conv-only",
          addedSessionIds: ["session-2"],
          circles: [],
          sessions: [
            ...benchCase.sessions,
            {
              id: "session-2",
              date: new Date("2026-06-01T09:00:00.000Z"),
              turns: [{ id: "D2:1", speaker: "m1", text: "Pixel learned to sit this week." }],
            },
          ],
        };
        const scratch = yield* prepareMemoryBenchCase({ benchCase: twoSessionCase });
        const ingested = yield* ingestMemoryBenchmarkCase({
          benchCase: twoSessionCase,
          budget: {
            withPermit: (effect) =>
              Effect.sync(() => {
                permits.taken += 1;
              }).pipe(Effect.andThen(effect)),
          },
          cache: testCache(),
          onlySessionIds: ["session-2"],
          scratch,
        });

        expect(ingested.record).toMatchObject({
          sessionsIngested: 1,
          windows: 1,
          extractionCalls: 1,
        });
        expect(extractionMocks.calls).toBe(1);
        expect(permits.taken).toBe(1);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
