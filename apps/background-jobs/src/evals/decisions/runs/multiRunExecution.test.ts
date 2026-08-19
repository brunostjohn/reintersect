import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Ref } from "effect";
import { executePipelinedDecisionRuns } from "#evals/decisions/runs/multiRunExecution";

const makeBudget = (concurrency: number) =>
  Effect.map(Effect.makeSemaphore(concurrency), (semaphore) => ({
    concurrency,
    withPermit: semaphore.withPermits(1),
  }));

const record = (events: Ref.Ref<ReadonlyArray<string>>, event: string) =>
  Ref.update(events, (current) => [...current, event]);

describe("pipelined decision runs", () => {
  it.scoped("overlaps adjacent runs and returns stable run order", () =>
    Effect.gen(function* () {
      const events = yield* Ref.make<ReadonlyArray<string>>([]);
      const budget = yield* makeBudget(2);
      const extraction = (run: number) =>
        budget.withPermit(
          Effect.gen(function* () {
            yield* record(events, `extract-${run}-start`);
            yield* Effect.yieldNow();
            yield* record(events, `extract-${run}-end`);
            return run;
          }),
        );
      const judged = (run: number) =>
        budget.withPermit(
          Effect.gen(function* () {
            yield* record(events, `judge-${run}-start`);
            return run;
          }),
        );

      const result = yield* executePipelinedDecisionRuns({
        runs: 3,
        extract: extraction,
        judge: judged,
      });
      const observed = yield* Ref.get(events);

      expect(observed.indexOf("judge-1-start")).toBeLessThan(observed.indexOf("extract-2-end"));
      expect(Array.map(result.extractionRuns, ({ run }) => run)).toEqual([1, 2, 3]);
      expect(Array.map(result.judgeRuns, ({ run }) => run)).toEqual([1, 2, 3]);
    }),
  );

  it.scoped("never exceeds the shared model-call budget", () =>
    Effect.gen(function* () {
      const active = yield* Ref.make(0);
      const maximum = yield* Ref.make(0);

      const budget = yield* makeBudget(2);

      const modelCall = (label: string) =>
        budget.withPermit(
          Effect.gen(function* () {
            const count = yield* Ref.updateAndGet(active, (value) => value + 1);

            yield* Ref.update(maximum, (value) => Math.max(value, count));
            yield* Effect.yieldNow();
            yield* Ref.update(active, (value) => value - 1);
            return label;
          }),
        );
      const extraction = (run: number) =>
        Effect.forEach(Array.range(1, 4), (fixture) => modelCall(`extract-${run}-${fixture}`), {
          concurrency: 4,
        });
      const judged = (run: number) =>
        Effect.forEach(Array.range(1, 4), (fixture) => modelCall(`judge-${run}-${fixture}`), {
          concurrency: 4,
        });

      yield* executePipelinedDecisionRuns({ runs: 3, extract: extraction, judge: judged });

      expect(yield* Ref.get(maximum)).toBe(2);
    }),
  );

  it.scoped("records judge failures without cancelling later runs", () =>
    Effect.gen(function* () {
      const extracted = yield* Ref.make<ReadonlyArray<number>>([]);
      const judged = yield* Ref.make<ReadonlyArray<number>>([]);

      const result = yield* executePipelinedDecisionRuns({
        runs: 3,
        extract: (run) => Ref.updateAndGet(extracted, (runs) => [...runs, run]),
        judge: (run) =>
          run === 1
            ? Effect.fail("judge failed")
            : Ref.update(judged, (runs) => [...runs, run]).pipe(Effect.as(run)),
      });

      expect(yield* Ref.get(extracted)).toEqual([1, 2, 3]);
      expect(yield* Ref.get(judged)).toEqual([2, 3]);
      expect(result.judgeRuns[0]).toEqual({ run: 1, status: "failed", error: "judge failed" });
      expect(result.judgeRuns[1]).toEqual({ run: 2, status: "completed", result: 2 });
      expect(result.judgeRuns[2]).toEqual({ run: 3, status: "completed", result: 3 });
    }),
  );

  it.scoped("does not invoke the judge for ungraded execution", () =>
    Effect.gen(function* () {
      const result = yield* executePipelinedDecisionRuns({
        runs: 3,
        extract: (run) => Effect.succeed(run),
        judge: undefined,
      });

      expect(result.judgeRuns).toEqual([]);
      expect(Array.map(result.extractionRuns, ({ run }) => run)).toEqual([1, 2, 3]);
    }),
  );

  it.scoped("judges every run in a baseline", () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make<ReadonlyArray<number>>([]);
      const result = yield* executePipelinedDecisionRuns({
        runs: 3,
        extract: (run) => Effect.succeed(run),
        judge: (run) => Ref.updateAndGet(calls, (values) => [...values, run]),
      });

      expect(yield* Ref.get(calls)).toEqual([1, 2, 3]);
      expect(Array.map(result.judgeRuns, ({ run }) => run)).toEqual([1, 2, 3]);
    }),
  );
});
