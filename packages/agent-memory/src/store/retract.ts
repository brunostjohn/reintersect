import type { MemoryScope } from "#schema/index";
import type { MemoryScopeRowColumns } from "./rows";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { Clock, Effect, Array as EffectArray, HashSet, pipe } from "effect";
import { bumpScopeRevisions } from "./profile";
import { MEMORY_SCOPE_COLUMN_SELECT, memoryRowScope } from "./rows";
import { retryOnTransactionConflict } from "./transaction";

export interface RetractSourceEventsOptions {
  readonly conversationId: string;
  readonly missingEventIds: ReadonlyArray<string>;
}

export interface RetractMemoriesOptions {
  readonly organizationId: string;
  readonly memoryIds: ReadonlyArray<string>;
}

export const SOURCE_REMOVED_REASON = "source_removed";

interface RetractableRow extends MemoryScopeRowColumns {
  readonly id: string;
}

const emptyRetraction = () => ({
  retracted: EffectArray.empty<string>(),
  touchedScopes: EffectArray.empty<MemoryScope>(),
});

const retractRows = Effect.fn("agentMemory.retractRows")(function* (
  rows: ReadonlyArray<RetractableRow>,
) {
  const db = yield* PrismaService;

  if (rows.length === 0) return emptyRetraction();

  const retractedAt = new Date(yield* Clock.currentTimeMillis);
  const retracted = rows.map(({ id }) => id);
  const touchedScopes = pipe(rows, EffectArray.filterMap(memoryRowScope));

  yield* retryOnTransactionConflict(
    db.$transaction(
      Effect.gen(function* () {
        yield* db.agentMemory.updateMany({
          where: { id: { in: retracted }, ...AGENT_MEMORY_CURRENT_WHERE },
          data: {
            supersededAt: retractedAt,
            supersededById: null,
            retractedReason: SOURCE_REMOVED_REASON,
          },
        });
        yield* db.agentMemoryRelation.updateMany({
          where: { memoryId: { in: retracted }, supersededAt: null, forgottenAt: null },
          data: { supersededAt: retractedAt },
        });
        yield* db.agentMemoryEntityAlias.deleteMany({ where: { memoryId: { in: retracted } } });

        yield* bumpScopeRevisions(touchedScopes);
      }),
    ),
  );

  return { retracted, touchedScopes };
});

export const retractSourceEvents = Effect.fn("agentMemory.retractSourceEvents")(function* ({
  conversationId,
  missingEventIds,
}: RetractSourceEventsOptions) {
  const db = yield* PrismaService;

  if (missingEventIds.length === 0) return emptyRetraction();

  const candidates = yield* db.agentMemory.findMany({
    where: {
      ...AGENT_MEMORY_CURRENT_WHERE,
      provenance: { some: { conversationId, eventId: { in: [...missingEventIds] } } },
    },
    select: {
      id: true,
      ...MEMORY_SCOPE_COLUMN_SELECT,
      provenance: { select: { conversationId: true, eventId: true } },
    },
  });
  const missing = HashSet.fromIterable(missingEventIds);

  return yield* pipe(
    candidates,
    EffectArray.filter(({ provenance }) =>
      provenance.every(
        (row) =>
          row.conversationId === conversationId &&
          row.eventId !== null &&
          HashSet.has(missing, row.eventId),
      ),
    ),
    retractRows,
  );
});

export const retractMemories = Effect.fn("agentMemory.retractMemories")(function* ({
  organizationId,
  memoryIds,
}: RetractMemoriesOptions) {
  const db = yield* PrismaService;

  if (memoryIds.length === 0) return emptyRetraction();

  const rows = yield* db.agentMemory.findMany({
    where: { ...AGENT_MEMORY_CURRENT_WHERE, organizationId, id: { in: [...memoryIds] } },
    select: { id: true, ...MEMORY_SCOPE_COLUMN_SELECT },
  });

  return yield* retractRows(rows);
});
