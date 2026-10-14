import type { SettledOutput } from "@reintersect/chat-structuring/contract";
import type { SettledTrigger } from "@reintersect/chat-structuring/status";
import type { SettledExample } from "#evals/structuring/settled/examples";
import type { SettledJevRow } from "#evals/structuring/settled/rescore";
import { RULES_VERSION } from "@reintersect/chat-structuring/rules";
import { Array, Option } from "effect";
import { anchoredAgreement, askTarget, settledCaseOf } from "#evals/structuring/settled/gate";

const MOVED_SHOWN = 25;

export interface RecordedSettledRow extends SettledJevRow {
  readonly verdict: SettledJevRow["verdict"] & {
    readonly evidenceMessageIds?: ReadonlyArray<string>;
  };
  readonly trace: SettledJevRow["trace"] & {
    readonly agreed?: boolean;
    readonly confidence?: number;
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

const recordedAnswer = ({ verdict, trace }: RecordedSettledRow) =>
  Option.map(
    Option.all({
      agreed: Option.fromNullable(trace.agreed),
      confidence: Option.fromNullable(trace.confidence),
      evidenceMessageIds: Option.fromNullable(verdict.evidenceMessageIds),
    }),
    (fields): SettledOutput => ({ ...fields, statement: "" }),
  );

interface RegateRowOptions {
  readonly example: SettledExample;
  readonly answer: SettledOutput;
  readonly row: RecordedSettledRow;
}

const regateRow = ({ example, answer, row }: RegateRowOptions) => {
  const settledCase = settledCaseOf(example);
  const anchor = anchoredAgreement(settledCase, answer);
  const jevTarget = Option.orElse(
    Option.map(anchor, ({ candidate }) => candidate),
    () => askTarget(settledCase),
  );
  const jev = Option.getOrNull(
    Option.filter(Option.fromNullable(row.jev), ({ proposalId }) =>
      Option.exists(jevTarget, (target) => target.proposalId === proposalId),
    ),
  );

  return {
    ...row,
    trace: {
      ...row.trace,
      gated: Option.isSome(anchor),
      trigger: Option.getOrNull(Option.map(settledCase.ask, ({ trigger }) => trigger)),
    },
    jev,
  } satisfies SettledJevRow;
};

const movedGate = (
  recorded: RecordedSettledRow,
  regated: SettledJevRow,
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
        answer: recordedAnswer(row),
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
    unanswered: Array.filter(regated, ({ row }) => row.trace.gated && row.jev === null).length,
  };
};

export type RegatedSettledRows = ReturnType<typeof regateSettledRows>;

const gateText = ({ gated, trigger }: GateReading) =>
  `${gated ? "gated" : "not gated"} (${trigger ?? "not asked"})`;

export const renderRegated = (regated: RegatedSettledRows, runRules: string) => [
  `production gate recomputed with rules ${RULES_VERSION} (the run had ${runRules}) on ${regated.recomputed} of ${regated.rows.length} rows from the recorded settled answers; the rest keep their recorded gate`,
  `gate or trigger moved on ${regated.moved.length} rows; ${regated.unanswered} gated rows have no recorded Jev answer for their proposal and fail closed (settled and Jev is exact at 0):`,
  ...Array.map(
    Array.take(regated.moved, MOVED_SHOWN),
    ({ id, kind, expected, recorded, now }) =>
      `  ${id} (${kind}, ${expected ? "agreed" : "not agreed"}): ${gateText(recorded)} -> ${gateText(now)}`,
  ),
];
