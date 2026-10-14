import type { StatusPhase } from "@reintersect/chat-structuring/contract";
import type { ChatScript } from "@reintersect/chat-structuring/script";
import type { CardReading } from "#evals/structuring/status/types";
import { classificationScore, precisionRecall, ratio } from "@reintersect/chat-structuring/metrics";
import { Array, Option } from "effect";
import { renderColumns } from "#evals/slack/grouping/columns";

export interface StatusRead {
  readonly phase: StatusPhase;
  readonly waitingOn: ReadonlyArray<string>;
}

export interface AnchorCheck {
  readonly predicted: string | null;
  readonly gold: ReadonlyArray<string>;
}

export interface StatusRow {
  readonly scriptId: string;
  readonly conversation: string;
  readonly atMs: number;
  readonly why: string;
  readonly expected: StatusRead;
  readonly predicted: StatusRead;
  readonly anchor: AnchorCheck | null;
}

export interface AnchorCheckOptions {
  readonly script: ChatScript;
  readonly conversation: string;
  readonly expected: StatusRead;
  readonly reading: Pick<CardReading, "atMs" | "phase" | "agreedMessageId">;
}

export const anchorCheckOf = ({ script, conversation, expected, reading }: AnchorCheckOptions) =>
  expected.phase === "agreed" && reading.phase === "agreed"
    ? Option.getOrNull(
        Option.map(
          Array.findLast(
            script.expectations.agreed,
            (moment) => moment.conversation === conversation && moment.atMs <= reading.atMs,
          ),
          ({ evidenceMessageIds }): AnchorCheck => ({
            predicted: reading.agreedMessageId,
            gold: evidenceMessageIds,
          }),
        ),
      )
    : null;

const scoreAnchors = (rows: ReadonlyArray<StatusRow>) => {
  const checked = Array.filterMap(rows, ({ anchor }) => Option.fromNullable(anchor));
  const anchored = Array.filter(checked, ({ predicted }) => predicted !== null);
  const correct = Array.filter(anchored, ({ predicted, gold }) =>
    Array.some(gold, (id) => id === predicted),
  ).length;

  return {
    scored: anchored.length,
    correct,
    messageless: checked.length - anchored.length,
    accuracy: ratio(correct, anchored.length),
  };
};

const rowKey = ({ scriptId, conversation, atMs }: StatusRow) =>
  `${scriptId}/${conversation}@${atMs}`;

const peopleMatch = (left: ReadonlyArray<string>, right: ReadonlyArray<string>) =>
  left.length === right.length && Array.every(left, (person) => Array.contains(right, person));

export const scoreStatus = (rows: ReadonlyArray<StatusRow>) => {
  const gold = new Map(Array.map(rows, (row) => [rowKey(row), row.expected.phase] as const));
  const predicted = new Map(Array.map(rows, (row) => [rowKey(row), row.predicted.phase] as const));
  const labels = Array.dedupe(Array.map(rows, ({ expected }) => expected.phase));
  const phases = classificationScore({ gold, predicted, labels });
  const pairs = (pick: (row: StatusRow) => ReadonlyArray<string>) =>
    Array.flatMap(rows, (row) => Array.map(pick(row), (person) => `${rowKey(row)}/${person}`));
  const expectedPeople = pairs(({ expected }) => expected.waitingOn);
  const predictedPeople = pairs(({ predicted: read }) => read.waitingOn);

  return {
    items: rows.length,
    phases,
    waitingOnExact: ratio(
      Array.filter(rows, ({ expected, predicted: read }) =>
        peopleMatch(expected.waitingOn, read.waitingOn),
      ).length,
      rows.length,
    ),
    statusAccuracy: ratio(
      Array.filter(
        rows,
        ({ expected, predicted: read }) =>
          expected.phase === read.phase && peopleMatch(expected.waitingOn, read.waitingOn),
      ).length,
      rows.length,
    ),
    anchors: scoreAnchors(rows),
    waitingPeople: precisionRecall({
      truePositives: Array.filter(predictedPeople, (pair) => Array.contains(expectedPeople, pair))
        .length,
      predicted: predictedPeople.length,
      actual: expectedPeople.length,
    }),
  };
};

export type StatusScore = ReturnType<typeof scoreStatus>;

const cell = (value: number) => value.toFixed(3);

export const renderStatusScore = (title: string, score: StatusScore) =>
  Array.join(
    [
      title,
      `headline: status accuracy ${cell(score.statusAccuracy)} (phase and Waiting on both right), phase accuracy ${cell(score.phases.accuracy)}, phase macro-F1 ${cell(score.phases.macroF1)}, Waiting on people P ${cell(score.waitingPeople.precision)} R ${cell(score.waitingPeople.recall)} (${score.items} snapshots)`,
      `agreed anchor: ${score.anchors.correct}/${score.anchors.scored} on a gold agreed message (${cell(score.anchors.accuracy)}), ${score.anchors.messageless} Agreed without a message`,
      ...renderColumns([
        ["phase", "gold", "P", "R", "F1"],
        ...Array.map(score.phases.perLabel, ({ label, support, precision, recall, f1 }) => [
          label,
          String(support),
          cell(precision),
          cell(recall),
          cell(f1),
        ]),
      ]),
    ],
    "\n",
  );
