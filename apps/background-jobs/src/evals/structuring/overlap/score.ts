import type { ProactiveLevel } from "#circleChat/proactive/types";
import type { OverlapRunRow } from "#evals/structuring/overlap/artifact";
import type {
  OverlapPair,
  OverlapRelationCount,
  OverlapThresholdScore,
} from "#evals/structuring/overlap/types";
import { Array, Option } from "effect";
import { isOverlapMatch } from "#circleChat/overlap/match";
import { PROACTIVE_LEVEL_POLICY } from "#circleChat/proactive/levels";
import { confusionOf } from "#evals/structuring/lanes/shared";
import { OVERLAP_RELATIONS } from "#evals/structuring/overlap/types";

export const OVERLAP_THRESHOLDS = [0.8, 0.85, 0.9];

const LEVELS: ReadonlyArray<ProactiveLevel> = ["low", "medium", "high"];

export interface OverlapScoreOptions {
  readonly pairs: ReadonlyArray<OverlapPair>;
  readonly rows: ReadonlyArray<OverlapRunRow>;
}

const joined = ({ pairs, rows }: OverlapScoreOptions) =>
  Array.filterMap(rows, (row) =>
    Option.map(
      Array.findFirst(pairs, ({ id }) => id === row.pairId),
      (pair) => ({ pair, row }),
    ),
  );

const answerOf = ({ relation, confidence }: OverlapRunRow) =>
  Option.filter(
    Option.all({
      relation: Option.fromNullable(relation),
      confidence: Option.fromNullable(confidence),
    }),
    (answer) =>
      Number.isFinite(answer.confidence) && answer.confidence >= 0 && answer.confidence <= 1,
  );

export const overlapThresholdScores = (options: OverlapScoreOptions) => {
  const judged = Array.filter(joined(options), ({ row }) => row.outcome !== "gated");

  return Array.map(
    OVERLAP_THRESHOLDS,
    (threshold): OverlapThresholdScore => ({
      threshold,
      levels: Array.filter(
        LEVELS,
        (level) => PROACTIVE_LEVEL_POLICY[level].overlapMinConfidence === threshold,
      ),
      confusion: confusionOf(
        Array.map(judged, ({ pair, row }) => ({
          expected: pair.relation === "same",
          predicted: Option.exists(answerOf(row), (answer) => isOverlapMatch(answer, threshold)),
        })),
      ),
    }),
  );
};

export const overlapRelationCounts = (options: OverlapScoreOptions) => {
  const judged = Array.filterMap(joined(options), ({ pair, row }) =>
    Option.map(Option.fromNullable(row.relation), (relation) => ({
      gold: pair.relation,
      judged: relation,
    })),
  );

  return Array.flatMap(OVERLAP_RELATIONS, (gold) =>
    Array.map(
      OVERLAP_RELATIONS,
      (relation): OverlapRelationCount => ({
        gold,
        judged: relation,
        pairs: Array.filter(judged, (entry) => entry.gold === gold && entry.judged === relation)
          .length,
      }),
    ),
  );
};

const outcomeCount = (rows: ReadonlyArray<OverlapRunRow>, outcome: OverlapRunRow["outcome"]) =>
  Array.filter(rows, (row) => row.outcome === outcome).length;

export const overlapReportOf = (options: OverlapScoreOptions) => {
  const gated = Array.filter(joined(options), ({ row }) => row.outcome === "gated");

  return {
    integrity: {
      pairs: options.pairs.length,
      rows: options.rows.length,
      judged: outcomeCount(options.rows, "judged"),
      failed: outcomeCount(options.rows, "failed"),
      gated: outcomeCount(options.rows, "gated"),
      costUsd: Array.reduce(options.rows, 0, (sum, { costUsd }) => sum + (costUsd ?? 0)),
      firstFailure: Option.getOrNull(
        Array.findFirst(options.rows, ({ failure }) => Option.fromNullable(failure)),
      ),
    },
    gate: {
      gated: gated.length,
      gatedSame: Array.filter(gated, ({ pair }) => pair.relation === "same").length,
    },
    thresholds: overlapThresholdScores(options),
    relations: overlapRelationCounts(options),
  };
};

export type OverlapReport = ReturnType<typeof overlapReportOf>;
