import type { PromiseAnswer } from "#dmExtras/promises/prompt";
import type { PromiseRunRow } from "#evals/structuring/promise/artifact";
import type { AnsweredPromiseCase } from "#evals/structuring/promise/sweep";
import type { PromiseExample, PromiseSet } from "#evals/structuring/promise/types";
import { Array, HashMap, Option } from "effect";
import { CHARS_PER_TOKEN } from "#evals/structuring/frontier/estimate";
import { EMPTY_SETTLED } from "#evals/structuring/promise/artifact";
import { promiseGate } from "#evals/structuring/promise/gate";
import { promiseInputOf, promiseTargetsOf } from "#evals/structuring/promise/input";
import { acceptedAnswer, sameSettled, settledAt } from "#evals/structuring/promise/outcome";
import { scorePromises } from "#evals/structuring/promise/score";
import { scoringCasesAt, sweepPromises } from "#evals/structuring/promise/sweep";
import { latencySummary } from "#evals/structuring/shadowReportLabels";

export interface PromiseReportOptions {
  readonly set: PromiseSet;
  readonly examples: ReadonlyArray<PromiseExample>;
  readonly rows: ReadonlyArray<PromiseRunRow>;
  readonly minConfidence: number;
  readonly productionMinConfidence: number;
}

export interface PairedRow {
  readonly example: PromiseExample;
  readonly row: PromiseRunRow;
  readonly recorded: boolean;
}

const rowWithoutCall = (example: PromiseExample): Option.Option<PairedRow> =>
  Option.isSome(promiseInputOf(example))
    ? Option.none()
    : Option.some({
        example,
        recorded: false,
        row: {
          exampleId: example.id,
          outcome: "noTargets",
          failure: null,
          targetIds: [],
          doorFlagged: example.doorFlagged,
          calls: [],
          settled: EMPTY_SETTLED,
        },
      });

export const pairedRowsOf = (
  examples: ReadonlyArray<PromiseExample>,
  rows: ReadonlyArray<PromiseRunRow>,
) => {
  const rowOf = HashMap.fromIterable(Array.map(rows, (row) => [row.exampleId, row] as const));

  return Array.filterMap(examples, (example) =>
    Option.orElse(
      Option.map(
        HashMap.get(rowOf, example.id),
        (row): PairedRow => ({ example, row, recorded: true }),
      ),
      () => rowWithoutCall(example),
    ),
  );
};

const answerOf = ({ example, row }: PairedRow): Option.Option<PromiseAnswer> =>
  row.outcome === "ran"
    ? Option.flatMap(promiseInputOf(example), (input) =>
        acceptedAnswer(
          input,
          Array.map(row.calls, ({ answer }) => answer),
        ),
      )
    : Option.none();

const matchesProduction = (pair: PairedRow, productionMinConfidence: number) =>
  sameSettled(
    settledAt({
      example: pair.example,
      answer: answerOf(pair),
      minConfidence: productionMinConfidence,
    }),
    pair.row.settled,
  );

const countOutcome = (pairs: ReadonlyArray<PairedRow>, outcome: PromiseRunRow["outcome"]) =>
  Array.filter(pairs, ({ row }) => row.outcome === outcome).length;

const targetsMoved = ({ example, row }: PairedRow) =>
  Array.join(row.targetIds, "\n") !==
  Array.join(
    Array.map(promiseTargetsOf(example), ({ message }) => message.id),
    "\n",
  );

export const answeredCasesOf = (
  examples: ReadonlyArray<PromiseExample>,
  pairs: ReadonlyArray<PairedRow>,
) => {
  const pairOf = HashMap.fromIterable(Array.map(pairs, (pair) => [pair.example.id, pair] as const));

  return Array.map(examples, (example): AnsweredPromiseCase => {
    const pair = HashMap.get(pairOf, example.id);

    return {
      example,
      shownMessageIds: Option.match(pair, { onNone: () => [], onSome: ({ row }) => row.targetIds }),
      answer: Option.flatMap(pair, answerOf),
    };
  });
};

interface IntegrityOptions {
  readonly examples: ReadonlyArray<PromiseExample>;
  readonly rows: ReadonlyArray<PromiseRunRow>;
  readonly pairs: ReadonlyArray<PairedRow>;
  readonly productionMinConfidence: number;
}

const integrityOf = ({ examples, rows, pairs, productionMinConfidence }: IntegrityOptions) => {
  const calls = Array.flatMap(pairs, ({ row }) => row.calls);
  const ran = Array.filter(pairs, ({ row }) => row.outcome === "ran");

  return {
    examples: examples.length,
    storedExamples: Array.filter(examples, ({ kind }) => kind === "stored").length,
    missing: examples.length - pairs.length,
    added: Array.filter(pairs, ({ recorded }) => !recorded).length,
    stale: Array.filter(
      rows,
      ({ exampleId }) => !Array.some(examples, ({ id }) => id === exampleId),
    ).length,
    targetsMoved: Array.filter(pairs, targetsMoved).length,
    called: ran.length,
    noTargets: countOutcome(pairs, "noTargets"),
    failed: countOutcome(pairs, "failed"),
    unanswered: Array.filter(ran, (pair) => Option.isNone(answerOf(pair))).length,
    parityMismatches: Array.filter(ran, (pair) => !matchesProduction(pair, productionMinConfidence))
      .length,
    ignoredChanges: Array.reduce(pairs, 0, (sum, { row }) => sum + row.settled.ignored.length),
    calls: calls.length,
    repairs: Array.filter(calls, ({ call }) => call === "repair").length,
    unpriced: Array.filter(calls, ({ costUsd }) => costUsd === null).length,
    costUsd: Array.reduce(calls, 0, (sum, { costUsd }) => sum + (costUsd ?? 0)),
    inputTokens: Array.reduce(
      calls,
      0,
      (sum, { promptChars }) => sum + Math.ceil(promptChars / CHARS_PER_TOKEN),
    ),
    latency: latencySummary(Array.map(calls, ({ latencyMs }) => latencyMs)),
    models: Array.dedupe(Array.map(calls, ({ model }) => model)),
  };
};

export type PromiseIntegrity = ReturnType<typeof integrityOf>;

const reasonFor = (count: number, text: string) =>
  Option.liftPredicate(`${count} ${text}`, () => count > 0);

export const incompleteReasons = (integrity: PromiseIntegrity) =>
  Array.getSomes([
    reasonFor(integrity.missing, "labelled examples have no row in the artifact"),
    reasonFor(
      integrity.targetsMoved,
      "examples would send the model different lines today than the run did",
    ),
    reasonFor(integrity.failed, "examples failed"),
    reasonFor(
      integrity.parityMismatches,
      "examples don't reproduce what production's extractPromises returned",
    ),
  ]);

export const promiseReportOf = ({
  set,
  examples,
  rows,
  minConfidence,
  productionMinConfidence,
}: PromiseReportOptions) => {
  const pairs = pairedRowsOf(examples, rows);
  const answered = answeredCasesOf(examples, pairs);
  const integrity = integrityOf({ examples, rows, pairs, productionMinConfidence });
  const score = scorePromises(scoringCasesAt(answered, minConfidence));

  return {
    set,
    minConfidence,
    productionMinConfidence,
    integrity,
    score,
    sweep: sweepPromises(answered),
    gate: promiseGate({ set, minConfidence, score, incomplete: incompleteReasons(integrity) }),
  };
};

export type PromiseReport = ReturnType<typeof promiseReportOf>;
