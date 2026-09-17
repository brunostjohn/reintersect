import { Array, Order } from "effect";

export interface MemoryEvalLatency {
  readonly meanMs: number | null;
  readonly p95Ms: number | null;
}

const P95_RANK = 0.95;

export const sumOf = <A>(values: ReadonlyArray<A>, read: (value: A) => number) =>
  Array.reduce(values, 0, (total, value) => total + read(value));

export const mean = (values: ReadonlyArray<number>) =>
  Array.match(values, {
    onEmpty: () => null,
    onNonEmpty: (present) => sumOf(present, (value) => value) / present.length,
  });

export const percentile = (values: ReadonlyArray<number>, rank: number) =>
  Array.match(Array.sort(values, Order.number), {
    onEmpty: () => null,
    onNonEmpty: (sorted) => sorted[Math.ceil(sorted.length * rank) - 1],
  });

export const memoryEvalLatency = (durations: ReadonlyArray<number>): MemoryEvalLatency => ({
  meanMs: mean(durations),
  p95Ms: percentile(durations, P95_RANK),
});
