import type { MemorySupersession } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { MeilisearchService } from "@reintersect/effect/services";
import { Array, Effect, HashSet, Option, pipe } from "effect";
import { buildMemoryDocument, MEMORY_SEARCH_SELECT } from "#jobs/meilisearch/memoryDocuments";

export interface RetractMemoryBenchCueOptions {
  readonly addedIds: ReadonlyArray<string>;
  readonly conversationIds: ReadonlyArray<string>;
  readonly organizationId: string;
  readonly supersessions: ReadonlyArray<MemorySupersession>;
}

const restoredIds = ({ addedIds, supersessions }: RetractMemoryBenchCueOptions) => {
  const added = HashSet.fromIterable(addedIds);

  return pipe(
    supersessions,
    Array.map(({ previousId }) => previousId),
    Array.dedupe,
    Array.filter((previousId) => !HashSet.has(added, previousId)),
  );
};

export const retractMemoryBenchCue = Effect.fn("evals.memory.bench.retractCue")(function* (
  options: RetractMemoryBenchCueOptions,
) {
  const db = yield* PrismaService;
  const meilisearch = yield* MeilisearchService;

  const restored = restoredIds(options);

  yield* Effect.annotateCurrentSpan({
    addedMemories: options.addedIds.length,
    restoredMemories: restored.length,
  });

  if (Array.isNonEmptyReadonlyArray(restored)) {
    yield* db.agentMemory.updateMany({
      where: { id: { in: [...restored] }, organizationId: options.organizationId },
      data: { supersededAt: null, supersededById: null },
    });
    yield* db.agentMemoryRelation.updateMany({
      where: { memoryId: { in: [...restored] }, organizationId: options.organizationId },
      data: { supersededAt: null },
    });
  }
  if (Array.isNonEmptyReadonlyArray(options.addedIds)) {
    yield* db.agentMemory.deleteMany({
      where: { id: { in: [...options.addedIds] }, organizationId: options.organizationId },
    });
  }
  if (Array.isNonEmptyReadonlyArray(options.conversationIds)) {
    yield* db.memberAgentConversation.deleteMany({
      where: { id: { in: [...options.conversationIds] }, organizationId: options.organizationId },
    });
  }

  const rows = yield* db.agentMemory.findMany({
    where: { id: { in: [...restored] }, organizationId: options.organizationId },
    select: MEMORY_SEARCH_SELECT,
  });
  const deleted = yield* Array.isNonEmptyReadonlyArray(options.addedIds)
    ? Effect.asSome(meilisearch.memories.deleteDocuments([...options.addedIds]))
    : Effect.succeedNone;
  const added = yield* Array.isNonEmptyReadonlyArray(rows)
    ? Effect.asSome(meilisearch.memories.addDocuments(Array.map(rows, buildMemoryDocument)))
    : Effect.succeedNone;

  yield* Option.match(
    Option.orElse(added, () => deleted),
    {
      onNone: () => Effect.void,
      onSome: (task) => meilisearch.waitForTask(task.taskUid),
    },
  );
});
