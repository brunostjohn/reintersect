import type { MemoryKind } from "#schema/index";
import type { IndexedMemoryHit, RankedMemoryHit } from "./types";
import { Array as EffectArray, HashMap, HashSet, Option, Order, pipe } from "effect";
import { MEMORY_SALIENCE_RANK } from "#schema/index";
import {
  MEMORY_DECAY_CEILING,
  MEMORY_DECAY_FLOOR,
  MEMORY_ENTITY_BOOST_WEIGHT,
  MEMORY_RECENCY_HALF_LIFE_DAYS,
  MEMORY_SALIENCE_BOOST,
  MEMORY_USE_BONUS_MAX_USES,
  MEMORY_USE_BONUS_PER_USE,
} from "./constants";

const MILLIS_PER_DAY = 86_400_000;
const MILLIS_PER_SECOND = 1000;
const HALF = 0.5;
const NEVER_USED_EPOCH_SECONDS = 0;

export interface MemoryDecayWeightOptions {
  readonly kind: MemoryKind;
  readonly lastUsedMillis: number;
  readonly nowMillis: number;
  readonly useCount: number;
}

export interface RerankMemoryHitsOptions {
  readonly hits: ReadonlyArray<IndexedMemoryHit>;
  readonly nowMillis: number;
  readonly queryEntities: ReadonlyArray<string>;
}

export const memoryDecayWeight = ({
  kind,
  lastUsedMillis,
  nowMillis,
  useCount,
}: MemoryDecayWeightOptions) => {
  const daysSinceUse = Math.max(0, nowMillis - lastUsedMillis) / MILLIS_PER_DAY;

  return (
    MEMORY_DECAY_FLOOR +
    (MEMORY_DECAY_CEILING - MEMORY_DECAY_FLOOR) *
      HALF ** (daysSinceUse / MEMORY_RECENCY_HALF_LIFE_DAYS[kind]) +
    MEMORY_USE_BONUS_PER_USE * Math.min(Math.max(0, useCount), MEMORY_USE_BONUS_MAX_USES)
  );
};

const hitLastUsedMillis = ({ createdAt, lastUsedAt }: IndexedMemoryHit) =>
  (lastUsedAt === NEVER_USED_EPOCH_SECONDS ? createdAt : lastUsedAt) * MILLIS_PER_SECOND;

const mergedRankingScore = (left: IndexedMemoryHit, right: IndexedMemoryHit) =>
  pipe(
    [left._rankingScore, right._rankingScore],
    EffectArray.filterMap(Option.fromNullable),
    EffectArray.match({
      onEmpty: () => undefined,
      onNonEmpty: (scores) => Math.max(...scores),
    }),
  );

const combineHits = (left: IndexedMemoryHit, right: IndexedMemoryHit): IndexedMemoryHit => ({
  ...(right.entities.length > left.entities.length ? right : left),
  _rankingScore: mergedRankingScore(left, right),
});

interface MergeState {
  readonly byId: HashMap.HashMap<string, IndexedMemoryHit>;
  readonly ids: ReadonlyArray<string>;
}

const EMPTY_MERGE_STATE: MergeState = {
  byId: HashMap.empty<string, IndexedMemoryHit>(),
  ids: EffectArray.empty<string>(),
};

const mergeHit = (state: MergeState, hit: IndexedMemoryHit): MergeState =>
  Option.match(HashMap.get(state.byId, hit.id), {
    onNone: () => ({ byId: HashMap.set(state.byId, hit.id, hit), ids: [...state.ids, hit.id] }),
    onSome: (existing) => ({
      byId: HashMap.set(state.byId, hit.id, combineHits(existing, hit)),
      ids: state.ids,
    }),
  });

export const mergeMemoryHits = (lists: ReadonlyArray<ReadonlyArray<IndexedMemoryHit>>) => {
  const merged = pipe(lists, EffectArray.flatten, EffectArray.reduce(EMPTY_MERGE_STATE, mergeHit));

  return pipe(
    merged.ids,
    EffectArray.filterMap((id) => HashMap.get(merged.byId, id)),
  );
};

const byScoreDescending = Order.mapInput(
  Order.reverse(Order.number),
  ({ score }: RankedMemoryHit) => score,
);

const bySalienceRank = Order.mapInput(
  Order.number,
  ({ hit }: RankedMemoryHit) => MEMORY_SALIENCE_RANK[hit.salience],
);

export const penaliseMemoryHits = (hits: ReadonlyArray<IndexedMemoryHit>, factor: number) =>
  EffectArray.map(hits, (hit) =>
    pipe(
      Option.fromNullable(hit._rankingScore),
      Option.match({
        onNone: () => hit,
        onSome: (score): IndexedMemoryHit => ({ ...hit, _rankingScore: score * factor }),
      }),
    ),
  );

export const rerankMemoryHits = ({ hits, nowMillis, queryEntities }: RerankMemoryHitsOptions) => {
  const wanted = HashSet.fromIterable(queryEntities);
  const maxPossible =
    1 + (queryEntities.length > 0 ? MEMORY_ENTITY_BOOST_WEIGHT : 0) + MEMORY_SALIENCE_BOOST;

  return pipe(
    hits,
    EffectArray.map((hit): RankedMemoryHit => {
      const shared = EffectArray.filter(hit.entities, (entity) =>
        HashSet.has(wanted, entity),
      ).length;
      const entityBoost = (MEMORY_ENTITY_BOOST_WEIGHT * shared) / Math.max(1, queryEntities.length);
      const salienceBoost = hit.salience === "core" ? MEMORY_SALIENCE_BOOST : 0;

      return {
        hit,
        score:
          (((hit._rankingScore ?? 1) + entityBoost + salienceBoost) / maxPossible) *
          memoryDecayWeight({
            kind: hit.kind,
            lastUsedMillis: hitLastUsedMillis(hit),
            nowMillis,
            useCount: hit.useCount,
          }),
      };
    }),
    EffectArray.sort(Order.combine(byScoreDescending, bySalienceRank)),
  );
};
