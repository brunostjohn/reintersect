import type { ProductionTimeRange } from "#evals/memory/production/types";
import { Array, Duration, Order, pipe } from "effect";
import { productionHash } from "#evals/memory/production/chain";

export interface SeededOrderOptions<A> {
  readonly items: ReadonlyArray<A>;
  readonly key: (item: A) => string;
  readonly seed: string;
}

export const seededOrder = <A>({ items, key, seed }: SeededOrderOptions<A>) =>
  pipe(
    Array.map(items, (item) => ({ item, rank: productionHash(`${seed}:${key(item)}`) })),
    Array.sort(Order.mapInput(Order.string, ({ rank }: { readonly rank: string }) => rank)),
    Array.map(({ item }) => item),
  );

const interleave = <A>(left: ReadonlyArray<A>, right: ReadonlyArray<A>): ReadonlyArray<A> =>
  Array.flatMap(
    Array.makeBy(Math.max(left.length, right.length), (index) => index),
    (index) => [...Array.fromNullable(left[index]), ...Array.fromNullable(right[index])],
  );

export interface StratifiedOrderOptions<A> extends SeededOrderOptions<A> {
  readonly positive: (item: A) => boolean;
}

export const stratifiedOrder = <A>({ items, key, positive, seed }: StratifiedOrderOptions<A>) => {
  const [negatives, positives] = Array.partition(seededOrder({ items, key, seed }), positive);

  return interleave(positives, negatives);
};

export interface KindQuotasOptions {
  readonly kinds: ReadonlyArray<string>;
  readonly maxWindows: number | null;
  readonly perKind: number;
}

export const kindQuotas = ({ kinds, maxWindows, perKind }: KindQuotasOptions) => {
  const total = Math.min(maxWindows ?? Number.POSITIVE_INFINITY, kinds.length * perKind);

  return new Map(
    Array.map(kinds, (kind, index) => {
      const base = Math.floor(total / Math.max(kinds.length, 1));
      const extra = index < total - base * kinds.length ? 1 : 0;

      return [kind, Math.min(perKind, base + extra)] as const;
    }),
  );
};

export interface InterleaveByKindOptions<A> {
  readonly items: ReadonlyArray<A>;
  readonly kind: (item: A) => string;
}

export const interleaveByKind = <A>({ items, kind }: InterleaveByKindOptions<A>) => {
  const grouped = Array.groupBy(items, kind);
  const groups = Array.map(Array.sort(Object.keys(grouped), Order.string), (name) =>
    Array.fromIterable(grouped[name] ?? []),
  );
  const longest = Math.max(0, ...Array.map(groups, (group) => group.length));

  return Array.flatMap(
    Array.makeBy(longest, (index) => index),
    (index) => Array.flatMap(groups, (group) => Array.fromNullable(group[index])),
  );
};

export interface ProductionSlicesOptions {
  readonly range: ProductionTimeRange;
  readonly sliceHours: number;
  readonly seed: string;
}

export const productionSlices = ({ range, sliceHours, seed }: ProductionSlicesOptions) => {
  const sliceMs = Duration.toMillis(Duration.hours(sliceHours));
  const count = Math.max(0, Math.ceil((range.endMs - range.startMs) / sliceMs));
  const slices = Array.makeBy(
    count,
    (index): ProductionTimeRange => ({
      startMs: range.startMs + index * sliceMs,
      endMs: Math.min(range.endMs, range.startMs + (index + 1) * sliceMs),
    }),
  );

  return seededOrder({ items: slices, key: ({ startMs }) => String(startMs), seed });
};
