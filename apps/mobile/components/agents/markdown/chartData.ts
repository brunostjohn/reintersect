import type { ThemeScheme } from "@/lib/theme";
import type { ChartPoint, MdxToken } from "./types";
import { m } from "@reintersect/copy/messages";
import { mdxChildren, numberAttr, stringAttr } from "./attrs";

export const CHART_KINDS = ["bar", "line", "area", "pie"] as const;

export type ChartKind = (typeof CHART_KINDS)[number];

const MAX_POINTS = 24;
const MAX_SLICES = 5;
const AXIS_LABELS_MAX = 8;

export const LABELED_POINTS_MAX = 8;

export const CHART_PALETTE: Readonly<Record<ThemeScheme, readonly string[]>> = {
  light: ["#171717", "#4d4d4d", "#7a7a7a", "#a4a4a4", "#cacaca"],
  dark: ["#fafafa", "#bababa", "#868686", "#5b5b5b", "#3a3a3a"],
};

export const chartPoints = (token: MdxToken) =>
  mdxChildren(token, "Point")
    .flatMap(({ attributes }): ChartPoint[] => {
      const label = stringAttr(attributes.label) ?? "";
      const value = numberAttr(attributes.value);
      return label.length === 0 || value === undefined || value < 0 ? [] : [{ label, value }];
    })
    .slice(0, MAX_POINTS);

export const chartSlices = (points: readonly ChartPoint[]) =>
  points.length <= MAX_SLICES
    ? points
    : [
        ...points.slice(0, MAX_SLICES - 1),
        {
          label: m.agents_mdx_chart_other(),
          value: points.slice(MAX_SLICES - 1).reduce((sum, point) => sum + point.value, 0),
        },
      ];

export const chartBandPadding = (count: number) => {
  if (count <= 2) return 0.6;
  if (count <= 4) return 0.4;
  return 0.25;
};

export const axisLabelVisible = (index: number, count: number) =>
  count <= AXIS_LABELS_MAX || index % Math.ceil(count / AXIS_LABELS_MAX) === 0;

export const formatChartValue = (value: number) => value.toLocaleString();

interface Coordinate {
  x: number;
  y: number;
}

const secant = (from: Coordinate, to: Coordinate) => (to.y - from.y) / (to.x - from.x || 1);

const innerTangent = (previous: Coordinate, point: Coordinate, next: Coordinate) => {
  const before = secant(previous, point);
  const after = secant(point, next);
  const leftWidth = point.x - previous.x;
  const rightWidth = next.x - point.x;
  const blended = (before * rightWidth + after * leftWidth) / (leftWidth + rightWidth || 1);
  return (
    (Math.sign(before) + Math.sign(after)) *
      Math.min(Math.abs(before), Math.abs(after), 0.5 * Math.abs(blended)) || 0
  );
};

const tangents = (points: readonly Coordinate[]) => {
  const inner = points.map((point, index) => {
    const previous = points[index - 1];
    const next = points[index + 1];
    return previous && next ? innerTangent(previous, point, next) : undefined;
  });
  return points.map((point, index) => {
    const own = inner[index];
    if (own !== undefined) return own;
    const neighbour = index === 0 ? points[1] : points[index - 1];
    if (!neighbour) return 0;
    const slope = index === 0 ? secant(point, neighbour) : secant(neighbour, point);
    const adjacent = inner[index === 0 ? 1 : index - 1];
    return adjacent === undefined ? slope : (3 * slope - adjacent) / 2;
  });
};

export const monotonePath = (points: readonly Coordinate[]) => {
  if (points.length === 0) return "";
  const slopes = tangents(points);
  const [first] = points;
  return points.slice(1).reduce((path, point, index) => {
    const previous = points[index];
    const third = (point.x - previous.x) / 3;
    const controlA = `${previous.x + third},${previous.y + slopes[index] * third}`;
    const controlB = `${point.x - third},${point.y - slopes[index + 1] * third}`;
    // i18n-ignore: SVG path data
    return `${path} C${controlA} ${controlB} ${point.x},${point.y}`;
  }, `M${first.x},${first.y}`);
};
