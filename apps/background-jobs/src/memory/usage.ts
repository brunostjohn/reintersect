import type { MemoryUseReason } from "@reintersect/agent-memory";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { Duration, Effect, Array as EffectArray, HashSet, Option, pipe } from "effect";
import { SearchSyncScheduler } from "#services/searchSync";

export const MEMORY_REINFORCE_REINDEX_INTERVAL_MS = Duration.toMillis(Duration.hours(6));

export interface RecordMemoryUsesOptions {
  readonly memoryIds: ReadonlyArray<string>;
  readonly organizationId: string;
  readonly reason: MemoryUseReason;
  readonly usedAt: Date;
}

const STAMP_USAGE_INDEXED_SQL = `UPDATE "AgentMemory"
SET "usageIndexedAt" = $1::timestamp(3)
WHERE "organizationId" = $2
  AND "id" = ANY($3::text[])
RETURNING "id"`;

const needsReindex = (usageIndexedAt: Date | null, usedAtMillis: number) =>
  Option.match(Option.fromNullable(usageIndexedAt), {
    onNone: () => true,
    onSome: (indexed) => usedAtMillis - indexed.getTime() >= MEMORY_REINFORCE_REINDEX_INTERVAL_MS,
  });

export const recordMemoryUses = Effect.fn("memory.recordUses")(function* ({
  memoryIds,
  organizationId,
  reason,
  usedAt,
}: RecordMemoryUsesOptions) {
  const db = yield* PrismaService;
  const agentMemory = yield* AgentMemory;
  const searchSync = yield* SearchSyncScheduler;

  const empty = { reindexed: EffectArray.empty<string>(), touched: EffectArray.empty<string>() };

  if (memoryIds.length === 0) return empty;

  const previous = yield* db.agentMemory.findMany({
    where: { id: { in: EffectArray.fromIterable(memoryIds) }, organizationId },
    select: { id: true, usageIndexedAt: true },
  });
  const stale = pipe(
    previous,
    EffectArray.filter(({ usageIndexedAt }) => needsReindex(usageIndexedAt, usedAt.getTime())),
    EffectArray.map(({ id }) => id),
    HashSet.fromIterable,
  );
  const touched = yield* agentMemory.markUsed({ memoryIds, organizationId, reason, usedAt });
  const reindexed = EffectArray.filter(touched, (id) => HashSet.has(stale, id));

  yield* EffectArray.match(reindexed, {
    onEmpty: () => Effect.void,
    onNonEmpty: (indexable) =>
      db.$queryRawUnsafe(
        STAMP_USAGE_INDEXED_SQL,
        usedAt.toISOString(),
        organizationId,
        EffectArray.fromIterable(indexable),
      ),
  });
  yield* Effect.annotateCurrentSpan({
    "memory.reinforce.reason": reason,
    "memory.reinforce.reindexed": reindexed.length,
    "memory.reinforce.touched": touched.length,
  });
  yield* Effect.forEach(reindexed, (memoryId) => searchSync.scheduleMemorySync(memoryId), {
    concurrency: 1,
    discard: true,
  });

  return { reindexed, touched };
});
