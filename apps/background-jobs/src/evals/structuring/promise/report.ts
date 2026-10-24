import type { PromiseRunIdentity } from "#evals/structuring/promise/artifact";
import type { PromiseChangeResult } from "#evals/structuring/promise/changes";
import type { PromiseDetection } from "#evals/structuring/promise/score";
import type { PromiseReport } from "#evals/structuring/promise/summary";
import { ratio } from "@reintersect/chat-structuring/metrics";
import { Array, Option, Record } from "effect";
import { renderColumns } from "#evals/slack/grouping/columns";
import { PROMISE_SYNTHETIC_NOTICE } from "#evals/structuring/promise/gate";
import { PROMISE_CATEGORIES, PROMISE_KINDS } from "#evals/structuring/promise/types";

const MISSES_SHOWN = 30;

const SOURCES = ["dm", "circleChat", "call"] as const;

const GROUP_HEADER = [
  "examples",
  "promises",
  "shown",
  "detected",
  "right",
  "FP",
  "missed",
  "P",
  "R",
];

const CHANGE_ERROR_TEXT: Readonly<Record<PromiseChangeResult, string>> = {
  right: "right",
  quiet: "left alone",
  missed: "missed change",
  wrong: "wrong change",
  falseChange: "false change",
  falseClosure: "FALSE CLOSURE",
};

const cell = (value: number) => value.toFixed(3);

const share = (numerator: number, denominator: number) =>
  denominator === 0
    ? "-"
    : `${cell(ratio(numerator, denominator))} (${numerator} of ${denominator})`;

const tally = ({ right, expected }: { readonly right: number; readonly expected: number }) =>
  `${right} of ${expected}`;

const milliseconds = (value: number | null) => (value === null ? "-" : `${Math.round(value)} ms`);

const integrityLines = ({ integrity, productionMinConfidence }: PromiseReport) => [
  `integrity: ${integrity.examples} examples (${integrity.storedExamples} with a stored promise), ${integrity.called} sent to the model, ${integrity.noTargets} with no line the prefilter sends (no call, as in production), ${integrity.failed} failed, ${integrity.missing} missing from the artifact, ${integrity.unanswered} left with no usable answer after the repair pass${integrity.added > 0 ? `; ${integrity.added} examples are newer than the run and make no model call, so they are scored as production would leave them` : ""}${integrity.targetsMoved > 0 ? `; ${integrity.targetsMoved} examples would send the model different lines today than the run did` : ""}`,
  `integrity: ${integrity.called - integrity.parityMismatches} of ${integrity.called} model answers reproduce production's own output at its cut-off ${productionMinConfidence.toFixed(2)}, where production ignored ${integrity.ignoredChanges} changes as too doubtful${integrity.stale > 0 ? `; ${integrity.stale} artifact rows have no labelled example any more` : ""}`,
  `usage: ${integrity.calls} model calls (${integrity.repairs} repairs, ${integrity.unpriced} unpriced) to ${Array.join(integrity.models, ", ") || "no model"}, $${integrity.costUsd.toFixed(4)}, latency p50 ${milliseconds(integrity.latency.p50Ms)} and p95 ${milliseconds(integrity.latency.p95Ms)}, about ${integrity.inputTokens} input tokens (prompt characters / 4; the production model seam returns cost but no token counts)`,
];

const headlineLines = ({ score, minConfidence }: PromiseReport) => {
  const { detection, owner, counterparts, due, inventedDue, push, text } = score;

  return [
    `detection at confidence cut-off ${minConfidence.toFixed(2)}, counting the promises that stand once every change is applied: precision ${share(detection.truePositives, detection.predicted)}, recall ${share(detection.truePositives, detection.gold)}, F1 ${cell(detection.f1)}; ${detection.falsePositives} false positives, ${detection.falseNegatives} missed`,
    `recall split: the prefilter showed the model ${share(detection.shown, detection.gold)} of the labelled promises, and the model found ${share(detection.truePositives, detection.shown)} of those`,
    `owner accuracy ${share(owner.right, owner.flagged)}; the contract forces the owner to be the author, so anything under 1 is a contract break`,
    `counterpart accuracy ${share(counterparts.right, counterparts.judged)} among found promises`,
    `due date among found promises that state a day: exact ${share(due.exact, due.stated)}, within one day ${share(due.withinOneDay, due.stated)}, ${due.missed} given no due time`,
    `invented due times among found promises that state no day: ${share(inventedDue.invented, inventedDue.unstated)}, ${inventedDue.tolerated} same-day guesses tolerated`,
    `rows that carry a due time, so could push: ${push.rows}, of which a real promise with the date right to within a day: ${share(push.right, push.rows)}`,
    `text that names what the line leaves to context, among found promises labelled with names: ${share(text.named, text.judged)}`,
  ];
};

const changeLines = ({ score: { changes } }: PromiseReport) => [
  `changes to an earlier promise: ${tally(changes.all)} labelled changes end as labelled (on a stored promise ${tally(changes.stored)}, inside one window ${tally(changes.window)}); re-dates ${tally(changes.redates)}, rewords ${tally(changes.rewords)}, closures ${tally(changes.closures)}, done ${tally(changes.dones)}; ${changes.missed} missed, ${changes.wrong} changed the wrong way, ${changes.falseChanges} changes to a promise the labels leave alone`,
  `closures by route: its owner took it back ${tally(changes.closuresByOwner)}, the person it was made to released it ${tally(changes.closuresByRelease)}`,
  `false closures: ${changes.falseClosures} (a real promise closed or dropped; ${changes.falseClosuresByOwner} through an owner's line, ${changes.falseClosuresByRelease} through a release)`,
];

const groupRow = (label: string, group: PromiseDetection) => [
  label,
  String(group.examples),
  String(group.gold),
  String(group.shown),
  String(group.predicted),
  String(group.truePositives),
  String(group.falsePositives),
  String(group.falseNegatives),
  group.predicted === 0 ? "-" : cell(group.precision),
  group.gold === 0 ? "-" : cell(group.recall),
];

interface GroupTableOptions {
  readonly title: string;
  readonly keys: ReadonlyArray<string>;
  readonly groups: Readonly<Record<string, PromiseDetection>>;
}

const groupTable = ({ title, keys, groups }: GroupTableOptions) =>
  renderColumns([
    [title, ...GROUP_HEADER],
    ...Array.filterMap(keys, (key) =>
      Option.map(Record.get(groups, key), (group) => groupRow(key, group)),
    ),
  ]);

const sweepMark = (report: PromiseReport, minConfidence: number) =>
  Array.join(
    [
      ...(minConfidence === report.minConfidence ? ["scored above"] : []),
      ...(minConfidence === report.productionMinConfidence ? ["production"] : []),
    ],
    ", ",
  );

const sweepTable = (report: PromiseReport) =>
  renderColumns([
    [
      "cut-off",
      "detected",
      "right",
      "P",
      "R",
      "F1",
      "invented due",
      "changes right",
      "false closures",
      "",
    ],
    ...Array.map(report.sweep, (row) => [
      row.minConfidence.toFixed(2),
      String(row.predicted),
      String(row.truePositives),
      row.predicted === 0 ? "-" : cell(row.precision),
      cell(row.recall),
      cell(row.f1),
      share(row.invented, row.unstated),
      `${row.changesRight} of ${row.changesExpected}`,
      String(row.falseClosures),
      sweepMark(report, row.minConfidence),
    ]),
  ]);

const errorLines = ({ score }: PromiseReport) => {
  const lines = [
    ...Array.map(
      score.changeErrors,
      ({ exampleId, category, source, result, expected, where }) =>
        `  ${CHANGE_ERROR_TEXT[result]} ${exampleId} (${category}, ${source}) on ${where}: the labels say ${expected}`,
    ),
    ...Array.map(
      score.falsePositives,
      ({ exampleId, category, source, messageId, confidence, dueDate, text }) =>
        `  false positive ${exampleId} (${category}, ${source}) on ${messageId} at ${confidence.toFixed(2)}${dueDate === null ? "" : `, due ${dueDate}`}: ${text}`,
    ),
    ...Array.map(
      score.falseNegatives,
      ({ exampleId, category, source, messageId, shown, text }) =>
        `  missed ${exampleId} (${category}, ${source}) on ${messageId}, ${shown ? "shown to the model" : "never shown to the model"}: ${text}`,
    ),
  ];

  return [
    `errors (${lines.length}, first ${Math.min(MISSES_SHOWN, lines.length)}):`,
    ...Array.take(lines, MISSES_SHOWN),
  ];
};

export const renderPromiseReport = (report: PromiseReport) => [
  PROMISE_SYNTHETIC_NOTICE,
  ...integrityLines(report),
  ...headlineLines(report),
  ...changeLines(report),
  ...groupTable({ title: "category", keys: PROMISE_CATEGORIES, groups: report.score.byCategory }),
  ...groupTable({ title: "source", keys: SOURCES, groups: report.score.bySource }),
  ...groupTable({ title: "kind", keys: PROMISE_KINDS, groups: report.score.byKind }),
  "confidence sweep over every candidate the model returned:",
  ...sweepTable(report),
  ...errorLines(report),
];

export const promiseIdentityLine = ({
  set,
  examplesVersion,
  promptVersion,
  route,
  door,
}: PromiseRunIdentity) =>
  `${set} set ${examplesVersion}, prompt ${promptVersion}, ${route.model} at ${route.reasoning} reasoning, ${door} door`;
