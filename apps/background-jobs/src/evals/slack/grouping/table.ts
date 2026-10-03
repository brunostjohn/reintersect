import type {
  GroupingArtifactHeader,
  GroupingJudgeSummary,
  GroupingRunIdentity,
  GroupingSummaryRow,
  GroupingSweepBudget,
  StagePercentiles,
} from "#evals/slack/grouping/types";
import { Array, Option } from "effect";
import { renderColumns } from "#evals/slack/grouping/columns";
import { renderGateLines } from "#evals/slack/grouping/gates";

const fixed = (digits: number) => (value: number) => value.toFixed(digits);

const pair = (left: number, right: number) => `${fixed(2)(left)}/${fixed(2)(right)}`;

const milliseconds = (value: number | null) => (value === null ? "n/a" : String(Math.round(value)));

const stage = ({ p50, p95 }: StagePercentiles) => `${milliseconds(p50)}/${milliseconds(p95)}`;

interface JudgeCellOptions {
  readonly row: GroupingSummaryRow;
  readonly read: (judge: GroupingJudgeSummary) => number | null;
  readonly digits: number;
}

const judgeCell = ({ row, read, digits }: JudgeCellOptions) =>
  Option.getOrElse(
    Option.map(Option.flatMapNullable(Option.fromNullable(row.judge), read), fixed(digits)),
    () => "n/a",
  );

const RUN_HEADER = [
  "size",
  "pass",
  "n",
  "fail",
  "F1",
  "ARI",
  "place",
  "inact P/R",
  "bot P/R",
  "flag",
  "flag P",
  "wrong unflg",
  "fold P/R",
  "fold tgt",
  "circles/gold",
  "sweep d",
  "map p50/p95",
  "naming p50/p95",
  "escal p50/p95",
  "assemble p50/p95",
  "cost $",
  "judge 1-5",
  "generic",
  "judge $",
];

const runRow = (row: GroupingSummaryRow) => [
  String(row.size),
  row.pass,
  String(row.workspaces),
  String(row.structuralFailures),
  fixed(3)(row.pairwiseF1),
  fixed(3)(row.ari),
  fixed(3)(row.placementCoverage),
  pair(row.inactivePrecision, row.inactiveRecall),
  pair(row.botFeedPrecision, row.botFeedRecall),
  fixed(2)(row.flagRate),
  fixed(2)(row.flagPrecision),
  fixed(3)(row.wrongUnflaggedRate),
  pair(row.foldPrecision, row.foldRecall),
  fixed(2)(row.foldTargetAccuracy),
  `${fixed(1)(row.groups)}/${fixed(1)(row.goldCircles)}`,
  row.sweepDays === null ? "n/a" : fixed(1)(row.sweepDays),
  stage(row.timingsMs.map),
  stage(row.timingsMs.naming),
  stage(row.timingsMs.escalation),
  stage(row.timingsMs.assemble),
  `${fixed(4)(row.costUsd)}${row.costUnknown > 0 ? "+?" : ""}`,
  judgeCell({ row, read: (judge) => judge.mean, digits: 2 }),
  judgeCell({ row, read: (judge) => judge.genericRate, digits: 2 }),
  judgeCell({ row, read: (judge) => judge.costUsd, digits: 4 }),
];

interface RoutingOptions {
  readonly model: string;
  readonly providerOrder: ReadonlyArray<string> | null;
  readonly allowFallbacks: boolean;
  readonly reasoningEffort: string | null;
}

const routing = ({ model, providerOrder, allowFallbacks, reasoningEffort }: RoutingOptions) =>
  Array.join(
    [
      model,
      ...Option.toArray(
        Option.map(
          Option.fromNullable(providerOrder),
          (order) => `via ${Array.join(order, ",")} ${allowFallbacks ? "then any" : "pinned"}`,
        ),
      ),
      ...Option.toArray(
        Option.map(Option.fromNullable(reasoningEffort), (effort) => `reasoning ${effort}`),
      ),
    ],
    " ",
  );

const escalationRouting = (identity: GroupingRunIdentity) =>
  Option.match(Option.fromNullable(identity.escalationModel), {
    onNone: () => identity.classifier,
    onSome: (model) => {
      const llm = `llm/${routing({
        model,
        providerOrder: identity.escalationProviderOrder,
        allowFallbacks: identity.allowProviderFallbacks,
        reasoningEffort: identity.escalationReasoningEffort,
      })}`;

      return Option.match(Option.fromNullable(identity.jevModel), {
        onNone: () => llm,
        onSome: (jevModel) => `jev/${jevModel} with ${llm} fallback`,
      });
    },
  });

const judgeIdentity = (identity: GroupingRunIdentity) =>
  Option.match(Option.fromNullable(identity.judge), {
    onNone: () => "none",
    onSome: ({ model, reasoningEffort, promptVersion }) =>
      `${routing({ model, providerOrder: null, allowFallbacks: true, reasoningEffort })} ${promptVersion}`,
  });

const STUBBABLE_STAGES = ["naming", "escalation"] as const;

const stubbedStages = (identity: GroupingRunIdentity) =>
  Array.match(
    Array.filter(STUBBABLE_STAGES, (name) => identity.stubs[name]),
    {
      onEmpty: () => [],
      onNonEmpty: (stages) => [`stubbed ${Array.join(stages, ",")}`],
    },
  );

const budgetText = ({ sweepPages, probeBudget }: GroupingSweepBudget) =>
  `${sweepPages} pages, ${probeBudget} probes`;

const sweepBudget = ({ sweepBudgets }: GroupingRunIdentity) =>
  Array.match(sweepBudgets ?? [], {
    onEmpty: () => [],
    onNonEmpty: (budgets) =>
      Array.dedupe(Array.map(budgets, budgetText)).length === 1
        ? [`sweep ${budgetText(Array.headNonEmpty(budgets))}`]
        : [
            `sweep ${Array.join(
              Array.map(budgets, (budget) => `${budget.size}: ${budgetText(budget)}`),
              "; ",
            )}`,
          ],
  });

export const describeIdentity = (identity: GroupingRunIdentity) =>
  Array.join(
    [
      identity.offline ? "offline" : "online",
      ...stubbedStages(identity),
      `naming ${routing({
        model: identity.namingModel,
        providerOrder: identity.namingProviderOrder,
        allowFallbacks: identity.allowProviderFallbacks,
        reasoningEffort: identity.namingReasoningEffort,
      })}`,
      `escalation ${escalationRouting(identity)}`,
      `embedding ${identity.embeddingModel ?? "none"}`,
      `judge ${judgeIdentity(identity)}`,
      `reveal ${identity.reveal}`,
      ...sweepBudget(identity),
      `probe ${identity.probe ? "yes" : "no"}`,
      `seeds ${Array.join(Array.map(identity.seeds, String), ",")}`,
      `prompt ${identity.promptVersion}`,
      `corpus ${identity.corpusVersion}`,
    ],
    "  ",
  );

interface RenderRunTableOptions {
  readonly artifact: GroupingArtifactHeader;
  readonly artifactPath: string;
}

export const renderGroupingRunTable = ({ artifact, artifactPath }: RenderRunTableOptions) =>
  Array.join(
    [
      `slack grouping  ${describeIdentity(artifact.identity)}`,
      "",
      ...renderColumns([RUN_HEADER, ...Array.map(artifact.summary, runRow)]),
      "",
      "fail = failed runs plus runs that lost a channel or broke General; F1 = mean pairwise F1 of circle channels",
      "place = channels that must be placed that landed in a circle or fold; inact P = skipped inactive with no message in the window",
      "flag = flagged share of placed channels",
      "flag P = flagged channels in the wrong circle; wrong unflg = placed channels in the wrong circle with no flag",
      "",
      ...renderGateLines(artifact.gates),
      "",
      `artifact ${artifactPath}`,
    ],
    "\n",
  );
