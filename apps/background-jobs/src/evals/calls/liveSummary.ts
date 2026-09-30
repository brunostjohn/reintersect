import type { LiveWindowScore } from "./liveScore";
import type { CompletedLiveAttempt, LiveAttempt } from "./types";
import { Array, Option, Order, Record } from "effect";

export const CALL_LIVE_BAR_MINIMUM = 0.9;

export const CALL_LIVE_PRODUCTION_TIMEOUT_MS = 4000;

type Tally = LiveWindowScore["overall"];

interface LiveReportOptions {
  readonly attempts: ReadonlyArray<LiveAttempt>;
  readonly runs: number;
  readonly windows: number;
}

const rate = (numerator: number, denominator: number) =>
  denominator === 0 ? null : Math.round((numerator / denominator) * 1000) / 1000;

const total = <A>(values: ReadonlyArray<A>, read: (value: A) => number) =>
  Array.reduce(values, 0, (sum, value) => sum + read(value));

export const liveRunMetrics = (scores: ReadonlyArray<LiveWindowScore>) => {
  const sum = (read: (score: LiveWindowScore) => number) => total(scores, read);
  const recall = (pick: (score: LiveWindowScore) => Tally) =>
    rate(
      sum((score) => pick(score).found),
      sum((score) => pick(score).expected),
    );
  const precision = (pick: (score: LiveWindowScore) => Tally) =>
    rate(
      sum((score) => pick(score).correct),
      sum((score) => pick(score).predicted),
    );

  return {
    barRecall: recall(({ bar }) => bar),
    barPrecision: precision(({ bar }) => bar),
    ownerAccuracy: rate(
      sum(({ owner }) => owner.correct),
      sum(({ owner }) => owner.total),
    ),
    inventedNotes: sum(({ inventedNotes }) => inventedNotes),
    coveredRecall: rate(
      sum(({ covered }) => covered.found),
      sum(({ covered }) => covered.expected),
    ),
    coveredExtra: sum(({ covered }) => covered.extra),
    overallRecall: recall(({ overall }) => overall),
    overallPrecision: precision(({ overall }) => overall),
    noteRecall: recall(({ kinds }) => kinds.note),
    notePrecision: precision(({ kinds }) => kinds.note),
    actionRecall: recall(({ kinds }) => kinds.action),
    actionPrecision: precision(({ kinds }) => kinds.action),
    askRecall: recall(({ kinds }) => kinds.ask),
    askPrecision: precision(({ kinds }) => kinds.ask),
    agreementRecall: recall(({ kinds }) => kinds.agreement),
    agreementPrecision: precision(({ kinds }) => kinds.agreement),
    headlineTooLong: sum(({ format }) => Number(format.headlineTooLong)),
    headlineCapitalized: sum(({ format }) => Number(format.headlineCapitalized)),
    topicsOverMax: sum(({ format }) => Number(format.topicsOverMax)),
  };
};

const statsOf = (values: ReadonlyArray<number | null>) => {
  const present = Array.getSomes(Array.map(values, Option.fromNullable));

  if (!Array.isNonEmptyReadonlyArray(present)) return { mean: null, min: null, max: null };

  return {
    mean: Math.round((total(present, (value) => value) / present.length) * 1000) / 1000,
    min: Math.min(...present),
    max: Math.max(...present),
  };
};

export const metricsAcrossRuns = (perRun: ReadonlyArray<ReturnType<typeof liveRunMetrics>>) =>
  Record.map(liveRunMetrics([]), (_, key) => statsOf(Array.map(perRun, (run) => run[key])));

export type LiveMetricsAcrossRuns = ReturnType<typeof metricsAcrossRuns>;

const percentile = (sorted: ReadonlyArray<number>, fraction: number) =>
  Option.getOrNull(
    Array.get(sorted, Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))),
  );

const resourcesOf = (completed: ReadonlyArray<CompletedLiveAttempt>) => {
  const latencies = Array.sort(
    Array.map(completed, ({ latencyMs }) => latencyMs),
    Order.number,
  );

  return {
    inputTokens: total(completed, ({ usage }) => usage.inputTokens),
    outputTokens: total(completed, ({ usage }) => usage.outputTokens),
    costUsd: Math.round(total(completed, ({ usage }) => usage.costUsd) * 10_000) / 10_000,
    latencyMs: {
      p50: percentile(latencies, 0.5),
      p95: percentile(latencies, 0.95),
      max: Option.getOrNull(Array.last(latencies)),
    },
    overProductionTimeout: Array.filter(latencies, (ms) => ms > CALL_LIVE_PRODUCTION_TIMEOUT_MS)
      .length,
  };
};

const liveBar = (summary: LiveMetricsAcrossRuns, failed: number) => {
  const atLeast = (value: number | null) => (value ?? 0) >= CALL_LIVE_BAR_MINIMUM;
  const checks = [
    {
      name: "notes and owned actions recall",
      value: summary.barRecall.mean,
      passed: atLeast(summary.barRecall.mean),
    },
    {
      name: "notes and owned actions precision",
      value: summary.barPrecision.mean,
      passed: atLeast(summary.barPrecision.mean),
    },
    {
      name: "owner accuracy",
      value: summary.ownerAccuracy.mean,
      passed: atLeast(summary.ownerAccuracy.mean),
    },
    {
      name: "invented notes",
      value: summary.inventedNotes.max,
      passed: summary.inventedNotes.max === 0,
    },
    { name: "failed calls", value: failed, passed: failed === 0 },
  ];

  return { passed: Array.every(checks, ({ passed }) => passed), checks };
};

export const buildLiveReport = ({ attempts, runs, windows }: LiveReportOptions) => {
  const completed = Array.filterMap(attempts, (attempt) =>
    attempt.completed ? Option.some(attempt) : Option.none(),
  );
  const scores = Array.map(completed, ({ score }) => score);
  const perRun = Array.map(Array.range(1, runs), (run) =>
    liveRunMetrics(
      Array.filterMap(completed, (attempt) =>
        attempt.run === run ? Option.some(attempt.score) : Option.none(),
      ),
    ),
  );
  const summary = metricsAcrossRuns(perRun);
  const failed = attempts.length - completed.length;

  return {
    integrity: {
      windows,
      runs,
      planned: attempts.length,
      completed: completed.length,
      failed,
      droppedItems: {
        uncited: total(scores, ({ drops }) => drops.uncited),
        unknownHandle: total(scores, ({ drops }) => drops.unknownHandle),
        noteWithoutAddressee: total(scores, ({ drops }) => drops.noteWithoutAddressee),
        duplicate: total(scores, ({ drops }) => drops.duplicate),
      },
    },
    resources: resourcesOf(completed),
    bar: liveBar(summary, failed),
    summary,
    perRun,
  };
};

export type LiveReport = ReturnType<typeof buildLiveReport>;
