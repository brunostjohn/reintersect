import type {
  ShadowCorrectionRow,
  ShadowLabeller,
  ShadowPlacementRow,
} from "#evals/structuring/types";
import { ratio } from "@reintersect/chat-structuring/metrics";
import { Array, Number, Option, Record } from "effect";
import { isPersonRow, isStructurerRow, latestRow } from "#evals/structuring/shadowReportLabels";

interface ScoreCorrectionsOptions {
  readonly rows: ReadonlyArray<ShadowPlacementRow>;
  readonly corrections: ReadonlyArray<ShadowCorrectionRow>;
  readonly label: ShadowLabeller;
}

export const scoreCorrections = ({ rows, corrections, label }: ScoreCorrectionsOptions) => {
  const people = Array.filter(rows, isPersonRow);
  const machine = Array.filter(rows, isStructurerRow);
  const corrected = new Set(Array.map(people, ({ messageId }) => messageId));
  const placedMessages = Array.dedupe(
    Array.filterMap(machine, (row) =>
      Option.map(
        Option.filter(label(row), () => row.role === "primary"),
        () => row.messageId,
      ),
    ),
  );
  const accuracyFor = (pipeline: string) => {
    const scored = Array.filterMap(people, (person) =>
      Option.all([
        label(person),
        Option.flatMap(
          latestRow(
            Array.filter(
              machine,
              (row) =>
                row.pipeline === pipeline &&
                row.messageId === person.messageId &&
                row.atMs <= person.atMs &&
                Option.isSome(label(row)),
            ),
          ),
          label,
        ),
      ]),
    );
    const correct = Array.filter(scored, ([gold, predicted]) => gold === predicted).length;

    return { scored: scored.length, correct, accuracy: ratio(correct, scored.length) };
  };

  return {
    personRows: people.length,
    correctedMessages: corrected.size,
    correctionRate: ratio(
      Array.filter(placedMessages, (id) => corrected.has(id)).length,
      placedMessages.length,
    ),
    byKind: Record.map(
      Array.groupBy(corrections, ({ kind }) => kind),
      (kindRows) => Number.sumAll(Array.map(kindRows, ({ messages }) => messages)),
    ),
    accuracy: Record.fromEntries(
      Array.map(
        Array.dedupe(Array.map(machine, ({ pipeline }) => pipeline)),
        (pipeline) => [pipeline, accuracyFor(pipeline)] as const,
      ),
    ),
  };
};
