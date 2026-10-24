import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { MEMORY_REINFORCE_REINDEX_INTERVAL_MS, recordMemoryUses } from "#memory/usage";
import { SearchSyncScheduler } from "#services/searchSync";

const ORGANIZATION_ID = "org-1";

const USED_AT = new Date("2026-09-15T12:00:00.000Z");

const HOUR_MS = 60 * 60 * 1000;

const REINDEXED_ID = "memory-repeat";

interface PreviousUse {
  readonly id: string;
  readonly usageIndexedAt: Date | null;
}

const NEVER_INDEXED: PreviousUse = { id: "memory-never", usageIndexedAt: null };

const INDEXED_LONG_AGO: PreviousUse = {
  id: "memory-stale",
  usageIndexedAt: new Date(USED_AT.getTime() - MEMORY_REINFORCE_REINDEX_INTERVAL_MS),
};

const INDEXED_JUST_NOW: PreviousUse = {
  id: "memory-fresh",
  usageIndexedAt: new Date(USED_AT.getTime() - 60_000),
};

interface MemorySyncStubs {
  readonly scheduleMemoriesSync: () => Effect.Effect<void>;
  readonly scheduleMemorySync: () => Effect.Effect<void>;
}

const makeSchedulerLayer = ({ scheduleMemoriesSync, scheduleMemorySync }: MemorySyncStubs) =>
  Layer.succeed(SearchSyncScheduler, {
    schedulePostSync: () => Effect.void,
    schedulePostDecisionSync: () => Effect.void,
    scheduleMemoriesSync,
    scheduleMemorySync,
  } as never);

const makeLayer = ({
  marked,
  previous,
}: {
  readonly marked: ReadonlyArray<string>;
  readonly previous: ReadonlyArray<PreviousUse>;
}) => {
  const findMany = vi.fn(() => Effect.succeed(previous));
  const stampUsageIndexed = vi.fn(() => Effect.succeed([]));
  const markUsed = vi.fn(() => Effect.succeed(marked));
  const scheduleMemoriesSync = vi.fn(() => Effect.void);
  const scheduleMemorySync = vi.fn(() => Effect.void);

  return {
    findMany,
    layer: Layer.mergeAll(
      Layer.succeed(PrismaService, {
        $queryRawUnsafe: stampUsageIndexed,
        agentMemory: { findMany },
      } as never),
      Layer.succeed(AgentMemory, { markUsed } as never),
      makeSchedulerLayer({ scheduleMemoriesSync, scheduleMemorySync }),
    ),
    markUsed,
    scheduleMemoriesSync,
    scheduleMemorySync,
    stampUsageIndexed,
  };
};

const makeStampingLayer = (memoryId: string) => {
  const indexedAt = new Map<string, Date | null>([[memoryId, null]]);
  const findMany = vi.fn(() =>
    Effect.succeed([{ id: memoryId, usageIndexedAt: indexedAt.get(memoryId) ?? null }]),
  );
  const stampUsageIndexed = vi.fn(
    (_sql: string, usedAtIso: string, _organizationId: string, ids: ReadonlyArray<string>) =>
      Effect.sync(() => {
        for (const id of ids) indexedAt.set(id, new Date(usedAtIso));

        return ids.map((id) => ({ id }));
      }),
  );
  const markUsed = vi.fn(() => Effect.succeed([memoryId]));
  const scheduleMemoriesSync = vi.fn(() => Effect.void);
  const scheduleMemorySync = vi.fn(() => Effect.void);

  return {
    layer: Layer.mergeAll(
      Layer.succeed(PrismaService, {
        $queryRawUnsafe: stampUsageIndexed,
        agentMemory: { findMany },
      } as never),
      Layer.succeed(AgentMemory, { markUsed } as never),
      makeSchedulerLayer({ scheduleMemoriesSync, scheduleMemorySync }),
    ),
    scheduleMemoriesSync,
    scheduleMemorySync,
  };
};

describe("recordMemoryUses", () => {
  it.effect("marks the ids and re-indexes only the rows whose index entry aged out", () => {
    const stubs = makeLayer({
      marked: [NEVER_INDEXED.id, INDEXED_LONG_AGO.id, INDEXED_JUST_NOW.id],
      previous: [NEVER_INDEXED, INDEXED_LONG_AGO, INDEXED_JUST_NOW],
    });

    return Effect.gen(function* () {
      const result = yield* recordMemoryUses({
        memoryIds: [NEVER_INDEXED.id, INDEXED_LONG_AGO.id, INDEXED_JUST_NOW.id],
        organizationId: ORGANIZATION_ID,
        reason: "injected",
        usedAt: USED_AT,
      });

      expect(stubs.markUsed).toHaveBeenCalledWith({
        memoryIds: [NEVER_INDEXED.id, INDEXED_LONG_AGO.id, INDEXED_JUST_NOW.id],
        organizationId: ORGANIZATION_ID,
        reason: "injected",
        usedAt: USED_AT,
      });
      expect(result.touched).toStrictEqual([
        NEVER_INDEXED.id,
        INDEXED_LONG_AGO.id,
        INDEXED_JUST_NOW.id,
      ]);
      expect(result.reindexed).toStrictEqual([NEVER_INDEXED.id, INDEXED_LONG_AGO.id]);
      expect(stubs.scheduleMemoriesSync).toHaveBeenCalledTimes(1);
      expect(stubs.scheduleMemoriesSync).toHaveBeenCalledWith([
        NEVER_INDEXED.id,
        INDEXED_LONG_AGO.id,
      ]);
      expect(stubs.scheduleMemorySync).not.toHaveBeenCalled();
    }).pipe(Effect.provide(stubs.layer));
  });

  it.effect("stamps the index time on exactly the rows it re-indexed", () => {
    const stubs = makeLayer({
      marked: [NEVER_INDEXED.id, INDEXED_JUST_NOW.id],
      previous: [NEVER_INDEXED, INDEXED_JUST_NOW],
    });

    return Effect.gen(function* () {
      yield* recordMemoryUses({
        memoryIds: [NEVER_INDEXED.id, INDEXED_JUST_NOW.id],
        organizationId: ORGANIZATION_ID,
        reason: "injected",
        usedAt: USED_AT,
      });

      expect(stubs.stampUsageIndexed).toHaveBeenCalledWith(
        expect.stringContaining('"usageIndexedAt"'),
        USED_AT.toISOString(),
        ORGANIZATION_ID,
        [NEVER_INDEXED.id],
      );
    }).pipe(Effect.provide(stubs.layer));
  });

  it.effect("re-indexes a fact used every five hours only once the gate has passed", () => {
    const stubs = makeStampingLayer(REINDEXED_ID);
    const use = (usedAt: Date) =>
      recordMemoryUses({
        memoryIds: [REINDEXED_ID],
        organizationId: ORGANIZATION_ID,
        reason: "injected",
        usedAt,
      });

    return Effect.gen(function* () {
      const first = yield* use(USED_AT);
      const second = yield* use(new Date(USED_AT.getTime() + 5 * HOUR_MS));
      const third = yield* use(new Date(USED_AT.getTime() + 10 * HOUR_MS));

      expect(first.reindexed).toStrictEqual([REINDEXED_ID]);
      expect(second.reindexed).toStrictEqual([]);
      expect(third.reindexed).toStrictEqual([REINDEXED_ID]);
      expect(stubs.scheduleMemoriesSync.mock.calls.flat(2)).toStrictEqual([
        REINDEXED_ID,
        REINDEXED_ID,
      ]);
      expect(stubs.scheduleMemorySync).not.toHaveBeenCalled();
    }).pipe(Effect.provide(stubs.layer));
  });

  it.effect("never re-indexes a row the mark did not touch", () => {
    const stubs = makeLayer({ marked: [], previous: [NEVER_INDEXED] });

    return Effect.gen(function* () {
      const result = yield* recordMemoryUses({
        memoryIds: [NEVER_INDEXED.id],
        organizationId: ORGANIZATION_ID,
        reason: "searched",
        usedAt: USED_AT,
      });

      expect(result.reindexed).toStrictEqual([]);
      expect(stubs.stampUsageIndexed).not.toHaveBeenCalled();
      expect(stubs.scheduleMemoriesSync.mock.calls.flat(2)).toStrictEqual([]);
      expect(stubs.scheduleMemorySync).not.toHaveBeenCalled();
    }).pipe(Effect.provide(stubs.layer));
  });

  it.effect("does nothing without ids", () => {
    const stubs = makeLayer({ marked: [], previous: [] });

    return Effect.gen(function* () {
      const result = yield* recordMemoryUses({
        memoryIds: [],
        organizationId: ORGANIZATION_ID,
        reason: "remembered",
        usedAt: USED_AT,
      });

      expect(result).toStrictEqual({ reindexed: [], touched: [] });
      expect(stubs.findMany).not.toHaveBeenCalled();
      expect(stubs.markUsed).not.toHaveBeenCalled();
      expect(stubs.scheduleMemoriesSync).not.toHaveBeenCalled();
      expect(stubs.scheduleMemorySync).not.toHaveBeenCalled();
    }).pipe(Effect.provide(stubs.layer));
  });

  it.effect("reads the previous index time scoped to the organization", () => {
    const stubs = makeLayer({ marked: [NEVER_INDEXED.id], previous: [NEVER_INDEXED] });

    return Effect.gen(function* () {
      yield* recordMemoryUses({
        memoryIds: [NEVER_INDEXED.id],
        organizationId: ORGANIZATION_ID,
        reason: "cited",
        usedAt: USED_AT,
      });

      expect(stubs.findMany).toHaveBeenCalledWith({
        where: { id: { in: [NEVER_INDEXED.id] }, organizationId: ORGANIZATION_ID },
        select: { id: true, usageIndexedAt: true },
      });
    }).pipe(Effect.provide(stubs.layer));
  });
});
