import type { ProductionSpend } from "#evals/memory/production/budget";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Option } from "effect";
import {
  admitProductionSpend,
  makeProductionSpendCap,
  productionPriorEstimate,
  settleProductionSpend,
} from "#evals/memory/production/budget";

const fresh: ProductionSpend = {
  capUsd: 1,
  spentUsd: 0,
  reservedUsd: 0,
  completed: 0,
  stopped: Option.none(),
};

describe("admitProductionSpend", () => {
  it("reserves the prior estimate before any call is priced", () => {
    const [reservation, spend] = admitProductionSpend({ spend: fresh, priorEstimateUsd: 0.4 });

    expect(reservation).toStrictEqual(Option.some(0.4));
    expect(spend.reservedUsd).toBe(0.4);
  });

  it("counts calls already in flight, so concurrency cannot overshoot the cap", () => {
    const [, once] = admitProductionSpend({ spend: fresh, priorEstimateUsd: 0.4 });
    const [, twice] = admitProductionSpend({ spend: once, priorEstimateUsd: 0.4 });
    const [third, stopped] = admitProductionSpend({ spend: twice, priorEstimateUsd: 0.4 });

    expect(Option.isNone(third)).toBe(true);
    expect(Option.isSome(stopped.stopped)).toBe(true);
  });

  it("switches to the mean actual cost once calls have been priced", () => {
    const priced = settleProductionSpend({
      spend: { ...fresh, reservedUsd: 0.4 },
      reservation: 0.4,
      costUsd: 0.1,
    });
    const [reservation] = admitProductionSpend({ spend: priced, priorEstimateUsd: 0.9 });

    expect(priced).toStrictEqual({ ...fresh, spentUsd: 0.1, completed: 1 });
    expect(reservation).toStrictEqual(Option.some(0.1));
  });

  it("stays stopped once it has refused a call", () => {
    const [, stopped] = admitProductionSpend({
      spend: { ...fresh, spentUsd: 0.95, completed: 1 },
      priorEstimateUsd: 0,
    });
    const [after] = admitProductionSpend({
      spend: { ...stopped, spentUsd: 0 },
      priorEstimateUsd: 0,
    });

    expect(Option.isNone(after)).toBe(true);
  });
});

describe("makeProductionSpendCap", () => {
  it.effect("resumes from the spend of records a previous run wrote", () =>
    Effect.gen(function* () {
      const cap = yield* makeProductionSpendCap({ capUsd: 1, spentUsd: 0.8, completed: 4 });

      const first = yield* cap.admit(5);
      const second = yield* cap.admit(5);

      expect(first).toStrictEqual(Option.some(0.2));
      expect(Option.isNone(second)).toBe(true);
    }),
  );
});

describe("productionPriorEstimate", () => {
  it("clamps a large historical cost so the first concurrent batch always fits the cap", () => {
    const prior = productionPriorEstimate({ capUsd: 2, concurrency: 8, estimateUsd: 1.09 });
    const admitted = Array.reduce(
      Array.makeBy(8, () => prior),
      { spend: { ...fresh, capUsd: 2 }, admitted: 0 },
      (state, estimate) => {
        const [reservation, spend] = admitProductionSpend({
          spend: state.spend,
          priorEstimateUsd: estimate,
        });

        return { spend, admitted: state.admitted + (Option.isSome(reservation) ? 1 : 0) };
      },
    );

    expect(prior).toBe(0.25);
    expect(admitted.admitted).toBe(8);
    expect(Option.isNone(admitted.spend.stopped)).toBe(true);
  });

  it("keeps a small historical cost as it is", () => {
    expect(productionPriorEstimate({ capUsd: 100, concurrency: 8, estimateUsd: 0.04 })).toBe(0.04);
  });
});
