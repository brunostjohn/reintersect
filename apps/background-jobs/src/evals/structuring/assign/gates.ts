import type { MlScoreOutcome } from "#evals/structuring/assign/mlScorer";
import type { AssignSummary } from "#evals/structuring/assign/score";
import type { StructuringCorpus } from "#evals/structuring/types";
import { Array, Option } from "effect";
import { allGroup } from "#evals/structuring/assign/mlScorer";

export const FRONTIER_GATES = {
  ircExactMatchF1: 47.5,
  interleaveExactMatchF1: 75,
  finalAccuracy: 0.9,
  smalltalkPrecision: 0.9,
} as const;

const EXACT_MATCH_GATES: Partial<Record<StructuringCorpus, number>> = {
  irc: FRONTIER_GATES.ircExactMatchF1,
  interleave: FRONTIER_GATES.interleaveExactMatchF1,
};

const SMALLTALK_GOLD_CORPORA: ReadonlyArray<StructuringCorpus> = ["fixtures", "interleave"];

export interface GateRow {
  readonly gate: string;
  readonly value: number;
  readonly comparison: ">=" | "=";
  readonly threshold: number;
  readonly passed: boolean;
}

export interface FrontierGateOptions {
  readonly corpus: StructuringCorpus;
  readonly pooled: AssignSummary;
  readonly ml: MlScoreOutcome;
  readonly violations: number;
}

const mlExactMatchF1 = (ml: MlScoreOutcome) =>
  ml._tag === "Scored"
    ? Option.flatMap(
        Array.findFirst(ml.systems, ({ system }) => system === "frontier:final"),
        ({ report }) =>
          Option.flatMap(allGroup(report), (group) =>
            Option.map(Option.fromNullable(group.exact), ({ f1 }) => 100 * f1),
          ),
      )
    : Option.none();

const atLeast = (gate: string, value: number, threshold: number): GateRow => ({
  gate,
  value,
  comparison: ">=",
  threshold,
  passed: value >= threshold,
});

export const frontierGates = ({ corpus, pooled, ml, violations }: FrontierGateOptions) => [
  ...Option.toArray(
    Option.map(Option.fromNullable(EXACT_MATCH_GATES[corpus]), (threshold) =>
      atLeast(
        `${corpus} EM-F1`,
        Option.getOrElse(mlExactMatchF1(ml), () => pooled.clustering.exactMatch.f1),
        threshold,
      ),
    ),
  ),
  atLeast("final per-message accuracy", pooled.accuracy.final, FRONTIER_GATES.finalAccuracy),
  ...(Array.contains(SMALLTALK_GOLD_CORPORA, corpus)
    ? [
        atLeast(
          "small-talk precision",
          pooled.smalltalk.precision,
          FRONTIER_GATES.smalltalkPrecision,
        ),
      ]
    : []),
  {
    gate: "explicit or out-of-target violations",
    value: violations,
    comparison: "=",
    threshold: 0,
    passed: violations === 0,
  } satisfies GateRow,
];

const number = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(3));

export const renderGates = (rows: ReadonlyArray<GateRow>) =>
  Array.map(
    rows,
    ({ gate, value, comparison, threshold, passed }) =>
      `gate ${passed ? "pass" : "FAIL"}: ${gate} ${number(value)} (needs ${comparison} ${number(threshold)})`,
  );
