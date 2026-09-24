import { Array, HashSet, Option, Order, pipe } from "effect";

export const SHARED_ENTITY_MIN = 3;

export const ENTITY_JACCARD_MIN = 0.15;

export const ENTITY_DOCUMENT_FREQUENCY_RATIO = 0.25;

export const ENTITY_DOCUMENT_FREQUENCY_FLOOR = 3;

export const MEMORY_LINK_LIMIT = 5;

export const SIMILAR_LINK_LIMIT = 2;

const SHARED_MEMORY_SCORE_BASE = 0.5;

const SHARED_MEMORY_SCORE_STEP = 0.1;

const SHARED_MEMORY_COUNT_CAP = 5;

const ENTITY_SCORE_WEIGHT = 0.5;

const REASON_ENTITY_LIMIT = 3;

export interface EntityOverlapCandidate {
  readonly entityCount: number;
  readonly postId: string;
  readonly sharedEntities: ReadonlyArray<string>;
}

export interface SharedMemoryCandidate {
  readonly count: number;
  readonly postId: string;
}

export interface MemoryLinkCandidate {
  readonly postId: string;
  readonly reason: string;
  readonly score: number;
}

export interface ScoreMemoryLinksOptions {
  readonly entityOverlaps: ReadonlyArray<EntityOverlapCandidate>;
  readonly sharedMemories: ReadonlyArray<SharedMemoryCandidate>;
  readonly sourceEntityCount: number;
}

export const entityDocumentFrequencyCap = (memoryBearingPosts: number) =>
  Math.max(
    ENTITY_DOCUMENT_FREQUENCY_FLOOR,
    Math.ceil(memoryBearingPosts * ENTITY_DOCUMENT_FREQUENCY_RATIO),
  );

export const entityOverlapScore = (shared: number, source: number, candidate: number) => {
  const union = source + candidate - shared;

  return union <= 0 ? 0 : shared / union;
};

const byScore = Order.mapInput(
  Order.reverse(Order.number),
  (candidate: { readonly score: number }) => candidate.score,
);

const sharedMemoryReason = (count: number) =>
  `Shares ${count} ${count === 1 ? "memory" : "memories"}`;

const namesList = (names: ReadonlyArray<string>) =>
  names.length <= 1
    ? names.join("")
    : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

const sharedEntityReason = (entities: ReadonlyArray<string>) =>
  `Also mentions ${namesList(Array.take(entities, REASON_ENTITY_LIMIT))}`;

export const scoreMemoryLinks = ({
  entityOverlaps,
  sharedMemories,
  sourceEntityCount,
}: ScoreMemoryLinksOptions) => {
  const memoryLinks = Array.map(sharedMemories, ({ count, postId }) => ({
    postId,
    reason: sharedMemoryReason(count),
    score:
      SHARED_MEMORY_SCORE_BASE +
      Math.min(count, SHARED_MEMORY_COUNT_CAP) * SHARED_MEMORY_SCORE_STEP,
  }));
  const withSharedMemory = HashSet.fromIterable(Array.map(memoryLinks, ({ postId }) => postId));
  const entityLinks = pipe(
    entityOverlaps,
    Array.filter(({ postId }) => !HashSet.has(withSharedMemory, postId)),
    Array.filterMap(({ entityCount, postId, sharedEntities }) => {
      if (sharedEntities.length < SHARED_ENTITY_MIN) return Option.none<MemoryLinkCandidate>();

      const overlap = entityOverlapScore(sharedEntities.length, sourceEntityCount, entityCount);

      if (overlap < ENTITY_JACCARD_MIN) return Option.none<MemoryLinkCandidate>();

      return Option.some({
        postId,
        reason: sharedEntityReason(sharedEntities),
        score: overlap * ENTITY_SCORE_WEIGHT,
      });
    }),
  );

  const links: ReadonlyArray<MemoryLinkCandidate> = [...memoryLinks, ...entityLinks];

  return pipe(links, Array.sort(byScore), Array.take(MEMORY_LINK_LIMIT));
};
