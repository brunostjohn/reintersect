import type {
  GateCheck,
  MatchingArtifactHeader,
  MatchingIdentity,
  RunMetrics,
} from "#evals/chatImport/memberMatching/types";
import { Array, Number, Option, pipe, Record } from "effect";
import {
  formatMetric,
  gateFailures,
  MATCHING_RECALL_TARGET,
} from "#evals/chatImport/memberMatching/gates";
import {
  JEV_USD_PER_INPUT_TOKEN,
  metricsAtFloor,
  ratio,
} from "#evals/chatImport/memberMatching/score";
import { renderColumns } from "#evals/slack/grouping/columns";

const MS_PER_SECOND = 1000;

const classifierText = (identity: MatchingIdentity) => {
  if (identity.offline) return Option.none<string>();

  const model =
    identity.classifier === "jev"
      ? `${identity.jevModel} with LLM fallback ${identity.llmModel}`
      : identity.llmModel;

  return Option.some(`${identity.classifier} ${model} reasoning ${identity.reasoningEffort}`);
};

export const describeIdentity = (identity: MatchingIdentity) =>
  Array.join(
    Array.getSomes([
      Option.some(identity.offline ? "offline shortlist" : "online"),
      classifierText(identity),
      Option.some(`floor ${identity.floor}`),
      Option.some(`corpus ${identity.corpusVersion}`),
      Option.some(`prompt ${identity.promptVersion}`),
      Option.some(`jev questions ${identity.jevQuestionsVersion}`),
      Option.some(`runs ${identity.runs} seed ${identity.seed}`),
      Option.some(`${identity.cases} cases`),
      Option.liftPredicate(`only ${Array.join(identity.categories, ",")}`, () =>
        Array.isNonEmptyReadonlyArray(identity.categories),
      ),
    ]),
    "  ",
  );

export const totalCostUsd = (row: RunMetrics) =>
  row.costUsd + row.jevInputTokens * JEV_USD_PER_INPUT_TOKEN;

const runRow = (row: RunMetrics, online: boolean) => [
  String(row.run),
  String(row.members),
  String(row.matchable),
  String(row.shortlisted),
  formatMetric(row.shortlistRecall),
  ...(online
    ? [
        formatMetric(row.high?.precision ?? null),
        formatMetric(row.high?.recall ?? null),
        String(row.high?.falsePositives ?? 0),
        formatMetric(row.medium?.precision ?? null),
        formatMetric(row.medium?.recall ?? null),
        String(row.medium?.falsePositives ?? 0),
        String(row.calls.llm),
        String(row.calls.jev),
        String(row.calls.jevFallbacks),
        String(row.calls.unanswered),
        String(row.calls.invalid),
        totalCostUsd(row).toFixed(4),
        String(row.jevInputTokens),
        (row.durationMs / MS_PER_SECOND).toFixed(1),
      ]
    : []),
];

const RUN_HEADER = ["run", "members", "matchable", "model calls", "shortlist recall"];

const ONLINE_HEADER = [
  "precision",
  "recall",
  "FP",
  "precision@medium",
  "recall@medium",
  "FP@medium",
  "llm",
  "jev",
  "jev fallbacks",
  "unanswered",
  "invalid",
  "cost $",
  "jev tokens",
  "seconds",
];

const categoryRows = (runs: ReadonlyArray<RunMetrics>, online: boolean) =>
  pipe(
    Array.flatMap(runs, (row) => row.categories),
    Array.groupBy((metrics) => metrics.category),
    Record.toEntries,
    Array.map(([category, metrics]) => {
      const sum = (read: (entry: (typeof metrics)[number]) => number) =>
        Number.sumAll(Array.map(metrics, read));
      const suggestions = sum((entry) => entry.high.suggestions);
      const correct = sum((entry) => entry.high.correct);
      const matchable = sum((entry) => entry.matchable);
      const hits = sum((entry) => (entry.shortlistRecall ?? 0) * entry.matchable);

      return [
        category,
        String(
          Option.getOrElse(
            Option.map(Array.head(metrics), (entry) => entry.members),
            () => 0,
          ),
        ),
        String(matchable / Math.max(1, runs.length)),
        formatMetric(ratio(hits, matchable)),
        ...(online
          ? [
              String(suggestions),
              String(correct),
              String(suggestions - correct),
              formatMetric(ratio(correct, suggestions)),
              formatMetric(ratio(correct, matchable)),
            ]
          : []),
      ];
    }),
  );

const recallTargetLine = (identity: MatchingIdentity, row: RunMetrics) => {
  const recall = metricsAtFloor(row, identity.floor)?.recall ?? null;
  const verdict = (recall ?? 0) >= MATCHING_RECALL_TARGET ? "ok" : "below";

  return `recall target ${MATCHING_RECALL_TARGET} at the ${identity.floor} floor: run ${row.run} ${formatMetric(recall)} ${verdict}`;
};

const gateLines = (gates: ReadonlyArray<GateCheck>) => {
  const failures = gateFailures(gates);

  return [
    Array.isEmptyReadonlyArray(failures)
      ? `gates PASS (${gates.length} checks)`
      : `gates FAIL (${failures.length} of ${gates.length} checks)`,
    ...Array.map(failures, (failure) => `FAIL ${failure}`),
  ];
};

interface RenderRunOptions {
  readonly artifact: MatchingArtifactHeader;
  readonly artifactPath: string;
}

export const renderMatchingRun = ({ artifact, artifactPath }: RenderRunOptions) => {
  const online = !artifact.identity.offline;
  const silentJev =
    online &&
    artifact.identity.classifier === "jev" &&
    Array.every(artifact.runs, (row) => row.calls.jev === 0);

  return Array.join(
    [
      describeIdentity(artifact.identity),
      ...(silentJev
        ? ["warning: Jev answered no member; every call went to the LLM (is TYPESAFE_API_KEY set?)"]
        : []),
      "",
      ...renderColumns([
        [...RUN_HEADER, ...(online ? ONLINE_HEADER : [])],
        ...Array.map(artifact.runs, (row) => runRow(row, online)),
      ]),
      "",
      `categories (summed over ${artifact.runs.length} runs, floor high)`,
      ...renderColumns([
        [
          "category",
          "members",
          "matchable",
          "shortlist recall",
          ...(online ? ["suggestions", "correct", "FP", "precision", "recall"] : []),
        ],
        ...categoryRows(artifact.runs, online),
      ]),
      ...Array.flatMap(artifact.runs, (row) =>
        Array.map(row.shortlistMisses, (miss) => `shortlist miss run ${row.run}: ${miss}`),
      ),
      ...Array.flatMap(artifact.runs, (row) =>
        Array.map(
          row.falsePositives,
          (fp) =>
            `false positive run ${fp.run} ${fp.floor}: ${fp.caseId} ${fp.memberName} got ${fp.picked}, gold ${fp.gold ?? "nobody"}`,
        ),
      ),
      ...(online
        ? Array.map(artifact.runs, (row) => recallTargetLine(artifact.identity, row))
        : []),
      ...gateLines(artifact.gates),
      `artifact ${artifactPath}`,
    ],
    "\n",
  );
};
