import type { MultiSearchQuery } from "meilisearch";
import type { MemoryScope, MemorySubject } from "#schema/index";
import type { BuildRetrievalQueryOptions } from "./queries";
import type { IndexedMemoryHit, MemoryHopSkipReason } from "./types";
import { PrismaService } from "@reintersect/database";
import { Clock, Effect, Array as EffectArray, HashMap, HashSet, Option, Order, pipe } from "effect";
import {
  MEMORY_HOP_FILTER_LIMIT,
  MEMORY_HOP_NEIGHBOUR_LIMIT,
  MEMORY_HOP_RELATION_LIMIT,
  MEMORY_HOP_SCORE_PENALTY,
  MEMORY_HOP_SEED_HITS,
  MEMORY_HOP_SEED_LIMIT,
  MEMORY_HOP_SKIP_SCORE,
  MEMORY_HOP_TIMEOUT,
} from "./constants";
import { buildEntityRetrievalQuery } from "./queries";
import { mergeMemoryHits, penaliseMemoryHits, rerankMemoryHits } from "./ranking";
import { currentRelationWhere } from "./relations";

export interface MemoryHopOutcome {
  readonly hits: ReadonlyArray<IndexedMemoryHit>;
  readonly hopOnlyIds: HashSet.HashSet<string>;
  readonly skipped: MemoryHopSkipReason | "none";
  readonly seeds: number;
  readonly neighbours: number;
  readonly hopHits: number;
  readonly hopMs: number;
}

export interface ExpandMemoryHopOptions<E, R> {
  readonly confirmed: ReadonlyArray<string>;
  readonly hop0: ReadonlyArray<IndexedMemoryHit>;
  readonly limit: number;
  readonly nowMillis: number;
  readonly runQuery: (
    search: MultiSearchQuery,
  ) => Effect.Effect<ReadonlyArray<IndexedMemoryHit>, E, R>;
  readonly scopes: ReadonlyArray<MemoryScope>;
  readonly shared: BuildRetrievalQueryOptions;
  readonly subject: MemorySubject;
}

interface SeedEntitiesOptions {
  readonly confirmed: ReadonlyArray<string>;
  readonly hop0: ReadonlyArray<IndexedMemoryHit>;
  readonly nowMillis: number;
}

const NO_SCORE = 0;

export const memoryHopUnchanged = (
  hits: ReadonlyArray<IndexedMemoryHit>,
  skipped: MemoryHopSkipReason,
): MemoryHopOutcome => ({
  hits,
  hopOnlyIds: HashSet.empty<string>(),
  skipped,
  seeds: 0,
  neighbours: 0,
  hopHits: 0,
  hopMs: 0,
});

const filled = (hits: ReadonlyArray<IndexedMemoryHit>, limit: number) =>
  EffectArray.filter(hits, (hit) => (hit._rankingScore ?? NO_SCORE) >= MEMORY_HOP_SKIP_SCORE)
    .length >= limit;

export interface MemoryHopJoinedOptions {
  readonly hop0: ReadonlyArray<IndexedMemoryHit>;
  readonly joinHits: ReadonlyArray<IndexedMemoryHit>;
  readonly limit: number;
}

export const memoryHopJoined = ({
  hop0,
  joinHits,
  limit,
}: MemoryHopJoinedOptions): MemoryHopOutcome => {
  if (filled(hop0, limit)) return memoryHopUnchanged(hop0, "filled");

  const known = HashSet.fromIterable(hop0.map(({ id }) => id));

  return {
    hits: mergeMemoryHits([hop0, joinHits]),
    hopOnlyIds: HashSet.fromIterable(
      pipe(
        joinHits,
        EffectArray.map(({ id }) => id),
        EffectArray.filter((id) => !HashSet.has(known, id)),
      ),
    ),
    skipped: "joined",
    seeds: 0,
    neighbours: 0,
    hopHits: joinHits.length,
    hopMs: 0,
  };
};

const seedEntities = ({ confirmed, hop0, nowMillis }: SeedEntitiesOptions) => {
  const names = pipe(
    rerankMemoryHits({ hits: hop0, nowMillis, queryEntities: confirmed }),
    EffectArray.take(MEMORY_HOP_SEED_HITS),
    EffectArray.flatMap(({ hit }) => hit.entities),
  );
  const counts = EffectArray.reduce(names, HashMap.empty<string, number>(), (map, name) =>
    HashMap.modifyAt(map, name, (count) => Option.some(Option.getOrElse(count, () => 0) + 1)),
  );
  const byFrequency = Order.mapInput(Order.reverse(Order.number), (name: string) =>
    Option.getOrElse(HashMap.get(counts, name), () => 0),
  );

  return pipe(
    [...confirmed, ...pipe(names, EffectArray.dedupe, EffectArray.sort(byFrequency))],
    EffectArray.dedupe,
    EffectArray.take(MEMORY_HOP_SEED_LIMIT),
  );
};

export interface FindNeighbourEntitiesOptions {
  readonly names: ReadonlyArray<string>;
  readonly nowMillis: number;
  readonly scopes: ReadonlyArray<MemoryScope>;
  readonly subject: MemorySubject;
}

export const findNeighbourEntities = Effect.fn("agentMemory.neighbourEntities")(function* ({
  names,
  nowMillis,
  scopes,
  subject,
}: FindNeighbourEntitiesOptions) {
  const db = yield* PrismaService;

  if (names.length === 0 || scopes.length === 0) return EffectArray.empty<string>();

  const rows = yield* db.agentMemoryRelation.findMany({
    where: {
      ...currentRelationWhere({ nowMillis, scopes, subject }),
      OR: [{ subjectNormalized: { in: [...names] } }, { objectNormalized: { in: [...names] } }],
    },
    select: { subjectNormalized: true, objectNormalized: true },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: MEMORY_HOP_RELATION_LIMIT,
  });
  const known = HashSet.fromIterable(names);

  return pipe(
    rows,
    EffectArray.flatMap(({ subjectNormalized, objectNormalized }) => [
      subjectNormalized,
      objectNormalized,
    ]),
    EffectArray.filter((name) => !HashSet.has(known, name)),
    EffectArray.dedupe,
  );
});

export const expandMemoryHop = Effect.fn("agentMemory.hop")(function* <E, R>({
  confirmed,
  hop0,
  limit,
  nowMillis,
  runQuery,
  scopes,
  shared,
  subject,
}: ExpandMemoryHopOptions<E, R>) {
  if (filled(hop0, limit)) return memoryHopUnchanged(hop0, "filled");

  const seeds = seedEntities({ confirmed, hop0, nowMillis });

  if (seeds.length === 0) return memoryHopUnchanged(hop0, "no_entities");

  const startedAt = yield* Clock.currentTimeMillis;
  const confirmedSet = HashSet.fromIterable(confirmed);
  const known = HashSet.fromIterable(hop0.map(({ id }) => id));
  const attempt = Effect.gen(function* () {
    const neighbours = pipe(
      yield* findNeighbourEntities({ names: seeds, nowMillis, scopes, subject }),
      EffectArray.take(MEMORY_HOP_NEIGHBOUR_LIMIT),
    );
    const hopEntities = pipe(
      [...neighbours, ...EffectArray.filter(seeds, (seed) => !HashSet.has(confirmedSet, seed))],
      EffectArray.dedupe,
      EffectArray.take(MEMORY_HOP_FILTER_LIMIT),
    );

    if (hopEntities.length === 0) {
      return { ...memoryHopUnchanged(hop0, "no_neighbours"), seeds: seeds.length };
    }

    const hop1 = yield* runQuery(
      buildEntityRetrievalQuery({
        ...shared,
        entities: hopEntities,
        keywordOnly: true,
        query: EffectArray.join(hopEntities, " "),
      }),
    );
    const finishedAt = yield* Clock.currentTimeMillis;
    const hopOnlyIds = HashSet.fromIterable(
      pipe(
        hop1,
        EffectArray.map(({ id }) => id),
        EffectArray.filter((id) => !HashSet.has(known, id)),
      ),
    );

    return {
      hits: mergeMemoryHits([hop0, penaliseMemoryHits(hop1, MEMORY_HOP_SCORE_PENALTY)]),
      hopOnlyIds,
      skipped: "none" as const,
      seeds: seeds.length,
      neighbours: neighbours.length,
      hopHits: hop1.length,
      hopMs: finishedAt - startedAt,
    } satisfies MemoryHopOutcome;
  });

  return yield* attempt.pipe(
    Effect.timeout(MEMORY_HOP_TIMEOUT),
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Could not follow the memory graph for this query", { cause }).pipe(
        Effect.as({ ...memoryHopUnchanged(hop0, "failed"), seeds: seeds.length }),
      ),
    ),
  );
});
