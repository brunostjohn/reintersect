import type { MemoryScope, MemorySubject } from "#schema/index";
import { agentMemoryDeletableInPairs, PrismaService } from "@reintersect/database";
import { Clock, Effect, Array as EffectArray, pipe } from "effect";
import { pairScopesOf } from "#schema/index";
import { bumpScopeRevisions } from "./profile";
import { MEMORY_SCOPE_COLUMN_SELECT, memoryRowScope } from "./rows";
import { retryOnTransactionConflict } from "./transaction";

export interface ForgetMemoriesOptions {
  readonly memoryIds: ReadonlyArray<string>;
  readonly reason: string | null;
  readonly subject: MemorySubject;
  readonly surface: string;
  readonly scopes?: ReadonlyArray<MemoryScope>;
}

export const forgetMemories = Effect.fn("agentMemory.forget")(function* ({
  memoryIds,
  reason,
  subject,
  surface,
  scopes = [],
}: ForgetMemoriesOptions) {
  const db = yield* PrismaService;

  if (memoryIds.length === 0) return EffectArray.empty<string>();

  const forgottenAt = new Date(yield* Clock.currentTimeMillis);

  yield* Effect.annotateCurrentSpan({
    "memory.forget.requested": memoryIds.length,
    "memory.forget.surface": surface,
  });

  return yield* retryOnTransactionConflict(
    db.$transaction(
      Effect.gen(function* () {
        const targets = yield* db.agentMemory.findMany({
          where: {
            id: { in: [...memoryIds] },
            ...agentMemoryDeletableInPairs(subject, pairScopesOf(scopes)),
            forgottenAt: null,
          },
          select: { id: true, ...MEMORY_SCOPE_COLUMN_SELECT },
        });

        if (targets.length === 0) return EffectArray.empty<string>();

        yield* db.agentMemory.updateMany({
          where: { id: { in: targets.map(({ id }) => id) }, forgottenAt: null },
          data: { forgottenAt, forgottenByMemberId: subject.memberId, forgottenReason: reason },
        });
        yield* db.agentMemoryRelation.updateMany({
          where: { memoryId: { in: targets.map(({ id }) => id) }, forgottenAt: null },
          data: { forgottenAt },
        });
        yield* db.agentMemoryEntityAlias.deleteMany({
          where: { memoryId: { in: targets.map(({ id }) => id) } },
        });

        const tombstoned = yield* db.agentMemory.findMany({
          where: {
            id: { in: targets.map(({ id }) => id) },
            forgottenAt: { not: null },
            forgottenByMemberId: subject.memberId,
          },
          select: { id: true, ...MEMORY_SCOPE_COLUMN_SELECT },
        });

        yield* bumpScopeRevisions(pipe(tombstoned, EffectArray.filterMap(memoryRowScope)));

        return tombstoned.map(({ id }) => id);
      }),
    ),
  );
});
