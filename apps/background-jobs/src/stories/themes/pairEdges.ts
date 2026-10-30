import type { EdgeSignals, StoryEdgeUnit, StoryGraphEdge, StoryUnitLink } from "./types.ts";
import { Array, Duration, HashMap, HashSet, Number, Option, Order, pipe } from "effect";
import { unitDirectionsOf } from "./knn.ts";
import { STORY_EMBEDDING_DIMENSIONS } from "./types.ts";

export const STORY_EDGE_MIN_WEIGHT = 0.35;

const EXPLICIT_WEIGHT = 1;

const RESOURCE_WEIGHT = 0.8;

const RESOURCE_COMMON_UNITS = 15;

const ENTITY_WEIGHT = 0.6;

const ENTITY_UBIQUITOUS_SHARE = 0.2;

const ENTITY_UBIQUITOUS_FLOOR = 2;

const PARTICIPANT_WEIGHT = 0.15;

const PARTICIPANT_SEMANTIC_GATE = 0.45;

const DECAY_GAP_MS = Duration.toMillis(Duration.days(45));

const DECAY_FACTOR = 0.75;

type Partners = HashMap.HashMap<string, number>;

export type PairIndex = HashMap.HashMap<string, Partners>;

interface PairValue extends StoryUnitLink {
  readonly value: number;
}

export interface UnitFeatures {
  readonly unitKey: string;
  readonly participants: HashSet.HashSet<string>;
  readonly entityKeys: ReadonlyArray<string>;
  readonly entities: HashSet.HashSet<string>;
  readonly resourceKeys: ReadonlyArray<string>;
  readonly resources: HashSet.HashSet<string>;
  readonly startMs: number;
  readonly endMs: number;
}

export interface PairContext {
  readonly explicit: PairIndex;
  readonly similar: PairIndex;
  readonly semanticOf: (cosine: number) => number;
  readonly entityIdf: (entityKey: string) => number;
  readonly resourceTerm: (resourceKey: string) => number;
}

export interface PairSignals {
  readonly linked: boolean;
  readonly similarScore: Option.Option<number>;
  readonly neighborCosine: Option.Option<number>;
}

export interface LinkSignalsOptions {
  readonly context: PairContext;
  readonly low: string;
  readonly high: string;
}

export interface PairEdgeOptions {
  readonly context: PairContext;
  readonly left: UnitFeatures;
  readonly right: UnitFeatures;
  readonly signals: PairSignals;
}

const byUnitKey = Order.mapInput(Order.string, (unit: StoryEdgeUnit) => unit.unitKey);

export const clipWeight = Number.clamp({ minimum: 0, maximum: 1 });

export const pairIndexOf = (pairs: ReadonlyArray<PairValue>) =>
  Array.reduce(pairs, HashMap.empty<string, Partners>(), (index, { source, target, value }) => {
    if (source === target) return index;

    const [low, high] = Array.sort([source, target], Order.string);
    const partners = Option.getOrElse(HashMap.get(index, low), () =>
      HashMap.empty<string, number>(),
    );
    const kept = Option.match(HashMap.get(partners, high), {
      onNone: () => value,
      onSome: (current) => Math.max(current, value),
    });

    return HashMap.set(index, low, HashMap.set(partners, high, kept));
  });

export const partnersOf = (index: PairIndex, unitKey: string) =>
  Option.getOrElse(HashMap.get(index, unitKey), () => HashMap.empty<string, number>());

const documentFrequency = (keySets: ReadonlyArray<ReadonlyArray<string>>) => {
  const counts = Array.reduce(
    Array.flatMap(keySets, (keys) => Array.dedupe(keys)),
    HashMap.empty<string, number>(),
    (counted, key) =>
      HashMap.modifyAt(counted, key, (count) => Option.some(Option.getOrElse(count, () => 0) + 1)),
  );

  return (key: string) => Option.getOrElse(HashMap.get(counts, key), () => 0);
};

const resourceIdf = (unitCount: number) =>
  unitCount <= RESOURCE_COMMON_UNITS ? 1 : 1 / (1 + Math.log(unitCount / RESOURCE_COMMON_UNITS));

const sumOf = (keys: HashSet.HashSet<string>, weightOf: (key: string) => number) =>
  Number.sumAll(Array.map(Array.fromIterable(keys), weightOf));

interface JaccardOptions {
  readonly left: HashSet.HashSet<string>;
  readonly right: HashSet.HashSet<string>;
  readonly weightOf: (key: string) => number;
}

const weightedJaccard = ({ left, right, weightOf }: JaccardOptions) => {
  const total = sumOf(HashSet.union(left, right), weightOf);

  return total > 0 ? sumOf(HashSet.intersection(left, right), weightOf) / total : 0;
};

const noisyOr = (weights: ReadonlyArray<number>) =>
  1 - Array.reduce(weights, 1, (missed, weight) => missed * (1 - clipWeight(weight)));

const sharedKeys = (keys: ReadonlyArray<string>, other: HashSet.HashSet<string>) =>
  Array.filter(keys, (key) => HashSet.has(other, key));

export const pairEdge = ({
  context,
  left,
  right,
  signals: { linked, similarScore, neighborCosine },
}: PairEdgeOptions) => {
  const resources = sharedKeys(left.resourceKeys, right.resources);
  const entities = sharedKeys(left.entityKeys, right.entities);

  const evidenced =
    linked ||
    Option.isSome(similarScore) ||
    Option.isSome(neighborCosine) ||
    Array.isNonEmptyReadonlyArray(resources) ||
    Array.isNonEmptyReadonlyArray(entities);

  if (!evidenced) return Option.none<StoryGraphEdge>();

  const semantic = Math.max(
    Option.getOrElse(Option.map(neighborCosine, context.semanticOf), () => 0),
    Option.getOrElse(similarScore, () => 0),
  );
  const entity = Array.isNonEmptyReadonlyArray(entities)
    ? ENTITY_WEIGHT *
      weightedJaccard({ left: left.entities, right: right.entities, weightOf: context.entityIdf })
    : 0;
  const participant =
    semantic >= PARTICIPANT_SEMANTIC_GATE || entity > 0
      ? PARTICIPANT_WEIGHT *
        weightedJaccard({ left: left.participants, right: right.participants, weightOf: () => 1 })
      : 0;
  const gapMs = Math.max(left.startMs, right.startMs) - Math.min(left.endMs, right.endMs);

  const weight =
    noisyOr([
      linked ? EXPLICIT_WEIGHT : 0,
      semantic,
      entity,
      participant,
      ...Array.map(resources, context.resourceTerm),
    ]) * (gapMs > DECAY_GAP_MS ? DECAY_FACTOR : 1);

  return Option.map(
    Option.liftPredicate(weight, (fused) => fused >= STORY_EDGE_MIN_WEIGHT),
    (fused): StoryGraphEdge => ({ source: left.unitKey, target: right.unitKey, weight: fused }),
  );
};

export const linkSignalsOf = ({ context, low, high }: LinkSignalsOptions) => ({
  linked: HashMap.has(partnersOf(context.explicit, low), high),
  similarScore: HashMap.get(partnersOf(context.similar, low), high),
});

export const storyRoomOf = ({ units, explicit, similar }: EdgeSignals) => {
  const roomUnits = pipe(
    units,
    Array.sort(byUnitKey),
    Array.dedupeAdjacentWith((left, right) => left.unitKey === right.unitKey),
  );
  const unitCount = roomUnits.length;
  const entityCeiling = Math.max(ENTITY_UBIQUITOUS_FLOOR, ENTITY_UBIQUITOUS_SHARE * unitCount);
  const entityFrequency = documentFrequency(Array.map(roomUnits, (unit) => unit.entityKeys));
  const resourceFrequency = documentFrequency(Array.map(roomUnits, (unit) => unit.resourceKeys));

  return {
    units: roomUnits,
    directions: unitDirectionsOf(
      Array.filterMap(roomUnits, ({ unitKey, embedding }) =>
        Option.map(embedding, (vector) => ({ unitKey, vector })),
      ),
      STORY_EMBEDDING_DIMENSIONS,
    ),
    features: Array.map(roomUnits, (unit): UnitFeatures => {
      const entityKeys = Array.filter(
        Array.dedupe(unit.entityKeys),
        (key) => entityFrequency(key) <= entityCeiling,
      );
      const resourceKeys = Array.dedupe(unit.resourceKeys);

      return {
        unitKey: unit.unitKey,
        participants: HashSet.fromIterable(unit.participantIds),
        entityKeys,
        entities: HashSet.fromIterable(entityKeys),
        resourceKeys,
        resources: HashSet.fromIterable(resourceKeys),
        startMs: unit.startedAt.getTime(),
        endMs: unit.lastActivityAt.getTime(),
      };
    }),
    explicit: pairIndexOf(Array.map(explicit, (link) => ({ ...link, value: EXPLICIT_WEIGHT }))),
    similar: pairIndexOf(
      Array.map(similar, (link) => ({ ...link, value: clipWeight(link.score) })),
    ),
    entityIdf: (entityKey: string) => Math.log(unitCount / entityFrequency(entityKey)),
    resourceTerm: (resourceKey: string) =>
      RESOURCE_WEIGHT * resourceIdf(resourceFrequency(resourceKey)),
  };
};
