import { Array, Option, pipe } from "effect";
import { productionRatio } from "#evals/memory/production/extractSummary";

export const PRODUCTION_GATE_RECALL_FLOOR = 0.95;

export const PRODUCTION_GATE_MIN_NEGATIVE_SKIP_RATE = 0.3;

const THRESHOLD_STEPS = 100;

export const PRODUCTION_GATE_THRESHOLDS = Array.makeBy(
  THRESHOLD_STEPS + 1,
  (step) => step / THRESHOLD_STEPS,
);

export interface ProductionGateObservation {
  readonly windowId: string;
  readonly probability: number;
  readonly labelMemoryCount: number;
}

export type ProductionGateExtracts = (probability: number, threshold: number) => boolean;

export interface ProductionGateRowOptions {
  readonly extracts: ProductionGateExtracts;
  readonly observations: ReadonlyArray<ProductionGateObservation>;
  readonly threshold: number;
}

const isPositive = ({ labelMemoryCount }: ProductionGateObservation) => labelMemoryCount > 0;

export const productionGateRow = ({
  extracts,
  observations,
  threshold,
}: ProductionGateRowOptions) => {
  const [negatives, positives] = Array.partition(observations, isPositive);
  const extracted = (observation: ProductionGateObservation) =>
    extracts(observation.probability, threshold);
  const caughtPositives = Array.filter(positives, extracted).length;

  return {
    threshold,
    recall: productionRatio(caughtPositives, positives.length),
    negativeSkipRate: productionRatio(
      Array.filter(negatives, (observation) => !extracted(observation)).length,
      negatives.length,
    ),
    callReduction: productionRatio(
      Array.filter(observations, (observation) => !extracted(observation)).length,
      observations.length,
    ),
    missedPositives: positives.length - caughtPositives,
  };
};

export type ProductionGateRow = ReturnType<typeof productionGateRow>;

export interface ProductionGateSweepOptions {
  readonly extracts: ProductionGateExtracts;
  readonly observations: ReadonlyArray<ProductionGateObservation>;
  readonly thresholds?: ReadonlyArray<number>;
}

export const productionGateSweep = ({
  extracts,
  observations,
  thresholds = PRODUCTION_GATE_THRESHOLDS,
}: ProductionGateSweepOptions) =>
  Array.map(thresholds, (threshold) => productionGateRow({ extracts, observations, threshold }));

export const recommendedGateRow = (rows: ReadonlyArray<ProductionGateRow>) =>
  pipe(
    Array.filter(rows, ({ recall }) => recall !== null && recall >= PRODUCTION_GATE_RECALL_FLOOR),
    Array.last,
  );

export interface WeightedCallReductionOptions {
  readonly naturalPositiveShare: number | null;
  readonly row: ProductionGateRow;
}

export const weightedCallReduction = ({
  naturalPositiveShare,
  row,
}: WeightedCallReductionOptions) =>
  naturalPositiveShare === null || row.recall === null || row.negativeSkipRate === null
    ? null
    : naturalPositiveShare * (1 - row.recall) + (1 - naturalPositiveShare) * row.negativeSkipRate;

export interface ProductionGateMissesOptions {
  readonly extracts: ProductionGateExtracts;
  readonly observations: ReadonlyArray<ProductionGateObservation>;
  readonly threshold: number;
}

export const productionGateMisses = ({
  extracts,
  observations,
  threshold,
}: ProductionGateMissesOptions) =>
  Array.filterMap(observations, (observation) =>
    isPositive(observation) && !extracts(observation.probability, threshold)
      ? Option.some({
          windowId: observation.windowId,
          memoryCount: observation.labelMemoryCount,
          probability: observation.probability,
        })
      : Option.none(),
  );

export const worthShippingGate = (row: ProductionGateRow) =>
  row.negativeSkipRate !== null && row.negativeSkipRate >= PRODUCTION_GATE_MIN_NEGATIVE_SKIP_RATE;
