import type { MemoryBenchExtractionCache } from "#evals/memory/bench/ingest/cache";
import type { MemoryBenchmarkCase } from "#evals/memory/bench/types";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory, MemoryRepositoryAccessAllowAll } from "@reintersect/agent-memory";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { MeilisearchTest, MeilisearchTestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Redacted } from "effect";
import { prepareMemoryBenchBase } from "#evals/memory/bench/ingest/base";
import { prepareMemoryBenchCase } from "#evals/memory/bench/ingest/scratch";

const SESSION_DATE = new Date("2026-05-01T09:00:00.000Z");

const locomoCase: MemoryBenchmarkCase = {
  benchmark: "locomo",
  caseId: "conv-26",
  baseCaseId: null,
  addedSessionIds: [],
  circles: [],
  people: [
    { handle: "m1", name: "Caroline", role: "person" },
    { handle: "m2", name: "Melanie", role: "person" },
  ],
  sessions: [
    {
      id: "session-1",
      date: SESSION_DATE,
      turns: [{ id: "D1:1", speaker: "m1", text: "I adopted a greyhound called Pixel." }],
    },
  ],
  questions: [],
};

const plusCase: MemoryBenchmarkCase = {
  ...locomoCase,
  benchmark: "locomo-plus",
  caseId: "locomo-plus-26-0",
  baseCaseId: locomoCase.caseId,
  addedSessionIds: ["session-1"],
  circles: [],
};

const emptyCache: MemoryBenchExtractionCache = {
  get: () => Effect.succeedNone,
  put: () => Effect.void,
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

describe("prepareMemoryBenchBase", () => {
  it.effect(
    "keeps the base scratch organisation apart from the organisation of the case it is based on",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        const base = yield* prepareMemoryBenchBase({
          baseCaseId: locomoCase.caseId,
          benchCase: plusCase,
          cache: emptyCache,
        });
        const locomo = yield* prepareMemoryBenchCase({ benchCase: locomoCase });

        expect(base.baseCaseId).toBe(locomoCase.caseId);
        expect(base.scratch.organizationId).not.toBe(locomo.organizationId);
        expect(base.ingest.sessionsIngested).toBe(0);
        expect(base.ingest.extractionCalls).toBe(0);

        const memories = yield* meilisearch.getMemories;

        expect(
          Array.some(
            memories.deletedByFilter,
            (entry) => entry.filter === `orgId = "${base.scratch.organizationId}"`,
          ),
        ).toBe(true);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
