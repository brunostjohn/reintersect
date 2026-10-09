import type { GraphTally } from "./types";
import { Array, HashMap, Option, Order, pipe } from "effect";

const byWeightDescending = Order.mapInput(
  Order.reverse(Order.number),
  ({ weight }: GraphTally) => weight,
);

const byKey = Order.mapInput(Order.string, ({ key }: GraphTally) => key);

export const byWeightThenFirstSeen = Order.combineAll([
  byWeightDescending,
  Order.mapInput(Order.number, ({ firstSeenAt }: GraphTally) => firstSeenAt),
  byKey,
]);

const tally = (entries: ReadonlyArray<GraphTally>) =>
  pipe(
    Array.reduce(entries, HashMap.empty<string, GraphTally>(), (totals, entry) =>
      HashMap.modifyAt(totals, entry.key, (current) =>
        Option.some(
          Option.match(current, {
            onNone: () => entry,
            onSome: (total) => ({
              key: total.key,
              weight: total.weight + entry.weight,
              firstSeenAt: Math.min(total.firstSeenAt, entry.firstSeenAt),
            }),
          }),
        ),
      ),
    ),
    HashMap.values,
    Array.fromIterable,
  );

export const heaviest = (
  entries: ReadonlyArray<GraphTally>,
  order: Order.Order<GraphTally> = Order.combine(byWeightDescending, byKey),
) =>
  pipe(
    tally(entries),
    Array.sort(order),
    Array.head,
    Option.map(({ key }) => key),
  );
