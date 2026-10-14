import type { EntityOverlapCandidate, SharedMemoryCandidate } from "#memory/postLinkScoring";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet, Option, Order, pipe, Record } from "effect";
import { groupByEntity } from "#memory/connectorRelated";
import {
  entityDocumentFrequencyCap,
  SHARED_ENTITY_MIN,
  scoreMemoryLinks,
} from "#memory/postLinkScoring";

const SOURCE_MEMORY_LIMIT = 100;

const SHARED_PROVENANCE_LIMIT = 500;

const POST_ENTITY_LIMIT = 40;

const ENTITY_ROW_LIMIT = 2000;

export interface PostLinkMemoryOptions {
  readonly organizationId: string;
  readonly postId: string;
}

interface EntitySpelling {
  readonly name: string;
  readonly normalizedName: string;
}

interface SpellingUse {
  readonly name: string;
  readonly uses: number;
}

const bySpellingUse = Order.combine(
  Order.mapInput(Order.reverse(Order.number), ({ uses }: SpellingUse) => uses),
  Order.mapInput(Order.string, ({ name }: SpellingUse) => name),
);

export const preferredSpellings = (rows: ReadonlyArray<EntitySpelling>) =>
  pipe(
    Array.groupBy(rows, ({ normalizedName }) => normalizedName),
    Record.map((group, normalizedName) =>
      pipe(
        Array.groupBy(group, ({ name }) => name),
        Record.toEntries,
        Array.map(([name, uses]) => ({ name, uses: uses.length })),
        Array.sort(bySpellingUse),
        Array.head,
        Option.map(({ name }) => name),
        Option.getOrElse(() => normalizedName),
      ),
    ),
  );

const sharedMemories = Effect.fn("memory.postLinks.sharedMemories")(function* ({
  organizationId,
  postId,
}: PostLinkMemoryOptions) {
  const db = yield* PrismaService;

  const source = yield* db.agentMemoryProvenance.findMany({
    where: { postId, memory: { organizationId, ...AGENT_MEMORY_CURRENT_WHERE } },
    select: { memoryId: true },
    distinct: ["memoryId"],
    orderBy: { memoryId: "asc" },
    take: SOURCE_MEMORY_LIMIT,
  });

  const memoryIds = source.map(({ memoryId }) => memoryId);

  if (Array.isEmptyReadonlyArray(memoryIds)) return Array.empty<SharedMemoryCandidate>();

  const shared = yield* db.agentMemoryProvenance.findMany({
    where: {
      memoryId: { in: memoryIds },
      postId: { not: postId },
      post: { team: { orgId: organizationId } },
    },
    select: { memoryId: true, postId: true },
    orderBy: [{ memoryId: "asc" }, { postId: "asc" }],
    take: SHARED_PROVENANCE_LIMIT,
  });

  return pipe(
    shared,
    Array.filterMap(({ memoryId, postId: candidateId }) =>
      Option.map(Option.fromNullable(candidateId), (id) => ({ memoryId, postId: id })),
    ),
    Array.groupBy(({ postId: candidateId }) => candidateId),
    Record.toEntries,
    Array.map(([candidateId, rows]) => ({
      count: Array.dedupe(Array.map(rows, ({ memoryId }) => memoryId)).length,
      postId: candidateId,
    })),
  );
});

const entityOverlaps = Effect.fn("memory.postLinks.entityOverlaps")(function* ({
  organizationId,
  postId,
}: PostLinkMemoryOptions) {
  const db = yield* PrismaService;

  const source = yield* db.agentMemoryEntity.findMany({
    where: {
      organizationId,
      memory: { ...AGENT_MEMORY_CURRENT_WHERE, provenance: { some: { postId } } },
    },
    select: { normalizedName: true },
    distinct: ["normalizedName"],
    orderBy: { normalizedName: "asc" },
    take: POST_ENTITY_LIMIT,
  });

  const sourceNames = source.map(({ normalizedName }) => normalizedName);

  if (sourceNames.length < SHARED_ENTITY_MIN) {
    return { overlaps: Array.empty<EntityOverlapCandidate>(), sourceEntityCount: 0 };
  }

  const memoryBearingPosts = yield* db.teamMessageBoardPost.count({
    where: { team: { orgId: organizationId }, agentMemoryProvenance: { some: {} } },
  });
  const rows = yield* db.agentMemoryEntity.findMany({
    where: {
      organizationId,
      normalizedName: { in: sourceNames },
      memory: { ...AGENT_MEMORY_CURRENT_WHERE, scopeKind: { not: "pair" } },
    },
    select: {
      name: true,
      normalizedName: true,
      memory: { select: { provenance: { select: { postId: true } } } },
    },
    orderBy: { normalizedName: "asc" },
    take: ENTITY_ROW_LIMIT,
  });

  const cap = entityDocumentFrequencyCap(memoryBearingPosts);
  const displayNames = preferredSpellings(rows);
  const distinctive = pipe(
    groupByEntity(rows, ({ postId: owner }) => owner),
    Record.filter((posts) => HashSet.size(posts) <= cap),
  );
  const shared = pipe(
    Record.toEntries(distinctive),
    Array.flatMap(([normalizedName, posts]) =>
      pipe(
        Array.fromIterable(posts),
        Array.filter((candidateId) => candidateId !== postId),
        Array.map((candidateId) => ({ normalizedName, postId: candidateId })),
      ),
    ),
    Array.groupBy(({ postId: candidateId }) => candidateId),
    Record.map((entries) =>
      Array.dedupe(Array.map(entries, ({ normalizedName }) => normalizedName)),
    ),
    Record.filter((entities) => entities.length >= SHARED_ENTITY_MIN),
  );
  const candidateIds = Record.keys(shared);

  if (Array.isEmptyReadonlyArray(candidateIds)) {
    return { overlaps: Array.empty<EntityOverlapCandidate>(), sourceEntityCount: 0 };
  }

  const candidateRows = yield* db.agentMemoryEntity.findMany({
    where: {
      organizationId,
      memory: {
        ...AGENT_MEMORY_CURRENT_WHERE,
        provenance: { some: { postId: { in: candidateIds } } },
      },
    },
    select: {
      normalizedName: true,
      memory: {
        select: {
          provenance: { where: { postId: { in: candidateIds } }, select: { postId: true } },
        },
      },
    },
    take: ENTITY_ROW_LIMIT,
  });
  const candidateEntityCounts = pipe(
    groupByEntity(candidateRows, ({ postId: owner }) => owner),
    Record.toEntries,
    Array.flatMap(([normalizedName, posts]) =>
      Array.map(Array.fromIterable(posts), (candidateId) => ({
        normalizedName,
        postId: candidateId,
      })),
    ),
    Array.groupBy(({ postId: candidateId }) => candidateId),
    Record.map(
      (entries) => Array.dedupe(Array.map(entries, ({ normalizedName }) => normalizedName)).length,
    ),
  );

  return {
    overlaps: Array.map(Record.toEntries(shared), ([candidateId, sharedEntities]) => ({
      entityCount: Math.min(candidateEntityCounts[candidateId] ?? 0, POST_ENTITY_LIMIT),
      postId: candidateId,
      sharedEntities: Array.map(
        sharedEntities,
        (normalizedName) => displayNames[normalizedName] ?? normalizedName,
      ),
    })),
    sourceEntityCount: Record.size(distinctive),
  };
});

export const memoryLinkCandidates = Effect.fn("memory.postLinks.memoryCandidates")(function* (
  options: PostLinkMemoryOptions,
) {
  const db = yield* PrismaService;

  const shared = yield* sharedMemories(options);
  const { overlaps, sourceEntityCount } = yield* entityOverlaps(options);
  const scored = scoreMemoryLinks({
    entityOverlaps: overlaps,
    sharedMemories: shared,
    sourceEntityCount,
  });

  if (Array.isEmptyReadonlyArray(scored)) return scored;

  const inWorkspace = yield* db.teamMessageBoardPost.findMany({
    where: {
      id: { in: scored.map(({ postId }) => postId) },
      team: { orgId: options.organizationId },
    },
    select: { id: true },
    orderBy: { id: "asc" },
  });
  const allowed = HashSet.fromIterable(inWorkspace.map(({ id }) => id));

  return Array.filter(scored, ({ postId }) => HashSet.has(allowed, postId));
});
