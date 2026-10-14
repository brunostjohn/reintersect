import type { SettledOutput, StatusOutput } from "@reintersect/chat-structuring/contract";
import type { AgreedJevThresholds } from "#circleChat/agreed/types";
import type { JevRecord } from "#evals/structuring/frontier/jev";
import type { CaseOutputs } from "#evals/structuring/frontier/statusRows";
import type { JevThresholdOverrides } from "#evals/structuring/settled/jevGrid";
import type { StatusRow } from "#evals/structuring/status/score";
import { StatusOutputSchema } from "@reintersect/chat-structuring/contract";
import { CORPUS_VERSION } from "@reintersect/chat-structuring/corpus";
import { precisionRecall } from "@reintersect/chat-structuring/metrics";
import { Array, Console, Effect, Option, Order, Record, Schema } from "effect";
import { acceptsAgreement } from "#circleChat/agreed/questions";
import { SettledAnswerSchema } from "#circleChat/prompts/cards";
import { readJsonFixture } from "#evals/corpus";
import { renderColumns } from "#evals/slack/grouping/columns";
import { JevRecordSchema } from "#evals/structuring/frontier/jev";
import { statusCases } from "#evals/structuring/frontier/statusCases";
import { predictedRows } from "#evals/structuring/frontier/statusRows";
import {
  formatJevThresholds,
  JEV_PRECISION_FLOOR,
  JEV_THRESHOLD_GRID,
  resolveJevThresholds,
  SWEEP_ROWS_SHOWN,
} from "#evals/structuring/settled/jevGrid";
import { JevIdentitySchema, questionsWarning } from "#evals/structuring/settled/rescoreRun";
import { scoreStatus } from "#evals/structuring/status/score";

export interface SnapshotRecord {
  readonly scriptId: string;
  readonly conversation: string;
  readonly atMs: number;
  readonly status: StatusOutput | null;
  readonly settled: SettledOutput | null;
  readonly jev: ReadonlyArray<JevRecord>;
}

const SnapshotRecordSchema = Schema.Struct({
  scriptId: Schema.String,
  conversation: Schema.String,
  atMs: Schema.Number,
  status: Schema.NullOr(StatusOutputSchema),
  settled: Schema.NullOr(SettledAnswerSchema),
  jev: Schema.Array(JevRecordSchema),
});

const StatusJevArtifactSchema = Schema.Struct({
  mode: Schema.Literal("structuring-status-run"),
  identity: Schema.Struct({ corpus: Schema.String, jev: JevIdentitySchema }),
  snapshots: Schema.Array(SnapshotRecordSchema),
});

const snapshotKey = ({
  scriptId,
  conversation,
  atMs,
}: Pick<SnapshotRecord, "scriptId" | "conversation" | "atMs">) =>
  `${scriptId}/${conversation}@${atMs}`;

export const snapshotRecordOf = ({
  statusCase,
  status,
  settled,
  jev,
}: CaseOutputs): SnapshotRecord => ({
  scriptId: statusCase.expected.scriptId,
  conversation: statusCase.expected.conversation,
  atMs: statusCase.expected.atMs,
  status: Option.getOrNull(status),
  settled: Option.getOrNull(settled),
  jev,
});

const agreedScore = (rows: ReadonlyArray<StatusRow>) => {
  const predicted = Array.filter(rows, ({ predicted: read }) => read.phase === "agreed");

  return {
    accuracy: scoreStatus(rows).statusAccuracy,
    predicted: predicted.length,
    correct: Array.filter(predicted, ({ expected }) => expected.phase === "agreed").length,
    ...precisionRecall({
      truePositives: Array.filter(predicted, ({ expected }) => expected.phase === "agreed").length,
      predicted: predicted.length,
      actual: Array.filter(rows, ({ expected }) => expected.phase === "agreed").length,
    }),
  };
};

type AgreedScore = ReturnType<typeof agreedScore>;

interface StatusSweepRow extends AgreedScore {
  readonly thresholds: AgreedJevThresholds;
}

const byRecall = Order.reverse(
  Order.combine(
    Order.mapInput(Order.number, ({ recall }: StatusSweepRow) => recall),
    Order.combine(
      Order.mapInput(Order.number, ({ precision }: StatusSweepRow) => precision),
      Order.mapInput(Order.number, ({ accuracy }: StatusSweepRow) => accuracy),
    ),
  ),
);

const byPrecision = Order.reverse(
  Order.mapInput(Order.number, ({ precision }: StatusSweepRow) => precision),
);

export const summarizeStatusJev = (
  outputs: ReadonlyArray<CaseOutputs>,
  thresholds: AgreedJevThresholds,
) => {
  const records = Array.flatMap(outputs, ({ jev }) => jev);
  const keyed = Array.flatMap(outputs, ({ statusCase, jev }) =>
    Array.map(jev, (record) => ({
      key: `${snapshotKey(statusCase.expected)}#${record.proposalId}`,
      record,
    })),
  );
  const passingKeys = (candidate: AgreedJevThresholds) =>
    Array.join(
      Array.filterMap(keyed, ({ key, record }) =>
        Option.liftPredicate(
          key,
          () => record.answers !== null && acceptsAgreement(record.answers, candidate),
        ),
      ),
      ",",
    );
  const sweep = Array.flatMap(
    Record.values(Array.groupBy(JEV_THRESHOLD_GRID, passingKeys)),
    (sameOutcome) => {
      const score = agreedScore(
        predictedRows(outputs, Option.some(Array.headNonEmpty(sameOutcome))),
      );

      return Array.map(
        sameOutcome,
        (candidate): StatusSweepRow => ({ thresholds: candidate, ...score }),
      );
    },
  );

  return {
    thresholds,
    settledAlone: agreedScore(predictedRows(outputs, Option.none())),
    withJev: agreedScore(predictedRows(outputs, Option.some(thresholds))),
    passing: Array.sort(
      Array.filter(sweep, ({ precision }) => precision >= JEV_PRECISION_FLOOR),
      byRecall,
    ),
    closest: Array.take(Array.sort(sweep, byPrecision), SWEEP_ROWS_SHOWN),
    requests: records.length,
    failed: Array.filter(records, ({ answers }) => answers === null).length,
  };
};

export type StatusJevSummary = ReturnType<typeof summarizeStatusJev>;

const cell = (value: number) => value.toFixed(3);

const scoreLine = (name: string, score: AgreedScore) =>
  `${name}: status accuracy ${cell(score.accuracy)}, Agreed P ${cell(score.precision)} (${score.correct}/${score.predicted}) R ${cell(score.recall)} F1 ${cell(score.f1)}`;

const sweepTable = (rows: ReadonlyArray<StatusSweepRow>) =>
  renderColumns([
    ["thresholds", "accuracy", "Agreed P", "Agreed R", "Agreed F1", "Agreed right/called"],
    ...Array.map(Array.take(rows, SWEEP_ROWS_SHOWN), (row) => [
      formatJevThresholds(row.thresholds),
      cell(row.accuracy),
      cell(row.precision),
      cell(row.recall),
      cell(row.f1),
      `${row.correct}/${row.predicted}`,
    ]),
  ]);

export const renderStatusJev = (summary: StatusJevSummary) =>
  Array.join(
    [
      `stateful replay with Jev: ${summary.requests} Jev answers cached per snapshot and candidate, ${summary.failed} failed and fail closed`,
      scoreLine("settled alone", summary.settledAlone),
      scoreLine(`settled and Jev at ${formatJevThresholds(summary.thresholds)}`, summary.withJev),
      `threshold sweep, Agreed precision at least ${JEV_PRECISION_FLOOR}, best Agreed recall first. The replay is exact for these recorded answers; confirm a new threshold with a paid run before quoting the stateful number, since a different Agreed changes every later snapshot:`,
      ...Array.match(summary.passing, {
        onEmpty: () => [
          `no row reaches Agreed precision ${JEV_PRECISION_FLOOR}; the most precise rows:`,
          ...sweepTable(summary.closest),
        ],
        onNonEmpty: sweepTable,
      }),
    ],
    "\n",
  );

export interface RescoreStatusOptions {
  readonly path: string;
  readonly thresholds: JevThresholdOverrides;
}

export const rescoreStatusRun = Effect.fn("evals.structuring.status.rescore")(function* ({
  path,
  thresholds,
}: RescoreStatusOptions) {
  const artifact = yield* readJsonFixture(path, StatusJevArtifactSchema);

  const recorded = new Map(
    Array.map(artifact.snapshots, (snapshot) => [snapshotKey(snapshot), snapshot] as const),
  );
  const outputs = Array.map(statusCases(), (statusCase): CaseOutputs => {
    const snapshot = Option.fromNullable(recorded.get(snapshotKey(statusCase.expected)));

    return {
      statusCase,
      status: Option.flatMap(snapshot, ({ status }) => Option.fromNullable(status)),
      settled: Option.flatMap(snapshot, ({ settled }) => Option.fromNullable(settled)),
      jev: Option.match(snapshot, { onNone: () => [], onSome: ({ jev }) => jev }),
    };
  });
  const { corpus, jev: jevIdentity } = artifact.identity;

  yield* Console.log(
    Array.join(
      [
        `structuring status rescore ${path}: corpus ${corpus}, ${jevIdentity.model}, questions ${jevIdentity.questionsVersion}, ${recorded.size} recorded snapshots`,
        ...(corpus === CORPUS_VERSION
          ? []
          : [`warning: the run used corpus ${corpus}, the code now has ${CORPUS_VERSION}`]),
        ...questionsWarning(jevIdentity.questionsVersion),
        renderStatusJev(
          summarizeStatusJev(outputs, resolveJevThresholds(thresholds, jevIdentity.thresholds)),
        ),
      ],
      "\n",
    ),
  );
});
