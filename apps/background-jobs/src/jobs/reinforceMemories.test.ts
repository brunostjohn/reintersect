import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { PosthogService } from "@reintersect/effect/services/posthog";
import { Effect, Either, Layer, Option, Schema } from "effect";
import { vi } from "vitest";
import { ReinforceMemories } from "#jobs/reinforceMemories";
import { MEMORY_REINFORCE_REINDEX_INTERVAL_MS } from "#memory/usage";
import { SearchSyncScheduler } from "#services/searchSync";

const ORGANIZATION_ID = "org-1";
const USED_AT_MILLIS = Date.UTC(2026, 8, 15, 12);

const STALE_MEMORY_ID = "memory-stale";
const FRESH_MEMORY_ID = "memory-fresh";

const makeLayer = () => {
  const stampUsageIndexed = vi.fn(() => Effect.succeed([]));
  const findMany = vi.fn(() =>
    Effect.succeed([
      {
        id: STALE_MEMORY_ID,
        usageIndexedAt: new Date(USED_AT_MILLIS - MEMORY_REINFORCE_REINDEX_INTERVAL_MS),
      },
      { id: FRESH_MEMORY_ID, usageIndexedAt: new Date(USED_AT_MILLIS - 60_000) },
    ]),
  );
  const markUsed = vi.fn(() => Effect.succeed([STALE_MEMORY_ID, FRESH_MEMORY_ID]));
  const scheduleMemoriesSync = vi.fn(() => Effect.void);
  const scheduleMemorySync = vi.fn(() => Effect.void);

  return {
    layer: Layer.mergeAll(
      Layer.succeed(PrismaService, {
        $queryRawUnsafe: stampUsageIndexed,
        agentMemory: { findMany },
      } as never),
      Layer.succeed(AgentMemory, { markUsed } as never),
      Layer.succeed(PosthogService, {
        isFeatureEnabled: () => Effect.succeed(true),
      } as never),
      Layer.succeed(SearchSyncScheduler, {
        schedulePostSync: () => Effect.void,
        schedulePostDecisionSync: () => Effect.void,
        scheduleMemoriesSync,
        scheduleMemorySync,
      } as never),
    ),
    markUsed,
    scheduleMemoriesSync,
    scheduleMemorySync,
  };
};

describe("ReinforceMemories", () => {
  it("is registered under a stable id", () => {
    expect(ReinforceMemories.id).toBe("reinforce-memories");
  });

  it.effect("marks every id used and re-indexes only what aged out", () => {
    const stubs = makeLayer();

    return Effect.gen(function* () {
      yield* ReinforceMemories.run(
        {
          organizationId: ORGANIZATION_ID,
          memoryIds: [STALE_MEMORY_ID, FRESH_MEMORY_ID],
          reason: "injected",
          usedAtMillis: USED_AT_MILLIS,
        },
        Option.none(),
      );

      expect(stubs.markUsed).toHaveBeenCalledWith({
        memoryIds: [STALE_MEMORY_ID, FRESH_MEMORY_ID],
        organizationId: ORGANIZATION_ID,
        reason: "injected",
        usedAt: new Date(USED_AT_MILLIS),
      });
      expect(stubs.scheduleMemoriesSync).toHaveBeenCalledTimes(1);
      expect(stubs.scheduleMemoriesSync).toHaveBeenCalledWith([STALE_MEMORY_ID]);
      expect(stubs.scheduleMemorySync).not.toHaveBeenCalled();
    }).pipe(Effect.provide(stubs.layer));
  });

  it.effect("does nothing when the turn recorded no ids", () => {
    const stubs = makeLayer();

    return Effect.gen(function* () {
      yield* ReinforceMemories.run(
        {
          organizationId: ORGANIZATION_ID,
          memoryIds: [],
          reason: "remembered",
          usedAtMillis: USED_AT_MILLIS,
        },
        Option.none(),
      );

      expect(stubs.markUsed).not.toHaveBeenCalled();
      expect(stubs.scheduleMemoriesSync).not.toHaveBeenCalled();
      expect(stubs.scheduleMemorySync).not.toHaveBeenCalled();
    }).pipe(Effect.provide(stubs.layer));
  });

  it("refuses a payload over the mark limit", () => {
    const decode = Schema.decodeUnknownEither(ReinforceMemories.payload);
    const overLimit = Array.from({ length: 101 }, (_, index) => `memory-${index}`);

    expect(
      Either.isLeft(
        decode({
          organizationId: ORGANIZATION_ID,
          memoryIds: overLimit,
          reason: "searched",
          usedAtMillis: USED_AT_MILLIS,
        }),
      ),
    ).toBe(true);
    expect(
      Either.isRight(
        decode({
          organizationId: ORGANIZATION_ID,
          memoryIds: overLimit.slice(0, 100),
          reason: "searched",
          usedAtMillis: USED_AT_MILLIS,
        }),
      ),
    ).toBe(true);
  });

  it("refuses a reason the reinforcement contract does not carry", () => {
    expect(
      Either.isLeft(
        Schema.decodeUnknownEither(ReinforceMemories.payload)({
          organizationId: ORGANIZATION_ID,
          memoryIds: [STALE_MEMORY_ID],
          reason: "cited",
          usedAtMillis: USED_AT_MILLIS,
        }),
      ),
    ).toBe(true);
  });
});
