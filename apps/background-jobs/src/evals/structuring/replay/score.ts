import type { StatusPhase } from "@reintersect/chat-structuring/contract";
import type {
  SettledReplayResult,
  StatusReading,
  StatusReplayResult,
} from "#evals/structuring/replay/types";
import { classificationScore, precisionRecall } from "@reintersect/chat-structuring/metrics";
import { Array, HashSet, Option } from "effect";
import { recordedUnder, scoreEvents } from "#evals/structuring/replay/events";
import {
  PRODUCTION_GATE,
  SETTLED_GATES,
  SETTLED_STAGES,
  STATUS_LABEL_PHASES,
} from "#evals/structuring/replay/types";

interface Prediction {
  readonly label: boolean;
  readonly predicted: boolean;
}

const binaryScore = (predictions: ReadonlyArray<Prediction>) => {
  const count = (matches: (prediction: Prediction) => boolean) =>
    Array.filter(predictions, matches).length;
  const truePositives = count(({ label, predicted }) => label && predicted);
  const falsePositives = count(({ label, predicted }) => !label && predicted);
  const falseNegatives = count(({ label, predicted }) => label && !predicted);

  return {
    truePositives,
    falsePositives,
    falseNegatives,
    trueNegatives: predictions.length - truePositives - falsePositives - falseNegatives,
    ...precisionRecall({
      truePositives,
      predicted: truePositives + falsePositives,
      actual: truePositives + falseNegatives,
    }),
  };
};

const rowScore = (
  results: ReadonlyArray<SettledReplayResult>,
  predict: (result: SettledReplayResult) => boolean,
) =>
  binaryScore(
    Array.map(results, (result) => ({ label: result.label.agreed, predicted: predict(result) })),
  );

const settledView = (results: ReadonlyArray<SettledReplayResult>) => ({
  labelled: results.length,
  positives: Array.filter(results, ({ label }) => label.agreed).length,
  stages: Array.map(SETTLED_STAGES, (stage) => ({
    stage,
    ...rowScore(results, ({ stages }) => stages[stage]),
  })),
  gates: Array.map(SETTLED_GATES, (gate) => {
    const recordedOf = recordedUnder(gate);

    return {
      gate,
      production: gate === PRODUCTION_GATE,
      rows: rowScore(results, (result) => Option.isSome(recordedOf(result))),
      events: scoreEvents(results, recordedOf),
    };
  }),
});

export const scoreSettledReplay = (results: ReadonlyArray<SettledReplayResult>) => ({
  all: settledView(results),
  nonHard: settledView(Array.filter(results, ({ label }) => !label.hard)),
  hardRows: Array.filter(results, ({ label }) => label.hard).length,
  falsePositives: Array.filterMap(results, ({ id, label, stages }) =>
    Option.liftPredicate({ id, class: label.class }, () => stages.recorded && !label.agreed),
  ),
  falseNegatives: Array.filterMap(results, ({ id, label, stages }) =>
    Option.liftPredicate({ id, class: label.class }, () => !stages.recorded && label.agreed),
  ),
});

export type SettledReplayScore = ReturnType<typeof scoreSettledReplay>;

type ReadingOf = (result: StatusReplayResult) => Option.Option<StatusReading>;

const personPairs = (
  results: ReadonlyArray<StatusReplayResult>,
  pick: (result: StatusReplayResult) => ReadonlyArray<string>,
) =>
  Array.flatMap(results, (result) => Array.map(pick(result), (person) => `${result.id}/${person}`));

const readingScore = (results: ReadonlyArray<StatusReplayResult>, readingOf: ReadingOf) => {
  const gold = new Map(Array.map(results, ({ id, label }) => [id, label.phase] as const));
  const predicted = new Map(
    Array.filterMap(results, (result) =>
      Option.map(readingOf(result), ({ phase }) => [result.id, phase] as const),
    ),
  );
  const labelled = HashSet.fromIterable(personPairs(results, ({ label }) => label.waitingOn));
  const waited = personPairs(results, (result) =>
    Option.match(readingOf(result), { onNone: () => [], onSome: ({ waitingOn }) => waitingOn }),
  );
  const phases = classificationScore<StatusPhase>({
    gold,
    predicted,
    labels: Array.dedupe([...STATUS_LABEL_PHASES, ...predicted.values()]),
  });

  return {
    phases,
    waitingOn: precisionRecall({
      truePositives: Array.filter(waited, (pair) => HashSet.has(labelled, pair)).length,
      predicted: waited.length,
      actual: HashSet.size(labelled),
    }),
    done: binaryScore(
      Array.map(results, (result) => ({
        label: result.label.phase === "done",
        predicted: Option.exists(readingOf(result), ({ phase }) => phase === "done"),
      })),
    ),
    misses: Array.filterMap(results, (result) =>
      Option.liftPredicate(
        {
          id: result.id,
          label: result.label.phase,
          predicted: Option.getOrNull(Option.map(readingOf(result), ({ phase }) => phase)),
        },
        ({ label, predicted: phase }) => label !== phase,
      ),
    ),
  };
};

export const scoreStatusReplay = (results: ReadonlyArray<StatusReplayResult>) => ({
  labelled: results.length,
  final: readingScore(results, ({ final }) => Option.some(final)),
  model: readingScore(results, ({ model }) => Option.fromNullable(model)),
});

export type StatusReplayScore = ReturnType<typeof scoreStatusReplay>;
