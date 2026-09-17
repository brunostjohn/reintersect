import { PrismaService } from "@reintersect/database";
import { Effect, Array as EffectArray, pipe, Schema } from "effect";

export type MemoryUseReason = "injected" | "searched" | "cited" | "remembered";

export const MAX_MEMORIES_PER_USE_MARK = 100;

export const MEMORY_RECENT_USES_KEPT = 20;

export interface MarkMemoriesUsedOptions {
  readonly memoryIds: ReadonlyArray<string>;
  readonly organizationId: string;
  readonly reason: MemoryUseReason;
  readonly usedAt: Date;
}

const MarkedMemoryRows = Schema.Array(Schema.Struct({ id: Schema.String }));

const MARK_MEMORIES_USED_SQL = `UPDATE "AgentMemory"
SET "lastUsedAt" = $1::timestamp(3),
    "useCount" = "useCount" + 1,
    "recentUses" = (ARRAY[$1::timestamp(3)] || "recentUses")[1:${MEMORY_RECENT_USES_KEPT}]
WHERE "organizationId" = $2
  AND "id" = ANY($3::text[])
  AND "forgottenAt" IS NULL
RETURNING "id"`;

export const markMemoriesUsed = Effect.fn("agentMemory.markUsed")(function* ({
  memoryIds,
  organizationId,
  reason,
  usedAt,
}: MarkMemoriesUsedOptions) {
  const db = yield* PrismaService;

  const ids = pipe(memoryIds, EffectArray.dedupe, EffectArray.take(MAX_MEMORIES_PER_USE_MARK));

  if (ids.length === 0) return EffectArray.empty<string>();

  yield* Effect.annotateCurrentSpan({
    "memory.usage.reason": reason,
    "memory.usage.requested": ids.length,
  });

  const updated = yield* db.$queryRawUnsafe(
    MARK_MEMORIES_USED_SQL,
    usedAt.toISOString(),
    organizationId,
    ids,
  );
  const marked = yield* Schema.decodeUnknown(MarkedMemoryRows)(updated);

  yield* Effect.annotateCurrentSpan({ "memory.usage.marked": marked.length });

  return marked.map(({ id }) => id);
});
