import type { MemoryBenchBase } from "#evals/memory/bench/ingest/base";
import type { MemoryBenchScratch } from "#evals/memory/bench/ingest/scratch";
import type { MemoryBenchmarkCase } from "#evals/memory/bench/types";
import { describe, expect, it } from "@effect/vitest";
import {
  AgentMemory,
  MemoryRepositoryAccessAllowAll,
  type MemoryWrite,
} from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { MeilisearchService } from "@reintersect/effect/services";
import { MeilisearchTest, MeilisearchTestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Order } from "effect";
import { prepareMemoryBenchCueSession } from "#evals/memory/bench/ingest/cue";
import { retractMemoryBenchCue } from "#evals/memory/bench/ingest/retract";
import { memoryBenchTurnKey, prepareMemoryBenchCase } from "#evals/memory/bench/ingest/scratch";
import { MEMORY_EVAL_ZERO_USAGE } from "#evals/memory/runs/usage";
import { buildMemoryDocument, MEMORY_SEARCH_SELECT } from "#jobs/meilisearch/memoryDocuments";

const BASE_SESSION_DATE = new Date("2026-05-01T09:00:00.000Z");

const CUE_SESSION_DATE = new Date("2026-05-20T09:00:00.000Z");

const baseCase: MemoryBenchmarkCase = {
  benchmark: "locomo",
  caseId: "locomo-retract-base",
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
      date: BASE_SESSION_DATE,
      turns: [{ id: "D1:1", speaker: "m1", text: "I adopted a greyhound called Pixel." }],
    },
  ],
  questions: [],
};

const cueCase: MemoryBenchmarkCase = {
  ...baseCase,
  benchmark: "locomo-plus",
  caseId: "locomo-plus-retract",
  baseCaseId: baseCase.caseId,
  addedSessionIds: ["cue"],
  circles: [],
  sessions: [
    ...baseCase.sessions,
    {
      id: "cue",
      date: CUE_SESSION_DATE,
      turns: [{ id: "cue:1", speaker: "m1", text: "Pixel now sleeps in the kitchen." }],
    },
  ],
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

interface MemoryWriteOptions {
  readonly recordedAt: Date;
  readonly scratch: MemoryBenchScratch;
  readonly sessionId: string;
  readonly text: string;
  readonly turnId: string;
}

const memoryWrite = ({
  recordedAt,
  scratch,
  sessionId,
  text,
  turnId,
}: MemoryWriteOptions): MemoryWrite => ({
  kind: "personal",
  scope: {
    kind: "member",
    organizationId: scratch.organizationId,
    memberId: scratch.subject.memberId,
  },
  text,
  salience: "useful",
  aboutMemberId: scratch.subject.memberId,
  validUntil: null,
  dueAt: null,
  tag: null,
  entities: [
    { name: "Caroline", normalizedName: "caroline", type: "person", memberId: null, aliases: [] },
    { name: "Pixel", normalizedName: "pixel", type: "other", memberId: null, aliases: [] },
  ],
  relations: [
    {
      subjectName: "Caroline",
      subjectNormalized: "caroline",
      relation: "owns",
      objectName: "Pixel",
      objectNormalized: "pixel",
    },
  ],
  provenance: [
    {
      source: {
        sourceKind: "agentConversation",
        conversationId: scratch.sessionConversationIds.get(sessionId) ?? "",
        userMessageId: scratch.turnMessageIds.get(memoryBenchTurnKey(sessionId, turnId)) ?? "",
      },
      authorMemberId: scratch.subject.memberId,
      observedAt: recordedAt,
      quote: null,
    },
  ],
  extractionVersion: null,
  recordedAt,
});

const indexMemories = Effect.fn("test.indexBenchMemories")(function* (ids: ReadonlyArray<string>) {
  const db = yield* PrismaService;
  const meilisearch = yield* MeilisearchService;

  const rows = yield* db.agentMemory.findMany({
    where: { id: { in: [...ids] } },
    select: MEMORY_SEARCH_SELECT,
  });

  yield* meilisearch.memories.addDocuments(Array.map(rows, buildMemoryDocument));
});

const memorySnapshot = Effect.fn("test.benchMemorySnapshot")(function* (organizationId: string) {
  const db = yield* PrismaService;

  const rows = yield* db.agentMemory.findMany({
    where: { organizationId },
    select: {
      id: true,
      relations: { orderBy: { relation: "asc" }, select: { relation: true, supersededAt: true } },
      supersededAt: true,
      supersededById: true,
      text: true,
    },
  });

  return Array.sort(
    rows,
    Order.mapInput(Order.string, (row: { readonly id: string }) => row.id),
  );
});

const indexedIds = Effect.fn("test.benchIndexedIds")(function* () {
  const meilisearch = yield* MeilisearchTest;

  return Array.sort(yield* meilisearch.getDocumentIds("memories"), Order.string);
});

describe("retractMemoryBenchCue", () => {
  it.effect(
    "leaves the base memories and the index exactly as the base ingestion left them",
    () =>
      Effect.gen(function* () {
        const agentMemory = yield* AgentMemory;
        const db = yield* PrismaService;

        const base = yield* prepareMemoryBenchCase({ benchCase: baseCase });
        const recorded = yield* agentMemory.record({
          extractionVersion: null,
          operations: [
            {
              operation: "add",
              memory: memoryWrite({
                recordedAt: BASE_SESSION_DATE,
                scratch: base,
                sessionId: "session-1",
                text: "Caroline adopted a greyhound called Pixel.",
                turnId: "D1:1",
              }),
            },
          ],
          organizationId: base.organizationId,
        });
        const baseMemoryId = recorded.added[0]?.id ?? "";

        yield* indexMemories([baseMemoryId]);

        const beforeRows = yield* memorySnapshot(base.organizationId);
        const beforeIndexed = yield* indexedIds();

        const cue = yield* prepareMemoryBenchCueSession({
          base: baseOf(base),
          benchCase: cueCase,
        });
        const cueRecorded = yield* agentMemory.record({
          extractionVersion: null,
          operations: [
            {
              operation: "supersede",
              supersedesId: baseMemoryId,
              memory: memoryWrite({
                recordedAt: CUE_SESSION_DATE,
                scratch: cue.scratch,
                sessionId: "cue",
                text: "Caroline's greyhound Pixel sleeps in the kitchen.",
                turnId: "cue:1",
              }),
            },
          ],
          organizationId: base.organizationId,
        });
        const cueMemoryId = cueRecorded.added[0]?.id ?? "";

        expect(cueRecorded.superseded).toStrictEqual([
          { previousId: baseMemoryId, newId: cueMemoryId },
        ]);

        yield* indexMemories([cueMemoryId, baseMemoryId]);

        const cueRow = yield* db.agentMemory.findUnique({
          where: { id: cueMemoryId },
          select: { createdAt: true },
        });

        expect(cueRow?.createdAt).toStrictEqual(CUE_SESSION_DATE);
        expect(yield* indexedIds()).toStrictEqual(
          Array.sort([baseMemoryId, cueMemoryId], Order.string),
        );

        yield* retractMemoryBenchCue({
          addedIds: Array.map(cueRecorded.added, ({ id }) => id),
          conversationIds: cue.conversationIds,
          organizationId: base.organizationId,
          supersessions: cueRecorded.superseded,
        });

        expect(yield* memorySnapshot(base.organizationId)).toStrictEqual(beforeRows);
        expect(yield* indexedIds()).toStrictEqual(beforeIndexed);
        expect(
          yield* db.memberAgentConversation.count({
            where: { id: { in: [...cue.conversationIds] } },
          }),
        ).toBe(0);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
