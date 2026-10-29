import type { MemoryScope, MemoryScopeCircle } from "#schema/index";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { Effect, Array as EffectArray, HashSet, pipe } from "effect";
import { scopeKey } from "#schema/index";
import { bumpScopeRevisions } from "./profile";
import { memoryPairColumns, memoryRowScope, memoryScopeColumns } from "./rows";
import { retryOnTransactionConflict } from "./transaction";

export interface NarrowMemoryFrom {
  readonly memoryId: string;
  readonly scopeKey: string;
}

export interface NarrowMemoryScopesOptions {
  readonly organizationId: string;
  readonly memories: ReadonlyArray<NarrowMemoryFrom>;
  readonly scope: MemoryScopeCircle;
}

const expectedKey = (memoryId: string, from: string) => `${memoryId}\u0000${from}`;

const emptyNarrowing = () => ({
  narrowed: EffectArray.empty<string>(),
  duplicates: EffectArray.empty<string>(),
  touchedScopes: EffectArray.empty<MemoryScope>(),
});

export const narrowMemoryScopes = Effect.fn("agentMemory.narrowScopes")(function* ({
  organizationId,
  memories,
  scope,
}: NarrowMemoryScopesOptions) {
  const db = yield* PrismaService;

  if (memories.length === 0) return emptyNarrowing();

  const target = scopeKey(scope);
  const expected = HashSet.fromIterable(
    memories.map(({ memoryId, scopeKey: from }) => expectedKey(memoryId, from)),
  );

  yield* Effect.annotateCurrentSpan({
    "memory.narrow.scope_kind": scope.kind,
    "memory.narrow.requested": memories.length,
  });

  return yield* retryOnTransactionConflict(
    db.$transaction(
      Effect.gen(function* () {
        const rows = yield* db.agentMemory.findMany({
          where: {
            ...AGENT_MEMORY_CURRENT_WHERE,
            organizationId,
            id: { in: memories.map(({ memoryId }) => memoryId) },
            scopeKey: { not: target },
          },
          select: {
            id: true,
            organizationId: true,
            scopeKey: true,
            repositoryFullName: true,
            contentHash: true,
          },
          orderBy: { id: "asc" },
        });
        const current = EffectArray.filter(rows, ({ id, scopeKey: from }) =>
          HashSet.has(expected, expectedKey(id, from)),
        );
        const twins = yield* db.agentMemory.findMany({
          where: {
            ...AGENT_MEMORY_CURRENT_WHERE,
            organizationId,
            scopeKey: target,
            contentHash: { in: current.map(({ contentHash }) => contentHash) },
          },
          select: { contentHash: true },
        });
        const taken = HashSet.fromIterable(twins.map(({ contentHash }) => contentHash));
        const movable = pipe(
          current,
          EffectArray.filter(({ contentHash }) => !HashSet.has(taken, contentHash)),
          EffectArray.dedupeWith((left, right) => left.contentHash === right.contentHash),
        );
        const narrowed = movable.map(({ id }) => id);
        const moved = HashSet.fromIterable(narrowed);
        const duplicates = pipe(
          current,
          EffectArray.filter(({ id }) => !HashSet.has(moved, id)),
          EffectArray.map(({ id }) => id),
        );

        if (EffectArray.isEmptyReadonlyArray(narrowed)) return { ...emptyNarrowing(), duplicates };

        const touchedScopes = [...EffectArray.filterMap(movable, memoryRowScope), scope];

        yield* db.agentMemory.updateMany({
          where: { id: { in: narrowed } },
          data: { ...memoryScopeColumns(scope), ...memoryPairColumns(scope) },
        });
        yield* db.agentMemoryEntity.updateMany({
          where: { memoryId: { in: narrowed } },
          data: { scopeKey: target },
        });
        yield* db.agentMemoryRelation.updateMany({
          where: { memoryId: { in: narrowed } },
          data: { scopeKey: target },
        });
        yield* db.agentMemoryEntityAlias.deleteMany({ where: { memoryId: { in: narrowed } } });

        yield* bumpScopeRevisions(touchedScopes);

        return { narrowed, duplicates, touchedScopes };
      }),
    ),
  );
});
