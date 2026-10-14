import type { SettledTrigger } from "@reintersect/chat-structuring/status";
import type { AgreedJevThresholds } from "#circleChat/agreed/types";
import type { JevRecord } from "#evals/structuring/frontier/jev";
import type { SettledExampleSource } from "#evals/structuring/settled/examples";
import { precisionRecall } from "@reintersect/chat-structuring/metrics";
import { Array, Option, Order, pipe, Record } from "effect";
import { acceptsAgreement } from "#circleChat/agreed/questions";
import { renderColumns } from "#evals/slack/grouping/columns";
import {
  formatJevThresholds,
  JEV_PRECISION_FLOOR,
  JEV_THRESHOLD_GRID,
  SWEEP_ROWS_SHOWN,
} from "#evals/structuring/settled/jevGrid";

export interface SettledJevRow {
  readonly example: {
    readonly id: string;
    readonly source: SettledExampleSource;
    readonly kind: string;
    readonly expected: boolean;
  };
  readonly verdict: { readonly agreed: boolean };
  readonly trace: { readonly gated: boolean; readonly trigger?: SettledTrigger | null };
  readonly jev: JevRecord | null;
}

type Predict = (row: SettledJevRow) => boolean;

const jevPasses = (row: SettledJevRow, thresholds: AgreedJevThresholds) =>
  Option.exists(Option.fromNullable(row.jev?.answers), (answers) =>
    acceptsAgreement(answers, thresholds),
  );

const settledAndJev =
  (thresholds: AgreedJevThresholds): Predict =>
  (row) =>
    row.trace.gated && jevPasses(row, thresholds);

const systemsAt = (thresholds: AgreedJevThresholds): ReadonlyArray<readonly [string, Predict]> => [
  ["settled, any example", ({ verdict }) => verdict.agreed],
  ["settled, as production asks", ({ trace }) => trace.gated],
  ["Jev alone", (row) => jevPasses(row, thresholds)],
  ["settled and Jev", settledAndJev(thresholds)],
];

const TUNING_SOURCES: ReadonlyArray<SettledExampleSource> = ["decision", "corpus"];

const GROUPS: ReadonlyArray<readonly [string, (row: SettledJevRow) => boolean]> = [
  ["decision", ({ example }) => example.source === "decision"],
  ["corpus", ({ example }) => example.source === "corpus"],
  ["tuning (decision and corpus)", ({ example }) => Array.contains(TUNING_SOURCES, example.source)],
  ["heldout (report only)", ({ example }) => example.source === "heldout"],
  ["blind (report only)", ({ example }) => example.source === "blind"],
];

const TRIGGERS: ReadonlyArray<SettledTrigger> = ["candidate", "signal"];

const scoreWith = (rows: ReadonlyArray<SettledJevRow>, predict: Predict) => ({
  examples: rows.length,
  ...precisionRecall({
    truePositives: Array.filter(rows, (row) => row.example.expected && predict(row)).length,
    predicted: Array.filter(rows, predict).length,
    actual: Array.filter(rows, ({ example }) => example.expected).length,
  }),
});

type SettledJevScore = ReturnType<typeof scoreWith>;

const tuningRows = (rows: ReadonlyArray<SettledJevRow>) =>
  Array.filter(rows, ({ example }) => Array.contains(TUNING_SOURCES, example.source));

const heldoutRows = (rows: ReadonlyArray<SettledJevRow>) =>
  Array.filter(rows, ({ example }) => example.source === "heldout");

interface SweepRow {
  readonly thresholds: AgreedJevThresholds;
  readonly tuning: SettledJevScore;
  readonly heldout: SettledJevScore;
}

const byRecall = Order.reverse(
  Order.combine(
    Order.mapInput(Order.number, ({ tuning }: SweepRow) => tuning.recall),
    Order.combine(
      Order.mapInput(Order.number, ({ tuning }: SweepRow) => tuning.precision),
      Order.mapInput(Order.number, ({ tuning }: SweepRow) => tuning.f1),
    ),
  ),
);

const byPrecision = Order.reverse(
  Order.mapInput(Order.number, ({ tuning }: SweepRow) => tuning.precision),
);

export const summarizeSettledJev = (
  rows: ReadonlyArray<SettledJevRow>,
  thresholds: AgreedJevThresholds,
) => {
  const sweep = Array.map(JEV_THRESHOLD_GRID, (candidate) => ({
    thresholds: candidate,
    tuning: scoreWith(tuningRows(rows), settledAndJev(candidate)),
    heldout: scoreWith(heldoutRows(rows), settledAndJev(candidate)),
  }));
  const passing = Array.sort(
    Array.filter(sweep, ({ tuning }) => tuning.precision >= JEV_PRECISION_FLOOR),
    byRecall,
  );

  return {
    thresholds,
    systems: Array.map(systemsAt(thresholds), ([name, predict]) => ({
      name,
      groups: Array.map(GROUPS, ([group, keep]) => ({
        group,
        ...scoreWith(Array.filter(rows, keep), predict),
      })),
    })),
    kinds: pipe(
      Array.groupBy(rows, ({ example }) => example.kind),
      Record.toEntries,
      Array.map(([kind, group]) => ({
        kind,
        examples: group.length,
        settled: Array.filter(group, (row) => row.trace.gated === row.example.expected).length,
        withJev: Array.filter(
          group,
          (row) => settledAndJev(thresholds)(row) === row.example.expected,
        ).length,
      })),
    ),
    triggers: Array.map(TRIGGERS, (trigger) => {
      const asked = Array.filter(rows, ({ trace }) => trace.trigger === trigger);
      const called = Array.filter(asked, settledAndJev(thresholds));

      return {
        trigger,
        asked: asked.length,
        expected: Array.filter(asked, ({ example }) => example.expected).length,
        called: called.length,
        right: Array.filter(called, ({ example }) => example.expected).length,
      };
    }),
    passing,
    closest: Array.take(Array.sort(sweep, byPrecision), SWEEP_ROWS_SHOWN),
    asked: Array.filter(rows, ({ jev }) => jev !== null).length,
    failed: Array.filter(rows, ({ jev }) => jev !== null && jev.answers === null).length,
  };
};

export type SettledJevSummary = ReturnType<typeof summarizeSettledJev>;

const cell = (value: number) => value.toFixed(3);

const sweepTable = (rows: ReadonlyArray<SweepRow>) =>
  renderColumns([
    ["thresholds", "P", "R", "F1", "heldout P", "heldout R"],
    ...Array.map(Array.take(rows, SWEEP_ROWS_SHOWN), ({ thresholds, tuning, heldout }) => [
      formatJevThresholds(thresholds),
      cell(tuning.precision),
      cell(tuning.recall),
      cell(tuning.f1),
      cell(heldout.precision),
      cell(heldout.recall),
    ]),
  ]);

export const renderSettledJev = (summary: SettledJevSummary) =>
  Array.join(
    [
      `settled and Jev at ${formatJevThresholds(summary.thresholds)}: Jev asked on ${summary.asked} examples production would ask about, ${summary.failed} failed closed`,
      ...renderColumns([
        ["asked on", "examples", "of which agreed", "settled and Jev called", "right"],
        ...Array.map(summary.triggers, ({ trigger, asked, expected, called, right }) => [
          trigger,
          String(asked),
          String(expected),
          String(called),
          String(right),
        ]),
      ]),
      ...renderColumns([
        ["system", "source", "examples", "P", "R", "F1"],
        ...Array.flatMap(summary.systems, ({ name, groups }) =>
          Array.map(groups, ({ group, examples, precision, recall, f1 }) => [
            name,
            group,
            String(examples),
            cell(precision),
            cell(recall),
            cell(f1),
          ]),
        ),
      ]),
      ...renderColumns([
        ["kind", "examples", "settled as asked right", "settled and Jev right"],
        ...Array.map(summary.kinds, ({ kind, examples, settled, withJev }) => [
          kind,
          String(examples),
          String(settled),
          String(withJev),
        ]),
      ]),
      `threshold sweep for settled and Jev, pooled over Decision fixtures and corpus moments (heldout is reported, never tuned on), precision at least ${JEV_PRECISION_FLOOR}, best recall first:`,
      ...Array.match(summary.passing, {
        onEmpty: () => [
          `no row reaches precision ${JEV_PRECISION_FLOOR}; the most precise rows:`,
          ...sweepTable(summary.closest),
        ],
        onNonEmpty: sweepTable,
      }),
    ],
    "\n",
  );
