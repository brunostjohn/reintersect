import type {
  MemoryKind,
  MemoryScope,
  MemoryScopeCircle,
  MemoryScopeWorkspace,
  MemorySubject,
} from "#schema/index";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { MemoryAlreadyInScopeError, MemoryNotFoundError } from "#errors";
import { scopeKey } from "#schema/index";
import { bumpScopeRevisions } from "./profile";
import { memoryPairColumns, memoryScopeColumns } from "./rows";
import { retryOnTransactionConflict } from "./transaction";

export type RescopeTargetScope = MemoryScopeCircle | MemoryScopeWorkspace;

export interface RescopeMemoryOptions {
  readonly aboutMemberId: string | null;
  readonly memoryId: string;
  readonly scope: RescopeTargetScope;
  readonly subject: MemorySubject;
}

export interface RescopedMemory {
  readonly kind: MemoryKind;
  readonly memoryId: string;
  readonly previousScope: MemoryScope;
  readonly scope: RescopeTargetScope;
  readonly text: string;
}

export const rescopeMemory = Effect.fn("agentMemory.rescope")(function* ({
  aboutMemberId,
  memoryId,
  scope,
  subject,
}: RescopeMemoryOptions) {
  const db = yield* PrismaService;

  const target = scopeKey(scope);
  const previousScope = {
    kind: "member",
    organizationId: subject.orgId,
    memberId: subject.memberId,
  } satisfies MemoryScope;

  yield* Effect.annotateCurrentSpan({
    "memory.rescope.scope_kind": scope.kind,
    "memory.rescope.memory_id": memoryId,
  });

  return yield* retryOnTransactionConflict(
    db.$transaction(
      Effect.gen(function* () {
        const found = yield* db.agentMemory
          .findFirst({
            where: {
              id: memoryId,
              organizationId: subject.orgId,
              scopeKind: "member",
              memberId: subject.memberId,
              ...AGENT_MEMORY_CURRENT_WHERE,
            },
            select: { id: true, contentHash: true, kind: true, text: true },
          })
          .pipe(Effect.map(Option.fromNullable));

        if (Option.isNone(found)) {
          return yield* new MemoryNotFoundError({
            memoryId,
            message: "That memory is not one of the member's own current member-scope memories.",
          });
        }

        const current = found.value;
        const duplicate = yield* db.agentMemory
          .findFirst({
            where: {
              organizationId: subject.orgId,
              scopeKey: target,
              contentHash: current.contentHash,
              ...AGENT_MEMORY_CURRENT_WHERE,
            },
            select: { id: true },
          })
          .pipe(Effect.map(Option.fromNullable));

        if (Option.isSome(duplicate)) {
          return yield* new MemoryAlreadyInScopeError({
            existingMemoryId: duplicate.value.id,
            memoryId,
            message: "That scope already holds a current memory with the same wording.",
            scopeKey: target,
          });
        }

        yield* db.agentMemory.update({
          where: { id: memoryId },
          data: { ...memoryScopeColumns(scope), ...memoryPairColumns(scope), aboutMemberId },
          select: { id: true },
        });
        yield* db.agentMemoryEntity.updateMany({
          where: { memoryId },
          data: { scopeKey: target },
        });
        yield* db.agentMemoryRelation.updateMany({
          where: { memoryId },
          data: { scopeKey: target },
        });
        yield* db.agentMemoryEntityAlias.deleteMany({ where: { memoryId } });

        yield* bumpScopeRevisions([previousScope, scope]);

        return {
          kind: current.kind,
          memoryId,
          previousScope,
          scope,
          text: current.text,
        } satisfies RescopedMemory;
      }),
    ),
  );
});
