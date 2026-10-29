import type { MemoryRecordOperation, MemoryWrite } from "@reintersect/agent-memory";
import type {
  ExistingStoryMemoryOptions,
  RetireBlockMemoriesOptions,
  StoryMemoryOperationOptions,
  WriteStoryMemoryOptions,
} from "./types.ts";
import { AgentMemory, scopeKey, sourceKey, storyPassagePermalink } from "@reintersect/agent-memory";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { gateColumns } from "@reintersect/zero/helpers";
import { Array, Effect, HashSet, Option } from "effect";
import { scheduleMemoryFollowup } from "#memory/followups";
import { MemoryScheduling } from "#memory/scheduling";
import { SearchSyncScheduler } from "#services/searchSync";
import { retractStoryMemories } from "./retract.ts";

const existingStoryMemory = Effect.fn("stories.memory.existing")(function* ({
  organizationId,
  storyId,
  sourceKey: key,
}: ExistingStoryMemoryOptions) {
  const db = yield* PrismaService;

  const row = yield* db.agentMemory.findFirst({
    where: {
      organizationId,
      ...AGENT_MEMORY_CURRENT_WHERE,
      provenance: { some: { sourceKind: "storyEdit", storyId, sourceKey: key } },
    },
    select: { id: true },
  });

  return Option.map(Option.fromNullable(row), ({ id }) => id);
});

const storyMemoryOperation = ({
  steer,
  scope,
  text,
  factKey,
  supersedes,
}: StoryMemoryOperationOptions): MemoryRecordOperation => {
  const memory: MemoryWrite = {
    scope,
    kind: "knowledge",
    text,
    salience: "useful",
    aboutMemberId: null,
    validUntil: null,
    dueAt: null,
    tag: null,
    entities: [],
    relations: [],
    extractionVersion: null,
    recordedAt: steer.createdAt,
    provenance: [
      {
        source: {
          sourceKind: "storyEdit",
          storyId: steer.storyId,
          storySteerId: steer.id,
          factKey: Option.getOrUndefined(factKey),
          passageUrl: storyPassagePermalink({ storyId: steer.storyId, blockId: steer.blockId }),
        },
        authorMemberId: steer.memberId,
        observedAt: steer.createdAt,
        quote: null,
      },
    ],
  };

  return Option.match(supersedes, {
    onNone: (): MemoryRecordOperation => ({ operation: "add", memory }),
    onSome: (supersedesId): MemoryRecordOperation => ({
      operation: "supersede",
      supersedesId,
      memory,
    }),
  });
};

export const retireBlockMemories = Effect.fn("stories.memory.retireBlock")(function* ({
  organizationId,
  storyId,
  memoryIds,
}: RetireBlockMemoriesOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(memoryIds)) return 0;

  yield* db.storyMemoryFact.deleteMany({ where: { storyId, memoryId: { in: [...memoryIds] } } });

  return yield* retractStoryMemories({ organizationId, memoryIds });
});

export const writeStoryMemory = Effect.fn("stories.memory.write")(function* ({
  organizationId,
  steer,
  scope,
  text,
  factKey,
  gate,
  older,
}: WriteStoryMemoryOptions) {
  const agentMemory = yield* AgentMemory;
  const db = yield* PrismaService;
  const memoryScheduling = yield* MemoryScheduling;
  const searchSync = yield* SearchSyncScheduler;

  const key = sourceKey({
    sourceKind: "storyEdit",
    storyId: steer.storyId,
    storySteerId: steer.id,
    factKey: Option.getOrUndefined(factKey),
  });
  const existing = yield* existingStoryMemory({
    organizationId,
    storyId: steer.storyId,
    sourceKey: key,
  });
  const supersedes = Option.map(
    Array.findFirst(older, (memory) => memory.scopeKey === scopeKey(scope)),
    ({ id }) => id,
  );
  const recorded = yield* agentMemory
    .record({
      extractionVersion: null,
      organizationId,
      operations: [storyMemoryOperation({ steer, scope, text, factKey, supersedes })],
    })
    .pipe(Effect.when(() => Option.isNone(existing)));
  const added = Option.flatMap(recorded, ({ added: rows }) => Array.head(rows));
  const superseded = Option.match(recorded, {
    onNone: () => Array.empty<string>(),
    onSome: ({ superseded: rows }) => Array.map(rows, ({ previousId }) => previousId),
  });
  const replaced = HashSet.fromIterable(superseded);
  const stale = Array.filterMap(older, ({ id }) =>
    Option.liftPredicate(id, () => !HashSet.has(replaced, id)),
  );
  const memoryId = Option.orElse(existing, () => Option.map(added, ({ id }) => id));

  yield* db.storyMemoryFact
    .deleteMany({ where: { storyId: steer.storyId, memoryId: { in: superseded } } })
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(superseded)));

  const retired = yield* retireBlockMemories({
    organizationId,
    storyId: steer.storyId,
    memoryIds: stale,
  });

  yield* Effect.annotateCurrentSpan({
    "story.memory.scope_kind": scope.kind,
    "story.memory.added": Option.isSome(added),
    "story.memory.retried": Option.isSome(existing),
    "story.memory.superseded": superseded.length,
    "story.memory.retired": retired,
  });

  if (Option.isNone(memoryId)) return { status: "skipped" as const, reason: "not_recorded" };

  yield* db.storyMemoryFact.createMany({
    data: [
      { storyId: steer.storyId, memoryId: memoryId.value, ...gateColumns(Option.getOrNull(gate)) },
    ],
    skipDuplicates: true,
  });
  yield* Effect.forEach(
    [memoryId.value, ...superseded],
    (id) => searchSync.scheduleMemorySync(id).pipe(scheduleMemoryFollowup),
    { concurrency: 1, discard: true },
  );
  yield* memoryScheduling
    .scheduleProfileRefresh({ organizationId, scopeKey: scopeKey(scope) })
    .pipe(
      scheduleMemoryFollowup,
      Effect.when(() => Option.isSome(added)),
    );

  return {
    status: "succeeded" as const,
    memoryId: memoryId.value,
    scopeKind: scope.kind,
    superseded: superseded.length,
    retired,
  };
});
