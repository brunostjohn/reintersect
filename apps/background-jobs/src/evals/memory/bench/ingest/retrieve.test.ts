import type { MemoryBenchBase } from "#evals/memory/bench/ingest/base";
import type { MemoryBenchScratch } from "#evals/memory/bench/ingest/scratch";
import type { MemoryBenchmarkCase, MemoryBenchQuestion } from "#evals/memory/bench/types";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory, MemoryRepositoryAccessAllowAll, scopeKey } from "@reintersect/agent-memory";
import { MEMORY_NO_EXPIRY_EPOCH_SECONDS } from "@reintersect/agent-memory/search";
import { PrismaService } from "@reintersect/database";
import { MeilisearchTest, MeilisearchTestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Order } from "effect";
import { cleanupMemoryBenchCase } from "#evals/memory/bench/ingest/cleanup";
import { prepareMemoryBenchCueSession } from "#evals/memory/bench/ingest/cue";
import { retrieveMemoryBenchContext } from "#evals/memory/bench/ingest/retrieve";
import { memoryBenchTurnKey, prepareMemoryBenchCase } from "#evals/memory/bench/ingest/scratch";
import { MEMORY_EVAL_ZERO_USAGE } from "#evals/memory/runs/usage";

const SESSION_DATE = new Date("2026-05-01T09:00:00.000Z");

const CUE_DATE = new Date("2026-05-20T09:00:00.000Z");

const CAROLINE_MEMORY_ID = "bench-memory-caroline";
const MELANIE_MEMORY_ID = "bench-memory-melanie";

const benchCase: MemoryBenchmarkCase = {
  benchmark: "locomo",
  caseId: "conv-retrieve",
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
      turns: [
        { id: "D1:1", speaker: "m1", text: "I adopted a greyhound called Pixel." },
        { id: "D1:3", speaker: "m2", text: "I started coaching the swim team." },
      ],
    },
  ],
  questions: [],
};

const baseCase: MemoryBenchmarkCase = { ...benchCase, caseId: "base-conv-retrieve" };

const cueCase: MemoryBenchmarkCase = {
  ...benchCase,
  benchmark: "locomo-plus",
  caseId: "conv-retrieve-plus",
  baseCaseId: "conv-retrieve",
  addedSessionIds: ["cue"],
  circles: [],
  sessions: [
    ...benchCase.sessions,
    {
      id: "cue",
      date: CUE_DATE,
      turns: [{ id: "cue:1", speaker: "m1", text: "Pixel now sleeps in the kitchen." }],
    },
  ],
};

const baseOf = (scratch: MemoryBenchScratch): MemoryBenchBase => ({
  baseCaseId: baseCase.caseId,
  ingest: {
    caseId: baseCase.caseId,
    sessionsIngested: 1,
    windows: 1,
    extractionCalls: 1,
    cacheHits: 0,
    memoriesWritten: 1,
    usage: MEMORY_EVAL_ZERO_USAGE,
    route: "openrouter",
    model: null,
  },
  scratch,
});

const question: MemoryBenchQuestion = {
  id: "conv-retrieve-q0",
  category: "single-hop",
  question: "What pet does Caroline have?",
  questionDate: SESSION_DATE,
  answers: ["a greyhound"],
  rubric: null,
  evidence: { sessionIds: ["session-1"], turnIds: ["D1:1"] },
  extra: {},
};

const testLayer = AgentMemory.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      createAllDbsLayer({ seed: false }),
      MeilisearchTestLayer,
      MemoryRepositoryAccessAllowAll,
    ),
  ),
);

interface SeedMemoryOptions {
  readonly handle: string;
  readonly id: string;
  readonly scratch: MemoryBenchScratch;
  readonly text: string;
  readonly turnId: string;
}

const seedMemory = Effect.fn("test.seedBenchMemory")(function* ({
  handle,
  id,
  scratch,
  text,
  turnId,
}: SeedMemoryOptions) {
  const db = yield* PrismaService;

  const memberId = scratch.memberIdByHandle.get(handle) ?? "";

  yield* db.agentMemory.create({
    data: {
      id,
      organizationId: scratch.organizationId,
      scopeKind: "member",
      scopeKey: scopeKey({
        kind: "member",
        organizationId: scratch.organizationId,
        memberId,
      }),
      memberId,
      kind: "personal",
      text,
      contentHash: `${id}-hash`,
      aboutMemberId: memberId,
      createdAt: SESSION_DATE,
      updatedAt: SESSION_DATE,
    },
  });
  yield* db.agentMemoryProvenance.create({
    data: {
      id: `${id}-provenance`,
      memoryId: id,
      sourceKind: "agentConversation",
      sourceKey: `${id}-source`,
      authorMemberId: memberId,
      conversationId: scratch.sessionConversationIds.get("session-1") ?? "",
      userMessageId: scratch.turnMessageIds.get(memoryBenchTurnKey("session-1", turnId)) ?? "",
      observedAt: SESSION_DATE,
    },
  });

  return {
    id,
    kind: "personal" as const,
    scopeKind: "member" as const,
    scopeKey: scopeKey({ kind: "member", organizationId: scratch.organizationId, memberId }),
    status: "current" as const,
    text,
    createdAt: Math.floor(SESSION_DATE.getTime() / 1000),
    validUntil: MEMORY_NO_EXPIRY_EPOCH_SECONDS,
    _rankingScore: 0.9,
  };
});

describe("retrieveMemoryBenchContext", () => {
  it.effect(
    "maps provenance back to session and turn ids for every registered speaker",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        const scratch = yield* prepareMemoryBenchCase({ benchCase });
        const caroline = yield* seedMemory({
          handle: "m1",
          id: CAROLINE_MEMORY_ID,
          scratch,
          text: "Caroline adopted a greyhound called Pixel.",
          turnId: "D1:1",
        });
        const melanie = yield* seedMemory({
          handle: "m2",
          id: MELANIE_MEMORY_ID,
          scratch,
          text: "Melanie coaches the swim team.",
          turnId: "D1:3",
        });

        yield* meilisearch.setSearchResponses([[caroline, melanie]]);

        const retrieval = yield* retrieveMemoryBenchContext({
          benchCase,
          limit: 10,
          question,
          scratch,
        });

        expect(retrieval.retrievalMode).toBe("keyword");
        expect(retrieval.retrievalMs).toBeGreaterThanOrEqual(0);
        expect(
          Array.sort(
            retrieval.retrieved.map(({ memoryId }) => memoryId),
            Order.string,
          ),
        ).toStrictEqual([CAROLINE_MEMORY_ID, MELANIE_MEMORY_ID]);
        expect(
          retrieval.retrieved.find(({ memoryId }) => memoryId === CAROLINE_MEMORY_ID),
        ).toMatchObject({
          sourceSessionIds: ["session-1"],
          sourceTurnIds: ["D1:1"],
        });
        expect(
          retrieval.retrieved.find(({ memoryId }) => memoryId === MELANIE_MEMORY_ID),
        ).toMatchObject({
          sourceSessionIds: ["session-1"],
          sourceTurnIds: ["D1:3"],
        });

        yield* cleanupMemoryBenchCase({ scratch });

        const memories = yield* meilisearch.getMemories;

        expect(memories.deletedByFilter).toStrictEqual([
          { filter: `orgId = "${scratch.organizationId}"` },
          { filter: `orgId = "${scratch.organizationId}"` },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "retrieves the base memories of a case that adds its sessions on top of a shared base",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        const base = yield* prepareMemoryBenchCase({ benchCase: baseCase });
        const caroline = yield* seedMemory({
          handle: "m1",
          id: CAROLINE_MEMORY_ID,
          scratch: base,
          text: "Caroline adopted a greyhound called Pixel.",
          turnId: "D1:1",
        });
        const cue = yield* prepareMemoryBenchCueSession({
          base: baseOf(base),
          benchCase: cueCase,
        });

        yield* meilisearch.setSearchResponses([[caroline]]);

        const retrieval = yield* retrieveMemoryBenchContext({
          benchCase: cueCase,
          limit: 10,
          question,
          scratch: cue.scratch,
        });

        expect(retrieval.retrieved.map(({ memoryId }) => memoryId)).toStrictEqual([
          CAROLINE_MEMORY_ID,
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
