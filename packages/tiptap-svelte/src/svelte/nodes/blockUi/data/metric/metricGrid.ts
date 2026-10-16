import { Array, Option, pipe } from "effect";

export interface MetricGridStep {
  readonly minWidth: number;
  readonly columns: number;
  readonly className: string;
}

const ONE_COLUMN: MetricGridStep = { minWidth: 0, columns: 1, className: "grid-cols-1" };

const TWO_COLUMNS: MetricGridStep = {
  minWidth: 264,
  columns: 2,
  className: "@[264px]/metrics:grid-cols-2",
};

const THREE_COLUMNS: MetricGridStep = {
  minWidth: 400,
  columns: 3,
  className: "@[400px]/metrics:grid-cols-3",
};

export const METRIC_GRID_STEPS: ReadonlyArray<ReadonlyArray<MetricGridStep>> = [
  [ONE_COLUMN],
  [ONE_COLUMN, TWO_COLUMNS],
  [ONE_COLUMN, TWO_COLUMNS, THREE_COLUMNS],
  [
    ONE_COLUMN,
    TWO_COLUMNS,
    { minWidth: 536, columns: 4, className: "@[536px]/metrics:grid-cols-4" },
  ],
  [
    ONE_COLUMN,
    TWO_COLUMNS,
    THREE_COLUMNS,
    { minWidth: 672, columns: 5, className: "@[672px]/metrics:grid-cols-5" },
  ],
  [
    ONE_COLUMN,
    TWO_COLUMNS,
    THREE_COLUMNS,
    { minWidth: 808, columns: 6, className: "@[808px]/metrics:grid-cols-6" },
  ],
];

export const metricGridClass = (count: number) =>
  pipe(
    Array.get(METRIC_GRID_STEPS, Math.min(Math.max(count, 1), METRIC_GRID_STEPS.length) - 1),
    Option.getOrElse((): ReadonlyArray<MetricGridStep> => [ONE_COLUMN]),
    Array.map(({ className }) => className),
    Array.join(" "),
  );
