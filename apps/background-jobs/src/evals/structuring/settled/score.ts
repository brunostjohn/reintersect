import type { SettledExample, SettledExampleKind } from "#evals/structuring/settled/examples";
import { precisionRecall, ratio } from "@reintersect/chat-structuring/metrics";
import { Array, Option, Record } from "effect";
import { renderColumns } from "#evals/slack/grouping/columns";
import {
  BLIND_EXTRA_NEGATIVE_KINDS,
  BLIND_EXTRA_POSITIVE_KINDS,
} from "#evals/structuring/settled/blind/types";
import {
  HELDOUT_NEGATIVE_KINDS,
  HELDOUT_POSITIVE_KINDS,
} from "#evals/structuring/settled/heldout/types";

export interface SettledVerdict {
  readonly agreed: boolean;
  readonly evidenceMessageIds: ReadonlyArray<string>;
}

export interface SettledRow {
  readonly example: Pick<
    SettledExample,
    "id" | "source" | "kind" | "expected" | "expectedEvidence"
  >;
  readonly verdict: SettledVerdict;
}

const prf = (rows: ReadonlyArray<SettledRow>) =>
  precisionRecall({
    truePositives: Array.filter(rows, ({ example, verdict }) => example.expected && verdict.agreed)
      .length,
    predicted: Array.filter(rows, ({ verdict }) => verdict.agreed).length,
    actual: Array.filter(rows, ({ example }) => example.expected).length,
  });

const evidenceRecall = (rows: ReadonlyArray<SettledRow>) => {
  const graded = Array.filter(
    rows,
    ({ example, verdict }) =>
      example.expected && verdict.agreed && example.expectedEvidence.length > 0,
  );

  return {
    graded: graded.length,
    recall: ratio(
      Array.reduce(
        graded,
        0,
        (sum, { example, verdict }) =>
          sum +
          ratio(
            Array.filter(example.expectedEvidence, (id) =>
              Array.contains(verdict.evidenceMessageIds, id),
            ).length,
            example.expectedEvidence.length,
          ),
      ),
      graded.length,
    ),
  };
};

export const scoreSettled = (rows: ReadonlyArray<SettledRow>) => ({
  examples: rows.length,
  positives: Array.filter(rows, ({ example }) => example.expected).length,
  overall: prf(rows),
  bySource: Record.map(
    Array.groupBy(rows, ({ example }) => example.source),
    (group) => ({ examples: group.length, ...prf(group) }),
  ),
  byKind: Record.map(
    Array.groupBy(rows, ({ example }) => example.kind),
    (group) => ({
      examples: group.length,
      correct: Array.filter(group, ({ example, verdict }) => example.expected === verdict.agreed)
        .length,
    }),
  ),
  evidence: evidenceRecall(rows),
});

export type SettledScore = ReturnType<typeof scoreSettled>;

const cell = (value: number) => value.toFixed(3);

const KIND_ORDER: ReadonlyArray<SettledExampleKind> = [
  "agreed",
  "beforeAgreement",
  "selfAgreement",
  "pushback",
  ...HELDOUT_NEGATIVE_KINDS,
  ...BLIND_EXTRA_NEGATIVE_KINDS,
  ...HELDOUT_POSITIVE_KINDS,
  ...BLIND_EXTRA_POSITIVE_KINDS,
];

export const renderSettledScore = (title: string, score: SettledScore) =>
  Array.join(
    [
      title,
      `headline: Agreed precision ${cell(score.overall.precision)} (gate 0.9), recall ${cell(score.overall.recall)}, F1 ${cell(score.overall.f1)} over ${score.examples} examples (${score.positives} agreed)`,
      `evidence recall on corpus Agreed moments: ${cell(score.evidence.recall)} (${score.evidence.graded} graded)`,
      ...renderColumns([
        ["source", "examples", "P", "R", "F1"],
        ...Array.map(Record.toEntries(score.bySource), ([source, group]) => [
          source,
          String(group.examples),
          cell(group.precision),
          cell(group.recall),
          cell(group.f1),
        ]),
      ]),
      ...renderColumns([
        ["kind", "examples", "correct"],
        ...Array.filterMap(KIND_ORDER, (kind) =>
          Option.map(Record.get(score.byKind, kind), ({ examples, correct }) => [
            kind,
            String(examples),
            String(correct),
          ]),
        ),
      ]),
    ],
    "\n",
  );
