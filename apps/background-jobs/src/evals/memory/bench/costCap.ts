import { Config, Effect, Option, Ref } from "effect";

const MEMORY_BENCH_DEFAULT_COST_CAP_USD = 150;

export const memoryBenchCostCapUsdConfig = Config.number("MEMORY_BENCH_COST_CAP_USD").pipe(
  Config.withDefault(MEMORY_BENCH_DEFAULT_COST_CAP_USD),
);

export interface MemoryBenchCostTotals {
  readonly cases: number;
  readonly costUsd: number;
}

export const MEMORY_BENCH_ZERO_COST_TOTALS: MemoryBenchCostTotals = { cases: 0, costUsd: 0 };

export const addMemoryBenchCost = (
  totals: MemoryBenchCostTotals,
  costUsd: number | null,
): MemoryBenchCostTotals => ({
  cases: totals.cases + 1,
  costUsd: totals.costUsd + (costUsd ?? 0),
});

export interface MemoryBenchCostCapOptions {
  readonly capUsd: number;
  readonly totals: MemoryBenchCostTotals;
}

export const memoryBenchCostCapStop = ({ capUsd, totals }: MemoryBenchCostCapOptions) => {
  if (totals.cases === 0) {
    return Option.none<string>();
  }

  const meanUsd = totals.costUsd / totals.cases;
  const projectedUsd = totals.costUsd + meanUsd;

  if (projectedUsd <= capUsd) {
    return Option.none<string>();
  }

  return Option.some(
    `spent ${totals.costUsd.toFixed(2)} USD over ${totals.cases} cases at ${meanUsd.toFixed(2)} USD a case, so the next case would reach about ${projectedUsd.toFixed(2)} USD and pass the ${capUsd.toFixed(2)} USD cap`,
  );
};

export const makeMemoryBenchCostCap = Effect.fn("evals.memory.bench.costCap")(function* ({
  capUsd,
  totals,
}: MemoryBenchCostCapOptions) {
  const spent = yield* Ref.make(totals);

  return {
    capUsd,
    record: (costUsd: number | null) =>
      Ref.update(spent, (current) => addMemoryBenchCost(current, costUsd)),
    stop: Ref.get(spent).pipe(
      Effect.map((current) => memoryBenchCostCapStop({ capUsd, totals: current })),
    ),
    totals: Ref.get(spent),
  };
});

export type MemoryBenchCostCap = Effect.Effect.Success<ReturnType<typeof makeMemoryBenchCostCap>>;
