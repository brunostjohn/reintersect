import type { MemoryRecordOperation, MemoryScope } from "@reintersect/agent-memory";
import { scopeKey } from "@reintersect/agent-memory";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { Effect, Array as EffectArray, HashMap, Option, pipe } from "effect";

export interface MirrorScopesOptions {
  readonly operations: ReadonlyArray<MemoryRecordOperation>;
  readonly organizationId: string;
  readonly from: MemoryScope;
  readonly to: ReadonlyArray<MemoryScope>;
}

const twinKey = (memoryId: string, key: string) => `${memoryId}\u0000${key}`;

export const mirrorScopeOperations = Effect.fn("memory.mirrorScopes")(function* ({
  from,
  operations,
  organizationId,
  to,
}: MirrorScopesOptions) {
  const db = yield* PrismaService;

  if (to.length === 0) return operations;

  const fromKey = scopeKey(from);
  const toKeys = to.map(scopeKey);
  const mirrored = EffectArray.filter(
    operations,
    ({ memory }) => scopeKey(memory.scope) === fromKey,
  );
  const targetIds = pipe(
    mirrored,
    EffectArray.filterMap((operation) =>
      operation.operation === "supersede" ? Option.some(operation.supersedesId) : Option.none(),
    ),
    EffectArray.dedupe,
  );
  const twins = EffectArray.isEmptyReadonlyArray(targetIds)
    ? HashMap.empty<string, string>()
    : yield* Effect.gen(function* () {
        const targets = yield* db.agentMemory.findMany({
          where: { id: { in: targetIds }, organizationId },
          select: { id: true, contentHash: true },
        });
        const current = yield* db.agentMemory.findMany({
          where: {
            ...AGENT_MEMORY_CURRENT_WHERE,
            organizationId,
            scopeKey: { in: toKeys },
            contentHash: { in: targets.map(({ contentHash }) => contentHash) },
          },
          select: { id: true, scopeKey: true, contentHash: true },
        });

        return HashMap.fromIterable(
          EffectArray.flatMap(targets, (target) =>
            pipe(
              current,
              EffectArray.filter(({ contentHash }) => contentHash === target.contentHash),
              EffectArray.map((twin) => [twinKey(target.id, twin.scopeKey), twin.id] as const),
            ),
          ),
        );
      });
  const copies = EffectArray.flatMap(mirrored, (operation) =>
    EffectArray.map(to, (scope): MemoryRecordOperation => {
      const memory = { ...operation.memory, scope };

      return pipe(
        operation.operation === "supersede"
          ? HashMap.get(twins, twinKey(operation.supersedesId, scopeKey(scope)))
          : Option.none<string>(),
        Option.match({
          onNone: (): MemoryRecordOperation => ({ operation: "add", memory }),
          onSome: (supersedesId): MemoryRecordOperation => ({
            operation: "supersede",
            supersedesId,
            memory,
          }),
        }),
      );
    }),
  );

  return [...operations, ...copies];
});
