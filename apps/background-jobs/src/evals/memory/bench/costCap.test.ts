import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Option } from "effect";
import {
  addMemoryBenchCost,
  MEMORY_BENCH_ZERO_COST_TOTALS,
  makeMemoryBenchCostCap,
  memoryBenchCostCapStop,
} from "#evals/memory/bench/costCap";

const totalsOf = (costs: ReadonlyArray<number | null>) =>
  Array.reduce(costs, MEMORY_BENCH_ZERO_COST_TOTALS, addMemoryBenchCost);

describe("memoryBenchCostCapStop", () => {
  it("never stops before the first case has been priced", () => {
    expect(
      Option.isNone(memoryBenchCostCapStop({ capUsd: 0.5, totals: MEMORY_BENCH_ZERO_COST_TOTALS })),
    ).toBe(true);
  });

  it("keeps running while the projected next case stays inside the cap", () => {
    expect(Option.isNone(memoryBenchCostCapStop({ capUsd: 30, totals: totalsOf([10, 10]) }))).toBe(
      true,
    );
  });

  it("stops when the mean case cost would carry the run past the cap", () => {
    const stop = memoryBenchCostCapStop({ capUsd: 25, totals: totalsOf([10, 10]) });

    expect(Option.isSome(stop)).toBe(true);
    expect(Option.getOrThrow(stop)).toContain("20.00 USD over 2 cases");
    expect(Option.getOrThrow(stop)).toContain("25.00 USD cap");
  });

  it("counts a case whose provider reported no cost as zero rather than dropping it", () => {
    expect(totalsOf([10, null])).toStrictEqual({ cases: 2, costUsd: 10 });
    expect(
      Option.isNone(memoryBenchCostCapStop({ capUsd: 16, totals: totalsOf([10, null]) })),
    ).toBe(true);
  });

  it("stops on a single case that already passes the cap on its own", () => {
    expect(Option.isSome(memoryBenchCostCapStop({ capUsd: 15, totals: totalsOf([10]) }))).toBe(
      true,
    );
  });
});

describe("makeMemoryBenchCostCap", () => {
  it.effect("resumes from the totals of the artifacts a previous run wrote", () =>
    Effect.gen(function* () {
      const cap = yield* makeMemoryBenchCostCap({ capUsd: 25, totals: totalsOf([10, 10]) });

      expect(Option.isSome(yield* cap.stop)).toBe(true);
      expect(yield* cap.totals).toStrictEqual({ cases: 2, costUsd: 20 });
    }),
  );

  it.effect("accumulates every recorded case cost", () =>
    Effect.gen(function* () {
      const cap = yield* makeMemoryBenchCostCap({
        capUsd: 100,
        totals: MEMORY_BENCH_ZERO_COST_TOTALS,
      });

      yield* cap.record(2.5);
      yield* cap.record(null);
      yield* cap.record(1.5);

      expect(yield* cap.totals).toStrictEqual({ cases: 3, costUsd: 4 });
      expect(Option.isNone(yield* cap.stop)).toBe(true);
    }),
  );
});
