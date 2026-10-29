import type { StoryMetricValues } from "#evals/stories/runs/types";
import { Array, Match, Number, Option, Record } from "effect";
import { mean } from "#evals/stories/metrics/partition";

export interface AggregateMetricsOptions {
  readonly reports: ReadonlyArray<StoryMetricValues>;
  readonly sums: ReadonlyArray<string>;
  readonly minimums: ReadonlyArray<string>;
}

export const aggregateMetrics = ({ reports, sums, minimums }: AggregateMetricsOptions) =>
  Record.fromEntries(
    Array.map(Array.dedupe(Array.flatMap(reports, (report) => Record.keys(report))), (metric) => {
      const values = Array.filterMap(reports, (report) => Option.fromNullable(report[metric]));
      const combined = Match.value(metric).pipe(
        Match.when(
          (key) => Array.contains(sums, key),
          () => Option.some(Number.sumAll(values)),
        ),
        Match.when(
          (key) => Array.contains(minimums, key),
          () =>
            Option.map(Option.liftPredicate(values, Array.isNonEmptyReadonlyArray), (present) =>
              Math.min(...present),
            ),
        ),
        Match.orElse(() => mean(values)),
      );

      return [metric, Option.getOrNull(combined)] as const;
    }),
  ) satisfies StoryMetricValues;
