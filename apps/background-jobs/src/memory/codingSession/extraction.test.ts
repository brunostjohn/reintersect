import type { RunMemoryExtractionOptions } from "#memory/runExtraction";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory, MemoryRepositoryAccessAllowAll } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { AiObservabilityDisabled, RedisClientService } from "@reintersect/effect/services";
import { MeilisearchTestLayer, UserModelCredentialsTestLayer } from "@reintersect/effect/test";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { NOTHING_EXTRACTED } from "#memory/conversationExtraction";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { SearchSyncScheduler } from "#services/searchSync";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";
import { TypeSafeUnconfiguredTestLayer } from "#testFixtures/typeSafe";
import { extractCodingSessionMemoriesOnce } from "./extraction";

const SESSION_ID = "coding-session-extraction-1";
const OBSERVED_AT = new Date("2026-09-16T09:12:00.000Z");

const extraction = vi.hoisted(() => ({
  counters: { added: 1 },
  insertIds: [] as string[],
}));

vi.mock("#memory/runExtraction", async (importOriginal) => {
  const original = await importOriginal<typeof import("#memory/runExtraction")>();
  const { Effect: EffectRuntime } = await import("effect");

  return {
    ...original,
    runMemoryExtraction: ({ advanceCursor, analytics }: RunMemoryExtractionOptions<never, never>) =>
      EffectRuntime.sync(() => extraction.insertIds.push(analytics.insertId)).pipe(
        EffectRuntime.andThen(advanceCursor),
        EffectRuntime.as(extraction.counters),
      ),
  };
});

const testLayer = AgentMemory.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      createAllDbsLayer({ seed: true }),
      MeilisearchTestLayer,
      MemoryRepositoryAccessAllowAll,
      MemorySchedulingNoop,
      TypeSafeUnconfiguredTestLayer,
      AiObservabilityDisabled,
      UserModelCredentialsTestLayer,
      Layer.succeed(KeyValueStore.KeyValueStore, {} as never),
      Layer.succeed(OpenRouterClient.OpenRouterClient, {} as never),
      Layer.succeed(SearchSyncScheduler, {} as never),
    ),
  ),
);

const lockGrantedAfter = (holder: Effect.Effect<unknown, unknown, PrismaService>) =>
  Layer.succeed(RedisClientService, {
    synchronizedMutex: () => ({ awaitLock: Effect.orDie(holder) }),
  } as never);

const holderExtractsThrough = (extractedThroughSeq: number) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.agentCodingSession.update({
      where: { id: SESSION_ID },
      data: { extractedThroughSeq },
    });
  });

const sessionEvent = (seq: number, role: "person" | "agent", text: string) => ({
  sessionId: SESSION_ID,
  seq,
  role,
  text,
  observedAt: new Date(OBSERVED_AT.getTime() + seq * 60_000),
});

const seedSession = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* Effect.sync(() => {
    extraction.insertIds.length = 0;
  });
  yield* db.agentCodingSession.create({
    data: {
      id: SESSION_ID,
      organizationId: REINTERSECT_ORG_ID,
      memberId: BRUNO_MEMBER_ID,
      host: "claudeCode",
      hostSessionId: "host-session-extraction",
      extractedThroughSeq: 0,
      lastEventAt: OBSERVED_AT,
    },
  });
  yield* db.agentCodingSessionEvent.createMany({
    data: [
      sessionEvent(1, "person", "pnpm test in packages/zero keeps failing locally."),
      sessionEvent(2, "agent", "Those tests need the dev stack, so use pnpm stack exec."),
      sessionEvent(3, "person", "Remember that for every package that talks to Postgres."),
    ],
  });
});

const readCursor = Effect.gen(function* () {
  const db = yield* PrismaService;

  return yield* db.agentCodingSession.findUniqueOrThrow({
    where: { id: SESSION_ID },
    select: { extractedThroughSeq: true },
  });
});

const extractOnce = (holder: Effect.Effect<unknown, unknown, PrismaService>) =>
  extractCodingSessionMemoriesOnce({
    organizationId: REINTERSECT_ORG_ID,
    sessionId: SESSION_ID,
  }).pipe(
    Effect.provide(lockGrantedAfter(holder)),
    Effect.locally(MemoryFeatureGateOverride, true),
  );

describe("extractCodingSessionMemoriesOnce", { timeout: 60_000 }, () => {
  it.effect("extracts the pending window once it holds the lock", () =>
    Effect.gen(function* () {
      yield* seedSession;

      const outcome = yield* extractOnce(Effect.void);

      expect(outcome).toStrictEqual({ counters: extraction.counters });
      expect(extraction.insertIds).toStrictEqual([
        `memory-extracted-coding_session-${SESSION_ID}-3`,
      ]);
      expect(yield* readCursor).toStrictEqual({ extractedThroughSeq: 3 });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("reads the cursor after the lock so a waiting run skips the holder's window", () =>
    Effect.gen(function* () {
      yield* seedSession;

      const outcome = yield* extractOnce(holderExtractsThrough(3));

      expect(outcome).toStrictEqual(NOTHING_EXTRACTED);
      expect(extraction.insertIds).toStrictEqual([]);
      expect(yield* readCursor).toStrictEqual({ extractedThroughSeq: 3 });
    }).pipe(Effect.provide(testLayer)),
  );
});
