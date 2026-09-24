import type { MemoryContradictionWrite, MemoryRecordResult } from "@reintersect/agent-memory";
import type { MemoryConversationOwner } from "#memory/types";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet, Option, pipe } from "effect";
import { logMemoryExtrasOff, memoryExtrasEnabled } from "#memory/extrasFlag";

const MEMORY_EXTRAS_JOB = "memory.extraction";

export interface QualifyingContradictionsOptions {
  readonly conversationId: string | undefined;
  readonly owner: Option.Option<MemoryConversationOwner>;
  readonly privateConversation: boolean;
  readonly recorded: MemoryRecordResult;
}

export const qualifyingContradictions = Effect.fn("memory.contradictions.qualifying")(function* ({
  conversationId,
  owner,
  privateConversation,
  recorded,
}: QualifyingContradictionsOptions) {
  const db = yield* PrismaService;

  if (Option.isNone(owner) || !privateConversation || recorded.superseded.length === 0) {
    return Array.empty<MemoryContradictionWrite>();
  }

  const { memberId, orgId } = owner.value;
  const core = yield* db.agentMemory.findMany({
    where: {
      id: { in: recorded.superseded.map(({ previousId }) => previousId) },
      organizationId: orgId,
      salience: "core",
      scopeKind: "member",
      memberId,
    },
    select: { id: true },
  });
  const qualifying = HashSet.fromIterable(core.map(({ id }) => id));

  return pipe(
    recorded.superseded,
    Array.filter(({ previousId }) => HashSet.has(qualifying, previousId)),
    Array.map(
      ({ newId, previousId }): MemoryContradictionWrite => ({
        conversationId: conversationId ?? null,
        memberId,
        newMemoryId: newId,
        organizationId: orgId,
        previousMemoryId: previousId,
      }),
    ),
  );
});

export const recordExtractionContradictions = Effect.fn("memory.contradictions.record")(function* (
  options: QualifyingContradictionsOptions,
) {
  const agentMemory = yield* AgentMemory;

  if (Option.isNone(options.owner)) return 0;

  const { orgId, userId } = options.owner.value;
  const extrasOn = yield* memoryExtrasEnabled({ organizationId: orgId, userId });

  if (!extrasOn) {
    return yield* logMemoryExtrasOff({
      job: MEMORY_EXTRAS_JOB,
      organizationId: orgId,
    }).pipe(Effect.as(0));
  }

  const rows = yield* qualifyingContradictions(options);

  return yield* agentMemory.contradictions.record(rows);
});
