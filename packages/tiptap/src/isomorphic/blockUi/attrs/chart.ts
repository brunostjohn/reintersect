import { Array, Equivalence, Number, Schema } from "effect";
import { normalizedLabel } from "./text.ts";
import {
  audienceField,
  ColumnLabelSchema,
  numberDisplayFields,
  numberDisplayIssue,
  TitleSchema,
} from "./vocabulary.ts";

export const CHART_MAX_SERIES = 3;
export const CHART_MAX_POINTS = 24;
export const CHART_DONUT_MAX_POINTS = 5;

const ChartPointSchema = Schema.Struct({ label: ColumnLabelSchema, value: Schema.Finite });

const ChartSeriesSchema = Schema.Struct({
  name: ColumnLabelSchema,
  points: Schema.Array(ChartPointSchema).pipe(
    Schema.minItems(1),
    Schema.maxItems(CHART_MAX_POINTS),
  ),
});

export type ChartPoint = typeof ChartPointSchema.Type;
export type ChartSeries = typeof ChartSeriesSchema.Type;

interface ChartShape {
  readonly series: ReadonlyArray<ChartSeries>;
}

const pointLabels = ({ points }: ChartSeries) => Array.map(points, ({ label }) => label);

const isUnique = (labels: ReadonlyArray<string>) => {
  const normalized = Array.map(labels, normalizedLabel);

  return Array.dedupe(normalized).length === normalized.length;
};

const donutIssue = (series: ReadonlyArray<ChartSeries>) => {
  const [first] = series;
  const values = Array.map(first.points, ({ value }) => value);

  if (series.length !== 1) return "Donut charts have exactly one series";
  if (first.points.length > CHART_DONUT_MAX_POINTS) {
    return `Donut charts have at most ${CHART_DONUT_MAX_POINTS} slices`;
  }
  if (!Array.every(values, (value) => value >= 0)) return "Donut values cannot be negative";

  return Number.sumAll(values) > 0 || "Donut charts need a positive total";
};

const sameLabels = Array.getEquivalence(Equivalence.string);

const seriesIssue = (series: ReadonlyArray<ChartSeries>) => {
  const [first, ...rest] = series;

  return (
    Array.every(rest, (other) => sameLabels(pointLabels(first), pointLabels(other))) ||
    "Every series must use the same point labels in the same order"
  );
};

const uniqueSeriesNames = ({ series }: ChartShape) =>
  isUnique(Array.map(series, ({ name }) => name)) || "Series names must be unique";

const uniquePointLabels = ({ series }: ChartShape) =>
  Array.every(series, (entry) => isUnique(pointLabels(entry))) || "Point labels must be unique";

export const ChartAttrsSchema = Schema.Struct({
  ...audienceField,
  kind: Schema.Literal("bar", "line", "area", "donut"),
  title: TitleSchema,
  ...numberDisplayFields,
  series: Schema.Array(ChartSeriesSchema).pipe(
    Schema.minItems(1),
    Schema.maxItems(CHART_MAX_SERIES),
  ),
}).pipe(
  Schema.filter(({ kind, series }) =>
    kind === "donut" ? donutIssue(series) : seriesIssue(series),
  ),
  Schema.filter(uniqueSeriesNames),
  Schema.filter(uniquePointLabels),
  Schema.filter(numberDisplayIssue),
);

export type ChartAttrs = typeof ChartAttrsSchema.Type;
