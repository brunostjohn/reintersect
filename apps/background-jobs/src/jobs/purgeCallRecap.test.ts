import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { MeilisearchTestLayer, RedisTestLayer } from "@reintersect/effect/test";
import { ALL_HANDS_TEAM_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { seedCall } from "#calls/callTestFixtures";
import { MemoryScheduling, type ScheduleProfileRefreshOptions } from "#memory/scheduling";
import { SearchSyncScheduler } from "#services/searchSync";
import { CallSchedulingTest, CallSchedulingTestLayer } from "#testFixtures/callScheduling";
import { memorySchedulingNoop } from "#testFixtures/memoryScheduling";
import { purgeCallRecap } from "./purgeCallRecap";

const CIRCLE_SCOPE_KEY = `circle:${ALL_HANDS_TEAM_ID}`;

const memorySynced: string[] = [];
const memorySyncBatches: ReadonlyArray<string>[] = [];
const callSynced: string[] = [];
const refreshedScopes: ScheduleProfileRefreshOptions[] = [];

const testLayer = AgentMemory.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      createAllDbsLayer({ seed: true }),
      MeilisearchTestLayer,
      RedisTestLayer,
      CallSchedulingTestLayer,
      Layer.succeed(SearchSyncScheduler, {
        scheduleAgentConversationMessagesSync: () => Effect.void,
        scheduleAssetSync: () => Effect.void,
        scheduleLinkSync: () => Effect.void,
        schedulePostSync: () => Effect.void,
        schedulePostDecisionSync: () => Effect.void,
        scheduleMemorySync: (memoryId: string) =>
          Effect.sync(() => void memorySynced.push(memoryId)),
        scheduleMemoriesSync: (memoryIds) =>
          Effect.sync(() => void memorySyncBatches.push(memoryIds)),
        scheduleCallTranscriptSync: ({ callId }) => Effect.sync(() => void callSynced.push(callId)),
      }),
      Layer.succeed(MemoryScheduling, {
        ...memorySchedulingNoop,
        scheduleProfileRefresh: (options) => Effect.sync(() => void refreshedScopes.push(options)),
      }),
    ),
  ),
);

interface SeedMemoryOptions {
  readonly id: string;
  readonly sources: ReadonlyArray<{ readonly callId?: string; readonly postId?: string }>;
}

const seedMemory = Effect.fn("test.seedPurgeMemory")(function* ({
  id,
  sources,
}: SeedMemoryOptions) {
  const db = yield* PrismaService;

  yield* db.agentMemory.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "circle",
      scopeKey: CIRCLE_SCOPE_KEY,
      teamId: ALL_HANDS_TEAM_ID,
      kind: "knowledge",
      text: `Fact ${id}`,
      contentHash: id,
      provenance: {
        create: sources.map(({ callId, postId }, index) => ({
          sourceKind: callId === undefined ? "post" : "call",
          sourceKey: `${id}:${index}`,
          callId,
          postId,
          observedAt: new Date(0),
        })),
      },
    },
  });
});

const seedDeletedCall = Effect.fn("test.seedDeletedCall")(function* (callId: string) {
  const db = yield* PrismaService;

  yield* seedCall({ callId, processingStatus: "skipped" });
  yield* db.call.update({ where: { id: callId }, data: { recapDeletedAt: new Date(0) } });
});

describe("purgeCallRecap", () => {
  it.effect(
    "retracts what only this call taught, drops its quotes and re-syncs search",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const scheduling = yield* CallSchedulingTest;

        yield* seedDeletedCall("purge-call");
        yield* seedCall({ callId: "purge-other" });
        yield* seedMemory({ id: "purge-only", sources: [{ callId: "purge-call" }] });
        yield* seedMemory({
          id: "purge-mixed",
          sources: [{ callId: "purge-call" }, { postId: "purge-other-post" }],
        });
        yield* seedMemory({ id: "purge-elsewhere", sources: [{ callId: "purge-other" }] });

        yield* purgeCallRecap({ callId: "purge-call" });

        const memories = yield* db.agentMemory.findMany({
          where: { id: { in: ["purge-only", "purge-mixed", "purge-elsewhere"] } },
          orderBy: { id: "asc" },
          select: { id: true, supersededAt: true, retractedReason: true },
        });

        expect(memories).toMatchObject([
          { id: "purge-elsewhere", supersededAt: null },
          { id: "purge-mixed", supersededAt: null },
          { id: "purge-only", retractedReason: "source_removed" },
        ]);
        expect(memories[2]?.supersededAt).not.toBeNull();
        expect(yield* db.agentMemoryProvenance.count({ where: { callId: "purge-call" } })).toBe(0);
        expect(yield* db.agentMemoryProvenance.count({ where: { memoryId: "purge-mixed" } })).toBe(
          1,
        );
        expect(yield* db.agentMemoryProvenance.count({ where: { callId: "purge-other" } })).toBe(1);
        expect(memorySyncBatches).toEqual([["purge-only"]]);
        expect(memorySynced).toEqual([]);
        expect(refreshedScopes).toContainEqual({
          bypassThrottle: true,
          organizationId: REINTERSECT_ORG_ID,
          scopeKey: CIRCLE_SCOPE_KEY,
        });
        expect(callSynced).toContain("purge-call");
        expect(yield* scheduling.getScheduled).toContainEqual({
          kind: "removeCallNotifications",
          options: { callId: "purge-call" },
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves a call whose recap still stands alone",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedCall({ callId: "purge-kept" });
        yield* seedMemory({ id: "purge-kept-fact", sources: [{ callId: "purge-kept" }] });

        yield* purgeCallRecap({ callId: "purge-kept" });

        expect(yield* db.agentMemoryProvenance.count({ where: { callId: "purge-kept" } })).toBe(1);
        expect(callSynced).not.toContain("purge-kept");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
