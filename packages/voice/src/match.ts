import type {
  DecideOptions,
  Embedding,
  MatchDecision,
  MatchThresholds,
  VoiceCandidate,
  VoiceSample,
} from "./types.ts";
import { Array, Option, Order, pipe } from "effect";
import { NO_MATCH_SCORE, TOP_SAMPLE_COUNT, UNKNOWN_DECISION } from "#constants";

interface ScoredCandidate {
  readonly personId: string;
  readonly score: number;
}

interface ClassifyOptions {
  readonly best: ScoredCandidate;
  readonly runnerUp: number;
  readonly thresholds: MatchThresholds;
}

const assertSameLength = (a: Embedding, b: Embedding) => {
  if (a.length === b.length) return;

  throw new Error(`Embeddings must have the same length, got ${a.length} and ${b.length}`);
};

const dot = (a: Embedding, b: Embedding) =>
  Array.reduce(a, 0, (sum, value, index) => sum + value * b[index]);

const add = (a: Embedding, b: Embedding) => {
  assertSameLength(a, b);

  return Array.map(a, (value, index) => value + b[index]);
};

const normalise = (vector: Embedding) => {
  const norm = Math.sqrt(dot(vector, vector));

  return norm === 0 ? vector : Array.map(vector, (value) => value / norm);
};

const byScore = Order.combine(
  Order.reverse(Order.mapInput(Order.number, (candidate: ScoredCandidate) => candidate.score)),
  Order.mapInput(Order.string, (candidate: ScoredCandidate) => candidate.personId),
);

export const cosine = (a: Embedding, b: Embedding) => {
  assertSameLength(a, b);

  const norms = Math.sqrt(dot(a, a)) * Math.sqrt(dot(b, b));

  return norms === 0 ? 0 : dot(a, b) / norms;
};

export const centroid = (samples: ReadonlyArray<VoiceSample>) =>
  Array.match(samples, {
    onEmpty: (): Embedding => [],
    onNonEmpty: (present) =>
      normalise(
        Array.reduce(
          Array.tailNonEmpty(present),
          Array.headNonEmpty(present).embedding,
          (sum, sample) => add(sum, sample.embedding),
        ),
      ),
  });

export const personScore = (embedding: Embedding, candidate: VoiceCandidate) =>
  Array.match(candidate.samples, {
    onEmpty: () => NO_MATCH_SCORE,
    onNonEmpty: (samples) => {
      const top = pipe(
        samples,
        Array.map((sample) => cosine(embedding, sample.embedding)),
        Array.sort(Order.reverse(Order.number)),
        Array.take(TOP_SAMPLE_COUNT),
      );

      const topMean = Array.reduce(top, 0, (sum, score) => sum + score) / top.length;

      return Math.max(topMean, cosine(embedding, centroid(samples)));
    },
  });

const classify = ({ best, runnerUp, thresholds }: ClassifyOptions): MatchDecision => {
  if (best.score >= thresholds.accept && best.score - runnerUp >= thresholds.margin) {
    return { kind: "accept", personId: best.personId, score: best.score, runnerUp };
  }

  if (best.score >= thresholds.suggest) {
    return { kind: "suggest", personId: best.personId, score: best.score, runnerUp };
  }

  return { kind: "unknown", bestScore: best.score };
};

export const decide = ({ embedding, candidates, thresholds, excludedPersonIds }: DecideOptions) => {
  const ranked = pipe(
    candidates,
    Array.filter((candidate) => !excludedPersonIds.has(candidate.personId)),
    Array.map((candidate) => ({
      personId: candidate.personId,
      score: personScore(embedding, candidate),
    })),
    Array.sort(byScore),
  );

  const runnerUp = pipe(
    Array.get(ranked, 1),
    Option.map(({ score }) => score),
    Option.getOrElse(() => NO_MATCH_SCORE),
  );

  return pipe(
    Array.head(ranked),
    Option.match({
      onNone: () => UNKNOWN_DECISION,
      onSome: (best) => classify({ best, runnerUp, thresholds }),
    }),
  );
};
