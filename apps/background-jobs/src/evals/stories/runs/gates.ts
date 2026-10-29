import type {
  StoryCallRecord,
  StoryGateRule,
  StoryMetricValues,
  StoryRunGate,
} from "#evals/stories/runs/types";
import { Array, Option } from "effect";
import { percentile } from "#evals/stories/metrics/partition";

const holds = (bound: StoryRunGate["bound"], measured: number, threshold: number) =>
  bound === "atLeast" ? measured >= threshold : measured <= threshold;

export const checkStoryGates = (rules: ReadonlyArray<StoryGateRule>, metrics: StoryMetricValues) =>
  Array.map(rules, ({ gate, metric, bound, threshold }): StoryRunGate => {
    const measured = metrics[metric] ?? null;

    return {
      gate,
      bound,
      threshold,
      measured,
      passed: measured !== null && holds(bound, measured, threshold),
    };
  });

const formatValue = (value: number | null) => {
  if (value === null) return "missing";

  return Number.isInteger(value) ? String(value) : value.toFixed(3);
};

export const storyGateFailures = (gates: ReadonlyArray<StoryRunGate>) =>
  Array.filterMap(gates, (gate) =>
    Option.liftPredicate(
      `${gate.gate} is ${formatValue(gate.measured)}, needs ${gate.bound === "atLeast" ? "at least" : "at most"} ${formatValue(gate.threshold)}`,
      () => !gate.passed,
    ),
  );

export const renderStoryGates = (gates: ReadonlyArray<StoryRunGate>) => {
  const failures = storyGateFailures(gates);

  return [
    Array.isEmptyReadonlyArray(failures)
      ? `gates PASS (${gates.length} checks)`
      : `gates FAIL (${failures.length} of ${gates.length} checks)`,
    ...Array.map(
      gates,
      (gate) => `  ${gate.passed ? "ok  " : "FAIL"} ${gate.gate}: ${formatValue(gate.measured)}`,
    ),
  ];
};

export interface SummarizeCallsOptions {
  readonly calls: ReadonlyArray<StoryCallRecord>;
  readonly expectedModel: string;
}

export const summarizeStoryCalls = ({ calls, expectedModel }: SummarizeCallsOptions) => {
  const answered = Array.filter(calls, ({ failed }) => !failed);
  const latencies = Array.map(answered, ({ latencyMs }) => latencyMs);
  const costs = Array.filterMap(calls, ({ costUsd }) => Option.fromNullable(costUsd));

  return {
    latencyP50Ms: Option.getOrNull(percentile(latencies, 0.5)),
    latencyP95Ms: Option.getOrNull(percentile(latencies, 0.95)),
    costUsd: Array.isNonEmptyReadonlyArray(costs)
      ? Array.reduce(costs, 0, (total, cost) => total + cost)
      : null,
    calls: calls.length,
    failedCalls: calls.length - answered.length,
    fallbackCalls: Array.filter(answered, ({ model }) => model !== expectedModel).length,
  };
};
