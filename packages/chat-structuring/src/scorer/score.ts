import type { LinkScore } from "#contract/index";
import type {
  Candidate,
  FeatureVector,
  ScoreDecision,
  ScorerThresholds,
  ScorerWeights,
} from "./types.ts";
import { Array, Match, Order, Record } from "effect";

const linear = <K extends string>(weights: FeatureVector<K | "bias">, features: FeatureVector<K>) =>
  Array.reduce(
    Record.toEntries(features),
    weights.bias,
    (sum, [name, value]) => sum + weights[name] * value,
  );

export const logitOf = (weights: ScorerWeights, candidate: Candidate) =>
  Match.value(candidate).pipe(
    Match.tagsExhaustive({
      Card: ({ features }) => linear(weights.card, features),
      InBatch: ({ features }) => linear(weights.inBatch, features),
      New: ({ features }) => linear(weights.new, features),
      Smalltalk: ({ features }) => linear(weights.smalltalk, features),
    }),
  );

export const softmax = (logits: ReadonlyArray<number>) => {
  const top = Array.reduce(logits, Number.NEGATIVE_INFINITY, (high, logit) =>
    Math.max(high, logit),
  );
  const exponents = Array.map(logits, (logit) => Math.exp(logit - top));
  const total = Array.reduce(exponents, 0, (sum, value) => sum + value);

  return Array.map(exponents, (value) => (total === 0 ? 0 : value / total));
};

export const scoreCandidates = (candidates: ReadonlyArray<Candidate>, weights: ScorerWeights) =>
  Array.zipWith(
    candidates,
    softmax(Array.map(candidates, (candidate) => logitOf(weights, candidate))),
    ({ key }, score): LinkScore => ({ candidate: key, score }),
  );

const byScoreDescending = Order.reverse(
  Order.mapInput(Order.number, ({ score }: LinkScore) => score),
);

export const rankScores = (scores: ReadonlyArray<LinkScore>) =>
  Array.sort(scores, byScoreDescending);

export interface Verdict {
  readonly decision: ScoreDecision;
  readonly probability: number;
  readonly margin: number;
}

export const decide = (scores: ReadonlyArray<LinkScore>, thresholds: ScorerThresholds): Verdict => {
  const [first, second] = rankScores(scores);
  const probability = first?.score ?? 0;
  const margin = probability - (second?.score ?? 0);

  if (probability >= thresholds.accept && margin >= thresholds.margin) {
    return { decision: "accept", probability, margin };
  }

  return {
    decision: probability >= thresholds.provisional ? "provisional" : "escalate",
    probability,
    margin,
  };
};
