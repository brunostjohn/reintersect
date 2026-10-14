import type { Candidate, FeatureVector, ScorerThresholds, ScorerWeights } from "./types.ts";
import { Array, Option, Order, Record } from "effect";
import { rankScores, scoreCandidates } from "./score.ts";
import { DEFAULT_SCORER_THRESHOLDS, DEFAULT_SCORER_WEIGHTS } from "./weights.ts";

export const MAX_ESCALATION = 0.4;

export const TARGET_ACCEPTED_PRECISION = 0.95;

export interface TuningExample {
  readonly messageId: string;
  readonly candidates: ReadonlyArray<Candidate>;
  readonly correct: ReadonlyArray<string>;
}

export interface TuneGrid {
  readonly similarity: ReadonlyArray<number>;
  readonly context: ReadonlyArray<number>;
  readonly retrieval: ReadonlyArray<number>;
  readonly newBias: ReadonlyArray<number>;
  readonly smalltalkBias: ReadonlyArray<number>;
  readonly accept: ReadonlyArray<number>;
  readonly margin: ReadonlyArray<number>;
}

export const DEFAULT_TUNE_GRID: TuneGrid = {
  similarity: [0.5, 1, 1.5, 2],
  context: [0.5, 1, 1.5],
  retrieval: [0.5, 1, 2],
  newBias: [-1, 0, 1],
  smalltalkBias: [-1, 0, 1],
  accept: [0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9],
  margin: [0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4],
};

export interface WeightSetting {
  readonly similarity: number;
  readonly context: number;
  readonly retrieval: number;
  readonly newBias: number;
  readonly smalltalkBias: number;
}

const SIMILARITY = ["simCard", "simLast", "lexicalTfidf", "simTarget", "maxSim"];

const CONTEXT = [
  "recency",
  "turnTaking",
  "sameAuthorPrev",
  "reactionParent",
  "reactionPrevious",
  "openQuestionToAuthor",
  "addressesParticipant",
  "gapDecay",
  "replyTo",
  "sameAuthor",
  "addressed",
];

const RETRIEVAL = ["retrieved", "retrievalRankInv", "logAgeHours"];

const scaled = <K extends string>(vector: FeatureVector<K>, setting: WeightSetting) =>
  Record.map(vector, (weight, name) => {
    if (Array.contains(SIMILARITY, name)) return weight * setting.similarity;
    if (Array.contains(CONTEXT, name)) return weight * setting.context;
    if (Array.contains(RETRIEVAL, name)) return weight * setting.retrieval;

    return weight;
  });

export const scaleWeights = (base: ScorerWeights, setting: WeightSetting): ScorerWeights => ({
  card: scaled(base.card, setting),
  inBatch: scaled(base.inBatch, setting),
  new: { ...scaled(base.new, setting), bias: base.new.bias + setting.newBias },
  smalltalk: { ...base.smalltalk, bias: base.smalltalk.bias + setting.smalltalkBias },
});

interface Scored {
  readonly probability: number;
  readonly margin: number;
  readonly correct: boolean;
}

const scoreExamples = (examples: ReadonlyArray<TuningExample>, weights: ScorerWeights) =>
  Array.map(examples, ({ candidates, correct }): Scored => {
    const ranked = rankScores(scoreCandidates(candidates, weights));
    const probability = ranked[0]?.score ?? 0;

    return {
      probability,
      margin: probability - (ranked[1]?.score ?? 0),
      correct: Option.exists(Array.head(ranked), ({ candidate }) =>
        Array.contains(correct, candidate),
      ),
    };
  });

export const summarizeScored = (scored: ReadonlyArray<Scored>, thresholds: ScorerThresholds) => {
  const accepted = Array.filter(
    scored,
    ({ probability, margin }) => probability >= thresholds.accept && margin >= thresholds.margin,
  );
  const correctAccepted = Array.filter(accepted, ({ correct }) => correct).length;

  return {
    examples: scored.length,
    accepted: accepted.length,
    acceptedPrecision: accepted.length === 0 ? 0 : correctAccepted / accepted.length,
    escalation: scored.length === 0 ? 0 : 1 - accepted.length / scored.length,
    top1Accuracy:
      scored.length === 0
        ? 0
        : Array.filter(scored, ({ correct }) => correct).length / scored.length,
  };
};

export interface EvaluateScorerOptions {
  readonly examples: ReadonlyArray<TuningExample>;
  readonly weights?: ScorerWeights;
  readonly thresholds?: ScorerThresholds;
}

export const evaluateScorer = ({ examples, weights, thresholds }: EvaluateScorerOptions) =>
  summarizeScored(
    scoreExamples(examples, weights ?? DEFAULT_SCORER_WEIGHTS),
    thresholds ?? DEFAULT_SCORER_THRESHOLDS,
  );

export interface TuneScorerOptions {
  readonly examples: ReadonlyArray<TuningExample>;
  readonly base?: ScorerWeights;
  readonly grid?: TuneGrid;
  readonly maxEscalation?: number;
}

export interface TuneResult extends ReturnType<typeof summarizeScored> {
  readonly setting: WeightSetting;
  readonly thresholds: ScorerThresholds;
  readonly weights: ScorerWeights;
}

const settingsOf = (grid: TuneGrid) =>
  Array.flatMap(grid.similarity, (similarity) =>
    Array.flatMap(grid.context, (context) =>
      Array.flatMap(grid.retrieval, (retrieval) =>
        Array.flatMap(grid.newBias, (newBias) =>
          Array.map(
            grid.smalltalkBias,
            (smalltalkBias): WeightSetting => ({
              similarity,
              context,
              retrieval,
              newBias,
              smalltalkBias,
            }),
          ),
        ),
      ),
    ),
  );

const byObjective = Order.combine(
  Order.reverse(
    Order.mapInput(Order.number, ({ acceptedPrecision }: TuneResult) => acceptedPrecision),
  ),
  Order.mapInput(Order.number, ({ escalation }: TuneResult) => escalation),
);

const byEscalation = Order.mapInput(Order.number, ({ escalation }: TuneResult) => escalation);

export const tuneScorer = ({
  examples,
  base = DEFAULT_SCORER_WEIGHTS,
  grid = DEFAULT_TUNE_GRID,
  maxEscalation = MAX_ESCALATION,
}: TuneScorerOptions) => {
  const results = Array.flatMap(settingsOf(grid), (setting) => {
    const weights = scaleWeights(base, setting);
    const scored = scoreExamples(examples, weights);

    return Array.flatMap(grid.accept, (accept) =>
      Array.map(grid.margin, (margin): TuneResult => {
        const thresholds = { ...DEFAULT_SCORER_THRESHOLDS, accept, margin };

        return { ...summarizeScored(scored, thresholds), setting, thresholds, weights };
      }),
    );
  });
  const feasible = Array.filter(results, ({ escalation }) => escalation <= maxEscalation);
  const best = Array.match(feasible, {
    onEmpty: () => Array.head(Array.sort(results, byEscalation)),
    onNonEmpty: (candidates) => Array.head(Array.sort(candidates, byObjective)),
  });

  return {
    baseline: evaluateScorer({ examples, weights: base }),
    best,
    feasible: feasible.length,
    evaluated: results.length,
    maxEscalation,
  };
};
