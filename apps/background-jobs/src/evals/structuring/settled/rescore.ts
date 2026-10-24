import type { SettledTrigger } from "@reintersect/chat-structuring/status";
import type { SettledExampleSource } from "#evals/structuring/settled/examples";
import { precisionRecall } from "@reintersect/chat-structuring/metrics";
import { Array, pipe, Record } from "effect";
import { renderColumns } from "#evals/slack/grouping/columns";

export interface SettledGateRow {
  readonly example: {
    readonly id: string;
    readonly source: SettledExampleSource;
    readonly kind: string;
    readonly expected: boolean;
  };
  readonly verdict: { readonly agreed: boolean };
  readonly trace: { readonly gated: boolean; readonly trigger?: SettledTrigger | null };
}

type Predict = (row: SettledGateRow) => boolean;

const SYSTEMS: ReadonlyArray<readonly [string, Predict]> = [
  ["settled, any example", ({ verdict }) => verdict.agreed],
  ["settled, as production asks", ({ trace }) => trace.gated],
];

const TUNING_SOURCES: ReadonlyArray<SettledExampleSource> = ["decision", "corpus"];

const GROUPS: ReadonlyArray<readonly [string, (row: SettledGateRow) => boolean]> = [
  ["decision", ({ example }) => example.source === "decision"],
  ["corpus", ({ example }) => example.source === "corpus"],
  ["tuning (decision and corpus)", ({ example }) => Array.contains(TUNING_SOURCES, example.source)],
  ["heldout (report only)", ({ example }) => example.source === "heldout"],
  ["blind (report only)", ({ example }) => example.source === "blind"],
];

const TRIGGERS: ReadonlyArray<SettledTrigger> = ["candidate", "signal"];

const scoreWith = (rows: ReadonlyArray<SettledGateRow>, predict: Predict) => ({
  examples: rows.length,
  ...precisionRecall({
    truePositives: Array.filter(rows, (row) => row.example.expected && predict(row)).length,
    predicted: Array.filter(rows, predict).length,
    actual: Array.filter(rows, ({ example }) => example.expected).length,
  }),
});

export const summarizeSettledGate = (rows: ReadonlyArray<SettledGateRow>) => ({
  systems: Array.map(SYSTEMS, ([name, predict]) => ({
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
      right: Array.filter(group, (row) => row.trace.gated === row.example.expected).length,
    })),
  ),
  triggers: Array.map(TRIGGERS, (trigger) => {
    const asked = Array.filter(rows, ({ trace }) => trace.trigger === trigger);
    const called = Array.filter(asked, ({ trace }) => trace.gated);

    return {
      trigger,
      asked: asked.length,
      expected: Array.filter(asked, ({ example }) => example.expected).length,
      called: called.length,
      right: Array.filter(called, ({ example }) => example.expected).length,
    };
  }),
});

export type SettledGateSummary = ReturnType<typeof summarizeSettledGate>;

const cell = (value: number) => value.toFixed(3);

export const renderSettledGate = (summary: SettledGateSummary) =>
  Array.join(
    [
      ...renderColumns([
        ["asked on", "examples", "of which agreed", "settled called", "right"],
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
        ["kind", "examples", "settled as asked right"],
        ...Array.map(summary.kinds, ({ kind, examples, right }) => [
          kind,
          String(examples),
          String(right),
        ]),
      ]),
    ],
    "\n",
  );
