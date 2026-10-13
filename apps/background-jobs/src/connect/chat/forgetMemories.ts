import type { Prisma } from "@reintersect/database/generatedClient";
import { AgentMemory } from "@reintersect/agent-memory";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet, Match, Option, pipe, Record } from "effect";
import { refreshProfilesPromptly } from "#memory/followups";
import { SearchSyncScheduler } from "#services/searchSync";

const MEMORY_SYNC_CONCURRENCY = 4;

const PROVENANCE_SELECT = {
  memoryId: true,
  sourceKind: true,
  sourceKey: true,
  eventId: true,
  post: { select: { authorId: true } },
  reply: { select: { authorId: true } },
  memory: { select: { organizationId: true } },
} as const satisfies Prisma.AgentMemoryProvenanceSelect;

type SourcedProvenance = Prisma.AgentMemoryProvenanceGetPayload<{
  select: typeof PROVENANCE_SELECT;
}>;

const isAuthoredSource = (row: SourcedProvenance, actorId: string) =>
  Match.value(row.sourceKind).pipe(
    Match.when("post", () => row.post?.authorId === actorId),
    Match.when("reply", () => row.reply?.authorId === actorId),
    Match.orElse(() => false),
  );

const sourcedOnlyBy = (rows: ReadonlyArray<SourcedProvenance>, actorId: string) => {
  const authoredKeys = HashSet.fromIterable(
    Array.filterMap(rows, (row) =>
      Option.liftPredicate(row.sourceKey, () => isAuthoredSource(row, actorId)),
    ),
  );

  return Array.every(
    rows,
    (row) =>
      isAuthoredSource(row, actorId) ||
      (row.sourceKind === "connector" &&
        Option.exists(Option.fromNullable(row.eventId), (key) => HashSet.has(authoredKeys, key))),
  );
};

export interface SourcedMemoriesOptions {
  readonly actorId: string;
  readonly postIds: ReadonlyArray<string>;
  readonly commentIds: ReadonlyArray<string>;
}

export const retractSourcedMemories = Effect.fn("connect.chat.forget.memories")(function* ({
  actorId,
  postIds,
  commentIds,
}: SourcedMemoriesOptions) {
  const db = yield* PrismaService;
  const agentMemory = yield* AgentMemory;
  const searchSync = yield* SearchSyncScheduler;

  const sourced = yield* db.agentMemoryProvenance.findMany({
    where: {
      memory: AGENT_MEMORY_CURRENT_WHERE,
      OR: [
        { sourceKind: "post", postId: { in: [...postIds] } },
        { sourceKind: "reply", replyId: { in: [...commentIds] } },
      ],
    },
    select: { memoryId: true },
    distinct: ["memoryId"],
  });

  if (!Array.isNonEmptyReadonlyArray(sourced)) return;

  const provenance = yield* db.agentMemoryProvenance.findMany({
    where: { memoryId: { in: Array.map(sourced, ({ memoryId }) => memoryId) } },
    select: PROVENANCE_SELECT,
  });
  const byOrganization = pipe(
    provenance,
    Array.groupBy(({ memoryId }) => memoryId),
    Record.filter((rows) => sourcedOnlyBy(rows, actorId)),
    Record.values,
    Array.groupBy(([{ memory }]) => memory.organizationId),
    Record.map((memories) => Array.map(memories, ([{ memoryId }]) => memoryId)),
  );

  const retractions = yield* Effect.forEach(
    Record.toEntries(byOrganization),
    ([organizationId, memoryIds]) => agentMemory.retractMemories({ organizationId, memoryIds }),
  );
  const retracted = Array.flatMap(retractions, (retraction) => retraction.retracted);

  yield* Effect.annotateCurrentSpan({
    "connect.forget.memories.sourced": sourced.length,
    "connect.forget.memories.retracted": retracted.length,
  });
  yield* Effect.forEach(retracted, (memoryId) => searchSync.scheduleMemorySync(memoryId), {
    concurrency: MEMORY_SYNC_CONCURRENCY,
    discard: true,
  });
  yield* refreshProfilesPromptly(
    Array.flatMap(retractions, (retraction) => retraction.touchedScopes),
  );
});
