import type {
  GraphKeyOf,
  GraphMentionRow,
  GraphRelationRow,
  ReadableGraphCoMention,
  ReadableGraphEdge,
} from "./types";
import { Array, Option, Order, pipe, Record } from "effect";
import { READABLE_GRAPH_KEY_SEPARATOR } from "./constants";
import { heaviest } from "./tally";

const pairKey = (left: string, right: string) => `${left}${READABLE_GRAPH_KEY_SEPARATOR}${right}`;

interface KeyedRelation {
  readonly count: number;
  readonly firstSeenAt: number;
  readonly pair: string;
  readonly relation: string;
  readonly source: string;
  readonly target: string;
}

const byFirstSeen = Order.combineAll([
  Order.mapInput(Order.number, ({ firstSeenAt }: KeyedRelation) => firstSeenAt),
  Order.mapInput(Order.string, ({ source }: KeyedRelation) => source),
  Order.mapInput(Order.string, ({ target }: KeyedRelation) => target),
]);

const byEndpoints = Order.combine(
  Order.mapInput(Order.string, ({ source }: ReadableGraphEdge) => source),
  Order.mapInput(Order.string, ({ target }: ReadableGraphEdge) => target),
);

const toEdge = (rows: Array.NonEmptyReadonlyArray<KeyedRelation>): ReadableGraphEdge => {
  const ordered = Array.sort(rows, byFirstSeen);
  const first = Array.headNonEmpty(ordered);
  const label = pipe(
    Array.map(rows, (row) => ({ key: row.relation, weight: row.count, firstSeenAt: 0 })),
    heaviest,
    Option.getOrElse(() => first.relation),
  );
  const oriented = pipe(
    Array.findFirst(ordered, ({ relation }) => relation === label),
    Option.getOrElse(() => first),
  );

  return {
    source: oriented.source,
    target: oriented.target,
    relation: label,
    count: Array.reduce(rows, 0, (total, { count }) => total + count),
    firstSeenAt: new Date(first.firstSeenAt),
  };
};

export interface RelationEdgesOptions {
  readonly keyOf: GraphKeyOf;
  readonly relations: ReadonlyArray<GraphRelationRow>;
}

export const relationEdges = ({ keyOf, relations }: RelationEdgesOptions) =>
  pipe(
    relations,
    Array.filterMap(({ count, firstSeenAt, objectNormalized, relation, subjectNormalized }) =>
      pipe(
        Option.all({ source: keyOf(subjectNormalized), target: keyOf(objectNormalized) }),
        Option.filter(({ source, target }) => source !== target),
        Option.map(
          ({ source, target }): KeyedRelation => ({
            count,
            firstSeenAt,
            pair: source < target ? pairKey(source, target) : pairKey(target, source),
            relation,
            source,
            target,
          }),
        ),
      ),
    ),
    Array.groupBy(({ pair }) => pair),
    Record.values,
    Array.map(toEdge),
    Array.sort(byEndpoints),
  );

const byPair = Order.combine(
  Order.mapInput(Order.string, ({ left }: ReadableGraphCoMention) => left),
  Order.mapInput(Order.string, ({ right }: ReadableGraphCoMention) => right),
);

const memoryPairs = (keys: ReadonlyArray<string>) =>
  Array.flatMap(keys, (left, index) =>
    Array.map(Array.drop(keys, index + 1), (right) => ({ left, right })),
  );

export interface CoMentionPairsOptions {
  readonly keyOf: GraphKeyOf;
  readonly mentions: ReadonlyArray<GraphMentionRow>;
}

export const coMentionPairs = ({ keyOf, mentions }: CoMentionPairsOptions) =>
  pipe(
    mentions,
    Array.groupBy(({ memoryId }) => memoryId),
    Record.values,
    Array.flatMap((rows) =>
      pipe(
        rows,
        Array.filterMap(({ normalizedName }) => keyOf(normalizedName)),
        Array.dedupe,
        Array.sort(Order.string),
        memoryPairs,
      ),
    ),
    Array.groupBy(({ left, right }) => pairKey(left, right)),
    Record.values,
    Array.map(
      (pairs): ReadableGraphCoMention => ({
        ...Array.headNonEmpty(pairs),
        count: pairs.length,
      }),
    ),
    Array.sort(byPair),
  );
