import type { DecodedMemoryExtraction, MemoryExtractionSource } from "@reintersect/agent-memory";
import type { MemoryEvalGold } from "#evals/memory/judge/gold";
import type { ProductionJudgeRecord, ProductionJudgeScore } from "#evals/memory/production/schemas";
import { Array, Option } from "effect";
import { scopeHandleOf } from "#evals/memory/extraction/assertionSupport";
import { productionRatio } from "#evals/memory/production/extractSummary";
import { sumOf } from "#evals/memory/runs/latency";

const PARTIAL_CREDIT = 0.5;

export interface ProductionCountPair {
  readonly referenceCount: number;
  readonly candidateCount: number;
}

export const productionConfusion = (pairs: ReadonlyArray<ProductionCountPair>) => {
  const count = (reference: boolean, candidate: boolean) =>
    Array.filter(
      pairs,
      ({ referenceCount, candidateCount }) =>
        referenceCount > 0 === reference && candidateCount > 0 === candidate,
    ).length;
  const bothNonEmpty = count(true, true);
  const referenceOnly = count(true, false);
  const candidateOnly = count(false, true);
  const bothEmpty = count(false, false);

  return {
    windows: pairs.length,
    bothNonEmpty,
    referenceOnly,
    candidateOnly,
    bothEmpty,
    agreement: productionRatio(bothNonEmpty + bothEmpty, pairs.length),
    referenceEmptyRate: productionRatio(candidateOnly + bothEmpty, pairs.length),
    candidateEmptyRate: productionRatio(referenceOnly + bothEmpty, pairs.length),
    nonEmptyRecall: productionRatio(bothNonEmpty, bothNonEmpty + referenceOnly),
    nonEmptyPrecision: productionRatio(bothNonEmpty, bothNonEmpty + candidateOnly),
  };
};

const f1Of = (recall: number | null, precision: number | null) =>
  recall === null || precision === null || recall + precision === 0
    ? null
    : (2 * recall * precision) / (recall + precision);

const totals = (scores: ReadonlyArray<ProductionJudgeScore>) => ({
  requiredGold: sumOf(scores, (score) => score.requiredGold),
  produced: sumOf(scores, (score) => score.producedCount),
  credited: sumOf(scores, (score) => score.equivalent + PARTIAL_CREDIT * score.partial),
  supported: sumOf(scores, (score) => score.matchedProduced + score.acceptableExtras),
});

export const productionAgreement = (records: ReadonlyArray<ProductionJudgeRecord>) => {
  const scores = Array.filterMap(records, ({ score }) => Option.fromNullable(score));
  const unscored = Array.filter(records, ({ score }) => score === null);
  const judged = totals(scores);
  const judgedRecall = productionRatio(judged.credited, judged.requiredGold);
  const judgedPrecision = productionRatio(judged.supported, judged.produced);
  const recall = productionRatio(
    judged.credited,
    judged.requiredGold + sumOf(unscored, ({ referenceCount }) => referenceCount),
  );
  const precision = productionRatio(
    judged.supported,
    judged.produced + sumOf(unscored, ({ candidateCount }) => candidateCount),
  );

  return {
    windows: records.length,
    scored: scores.length,
    judgeFailures: unscored.length,
    modelJudged: Array.filter(records, ({ judged: wasJudged }) => wasJudged).length,
    requiredGold: judged.requiredGold,
    produced: judged.produced,
    equivalent: sumOf(scores, (score) => score.equivalent),
    partial: sumOf(scores, (score) => score.partial),
    missing: sumOf(scores, (score) => score.missing),
    acceptableExtras: sumOf(scores, (score) => score.acceptableExtras),
    noiseExtras: sumOf(scores, (score) => score.noiseExtras),
    wrongExtras: sumOf(scores, (score) => score.wrongExtras),
    recall,
    precision,
    f1: f1Of(recall, precision),
    judgedRecall,
    judgedPrecision,
    judgedF1: f1Of(judgedRecall, judgedPrecision),
  };
};

export const allMissingScore = (referenceCount: number): ProductionJudgeScore => ({
  requiredGold: referenceCount,
  producedCount: 0,
  equivalent: 0,
  partial: 0,
  missing: referenceCount,
  matchedProduced: 0,
  acceptableExtras: 0,
  noiseExtras: 0,
  wrongExtras: 0,
});

export interface ReferenceGoldOptions {
  readonly decoded: DecodedMemoryExtraction;
  readonly source: MemoryExtractionSource;
}

export const referenceGold = ({ decoded, source }: ReferenceGoldOptions): MemoryEvalGold => ({
  memories: Array.map(decoded.operations, ({ memory }, index) => ({
    id: `ref-${index + 1}`,
    text: memory.text,
    kind: memory.kind,
    salience: memory.salience,
    scope: scopeHandleOf(memory.scope, source),
    entities: Array.map(memory.entities, ({ name, type }) => ({ name, type })),
    supersedes: null,
    required: true,
  })),
  relations: [],
});
