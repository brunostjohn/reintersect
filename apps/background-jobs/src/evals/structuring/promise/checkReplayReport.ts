import type { CheckScore } from "#evals/structuring/promise/checkReplayScore";
import { Array, Option, Record } from "effect";
import { renderColumns } from "#evals/slack/grouping/columns";
import { CHECK_VERDICTS } from "#evals/structuring/promise/checkReplayScore";

const cell = (value: number) => value.toFixed(3);

const share = (numerator: number, denominator: number) =>
  denominator === 0 ? "-" : `${numerator} of ${denominator}`;

const VERDICT_HEADER = ["verdict", "labelled", "predicted", "right", "P", "R"];

const verdictRows = (score: CheckScore) =>
  Array.filterMap(CHECK_VERDICTS, (verdict) =>
    Option.map(Record.get(score.perVerdict, verdict), (counts) => [
      `  ${verdict}`,
      String(counts.labelled),
      String(counts.predicted),
      String(counts.right),
      counts.predicted === 0 ? "-" : cell(counts.precision),
      counts.labelled === 0 ? "-" : cell(counts.recall),
    ]),
  );

const confusionRows = (score: CheckScore) =>
  Array.filterMap(CHECK_VERDICTS, (labelled) =>
    Option.map(Record.get(score.confusion, labelled), (row) => [
      `  ${labelled}`,
      ...Array.map(CHECK_VERDICTS, (predicted) =>
        String(Option.getOrElse(Record.get(row, predicted), () => 0)),
      ),
    ]),
  );

const notPromiseLine = (score: CheckScore) =>
  Option.match(Record.get(score.perVerdict, "not_a_promise"), {
    onNone: () => "not_a_promise: -",
    onSome: (counts) =>
      `not_a_promise: precision ${share(counts.right, counts.predicted)}, recall ${share(counts.right, counts.labelled)}`,
  });

export const renderCheckScore = (title: string, score: CheckScore) => [
  `${title}: ${score.rows} reads, ${share(score.right, score.rows)} with the labelled verdict`,
  ...renderColumns([VERDICT_HEADER, ...verdictRows(score)]),
  "  confusion, labelled down and predicted across:",
  ...renderColumns([["  labelled", ...CHECK_VERDICTS], ...confusionRows(score)]),
  `  closures (labelled moved, closed or done): ${score.closures.labelled}; changed by the read ${score.closures.changed}, with the labelled verdict ${score.closures.asLabelled}, citing the labelled line ${score.closures.citingLabelledLine}`,
  `  false closures (labelled stands, read closed, done or dropped): ${score.falseClosures}; labelled stands but moved: ${score.falseMoves}`,
  `  ${notPromiseLine(score)}`,
];
