import type { MemoryEntityType } from "#schema/index";
import type { GraphAliasRow, GraphEntityRow, ReadableGraphNode } from "./types";
import { Array, HashMap, HashSet, Option, Order, pipe, Record } from "effect";
import { MemoryEntityTypeSchema } from "#schema/index";
import { READABLE_GRAPH_ALIAS_HOPS } from "./constants";
import { byWeightThenFirstSeen, heaviest } from "./tally";

export const memberGraphKey = (memberId: string) => `member:${memberId}`;

const nameGraphKey = (normalizedName: string) => `name:${normalizedName}`;

interface MajorityOptions {
  readonly by: (row: GraphAliasRow) => string;
  readonly pick: (row: GraphAliasRow) => string;
  readonly rows: ReadonlyArray<GraphAliasRow>;
}

const majorityBy = ({ by, pick, rows }: MajorityOptions) =>
  pipe(
    Array.groupBy(rows, (row) => nameGraphKey(by(row))),
    Record.values,
    Array.filterMap((group) =>
      Option.map(
        heaviest(Array.map(group, (row) => ({ key: pick(row), weight: 1, firstSeenAt: 0 }))),
        (picked) => [by(Array.headNonEmpty(group)), picked] as const,
      ),
    ),
    HashMap.fromIterable,
  );

const follow = (
  targets: HashMap.HashMap<string, string>,
  path: Array.NonEmptyReadonlyArray<string>,
): string => {
  const current = Array.lastNonEmpty(path);
  const next = HashMap.get(targets, current);

  if (Option.isNone(next)) return current;

  const seen = path.indexOf(next.value);

  if (seen >= 0) return Array.reduce(Array.drop(path, seen), next.value, Order.min(Order.string));
  if (path.length > READABLE_GRAPH_ALIAS_HOPS) return current;

  return follow(targets, Array.append(path, next.value));
};

interface KeyedEntityRow extends GraphEntityRow {
  readonly canonical: string;
  readonly key: string;
  readonly nodeMemberId: string | null;
}

interface TypeWeight {
  readonly rank: number;
  readonly type: MemoryEntityType;
  readonly weight: number;
}

const byTypeWeight = Order.combine(
  Order.mapInput(Order.reverse(Order.number), ({ weight }: TypeWeight) => weight),
  Order.mapInput(Order.number, ({ rank }: TypeWeight) => rank),
);

const dominantType = (rows: ReadonlyArray<KeyedEntityRow>) =>
  pipe(
    MemoryEntityTypeSchema.literals,
    Array.map(
      (type, rank): TypeWeight => ({
        rank,
        type,
        weight: Array.reduce(rows, 0, (total, row) =>
          row.type === type ? total + row.count : total,
        ),
      }),
    ),
    Array.min(byTypeWeight),
  ).type;

const dominantMember = (rows: ReadonlyArray<GraphEntityRow>) =>
  heaviest(
    Array.filterMap(rows, ({ count, memberId }) =>
      Option.map(Option.fromNullable(memberId), (key) => ({ key, weight: count, firstSeenAt: 0 })),
    ),
  );

interface DisplayNameOptions {
  readonly canonicalNames: HashMap.HashMap<string, string>;
  readonly canonicals: HashSet.HashSet<string>;
  readonly rows: Array.NonEmptyReadonlyArray<KeyedEntityRow>;
}

const displayName = ({ canonicalNames, canonicals, rows }: DisplayNameOptions) =>
  pipe(
    rows,
    Array.filter(({ normalizedName }) => HashSet.has(canonicals, normalizedName)),
    Array.map(({ count, firstSeenAt, name }) => ({ key: name, weight: count, firstSeenAt })),
    (named) => heaviest(named, byWeightThenFirstSeen),
    Option.orElse(() =>
      pipe(
        Array.fromIterable(canonicals),
        Array.sort(Order.string),
        Array.findFirst((canonical) => HashMap.get(canonicalNames, canonical)),
      ),
    ),
    Option.getOrElse(() => Array.headNonEmpty(rows).name),
  );

interface NodeOptions {
  readonly canonicalNames: HashMap.HashMap<string, string>;
  readonly inCircle: HashSet.HashSet<string>;
  readonly rows: Array.NonEmptyReadonlyArray<KeyedEntityRow>;
  readonly touched: HashSet.HashSet<string>;
}

const toNode = ({ canonicalNames, inCircle, rows, touched }: NodeOptions): ReadableGraphNode => {
  const first = Array.headNonEmpty(rows);
  const canonicals = HashSet.fromIterable(Array.map(rows, ({ canonical }) => canonical));
  const seenAt = Array.map(rows, ({ firstSeenAt }) => firstSeenAt);

  return {
    key: first.key,
    name: displayName({ canonicalNames, canonicals, rows }),
    type: dominantType(rows),
    memberId: first.nodeMemberId,
    mentions: Array.reduce(rows, 0, (total, { count }) => total + count),
    firstSeenAt: new Date(Array.min(seenAt, Order.number)),
    touched: Array.some(rows, ({ normalizedName }) => HashSet.has(touched, normalizedName)),
    inCircle: Array.some(rows, ({ normalizedName }) => HashSet.has(inCircle, normalizedName)),
  };
};

export interface CanonicalNodesOptions {
  readonly aliases: ReadonlyArray<GraphAliasRow>;
  readonly entities: ReadonlyArray<GraphEntityRow>;
  readonly inCircle: ReadonlyArray<string>;
  readonly touched: ReadonlyArray<string>;
}

export const canonicalNodes = ({ aliases, entities, inCircle, touched }: CanonicalNodesOptions) => {
  const targets = majorityBy({
    by: ({ aliasNormalized }) => aliasNormalized,
    pick: ({ canonicalNormalized }) => canonicalNormalized,
    rows: Array.filter(aliases, (row) => row.aliasNormalized !== row.canonicalNormalized),
  });
  const resolve = (normalizedName: string) => follow(targets, [normalizedName]);
  const keyed = pipe(
    entities,
    Array.map((row) => ({ ...row, canonical: resolve(row.normalizedName) })),
    Array.groupBy(({ canonical }) => nameGraphKey(canonical)),
    Record.toEntries,
    Array.flatMap(([nameKey, rows]) => {
      const member = dominantMember(rows);
      const key = Option.match(member, { onNone: () => nameKey, onSome: memberGraphKey });

      return Array.map(
        rows,
        (row): KeyedEntityRow => ({ ...row, key, nodeMemberId: Option.getOrNull(member) }),
      );
    }),
  );
  const keyOfCanonical = HashMap.fromIterable(
    Array.map(keyed, ({ canonical, key }) => [canonical, key] as const),
  );
  const context = {
    canonicalNames: majorityBy({
      by: ({ canonicalNormalized }) => canonicalNormalized,
      pick: ({ canonicalName }) => canonicalName,
      rows: aliases,
    }),
    inCircle: HashSet.fromIterable(inCircle),
    touched: HashSet.fromIterable(touched),
  };
  const keyOf = (normalizedName: string) => HashMap.get(keyOfCanonical, resolve(normalizedName));
  const nodes = pipe(
    Array.groupBy(keyed, ({ key }) => key),
    Record.values,
    Array.map((rows) => toNode({ ...context, rows })),
    Array.sort(Order.mapInput(Order.string, ({ key }: ReadableGraphNode) => key)),
  );

  return { keyOf, nodes };
};
