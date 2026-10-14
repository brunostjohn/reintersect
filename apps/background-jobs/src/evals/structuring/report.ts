import type { ScoreGroup } from "#evals/structuring/assign/mlScorer";
import type { AssignSummary } from "#evals/structuring/assign/score";
import { Array } from "effect";
import { renderColumns } from "#evals/slack/grouping/columns";

const clusteringCell = (value: number) => value.toFixed(1);

const ratioCell = (value: number) => value.toFixed(3);

const HEADER = [
  "stream",
  "msgs",
  "EM-F1",
  "EM-F1+1",
  "1-1",
  "VI",
  "Shen-F",
  "ST P",
  "ST R",
  "acc@arr",
  "acc@batch",
  "acc@recheck",
  "acc final",
  "unfiled",
  "escalated",
  "R@6",
  "resume acc",
  "new-topic P/R",
];

const row = (label: string, summary: AssignSummary) => [
  label,
  String(summary.messages),
  clusteringCell(summary.clustering.exactMatch.f1),
  clusteringCell(summary.clustering.exactMatchWithSingletons.f1),
  clusteringCell(summary.clustering.oneToOne),
  clusteringCell(summary.clustering.variationOfInformation),
  clusteringCell(summary.clustering.shenF),
  ratioCell(summary.smalltalk.precision),
  ratioCell(summary.smalltalk.recall),
  ratioCell(summary.accuracy.arrival),
  ratioCell(summary.accuracy.batch),
  ratioCell(summary.accuracy.recheck),
  ratioCell(summary.accuracy.final),
  ratioCell(summary.unfiledRate),
  ratioCell(summary.escalationRate),
  `${ratioCell(summary.retrievalRecallAt6)} (${summary.retrieval.hits}/${summary.retrieval.eligible})`,
  `${ratioCell(summary.resumptionAccuracy)} (${summary.resumption.messages})`,
  `${ratioCell(summary.newTopic.precision)}/${ratioCell(summary.newTopic.recall)}`,
];

export interface AssignReportOptions {
  readonly title: string;
  readonly pooled: AssignSummary;
  readonly perScript: ReadonlyArray<{ readonly scriptId: string; readonly summary: AssignSummary }>;
  readonly notes: ReadonlyArray<string>;
}

export const renderAssignReport = ({ title, pooled, perScript, notes }: AssignReportOptions) =>
  Array.join(
    [
      title,
      ...renderColumns([
        HEADER,
        ...Array.map(perScript, ({ scriptId, summary }) => row(scriptId, summary)),
        row("pooled", pooled),
      ]),
      ...notes,
    ],
    "\n",
  );

export const REFERENCE_GATES = [
  "reference gates (plan): frontier visible IRC EM-F1 >= 47.5; final accuracy >= 0.9; small-talk precision >= 0.9; 0 explicit/person violations",
  "reference gates (plan): cascade before partners within 3 EM-F1 points of the frontier, escalation <= 0.40; tune-scorer targets accepted precision >= 0.95",
];

const percent = (value: number | null | undefined) =>
  value === null || value === undefined ? "-" : (100 * value).toFixed(2);

const ML_HEADER = [
  "system",
  "streams",
  "msgs",
  "unasg",
  "ex P",
  "ex R",
  "ex F",
  "1-1",
  "VI",
  "ARI",
  "AMI",
  "Shen",
  "Loc3",
  "Acc",
  "st P",
  "st R",
  "res n",
  "res Acc",
  "R@6d",
  "dorm n",
];

const mlRow = (system: string, group: ScoreGroup) => [
  system,
  String(group.streams),
  String(group.messages),
  String(group.unassigned),
  percent(group.exact?.precision),
  percent(group.exact?.recall),
  percent(group.exact?.f1),
  percent(group.oneToOne),
  percent(group.vi),
  percent(group.ari),
  percent(group.ami),
  percent(group.shen),
  percent(group.local3),
  percent(group.accuracy),
  percent(group.smalltalk?.precision),
  percent(group.smalltalk?.recall),
  String(group.resumption?.messages ?? 0),
  percent(group.resumption?.accuracy),
  percent(group.retrieval?.recallAt6Dormant),
  String(group.retrieval?.dormantCases ?? 0),
];

export const renderMlTable = (
  rows: ReadonlyArray<{ readonly system: string; readonly group: ScoreGroup }>,
) => renderColumns([ML_HEADER, ...Array.map(rows, ({ system, group }) => mlRow(system, group))]);

export interface ParityOptions {
  readonly system: string;
  readonly ml: ScoreGroup;
  readonly local: AssignSummary;
}

export const renderParity = ({ system, ml, local }: ParityOptions) =>
  renderColumns([
    [`metric (${system})`, "ML scorer", "in-repo"],
    ["exact-match F1", percent(ml.exact?.f1), local.clustering.exactMatch.f1.toFixed(2)],
    ["one-to-one", percent(ml.oneToOne), local.clustering.oneToOne.toFixed(2)],
    ["1 - scaled VI", percent(ml.vi), local.clustering.variationOfInformation.toFixed(2)],
    ["Shen F1", percent(ml.shen), local.clustering.shenF.toFixed(2)],
    ["small-talk precision", percent(ml.smalltalk?.precision), percent(local.smalltalk.precision)],
    ["small-talk recall", percent(ml.smalltalk?.recall), percent(local.smalltalk.recall)],
    [
      "accuracy (ML: best overlap; in-repo: one-to-one)",
      percent(ml.accuracy),
      percent(local.accuracy.final),
    ],
    ["resumption accuracy", percent(ml.resumption?.accuracy), percent(local.resumptionAccuracy)],
    [
      "resumption messages",
      String(ml.resumption?.messages ?? 0),
      String(local.resumption.messages),
    ],
  ]);
