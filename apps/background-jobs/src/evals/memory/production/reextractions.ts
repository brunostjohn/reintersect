import type { ProductionTrace } from "#evals/memory/production/types";
import { Array, Duration, HashSet, Option, Order, pipe, Record } from "effect";
import { productionBucket, productionHash } from "#evals/memory/production/chain";

export const PRODUCTION_REEXTRACTION_WINDOW = Duration.minutes(60);

interface MessageLike {
  readonly role: string;
  readonly from: string | null;
  readonly text: string;
}

const messageKeys = (messages: ReadonlyArray<MessageLike>) =>
  Array.map(messages, ({ role, from, text }) => productionHash(JSON.stringify([role, from, text])));

const startKey = (trace: ProductionTrace) =>
  `${productionBucket(trace.modelInput)}:${productionHash(
    JSON.stringify(messageKeys(trace.modelInput.priorMessages)),
  )}`;

const isPrefixOf = (shorter: ReadonlyArray<string>, longer: ReadonlyArray<string>) =>
  shorter.length <= longer.length && Array.every(shorter, (key, index) => longer[index] === key);

const supersededBy = (earlier: ProductionTrace, later: ProductionTrace) =>
  later.atMs - earlier.atMs <= Duration.toMillis(PRODUCTION_REEXTRACTION_WINDOW) &&
  isPrefixOf(
    messageKeys(earlier.modelInput.newMessages),
    messageKeys(later.modelInput.newMessages),
  );

const byTime = Order.combine(
  Order.mapInput(Order.number, (trace: ProductionTrace) => trace.atMs),
  Order.mapInput(Order.string, (trace: ProductionTrace) => trace.traceId),
);

export const dropProductionReextractions = (traces: ReadonlyArray<ProductionTrace>) => {
  const dropped = pipe(
    Record.values(Array.groupBy(Array.sort(traces, byTime), startKey)),
    Array.flatMap((group) =>
      Array.filterMap(Array.zip(group, Array.drop(group, 1)), ([earlier, later]) =>
        supersededBy(earlier, later) ? Option.some(earlier.traceId) : Option.none(),
      ),
    ),
  );
  const droppedIds = HashSet.fromIterable(dropped);

  return {
    kept: Array.filter(traces, ({ traceId }) => !HashSet.has(droppedIds, traceId)),
    dropped,
  };
};
