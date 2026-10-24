import type { PlannedCall } from "#evals/structuring/frontier/estimate";
import type { Confusion, Judged } from "#evals/structuring/lanes/types";
import { Array, Effect, Option, pipe, Record, Schema } from "effect";
import { JEV_USD_PER_INPUT_TOKEN } from "#evals/chatImport/memberMatching/score";
import { CHARS_PER_TOKEN } from "#evals/structuring/frontier/estimate";

export class LaneDatasetError extends Schema.TaggedError<LaneDatasetError>()("LaneDatasetError", {
  suite: Schema.String,
  issues: Schema.Array(Schema.String),
}) {}

export const check = (ok: boolean, issue: string) => (ok ? [] : [issue]);

export const duplicateIds = (ids: ReadonlyArray<string>) =>
  pipe(
    Array.groupBy(ids, (id) => id),
    Record.filter((group) => group.length > 1),
    Record.keys,
    Array.map((id) => `duplicate id ${id}`),
  );

export interface RequireCleanOptions {
  readonly suite: string;
  readonly issues: ReadonlyArray<string>;
}

export const requireCleanDataset = ({ suite, issues }: RequireCleanOptions) =>
  Effect.when(Effect.fail(new LaneDatasetError({ suite, issues })), () =>
    Array.isNonEmptyReadonlyArray(issues),
  );

export const issueLines = (issues: ReadonlyArray<string>) =>
  Array.map(issues, (issue) => `FAIL ${issue}`);

export const promptTokens = (calls: ReadonlyArray<PlannedCall>) =>
  Array.reduce(calls, 0, (sum, { prompt }) => sum + Math.ceil(prompt.length / CHARS_PER_TOKEN));

export const jevEstimateLine = (calls: ReadonlyArray<PlannedCall>) => {
  const tokens = promptTokens(calls);

  return `${calls.length} Jev calls, about ${tokens} input tokens (prompt characters / ${CHARS_PER_TOKEN}), about $${(tokens * JEV_USD_PER_INPUT_TOKEN).toFixed(4)}`;
};

export const ratio = (numerator: number, denominator: number) =>
  Option.map(
    Option.liftPredicate(denominator, (total) => total > 0),
    (total) => numerator / total,
  );

export const formatRatio = (value: Option.Option<number>) =>
  Option.match(value, { onNone: () => "n/a", onSome: (measured) => measured.toFixed(3) });

const countOf = (judged: ReadonlyArray<Judged>, cell: Judged) =>
  Array.filter(
    judged,
    ({ expected, predicted }) => expected === cell.expected && predicted === cell.predicted,
  ).length;

export const confusionOf = (judged: ReadonlyArray<Judged>): Confusion => ({
  tp: countOf(judged, { expected: true, predicted: true }),
  fp: countOf(judged, { expected: false, predicted: true }),
  fn: countOf(judged, { expected: true, predicted: false }),
  tn: countOf(judged, { expected: false, predicted: false }),
});

export const precisionOf = ({ tp, fp }: Confusion) => ratio(tp, tp + fp);

export const recallOf = ({ tp, fn }: Confusion) => ratio(tp, tp + fn);

export const confusionLine = (confusion: Confusion) =>
  `precision ${formatRatio(precisionOf(confusion))}, recall ${formatRatio(recallOf(confusion))} (tp ${confusion.tp}, fp ${confusion.fp}, fn ${confusion.fn}, tn ${confusion.tn})`;
