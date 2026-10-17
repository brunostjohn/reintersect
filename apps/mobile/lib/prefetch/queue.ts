import type { PrefetchPriority } from "./types";
import { Array, Order } from "effect";

const PRIORITY_RANK = {
  intent: 0,
  visible: 1,
  likely: 2,
  background: 3,
} as const satisfies Record<PrefetchPriority, number>;

export interface RankedJob {
  readonly key: string;
  readonly priority: PrefetchPriority;
  readonly seq: number;
}

export interface EvictableJob extends RankedJob {
  readonly held: boolean;
  readonly running: boolean;
}

const BY_PRIORITY = Order.mapInput(
  Order.number,
  ({ priority }: RankedJob) => PRIORITY_RANK[priority],
);

const BY_AGE = Order.mapInput(Order.number, ({ seq }: RankedJob) => seq);

const WAVE_ORDER = Order.combine(BY_PRIORITY, BY_AGE);

const EVICTION_ORDER = Order.combineAll<EvictableJob>([
  Order.mapInput(Order.boolean, ({ held }: EvictableJob) => held),
  Order.mapInput(Order.boolean, ({ priority }: EvictableJob) => priority === "intent"),
  Order.reverse(BY_PRIORITY),
  BY_AGE,
]);

const WEAKEST_PRIORITY: PrefetchPriority = "background";

export const strongerPriority = (first: PrefetchPriority, second: PrefetchPriority) =>
  PRIORITY_RANK[first] <= PRIORITY_RANK[second] ? first : second;

export const strongestPriority = (priorities: Iterable<PrefetchPriority>) =>
  Array.reduce(Array.fromIterable(priorities), WEAKEST_PRIORITY, strongerPriority);

export const nextWave = <J extends RankedJob>(queued: ReadonlyArray<J>, size: number) =>
  Array.take(Array.sort(queued, WAVE_ORDER), Math.max(0, size));

export const evictionVictims = <J extends EvictableJob>(jobs: ReadonlyArray<J>, count: number) =>
  Array.take(
    Array.sort(
      Array.filter(jobs, ({ running }) => !running),
      EVICTION_ORDER,
    ),
    Math.max(0, count),
  );
