export interface PrecisionRecallOptions {
  readonly truePositives: number;
  readonly predicted: number;
  readonly actual: number;
}

export const ratio = (numerator: number, denominator: number) =>
  denominator === 0 ? 0 : numerator / denominator;

export const harmonicMean = (a: number, b: number) => ratio(2 * a * b, a + b);

export const precisionRecall = ({ truePositives, predicted, actual }: PrecisionRecallOptions) => {
  const precision = ratio(truePositives, predicted);
  const recall = ratio(truePositives, actual);

  return { precision, recall, f1: harmonicMean(precision, recall) };
};
