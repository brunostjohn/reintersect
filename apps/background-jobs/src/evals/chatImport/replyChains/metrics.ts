import type { ReplyChainThresholds } from "#chatImport/replyChains/questions";
import type { CaseResult, RunResult } from "#evals/chatImport/replyChains/types";
import { Array, Option, Order, pipe, Record } from "effect";
import { acceptsReplyChain } from "#chatImport/replyChains/questions";

export const PRECISION_FLOOR = 0.9;

const CONVERSATION_GRID = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];

const SMALL_TALK_GRID = [0.3, 0.5, 0.7, 1];

const SUBSTANCE_GRID = [0, 1 / 3, 0.5, 2 / 3];

const ratio = (numerator: number, denominator: number) =>
  denominator === 0 ? null : numerator / denominator;

const f1Of = (precision: number | null, recall: number | null) =>
  precision === null || recall === null || precision + recall === 0
    ? null
    : (2 * precision * recall) / (precision + recall);

const percentile = (values: ReadonlyArray<number>, share: number) =>
  pipe(
    Array.sort(values, Order.number),
    (sorted) => Array.get(sorted, Math.min(sorted.length - 1, Math.floor(sorted.length * share))),
    Option.getOrNull,
  );

export const scoreCases = (cases: ReadonlyArray<CaseResult>, thresholds: ReplyChainThresholds) => {
  const answered = Array.filterMap(cases, (result) =>
    Option.map(Option.fromNullable(result.answers), (answers) => ({
      result,
      predicted: acceptsReplyChain(answers, thresholds),
    })),
  );
  const ids = (predicted: boolean, promote: boolean) =>
    Array.filterMap(answered, ({ result, predicted: guess }) =>
      Option.liftPredicate(result.id, () => guess === predicted && result.promote === promote),
    );
  const truePositives = ids(true, true).length;
  const falsePositives = ids(true, false);
  const falseNegatives = ids(false, true);
  const precision = ratio(truePositives, truePositives + falsePositives.length);
  const recall = ratio(truePositives, truePositives + falseNegatives.length);

  return {
    answered: answered.length,
    failed: cases.length - answered.length,
    truePositives,
    trueNegatives: ids(false, false).length,
    falsePositives,
    falseNegatives,
    precision,
    recall,
    f1: f1Of(precision, recall),
  };
};

export type CaseScore = ReturnType<typeof scoreCases>;

export const scoreRuns = (runs: ReadonlyArray<RunResult>, thresholds: ReplyChainThresholds) =>
  Array.map(runs, ({ run, cases }) => ({ run, ...scoreCases(cases, thresholds) }));

export const pooledScore = (runs: ReadonlyArray<RunResult>, thresholds: ReplyChainThresholds) =>
  scoreCases(
    Array.flatMap(runs, ({ cases }) => cases),
    thresholds,
  );

const signalAuc = (cases: ReadonlyArray<CaseResult>, read: (result: CaseResult) => number) => {
  const answered = Array.filter(cases, ({ answers }) => answers !== null);
  const [negatives, positives] = Array.partition(answered, ({ promote }) => promote);
  const pairs = positives.length * negatives.length;
  const wins = Array.reduce(positives, 0, (total, positive) =>
    Array.reduce(negatives, total, (sum, negative) => {
      if (read(positive) > read(negative)) return sum + 1;

      return read(positive) === read(negative) ? sum + 0.5 : sum;
    }),
  );

  return ratio(wins, pairs);
};

export const signalSeparation = (runs: ReadonlyArray<RunResult>) => {
  const cases = Array.flatMap(runs, (run) => run.cases);

  return {
    conversation: signalAuc(cases, ({ answers }) => answers?.conversation ?? 0),
    notSmallTalk: signalAuc(cases, ({ answers }) => 1 - (answers?.smallTalk ?? 1)),
    substance: signalAuc(cases, ({ answers }) => answers?.substance ?? 0),
  };
};

export const thresholdGrid = Array.flatMap(CONVERSATION_GRID, (conversationMin) =>
  Array.flatMap(SMALL_TALK_GRID, (smallTalkMax) =>
    Array.map(SUBSTANCE_GRID, (substanceMin) => ({ conversationMin, smallTalkMax, substanceMin })),
  ),
);

const byRecommendation = Order.reverse(
  Order.combine(
    Order.mapInput(Order.number, ({ score }: SweepRow) => score.recall ?? 0),
    Order.combine(
      Order.mapInput(Order.number, ({ score }: SweepRow) => score.precision ?? 0),
      Order.mapInput(Order.number, ({ score }: SweepRow) => score.f1 ?? 0),
    ),
  ),
);

export interface SweepRow {
  readonly thresholds: ReplyChainThresholds;
  readonly score: CaseScore;
}

export const sweepThresholds = (runs: ReadonlyArray<RunResult>) =>
  pipe(
    thresholdGrid,
    Array.map((thresholds) => ({ thresholds, score: pooledScore(runs, thresholds) })),
    Array.sort(byRecommendation),
  );

export const recommendThresholds = (rows: ReadonlyArray<SweepRow>) =>
  Array.findFirst(rows, ({ score }) => (score.precision ?? 0) >= PRECISION_FLOOR);

export const categoryAccuracy = (
  runs: ReadonlyArray<RunResult>,
  thresholds: ReplyChainThresholds,
) =>
  pipe(
    Array.flatMap(runs, ({ cases }) => cases),
    Array.groupBy(({ category }) => category),
    (groups) =>
      Array.map(Record.toEntries(groups), ([category, cases]) => {
        const answered = Array.filterMap(cases, (result) =>
          Option.map(
            Option.fromNullable(result.answers),
            (answers) => acceptsReplyChain(answers, thresholds) === result.promote,
          ),
        );

        return {
          category,
          cases: cases.length,
          accuracy: ratio(Array.filter(answered, Boolean).length, answered.length),
        };
      }),
  );

export const usageSummary = (runs: ReadonlyArray<RunResult>) => {
  const answered = Array.filter(
    Array.flatMap(runs, ({ cases }) => cases),
    ({ answers }) => answers !== null,
  );
  const tokens = Array.map(answered, ({ inputTokens }) => inputTokens);
  const latencies = Array.map(answered, ({ latencyMs }) => latencyMs);

  return {
    requests: answered.length,
    inputTokens: Array.reduce(tokens, 0, (total, value) => total + value),
    meanInputTokens: ratio(
      Array.reduce(tokens, 0, (total, value) => total + value),
      tokens.length,
    ),
    latencyP50Ms: percentile(latencies, 0.5),
    latencyP95Ms: percentile(latencies, 0.95),
  };
};
