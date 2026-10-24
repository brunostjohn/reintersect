import type { SettledOutput } from "@reintersect/chat-structuring/contract";
import type { SettledTrigger } from "@reintersect/chat-structuring/status";
import type { SettledExample } from "#evals/structuring/settled/examples";
import type { SettledGateRow } from "#evals/structuring/settled/rescore";
import { RULES_VERSION } from "@reintersect/chat-structuring/rules";
import { Array, Option } from "effect";
import { anchoredAgreement, settledCaseOf } from "#evals/structuring/settled/gate";

const MOVED_SHOWN = 25;

export interface RecordedSettledRow extends SettledGateRow {
  readonly trace: SettledGateRow["trace"] & {
    readonly answer?: SettledOutput;
  };
}

interface GateReading {
  readonly gated: boolean;
  readonly trigger: SettledTrigger | null;
}

export interface MovedGate {
  readonly id: string;
  readonly kind: string;
  readonly expected: boolean;
  readonly recorded: GateReading;
  readonly now: GateReading;
}

interface RegateRowOptions {
  readonly example: SettledExample;
  readonly answer: SettledOutput;
  readonly row: RecordedSettledRow;
}

const regateRow = ({ example, answer, row }: RegateRowOptions) => {
  const settledCase = settledCaseOf(example);

  return {
    ...row,
    trace: {
      ...row.trace,
      gated: Option.isSome(anchoredAgreement(settledCase, answer)),
      trigger: Option.getOrNull(Option.map(settledCase.ask, ({ trigger }) => trigger)),
    },
  } satisfies SettledGateRow;
};

const movedGate = (
  recorded: RecordedSettledRow,
  regated: SettledGateRow,
): Option.Option<MovedGate> => {
  const before = { gated: recorded.trace.gated, trigger: recorded.trace.trigger ?? null };
  const now = { gated: regated.trace.gated, trigger: regated.trace.trigger ?? null };

  return Option.liftPredicate(
    {
      id: recorded.example.id,
      kind: recorded.example.kind,
      expected: recorded.example.expected,
      recorded: before,
      now,
    },
    () => before.gated !== now.gated || before.trigger !== now.trigger,
  );
};

export const regateSettledRows = (
  rows: ReadonlyArray<RecordedSettledRow>,
  examples: ReadonlyArray<SettledExample>,
) => {
  const byId = new Map(Array.map(examples, (example) => [example.id, example] as const));
  const regated = Array.map(rows, (row) =>
    Option.match(
      Option.all({
        example: Option.fromNullable(byId.get(row.example.id)),
        answer: Option.fromNullable(row.trace.answer),
      }),
      {
        onNone: () => ({ recorded: row, row, recomputed: false }),
        onSome: ({ example, answer }) => ({
          recorded: row,
          row: regateRow({ example, answer, row }),
          recomputed: true,
        }),
      },
    ),
  );

  return {
    rows: Array.map(regated, ({ row }) => row),
    recomputed: Array.filter(regated, ({ recomputed }) => recomputed).length,
    moved: Array.filterMap(regated, ({ recorded, row }) => movedGate(recorded, row)),
  };
};

export type RegatedSettledRows = ReturnType<typeof regateSettledRows>;

const gateText = ({ gated, trigger }: GateReading) =>
  `${gated ? "gated" : "not gated"} (${trigger ?? "not asked"})`;

export const renderRegated = (regated: RegatedSettledRows, runRules: string) => [
  `production gate recomputed with rules ${RULES_VERSION} (the run had ${runRules}) on ${regated.recomputed} of ${regated.rows.length} rows from the recorded settled answers; the rest keep their recorded gate`,
  `gate or trigger moved on ${regated.moved.length} rows:`,
  ...Array.map(
    Array.take(regated.moved, MOVED_SHOWN),
    ({ id, kind, expected, recorded, now }) =>
      `  ${id} (${kind}, ${expected ? "agreed" : "not agreed"}): ${gateText(recorded)} -> ${gateText(now)}`,
  ),
];
