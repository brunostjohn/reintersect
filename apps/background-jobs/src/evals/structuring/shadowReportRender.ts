import type { ShadowReport } from "#evals/structuring/shadowReportScore";
import { Array, Option, Record } from "effect";
import { renderColumns } from "#evals/slack/grouping/columns";

const HEADER = [
  "pipeline",
  "rows",
  "msgs",
  "escalated",
  "unavailable",
  "USD/1k",
  "call p50",
  "call p95",
  "first p50",
  "first p95",
  "final p50",
  "final p95",
  "vs person",
];

export const SHADOW_REPORT_GATES =
  "reference gates (plan): cascade within 3 EM-F1 points of the frontier; at most 1 USD per 1,000 messages; tiers 0 and 1 p95 <= 2 s; escalation <= 0.40";

const ratioCell = (value: number) => value.toFixed(3);

const msCell = (value: number | null) =>
  Option.getOrElse(
    Option.map(Option.fromNullable(value), (ms) => String(Math.round(ms))),
    () => "-",
  );

type PipelineScore = ShadowReport["pipelines"][string];

type PipelineLatency = ShadowReport["labelLatency"][string];

const pipelineRow = (report: ShadowReport, [pipeline, score]: readonly [string, PipelineScore]) => {
  const latency = Record.get(report.labelLatency, pipeline);
  const latencyCell = (pick: (value: PipelineLatency) => number | null) =>
    msCell(Option.getOrNull(Option.flatMapNullable(latency, pick)));

  return [
    pipeline,
    String(score.rows),
    String(score.messages),
    ratioCell(score.escalationRate),
    ratioCell(score.unavailableRate),
    score.costPer1kMessages.toFixed(4),
    msCell(score.callLatency.p50Ms),
    msCell(score.callLatency.p95Ms),
    latencyCell(({ first }) => first.p50Ms),
    latencyCell(({ first }) => first.p95Ms),
    latencyCell(({ final }) => final.p50Ms),
    latencyCell(({ final }) => final.p95Ms),
    Option.match(Record.get(report.corrections.accuracy, pipeline), {
      onNone: () => "-",
      onSome: ({ accuracy, scored }) => `${ratioCell(accuracy)} (${scored})`,
    }),
  ];
};

const byPassCell = (report: ShadowReport) =>
  Array.join(
    Array.map(
      Record.toEntries(report.agreement.byPass),
      ([pass, { agreement, pairs }]) => `${pass} ${ratioCell(agreement)} (${pairs})`,
    ),
    ", ",
  );

const kindsCell = (report: ShadowReport) =>
  Array.join(
    Array.map(Record.toEntries(report.corrections.byKind), ([kind, count]) => `${kind} ${count}`),
    ", ",
  );

export const renderShadowReport = (title: string, report: ShadowReport) => {
  const { cascadeAgainstFrontier: versus, corrections } = report;

  return Array.join(
    [
      `${title}: ${report.rows} log rows, ${report.messages} messages, ${report.circles} circles`,
      ...renderColumns([
        HEADER,
        ...Array.map(Record.toEntries(report.pipelines), (entry) => pipelineRow(report, entry)),
      ]),
      `agreement (primary vs shadow): ${ratioCell(report.agreement.agreement)} over ${report.agreement.pairs} pairs [${byPassCell(report)}]`,
      `cascade vs frontier: EM-F1 ${versus.emF1.f1.toFixed(1)} (P ${versus.emF1.precision.toFixed(1)}, R ${versus.emF1.recall.toFixed(1)}), with singletons ${versus.emF1WithSingletons.f1.toFixed(1)}; same label ${ratioCell(versus.accuracy)} over ${versus.messages} messages`,
      `corrections: ${corrections.personRows} person rows on ${corrections.correctedMessages} messages (rate ${ratioCell(corrections.correctionRate)})${corrections.personRows === 0 ? "" : `; ${kindsCell(report)}`}`,
      SHADOW_REPORT_GATES,
    ],
    "\n",
  );
};
