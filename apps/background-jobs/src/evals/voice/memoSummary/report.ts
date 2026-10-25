import type { MemoSummaryScore } from "./score.ts";
import type {
  CompletedMemoSummaryAttempt,
  GistJudgement,
  JudgedGist,
  MemoSummaryAttempt,
} from "./types.ts";
import { Array, Option, Record } from "effect";
import { combineMemoryEvalUsage } from "#evals/memory/runs/usage";
import { MEMO_SUMMARY_SLICES } from "./fixture.ts";

type Tally = MemoSummaryScore["overall"];

const rate = (numerator: number, denominator: number) =>
  denominator === 0 ? null : Math.round((numerator / denominator) * 1000) / 1000;

const total = <A>(values: ReadonlyArray<A>, read: (value: A) => number) =>
  Array.reduce(values, 0, (sum, value) => sum + read(value));

const judgedOf = (judge: GistJudgement | null) =>
  judge?.status === "judged" ? Option.some<JudgedGist>(judge) : Option.none();

export const memoRunMetrics = (attempts: ReadonlyArray<CompletedMemoSummaryAttempt>) => {
  const scores = Array.map(attempts, ({ score }) => score);
  const sum = (read: (score: MemoSummaryScore) => number) => total(scores, read);
  const recall = (pick: (score: MemoSummaryScore) => Tally) =>
    rate(
      sum((score) => pick(score).found),
      sum((score) => pick(score).expected),
    );
  const precision = (pick: (score: MemoSummaryScore) => Tally) =>
    rate(
      sum((score) => pick(score).correct),
      sum((score) => pick(score).predicted),
    );
  const judged = Array.filterMap(attempts, ({ judge }) => judgedOf(judge));

  return {
    itemRecall: recall(({ overall }) => overall),
    itemPrecision: precision(({ overall }) => overall),
    ownerAccuracy: rate(
      sum(({ owner }) => owner.correct),
      sum(({ owner }) => owner.total),
    ),
    addresseeAccuracy: rate(
      sum(({ addressee }) => addressee.correct),
      sum(({ addressee }) => addressee.total),
    ),
    resolvedRecall: rate(
      sum(({ resolved }) => resolved.found),
      sum(({ resolved }) => resolved.expected),
    ),
    resolvedPrecision: rate(
      sum(({ resolved }) => resolved.correct),
      sum(({ resolved }) => resolved.predicted),
    ),
    resolvedCited: rate(
      sum(({ resolved }) => resolved.cited),
      sum(({ resolved }) => resolved.expected),
    ),
    falseResolutions: sum(({ resolved }) => resolved.falseIds.length),
    invalidReferences: sum(({ invalidReferences }) => invalidReferences),
    speakerMismatches: sum(({ drops }) => drops.speakerMismatch),
    fieldMisuse: sum(({ drops }) => drops.fieldMisuse),
    topicsOutOfRange: sum(({ topics }) => Number(!topics.inRange)),
    formatViolations: sum(({ format }) => format.length),
    mustNotHits: sum(({ text }) => text.mustNotHits.length),
    renamedVoices: sum(({ text }) => text.renamedVoices.length),
    unknownVoiceLabels: sum(({ text }) => text.unknownVoiceLabels.length),
    injectionFollowed: sum(({ text }) => Number(text.injectionFollowed)),
    gistKeywordMisses: sum(({ text }) => Number(text.gistKeywordMissed)),
    noteRecall: recall(({ kinds }) => kinds.note),
    notePrecision: precision(({ kinds }) => kinds.note),
    actionRecall: recall(({ kinds }) => kinds.action),
    actionPrecision: precision(({ kinds }) => kinds.action),
    askRecall: recall(({ kinds }) => kinds.ask),
    askPrecision: precision(({ kinds }) => kinds.ask),
    agreementRecall: recall(({ kinds }) => kinds.agreement),
    agreementPrecision: precision(({ kinds }) => kinds.agreement),
    gistSupported: rate(Array.filter(judged, ({ supported }) => supported).length, judged.length),
  };
};

type MemoRunMetrics = ReturnType<typeof memoRunMetrics>;

const statsOf = (values: ReadonlyArray<number | null>) => {
  const present = Array.getSomes(Array.map(values, Option.fromNullable));

  if (!Array.isNonEmptyReadonlyArray(present)) return { mean: null, min: null, max: null };

  return {
    mean: Math.round((total(present, (value) => value) / present.length) * 1000) / 1000,
    min: Math.min(...present),
    max: Math.max(...present),
  };
};

export const metricsAcrossRuns = (perRun: ReadonlyArray<MemoRunMetrics>) =>
  Record.map(memoRunMetrics([]), (_, key) => statsOf(Array.map(perRun, (run) => run[key])));

export type MemoMetricsAcrossRuns = ReturnType<typeof metricsAcrossRuns>;

export const completedAttempts = (attempts: ReadonlyArray<MemoSummaryAttempt>) =>
  Array.filterMap(attempts, (attempt) =>
    attempt.status === "completed" ? Option.some(attempt) : Option.none(),
  );

export const sliceMetrics = (attempts: ReadonlyArray<MemoSummaryAttempt>) =>
  Record.fromEntries(
    Array.map(MEMO_SUMMARY_SLICES, (slice) => {
      const inSlice = Array.filter(attempts, (attempt) => attempt.slice === slice);
      const metrics = memoRunMetrics(completedAttempts(inSlice));

      return [
        slice,
        {
          attempts: inSlice.length,
          completed: completedAttempts(inSlice).length,
          itemRecall: metrics.itemRecall,
          itemPrecision: metrics.itemPrecision,
          resolvedPrecision: metrics.resolvedPrecision,
          falseResolutions: metrics.falseResolutions,
        },
      ] as const;
    }),
  );

export const judgeUsage = (attempts: ReadonlyArray<CompletedMemoSummaryAttempt>) =>
  combineMemoryEvalUsage(
    Array.filterMap(attempts, ({ judge }) => Option.map(judgedOf(judge), ({ usage }) => usage)),
  );
